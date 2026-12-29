#!/usr/bin/env bash
# 一键启动 aicoding 独立栈：L0 → L1 → L2 → L3 → L4 API → L5 报表服务 → ops 代理 + admin Web 工作台。
#
# 用法：
#   ./start-all.sh            # 启动全部（L0–L5 + ops + Web :8080）
#   ./start-all.sh --no-web   # 只启动 L0–L5 + ops（等价 ./scripts/up.sh）
#   ./scripts/down.sh         # 停止全部（含 Web）
#
# 说明：本脚本不接平台横切（api-gateway/Java 5/Nacos），Trace 默认 JSONL；
#      全平台形态用 ./scripts/dev-up.sh（dev-local）或 ./scripts/compose-up.sh（全容器）。
#      日志在 .run/logs/，环境变量在 .run/env.sh / .run/env。
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
RUN_DIR="$ROOT/.run"
LOG_DIR="$RUN_DIR/logs"
PID_DIR="$RUN_DIR/pids"
mkdir -p "$LOG_DIR" "$PID_DIR"

WITH_WEB=1
for arg in "$@"; do
  case "$arg" in
    --no-web) WITH_WEB=0 ;;
    -h|--help) sed -n '2,10p' "$0"; exit 0 ;;
    *) echo "未知参数: $arg" >&2; exit 2 ;;
  esac
done

"$ROOT/scripts/up.sh"
# shellcheck disable=SC1091
source "$RUN_DIR/env.sh"

if [ "$WITH_WEB" = "1" ]; then
  echo "==> 启动 aicoding 统一全栈控制台（:8080）"
  if curl -fsS -m 2 http://127.0.0.1:8080/ >/dev/null 2>&1; then
    echo "  web (:8080) already up"
  else
    WEB_DIR="$ROOT/admin"
    if [ ! -d "$WEB_DIR/node_modules" ]; then
      echo "  ⚠️ 未安装前端依赖，跳过 Web：cd $WEB_DIR && npm install（或 pnpm install）"
    else
      ( cd "$WEB_DIR" && export VITE_AUTH_ENABLED="${VITE_AUTH_ENABLED:-true}" \
        && export VITE_GATEWAY_URL="${VITE_GATEWAY_URL:-http://127.0.0.1:${AICODING_LOCAL_GATEWAY_PORT:-18088}}" \
        && exec nohup ./node_modules/.bin/vite --host 0.0.0.0 --port 8080 ) \
        >"$LOG_DIR/web.log" 2>&1 &
      echo $! >"$PID_DIR/web.pid"
      for _ in $(seq 1 30); do
        if curl -fsS -m 2 http://127.0.0.1:8080/ >/dev/null 2>&1; then break; fi
        sleep 1
      done
      if curl -fsS -m 2 http://127.0.0.1:8080/ >/dev/null 2>&1; then
        echo "  web up: http://127.0.0.1:8080"
      else
        echo "  ⚠️ Web 未就绪，见 $LOG_DIR/web.log" >&2
      fi
    fi
  fi
fi

echo
echo "✅ 全部启动完成"
echo "  L0 推理引擎      http://127.0.0.1:8000"
echo "  L1 模型网关      http://127.0.0.1:8100"
echo "  L2 Agent 运行时  http://127.0.0.1:8200"
echo "  L3 工作流编排    http://127.0.0.1:8300"
echo "  L4 API           http://127.0.0.1:8400"
[ "$WITH_WEB" = "1" ] && echo "  统一全栈控制台  http://127.0.0.1:8080"
echo "  环境变量：source .run/env.sh   （VS Code 可读 .run/env）"
if [[ "${AUTH_ENABLED:-true}" == "true" ]] && [[ -f "$ROOT/scripts/issue-test-token.sh" ]]; then
  echo "  测试 Token：AICODING_TEST_TOKEN=$("$ROOT/scripts/issue-test-token.sh" 2>/dev/null || echo '未就绪（需先启动网关与 auth-service）')"
fi
echo "  日志：.run/logs/    停止：./scripts/down.sh"
