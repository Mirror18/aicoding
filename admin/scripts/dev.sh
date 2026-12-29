#!/usr/bin/env bash
# 启动根目录全量管理后台宿主（Host Portal，:8080），并确保 ops 代理在线。
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ADMIN_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
ROOT="$(cd "$ADMIN_DIR/.." && pwd)"
PORT="${ADMIN_PORT:-8080}"

mkdir -p "$ROOT/.run/logs" "$ROOT/.run/pids"

if ! curl -fsS -m 1 http://127.0.0.1:8090/healthz >/dev/null 2>&1; then
  echo "==> 启动 ops 代理（:8090）"
  (
    cd "$ROOT/ops"
    nohup python3 proxy.py > "$ROOT/.run/logs/ops.log" 2>&1 &
    echo $! > "$ROOT/.run/pids/ops.pid"
  )
  sleep 1
fi

cd "$ADMIN_DIR"
# 统一控制台默认开启登录/RBAC 守卫并指向本地网关（可被外部环境变量覆盖）
export VITE_AUTH_ENABLED="${VITE_AUTH_ENABLED:-true}"
export VITE_GATEWAY_URL="${VITE_GATEWAY_URL:-http://127.0.0.1:18088}"
exec npm run dev -- --port "$PORT"
