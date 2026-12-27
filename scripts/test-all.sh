#!/usr/bin/env bash
# 全层测试入口：确保基础设施（PG/pgvector/Redis/RabbitMQ + Flyway）就绪后依次跑 L1–L4 测试。
# 每层测试使用独立测试 schema（l1_test..l4_test），session 结束自动删除，不污染业务 schema。
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
"$ROOT/scripts/infra-up.sh"

export AICODING_TEST_POSTGRES_URL="${AICODING_TEST_POSTGRES_URL:-postgresql://aicoding:aicoding@127.0.0.1:55432/aicoding}"
export AICODING_TEST_REDIS_URL="${AICODING_TEST_REDIS_URL:-redis://127.0.0.1:6379/15}"

for layer in L1-model-gateway L2-agent-runtime L3-workflow-orchestration L4-application-knowledge; do
  echo "==> $layer tests"
  ( cd "$ROOT/$layer" && .venv/bin/python -m pytest -q "$@" )
done
