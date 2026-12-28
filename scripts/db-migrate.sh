#!/usr/bin/env bash
# 唯一数据库迁移入口：
#   1) 幂等 bootstrap（pgvector extension / 平台 schema / nacos 库）
#   2) Nacos 库 schema（仅当 config_info 表不存在时导入 deploy/nacos/pg-schema.sql）
#   3) Flyway 迁移 l1 / l2 / l3 / l4 / platform（唯一 Flyway 入口）
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
[ -f "$ROOT/scripts/load-env.sh" ] && source "$ROOT/scripts/load-env.sh"
PG_CONTAINER="${PG_CONTAINER:-aicoding-postgres}"
PG_USER="${POSTGRES_USER:-aicoding}"
PG_PASSWORD="${POSTGRES_PASSWORD:-aicoding}"
PG_DB="${POSTGRES_DB:-aicoding}"
FLYWAY_IMAGE="${FLYWAY_IMAGE:-flyway/flyway:11}"
NACOS_DB="${NACOS_DB:-nacos}"

echo "==> 等待 PostgreSQL 就绪（$PG_CONTAINER）"
for _ in $(seq 1 60); do
  docker exec "$PG_CONTAINER" pg_isready -U "$PG_USER" -d "$PG_DB" >/dev/null 2>&1 && break
  sleep 1
done
docker exec "$PG_CONTAINER" pg_isready -U "$PG_USER" -d "$PG_DB" >/dev/null

echo "==> bootstrap: pgvector extension / schemas / nacos 库"
docker exec -i "$PG_CONTAINER" psql -v ON_ERROR_STOP=1 -U "$PG_USER" -d "$PG_DB" <<'SQL'
CREATE EXTENSION IF NOT EXISTS vector SCHEMA public;
CREATE SCHEMA IF NOT EXISTS auth;
CREATE SCHEMA IF NOT EXISTS audit;
CREATE SCHEMA IF NOT EXISTS traces;
CREATE SCHEMA IF NOT EXISTS storage;
CREATE SCHEMA IF NOT EXISTS platform;
SQL
if ! docker exec "$PG_CONTAINER" psql -U "$PG_USER" -d postgres -tAc "SELECT 1 FROM pg_database WHERE datname='${NACOS_DB}'" | grep -q 1; then
  docker exec "$PG_CONTAINER" psql -v ON_ERROR_STOP=1 -U "$PG_USER" -d postgres -c "CREATE DATABASE \"${NACOS_DB}\""
fi

echo "==> Nacos schema（幂等：仅缺表时导入）"
HAS_NACOS_SCHEMA="$(docker exec "$PG_CONTAINER" psql -U "$PG_USER" -d "${NACOS_DB}" -tAc "SELECT to_regclass('public.config_info')")"
if [ -z "$HAS_NACOS_SCHEMA" ] || [ "$HAS_NACOS_SCHEMA" = "" ]; then
  docker exec -i "$PG_CONTAINER" psql -v ON_ERROR_STOP=1 -U "$PG_USER" -d "${NACOS_DB}" < "$ROOT/deploy/nacos/pg-schema.sql" >/dev/null
  echo "  nacos schema imported from deploy/nacos/pg-schema.sql"
else
  echo "  nacos schema already present"
fi

echo "==> Nacos 首次运行管理员（账号/角色/口令无效时才写入，幂等不覆盖有效账号）"
NACOS_USER="${NACOS_USER:-nacos}"
NACOS_PASSWORD="${NACOS_PASSWORD:-${NACOS_PASS:-nacos}}"
NACOS_USER_SQL="${NACOS_USER//\'/\'\'}"
# 有效判定：NACOS_USER 存在且 enabled、具备 ROLE_ADMIN、且 bcrypt 哈希与 NACOS_PASSWORD 匹配。
# Nacos 3 控制台首次启动可能自建 admin（随机密码）或库内残留旧口令，仅看 users 行数会误判为已初始化，
# 导致 import.sh / 服务发现 / Python 配置读取全部 403。
NACOS_ADMIN_OK="$(docker exec -i "$PG_CONTAINER" psql -U "$PG_USER" -d "${NACOS_DB}" -tAc "
    SELECT CASE WHEN u.enabled THEN u.password ELSE '' END
    FROM users u JOIN roles r ON r.username = u.username AND r.role = 'ROLE_ADMIN'
    WHERE u.username = '${NACOS_USER_SQL}'" 2>/dev/null \
  | NACOS_PASSWORD="$NACOS_PASSWORD" python3 -c '
