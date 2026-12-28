#!/usr/bin/env bash
# 一键启动平台服务与基础设施（Nacos 外部 PG、SeaweedFS、Loki、Prometheus/Grafana、网关与平台服务）
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"
echo "==> 迁移各层与平台 schema（Flyway）"
./scripts/db-migrate.sh
docker run --rm --network aicoding-net \
  -v "$ROOT/platform-services/migrations":/flyway/sql:ro \
  -e FLYWAY_URL="jdbc:postgresql://aicoding-postgres:5432/aicoding" \
  -e FLYWAY_USER=aicoding -e FLYWAY_PASSWORD=aicoding \
  -e FLYWAY_SCHEMAS=auth,audit,traces,storage,platform \
  -e FLYWAY_DEFAULT_SCHEMA=platform \
  -e FLYWAY_LOCATIONS=filesystem:/flyway/sql \
  flyway/flyway:11 migrate

docker compose -f docker-compose.infra.yml -f docker-compose.app.yml up -d --build
echo "==> 初始化首个管理员账号（幂等）"
AUTH_STATUS="$(curl -s -o /dev/null -w '%{http_code}' -X POST http://127.0.0.1:18088/auth/api/register \
  -H 'Content-Type: application/json' \
  -d "{\"username\":\"${AICODING_TEST_ADMIN_USER:-admin}\",\"password\":\"${AICODING_TEST_ADMIN_PASSWORD:-admin123456}\"}" || true)"
[ "$AUTH_STATUS" = "201" ] && echo "  admin 用户已创建" || echo "  admin 用户已存在或网关未就绪 ($AUTH_STATUS)"
echo "==> 导入 Nacos 配置"
./deploy/nacos/import.sh
echo "==> 注册 Python 业务层实例到 Nacos"
./scripts/nacos-register.sh
echo "==> 平台服务就绪："
echo "  网关       http://127.0.0.1:18088"
echo "  Auth       http://127.0.0.1:8180"
echo "  Trace      http://127.0.0.1:8600"
echo "  Storage    http://127.0.0.1:8650"
echo "  Audit      http://127.0.0.1:8660"
echo "  Nacos      http://127.0.0.1:8858 (nacos/nacos，服务注册端口: 8848)"
echo "  SeaweedFS  http://127.0.0.1:8888"
echo "  Grafana    http://127.0.0.1:3000 (admin/aicoding)"
