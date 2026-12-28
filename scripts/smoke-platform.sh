#!/usr/bin/env bash
# 平台侧冒烟：登录 → 网关 → Nacos 注册 → Trace → Storage → Audit 闭环
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
[ -f "$ROOT/scripts/load-env.sh" ] && source "$ROOT/scripts/load-env.sh"
GW="${AICODING_PLATFORM_GATEWAY:-http://127.0.0.1:18088}"
NACOS="${NACOS_URL:-http://127.0.0.1:8848}"
NACOS_USER="${NACOS_USER:-nacos}"
NACOS_PASSWORD="${NACOS_PASSWORD:-nacos}"
PG_USER="${POSTGRES_USER:-aicoding}"
PG_DB="${POSTGRES_DB:-aicoding}"
USER="${AICODING_ADMIN_USER:-${AICODING_INIT_ADMIN_USER:-${AICODING_TEST_ADMIN_USER:-admin}}}"
PASS="${AICODING_ADMIN_PASS:-${AICODING_INIT_ADMIN_PASSWORD:-${AICODING_TEST_ADMIN_PASSWORD:-admin123456}}}"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

step() { echo; echo "--- $1"; }

step "0. 平台服务健康检查"
for p in 18088/actuator/health 8180/healthz 8600/api/healthz 8650/api/storage/healthz 8660/api/audit/healthz; do
  printf "  %s: " "$p"; curl -fsS -m 5 "http://127.0.0.1:$p"; echo
done
printf "  nacos: "; curl -fsS -m 5 "$NACOS/nacos/actuator/health"; echo

step "1. Nacos 服务注册"
TOKEN_NACOS="$(curl -fsS -m 10 -X POST "$NACOS/nacos/v3/auth/user/login" \
  -H 'Content-Type: application/x-www-form-urlencoded' \
  --data-urlencode "username=$NACOS_USER" --data-urlencode "password=$NACOS_PASSWORD" --data-urlencode "tenant=public" | python3 -c 'import json,sys;print(json.load(sys.stdin)["accessToken"])')"
for svc in api-gateway auth-service trace-service storage-service audit-service; do
  info="$(curl -fsS -m 5 "$NACOS/nacos/v3/client/ns/instance/list?serviceName=$svc" -H "Authorization: Bearer $TOKEN_NACOS")"
  echo "$info" | python3 -c "import json,sys;d=json.load(sys.stdin);assert any(i['healthy'] for i in d.get('data',[])),'$svc not registered';print('  $svc registered')"
done

step "2. OIDC 登录（经网关）+ 审计写入"
LOGIN="$(curl -fsS -m 10 -X POST "$GW/auth/api/login" -H 'Content-Type: application/json' \
  -d "{\"username\":\"$USER\",\"password\":\"$PASS\"}")"
JWT="$(echo "$LOGIN" | python3 -c 'import json,sys;d=json.load(sys.stdin);d=d.get("data",d);print(d["access_token"])')"
echo "  jwt len=${#JWT}"
curl -fsS -m 10 "$GW/api/audit/logs?limit=5" -H "Authorization: Bearer $JWT" \
  | python3 -c "import json,sys;d=json.load(sys.stdin);d=d.get('data',d);assert any(i['action']=='login' for i in d['items']);print('  audit login recorded:', d['total'], 'items')"

step "3. Trace 直写 PG + 查询/Tree"
TID="tr_$(python3 -c 'import uuid;print(uuid.uuid4().hex[:16])')"
docker_extra=""
if command -v docker >/dev/null 2>&1; then docker_extra=1; fi
python3 - "$TID" <<'PY'
import os, sys, subprocess, datetime
tid=sys.argv[1]
sql = ("INSERT INTO traces.spans(trace_id,span_id,parent_id,layer,service,kind,name,status,ts) VALUES "
       f"('{tid}','sp_{tid[3:]}',NULL,'L1','l1-gateway','llm','platform_smoke','ok',NOW()),"
       f"('{tid}','sp_child_{tid[3:]}','sp_{tid[3:]}','L2','l2-agent','agent_run','platform_smoke_child','ok',NOW());")
subprocess.run(['docker','exec','-i','aicoding-postgres','psql','-U',os.environ.get('PG_USER','aicoding'),'-d',os.environ.get('PG_DB','aicoding')],
               input=sql.encode(), check=True, stdout=subprocess.DEVNULL)
print('  spans inserted')
PY
curl -fsS -m 10 "$GW/api/traces/$TID/tree" -H "Authorization: Bearer $JWT" \
  | python3 -c "import json,sys;d=json.load(sys.stdin);d=d.get('data',d);assert d['span_count']>=2;print('  trace tree:', d['span_count'], 'spans,', d['root_count'], 'roots')"

step "4. Storage 上传/下载/预签名/元数据（文件在 SeaweedFS，PG 仅元数据）"
echo "platform smoke $(date -u)" > "$TMP/smoke.txt"
UP="$(curl -fsS -m 10 -X POST "$GW/api/storage/objects?tenant=default" -F "file=@$TMP/smoke.txt" -H "Authorization: Bearer $JWT")"
KEY="$(echo "$UP" | python3 -c 'import json,sys;d=json.load(sys.stdin);print(d.get("data",d)["key"])')"
echo "  uploaded key=$KEY"
curl -fsS -m 10 "$GW/api/storage/objects/$KEY" -H "Authorization: Bearer $JWT" | grep -q "platform smoke"
echo "  download ok"
PRE_URL="$(curl -fsS -m 10 "$GW/api/storage/presign?key=$KEY" -H "Authorization: Bearer $JWT" \
  | python3 -c "import json,sys;d=json.load(sys.stdin);d=d.get('data',d);assert 'X-Amz-Signature' in d['url'];print(d['url'])")"
echo "  presign ok"
curl -fsS -m 10 "$PRE_URL" | grep -q "platform smoke" && echo "  presigned download ok"
curl -fsS -m 10 "$GW/api/storage/objects?tenant=default" -H "Authorization: Bearer $JWT" \
  | python3 -c "import json,sys;d=json.load(sys.stdin);d=d.get('data',d);assert any(i['object_key']=='$KEY' for i in d['items']);print('  metadata ok')"

echo
echo "✅ 平台侧冒烟通过"
