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
