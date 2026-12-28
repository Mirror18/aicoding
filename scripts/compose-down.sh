#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"
./scripts/nacos-deregister.sh || true
docker compose -f docker-compose.infra.yml -f docker-compose.app.yml down
