#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
[ -f "$ROOT/scripts/load-env.sh" ] && source "$ROOT/scripts/load-env.sh"
cd "$ROOT"
./scripts/nacos-deregister.sh || true
docker compose -f docker-compose.infra.yml -f docker-compose.app.yml down
