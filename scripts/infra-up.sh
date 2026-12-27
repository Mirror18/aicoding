#!/usr/bin/env bash
# 启动共享基础设施（PostgreSQL+pgvector / Redis / RabbitMQ）并执行 Flyway 迁移。
# 说明：本机 docker CLI 未安装 compose 插件，这里直接用 docker run 管理容器；
#       等价配置见 docker-compose.infra.yml（供有 compose 插件的环境使用）。
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
NET=aicoding-net

ensure_container() {
  local name="$1"; shift
  if docker ps -a --format '{{.Names}}' | grep -qx "$name"; then
    docker start "$name" >/dev/null
  else
    docker run -d --name "$name" --network "$NET" "$@" >/dev/null
  fi
}

docker network inspect "$NET" >/dev/null 2>&1 || docker network create "$NET" >/dev/null

ensure_container aicoding-postgres \
  -p 127.0.0.1:55432:5432 \
  -e POSTGRES_USER=aicoding -e POSTGRES_PASSWORD=aicoding -e POSTGRES_DB=aicoding \
  -e PGDATA=/var/lib/postgresql/data/pgdata \
  -v aicoding_pg:/var/lib/postgresql/data \
  -v "$ROOT/scripts/postgres-init.sql":/docker-entrypoint-initdb.d/01-init.sql:ro \
  pgvector/pgvector:pg17

ensure_container aicoding-redis \
  -p 127.0.0.1:6379:6379 \
  -v aicoding_redis:/data \
  redis:7-alpine redis-server --appendonly yes

ensure_container aicoding-rabbitmq \
  -p 127.0.0.1:5672:5672 -p 127.0.0.1:15672:15672 \
  -e RABBITMQ_DEFAULT_USER=aicoding -e RABBITMQ_DEFAULT_PASS=aicoding \
  -v aicoding_rabbitmq:/var/lib/rabbitmq \
  rabbitmq:3.13-management-alpine

echo "==> 等待基础设施健康"
for _ in $(seq 1 60); do
  docker exec aicoding-postgres pg_isready -U aicoding -d aicoding >/dev/null 2>&1 && break
  sleep 1
done
docker exec aicoding-postgres pg_isready -U aicoding -d aicoding >/dev/null

for _ in $(seq 1 60); do
  [ "$(docker exec aicoding-redis redis-cli ping 2>/dev/null | tr -d '\r')" = "PONG" ] && break
  sleep 1
done

for _ in $(seq 1 60); do
  docker exec aicoding-rabbitmq rabbitmq-diagnostics -q ping >/dev/null 2>&1 && break
  sleep 1
done
echo "  postgres/redis/rabbitmq ready"

"$ROOT/scripts/db-migrate.sh"
