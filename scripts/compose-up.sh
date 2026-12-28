#!/usr/bin/env bash
# 一键启动平台服务与基础设施（全容器 compose 形态）：
#   1) 基础设施（PG/Redis/RabbitMQ/Nacos/SeaweedFS/Loki/Promtail/Prometheus/Grafana/exporters）+ 迁移 + Nacos 配置导入
#   2) 应用容器（Java 平台服务 + L1–L5）
#   3) 等应用健康后把 Python 层实例注册到 Nacos
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
[ -f "$ROOT/scripts/load-env.sh" ] && source "$ROOT/scripts/load-env.sh"
cd "$ROOT"

export PROMTAIL_CONFIG="promtail-compose.yml"
./scripts/infra-up.sh --compose

# 首次全新 clone 的挂载文件兜底生成（与 dev-local 同源模板）
if [ ! -f "$ROOT/L1-model-gateway/gateway.toml" ]; then
  cp "$ROOT/L1-model-gateway/docs/config.example.toml" "$ROOT/L1-model-gateway/gateway.toml"
  echo "  已生成 L1 gateway.toml"
fi
if [ ! -f "$ROOT/L2-agent-runtime/agent.toml" ]; then
  cp "$ROOT/L2-agent-runtime/docs/config.example.toml" "$ROOT/L2-agent-runtime/agent.toml"
  echo "  已生成 L2 agent.toml"
fi

echo "==> 构建并启动应用服务"
docker compose -f docker-compose.infra.yml -f docker-compose.app.yml up -d --build

wait_http() {
  local name="$1" url="$2" tries="${3:-120}"
  for _ in $(seq 1 "$tries"); do
    if curl -fsS -m 3 "$url" >/dev/null 2>&1; then echo "  $name ready"; return 0; fi
    sleep 2
  done
  echo "等待 $name 就绪超时: $url" >&2
  return 1
}

echo "==> 等待应用服务健康"
wait_http api-gateway http://127.0.0.1:18088/actuator/health
wait_http auth-service http://127.0.0.1:8180/healthz
wait_http trace-service http://127.0.0.1:8600/api/healthz
wait_http storage-service http://127.0.0.1:8650/api/storage/healthz
wait_http audit-service http://127.0.0.1:8660/api/audit/healthz
wait_http l1-gateway http://127.0.0.1:8100/healthz
wait_http l2-agent http://127.0.0.1:8200/healthz
wait_http l3-workflow http://127.0.0.1:8300/healthz
wait_http l4-app http://127.0.0.1:8400/healthz
wait_http l5-eval http://127.0.0.1:8500/healthz
wait_http ops http://127.0.0.1:8090/healthz

echo "==> 初始化首个管理员账号（幂等）"
AUTH_STATUS="$(curl -s -o /dev/null -w '%{http_code}' -X POST http://127.0.0.1:18088/auth/api/register \
  -H 'Content-Type: application/json' \
  -d "{\"username\":\"${AICODING_TEST_ADMIN_USER:-admin}\",\"password\":\"${AICODING_TEST_ADMIN_PASSWORD:-admin123456}\"}" || true)"
[ "$AUTH_STATUS" = "201" ] && echo "  admin 用户已创建" || echo "  admin 用户已存在或注册未开放 ($AUTH_STATUS)"

echo "==> 注册 Python 业务层实例到 Nacos"
./scripts/nacos-register.sh

echo "==> 基础设施功能级验收（smoke-infra）"
./scripts/smoke-infra.sh compose

echo "==> 平台服务就绪："
echo "  网关       http://127.0.0.1:18088"
echo "  Auth       http://127.0.0.1:8180"
echo "  Trace      http://127.0.0.1:8600"
echo "  Storage    http://127.0.0.1:8650"
echo "  Audit      http://127.0.0.1:8660"
echo "  Nacos      http://127.0.0.1:8858 (nacos/nacos，服务注册端口: 8848)"
echo "  SeaweedFS  http://127.0.0.1:8888"
echo "  Prometheus http://127.0.0.1:9090"
echo "  Grafana    http://127.0.0.1:3000 (admin/aicoding)"
echo "  Loki       http://127.0.0.1:3100"
