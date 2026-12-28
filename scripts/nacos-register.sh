#!/usr/bin/env bash
# 把 Python 业务层实例注册到 Nacos（compose 用容器 IP；--local 用 127.0.0.1）。
# 说明：Nacos 3.x HTTP API 不支持 ephemeral 心跳（v3 beat 501），这里以显式注册管理生命周期；
# 每次注册会清理同服务的其它 IP 残留实例（避免容器重建/形态切换后 lb:// 命中失效 IP）。
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
[ -f "$ROOT/scripts/load-env.sh" ] && source "$ROOT/scripts/load-env.sh"
NACOS="${NACOS_URL:-http://127.0.0.1:8848}"
LOCAL=0
for arg in "$@"; do
  [ "$arg" = "--local" ] && LOCAL=1
done
NACOS_USER="${NACOS_USER:-nacos}"
NACOS_PASSWORD="${NACOS_PASSWORD:-nacos}"
TOKEN="$(curl -fsS -m 10 -X POST "$NACOS/nacos/v3/auth/user/login" \
  -H 'Content-Type: application/x-www-form-urlencoded' \
  --data-urlencode "username=$NACOS_USER" --data-urlencode "password=$NACOS_PASSWORD" --data-urlencode "tenant=public" | python3 -c 'import json,sys;print(json.load(sys.stdin)["accessToken"])')"

# compose 形态：l0 不部署
SERVICES="l1-gateway:8100 l2-agent:8200 l3-workflow:8300 l4-app:8400 l5-eval:8500"
if [ "$LOCAL" = "1" ]; then
  SERVICES="l0-inference:8000 $SERVICES"
fi

for pair in $SERVICES; do
  svc="${pair%%:*}"
  port="${pair##*:}"
  if [ "$LOCAL" = "1" ]; then
    ip="${AICODING_LOCAL_REGISTER_IP:-$(docker network inspect aicoding_default -f '{{(index .IPAM.Config 0).Gateway}}' 2>/dev/null || echo 127.0.0.1)}"
  else
    ip="$(docker inspect -f '{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}' "aicoding-$svc" 2>/dev/null | head -1 || true)"
  fi
  [ -n "$ip" ] || continue
  # 清理该服务所有旧实例（含其它 IP），再注册当前实例
  curl -s -m 5 "$NACOS/nacos/v3/client/ns/instance/list?serviceName=$svc" -H "Authorization: Bearer $TOKEN" \
    | python3 -c 'import json,sys
d=json.load(sys.stdin)
for i in d.get("data") or []:
    print(i.get("ip"), i.get("port"))' 2>/dev/null \
    | while read -r old_ip old_port; do
        [ -n "$old_ip" ] || continue
        curl -s -m 5 -X DELETE "$NACOS/nacos/v3/admin/ns/instance?serviceName=$svc&ip=$old_ip&port=${old_port:-$port}&groupName=DEFAULT_GROUP&namespaceId=public&ephemeral=false" \
          -H "Authorization: Bearer $TOKEN" >/dev/null 2>&1 || true
      done
  curl -fsS -m 5 -X POST "$NACOS/nacos/v3/client/ns/instance" \
    -H "Authorization: Bearer $TOKEN" \
    --data-urlencode "serviceName=$svc" --data-urlencode "ip=$ip" \
    --data-urlencode "port=$port" --data-urlencode "groupName=DEFAULT_GROUP" \
    --data-urlencode "namespaceId=public" --data-urlencode "ephemeral=false" >/dev/null
  echo "  registered $svc -> $ip:$port"
done
