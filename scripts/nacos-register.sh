#!/usr/bin/env bash
# 把 Python 业务层容器实例注册到 Nacos（Phase E 层内 Nacos SDK 接入前的编排兜底）
set -euo pipefail
NACOS="${NACOS_URL:-http://127.0.0.1:8848}"
TOKEN="$(curl -fsS -m 10 -X POST "$NACOS/nacos/v3/auth/user/login" \
  -H 'Content-Type: application/x-www-form-urlencoded' \
  -d 'username=nacos&password=nacos&tenant=public' | python3 -c 'import json,sys;print(json.load(sys.stdin)["accessToken"])')"
for pair in l1-gateway:8100 l2-agent:8200 l3-workflow:8300 l4-app:8400 l5-eval:8500; do
  svc="${pair%%:*}"
  port="${pair##*:}"
  ip="$(docker inspect -f '{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}' "aicoding-$svc" | head -1)"
  [ -n "$ip" ] || continue
  curl -fsS -m 5 -X POST "$NACOS/nacos/v3/client/ns/instance" \
    -H "Authorization: Bearer $TOKEN" \
    --data-urlencode "serviceName=$svc" --data-urlencode "ip=$ip" \
    --data-urlencode "port=$port" --data-urlencode "groupName=DEFAULT_GROUP" \
    --data-urlencode "namespaceId=public" --data-urlencode "ephemeral=false" >/dev/null
  echo "  registered $svc -> $ip:$port"
done
