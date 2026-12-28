#!/usr/bin/env bash
# 一键启动平台服务与基础设施（Nacos 外部 PG、SeaweedFS、Loki、Prometheus/Grafana、网关与平台服务）
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"
docker compose -f docker-compose.infra.yml -f docker-compose.app.yml up -d --build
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