import os, sys, crypt, warnings
warnings.filterwarnings("ignore")
h = sys.stdin.read().strip()
pw = os.environ["NACOS_PASSWORD"]
print("1" if h and h.startswith(("$2a$", "$2b$", "$2y$")) and crypt.crypt(pw, h) == h else "0")
' 2>/dev/null || echo 0)"
if [ "${NACOS_ADMIN_OK:-0}" != "1" ]; then
  # 与官方 mysql-schema 同口径预置 bcrypt 管理员（仅修复无效账号，不改动已有效的账号）
  NACOS_PW_HASH="$(NACOS_PASSWORD="$NACOS_PASSWORD" python3 - <<'PY'
import os, secrets, crypt, warnings
warnings.filterwarnings('ignore')
pw = os.environ['NACOS_PASSWORD']
alphabet = './ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789'
salt = '$2a$10$' + ''.join(secrets.choice(alphabet) for _ in range(22))
print(crypt.crypt(pw, salt))
PY
)"
  if [ -z "$NACOS_PW_HASH" ] || [[ "$NACOS_PW_HASH" != '$2a$'* && "$NACOS_PW_HASH" != '$2b$'* ]]; then
    echo "无法生成 Nacos 管理员 bcrypt 密码哈希（需要 Python crypt bcrypt 支持）" >&2
    exit 1
  fi
  docker exec -i "$PG_CONTAINER" psql -v ON_ERROR_STOP=1 -U "$PG_USER" -d "${NACOS_DB}" >/dev/null <<SQL
UPDATE users SET password = '${NACOS_PW_HASH}', enabled = true WHERE username = '${NACOS_USER_SQL}';
INSERT INTO users (username, password, enabled)
SELECT '${NACOS_USER_SQL}', '${NACOS_PW_HASH}', true
WHERE NOT EXISTS (SELECT 1 FROM users WHERE username = '${NACOS_USER_SQL}');
INSERT INTO roles (username, role) VALUES ('${NACOS_USER_SQL}', 'ROLE_ADMIN')
ON CONFLICT (username, role) DO NOTHING;
SQL
  echo "  nacos admin seeded/repaired: ${NACOS_USER}"
else
  echo "  nacos admin ${NACOS_USER} 凭据与角色有效，跳过"
fi

# Flyway 容器必须与 PostgreSQL 容器在同一 Docker 网络
NET="$(docker inspect -f '{{range $k,$v := .NetworkSettings.Networks}}{{$k}}{{"\n"}}{{end}}' "$PG_CONTAINER" \
  | grep -x "aicoding_default" | head -1 || true)"
if [ -z "$NET" ]; then
  NET="$(docker inspect -f '{{range $k,$v := .NetworkSettings.Networks}}{{$k}}{{"\n"}}{{end}}' "$PG_CONTAINER" | head -1 || true)"
fi
if [ -z "$NET" ]; then
  echo "无法确定 PostgreSQL 容器网络" >&2
  exit 1
fi
echo "==> Flyway 网络: $NET"

flyway_migrate() {
  local layer="$1" dir="$2" schemas="$3" default_schema="$4"
  echo "==> Flyway migrate $layer ($dir)"
  docker run --rm --network "$NET" \
    -v "$ROOT/$dir/migrations":/flyway/sql:ro \
    -e FLYWAY_URL="jdbc:postgresql://${PG_CONTAINER}:5432/${PG_DB}" \
    -e FLYWAY_USER="$PG_USER" \
    -e FLYWAY_PASSWORD="$PG_PASSWORD" \
    -e FLYWAY_SCHEMAS="$schemas" \
    -e FLYWAY_DEFAULT_SCHEMA="$default_schema" \
    -e FLYWAY_CREATE_SCHEMAS=true \
    -e FLYWAY_LOCATIONS=filesystem:/flyway/sql \
    -e FLYWAY_CONNECT_RETRIES=30 \
    -e FLYWAY_BASELINE_ON_MIGRATE=false \
    "$FLYWAY_IMAGE" migrate
}

flyway_migrate l1 L1-model-gateway l1 l1
flyway_migrate l2 L2-agent-runtime l2 l2
flyway_migrate l3 L3-workflow-orchestration l3 l3
flyway_migrate l4 L4-application-knowledge l4 l4
flyway_migrate platform platform-services "auth,audit,traces,storage,platform" platform
echo "==> 数据库迁移完成"
