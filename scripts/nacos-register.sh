#!/usr/bin/env bash
# 把 Python 业务层实例注册到 Nacos（compose 用容器 IP；--local 用 127.0.0.1）。
# 说明：Nacos 3.x HTTP API 不支持 ephemeral 心跳（v3 beat 501），这里以显式注册 + compose-down 注销管理生命周期。
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
NACOS="${NACOS_URL:-http://127.0.0.1:8848}"
LOCAL=0
for arg in "$@"; do
  [ "$arg" = "--local" ] && LOCAL=1
done
TOKEN="$(curl -fsS -m 10 -X POST "$NACOS/nacos/v3/auth/user/login" \
  -H 'Content-Type: application/x-www-form-urlencoded' \
  -d 'username=nacos&password=nacos&tenant=public' | python3 -c 'import json,sys;print(json.load(sys.stdin)["accessToken"])')"

# compose 形态：l0 不部署
SERVICES="l1-gateway:8100 l2-agent:8200 l3-workflow:8300 l4-app:8400 l5-eval:8500"
if [ "$LOCAL" = "1" ]; then
  SERVICES="l0-inference:8000 $SERVICES"
  IP="127.0.0.1"
fi

for pair in $SERVICES; do
  svc="${pair%%:*}"
  port="${pair##*:}"
  if [ "$LOCAL" = "1" ]; then
    ip="$IP"
  else
    ip="$(docker inspect -f '{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}' "aicoding-$svc" 2>/dev/null | head -1 || true)"
  fi
  [ -n "$ip" ] || continue
  # 先注销旧实例，避免容器重建后残留失效 IP
  curl -s -m 5 -X DELETE "$NACOS/nacos/v3/client/ns/instance?serviceName=$svc&ip=$ip&port=$port&groupName=DEFAULT_GROUP&namespaceId=public" \
    -H "Authorization: Bearer $TOKEN" >/dev/null 2>&1 || true
  curl -fsS -m 5 -X POST "$NACOS/nacos/v3/client/ns/instance" \
    -H "Authorization: Bearer $TOKEN" \
    --data-urlencode "serviceName=$svc" --data-urlencode "ip=$ip" \
    --data-urlencode "port=$port" --data-urlencode "groupName=DEFAULT_GROUP" \
    --data-urlencode "namespaceId=public" --data-urlencode "ephemeral=false" >/dev/null
  echo "  registered $svc -> $ip:$port"
done
