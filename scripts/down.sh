#!/usr/bin/env bash
# 停止 ./scripts/up.sh / dev-up.sh 拉起的 L0–L5、ops、Web 与平台 Java 服务。
set -uo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PID_DIR="$ROOT/.run/pids"

for name in web ops l5 l4 l3 l2 l1 l0 api-gateway auth-service trace-service storage-service audit-service; do
  pidfile="$PID_DIR/${name}.pid"
  [ -f "$pidfile" ] || continue
  pid="$(cat "$pidfile" 2>/dev/null || true)"
  if [ -n "${pid:-}" ] && kill -0 "$pid" 2>/dev/null; then
    kill "$pid" 2>/dev/null || true
    echo "stopped $name (pid $pid)"
  fi
  rm -f "$pidfile"
done

if [ "${1:-}" = "--all" ]; then
  echo "==> 停止共享基础设施容器"
  docker stop aicoding-postgres aicoding-redis aicoding-rabbitmq >/dev/null 2>&1 || true
  echo "stopped aicoding-postgres / aicoding-redis / aicoding-rabbitmq"
fi
