#!/usr/bin/env bash
# 启动共享基础设施并等待健康、执行迁移。
#
# 用法：
#   ./scripts/infra-up.sh             # 完整链（dev-local 形态）：全部中间件 + 迁移 + 导入 Nacos group aicoding-local
#   ./scripts/infra-up.sh --compose   # 完整链（compose 形态）：全部中间件 + 迁移 + 导入 Nacos group aicoding
#   ./scripts/infra-up.sh --minimal   # standalone/单测形态：仅 PostgreSQL / Redis / RabbitMQ + 迁移
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
[ -f "$ROOT/scripts/load-env.sh" ] && source "$ROOT/scripts/load-env.sh"
MODE="local"
MINIMAL=0
for arg in "$@"; do
  case "$arg" in
    --compose) MODE="compose" ;;
    --minimal) MINIMAL=1 ;;
  esac
done
NacosGroup="aicoding-local"
if [ "$MODE" = "compose" ]; then
  NacosGroup="aicoding"
  export PROMTAIL_CONFIG="${PROMTAIL_CONFIG:-promtail-compose.yml}"
else
  export PROMTAIL_CONFIG="${PROMTAIL_CONFIG:-promtail-local.yml}"
fi

wait_healthy() {
  local name="$1"
  for _ in $(seq 1 90); do
    local status
    status="$(docker inspect -f '{{if .State.Health}}{{.State.Health.Status}}{{else}}none{{end}}' "$name" 2>/dev/null || echo missing)"
    case "$status" in
      healthy|none) return 0 ;;
    esac
    sleep 1
  done
  echo "等待 $name 健康超时" >&2
  return 1
}

if [ "$MINIMAL" = "1" ]; then
  echo "==> 启动最小基础设施（PostgreSQL / Redis / RabbitMQ）"
  docker compose -f "$ROOT/docker-compose.infra.yml" up -d postgres
  wait_healthy aicoding-postgres
  "$ROOT/scripts/db-migrate.sh"
  docker compose -f "$ROOT/docker-compose.infra.yml" up -d redis rabbitmq
  wait_healthy aicoding-redis
  wait_healthy aicoding-rabbitmq
  echo "==> 最小基础设施就绪"
  exit 0
fi

"$ROOT/scripts/gen-prometheus-targets.sh" "$MODE" >/dev/null

echo "==> 启动 PostgreSQL（先建库/schema，再启动依赖它的 Nacos）"
docker compose -f "$ROOT/docker-compose.infra.yml" up -d postgres
wait_healthy aicoding-postgres
"$ROOT/scripts/db-migrate.sh"

echo "==> 启动全部基础设施容器"
docker compose -f "$ROOT/docker-compose.infra.yml" up -d
for c in aicoding-postgres aicoding-redis aicoding-rabbitmq aicoding-nacos aicoding-seaweedfs aicoding-loki; do
  wait_healthy "$c"
done

echo "==> 导入 Nacos 配置（group=$NacosGroup）"
if [ "$MODE" = "local" ]; then
  "$ROOT/deploy/nacos/import.sh" --local
else
  "$ROOT/deploy/nacos/import.sh"
fi
echo "==> 基础设施就绪（postgres / redis / rabbitmq / nacos / seaweedfs / loki+promtail / prometheus+grafana / exporters）"
