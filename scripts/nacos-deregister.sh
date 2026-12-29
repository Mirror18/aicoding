#!/usr/bin/env bash
# 从 Nacos 注销 Python 业务层实例（compose-down / dev-down 调用；失败仅告警）
set -uo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
[ -f "$ROOT/scripts/load-env.sh" ] && source "$ROOT/scripts/load-env.sh"
NACOS="${NACOS_URL:-http://127.0.0.1:8848}"
TOKEN="$(curl -s -m 5 -X POST "$NACOS/nacos/v3/auth/user/login" \
  -H 'Content-Type: application/x-www-form-urlencoded' \
  --data-urlencode "username=${NACOS_USER:-nacos}" --data-urlencode "password=${NACOS_PASSWORD:-nacos}" --data-urlencode "tenant=public" | python3 -c 'import json,sys;print(json.load(sys.stdin)["accessToken"])' 2>/dev/null || true)"
[ -n "$TOKEN" ] || { echo "nacos 不可用，跳过注销" >&2; exit 0; }
for pair in l0-inference:8000 l1-gateway:8100 l2-agent:8200 l3-workflow:8300 l4-app:8400 l5-eval:8500; do
  svc="${pair%%:*}"; port="${pair##*:}"
  curl -s -m 5 "$NACOS/nacos/v3/client/ns/instance/list?serviceName=$svc" -H "Authorization: Bearer $TOKEN" \
    | python3 -c 'import json,sys
d=json.load(sys.stdin)
for i in d.get("data") or []:
    print(f"{i[\"ip\"]} {i[\"port\"]}")' 2>/dev/null \
    | while read -r ip instance_port; do
        [ -n "$ip" ] || continue
        instance_port="${instance_port:-$port}"
        curl -s -m 5 -X DELETE "$NACOS/nacos/v3/admin/ns/instance?serviceName=$svc&ip=$ip&port=$instance_port&groupName=DEFAULT_GROUP&namespaceId=public&ephemeral=false" \
          -H "Authorization: Bearer $TOKEN" >/dev/null 2>&1 || true
      done
done
echo "nacos python instances deregistered"
