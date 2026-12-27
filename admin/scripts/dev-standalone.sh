#!/usr/bin/env bash
# 独立启动某一层管理后台（自包含微模块，直连该层服务）。
# 用法：./scripts/dev-standalone.sh <l0|l1|l2|l3|l4|l5> [port]
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ADMIN_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
LAYER="${1:-}"

case "$LAYER" in
  l0|l1|l2|l3|l4|l5) ;;
  *)
    echo "用法: $0 <l0|l1|l2|l3|l4|l5> [port]" >&2
    exit 2
    ;;
esac

PORT="${2:-${ADMIN_PORT:-8080}}"
cd "$ADMIN_DIR"
export VITE_STANDALONE_LAYER="$LAYER"
echo "==> 独立启动 ${LAYER} 管理后台（:${PORT}）"
exec npm run dev -- --port "$PORT"
