#!/usr/bin/env bash
# 全栈测试入口：基础设施 + L0–L5 + Java 平台服务 + admin 前端 + OpenAPI 契约门禁。
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
"$ROOT/scripts/infra-up.sh"

export AICODING_TEST_POSTGRES_URL="${AICODING_TEST_POSTGRES_URL:-postgresql://aicoding:aicoding@127.0.0.1:55432/aicoding}"
export AICODING_TEST_REDIS_URL="${AICODING_TEST_REDIS_URL:-redis://:${REDIS_PASSWORD:-aicoding-redis}@127.0.0.1:6379/15}"

for layer in L0-inference-engine L1-model-gateway L2-agent-runtime L3-workflow-orchestration L4-application-knowledge L5-eval-flywheel; do
  echo "==> $layer tests"
  ( cd "$ROOT/$layer" && .venv/bin/python -m pytest -q "$@" )
done

echo "==> platform-services tests"
mvn -f "$ROOT/platform-services/pom.xml" -q test

echo "==> admin frontend tests & build"
( cd "$ROOT/admin" && npm run test && npm run build )

echo "==> OpenAPI contract gate"
python3 "$ROOT/scripts/check-api-contracts.py"

# 基础设施功能级验收（需应用栈已启动；compose-up.sh 已内置执行；此处按显式开关执行）
if [ -n "${AICODING_SMOKE_INFRA:-}" ]; then
  echo "==> smoke-infra ($AICODING_SMOKE_INFRA)"
  "$ROOT/scripts/smoke-infra.sh" "$AICODING_SMOKE_INFRA"
else
  echo "==> smoke-infra 跳过（设置 AICODING_SMOKE_INFRA=compose|local 启用）"
fi
