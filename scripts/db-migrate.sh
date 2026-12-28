#!/usr/bin/env bash
# 用 Flyway 对各层 schema 执行迁移（自动检测未应用的 versioned migration）。
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
NET=aicoding-net
docker network inspect "$NET" >/dev/null 2>&1 || docker network create "$NET" >/dev/null

flyway_migrate() {
  local layer="$1" dir="$2"
  echo "==> Flyway migrate $layer ($dir)"
  docker run --rm --network "$NET" \
    -v "$ROOT/$dir/migrations":/flyway/sql:ro \
    -e FLYWAY_URL="jdbc:postgresql://aicoding-postgres:5432/aicoding" \
    -e FLYWAY_USER=aicoding \
    -e FLYWAY_PASSWORD=aicoding \
    -e FLYWAY_SCHEMAS="$layer" \
    -e FLYWAY_DEFAULT_SCHEMA="$layer" \
    -e FLYWAY_CREATE_SCHEMAS=true \
    -e FLYWAY_LOCATIONS=filesystem:/flyway/sql \
    -e FLYWAY_CONNECT_RETRIES=30 \
    -e FLYWAY_BASELINE_ON_MIGRATE=false \
    flyway/flyway:11 migrate
}

flyway_migrate l1 L1-model-gateway
flyway_migrate l2 L2-agent-runtime
flyway_migrate l3 L3-workflow-orchestration
flyway_migrate l4 L4-application-knowledge
flyway_migrate platform platform-services
