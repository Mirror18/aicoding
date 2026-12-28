#!/usr/bin/env bash
# 经网关 + OIDC 登录的全栈冒烟：L1–L5 容器服务 + Trace 直写 PG + Storage + Audit
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
GW="${AICODING_PLATFORM_GATEWAY:-http://127.0.0.1:18088}"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

step() { echo; echo "--- $1"; }

step "0. 登录"
LOGIN="$(curl -fsS -m 10 -X POST "$GW/auth/api/login" -H 'Content-Type: application/json' \
  -d '{"username":"admin","password":"aicoding"}')"
JWT="$(echo "$LOGIN" | python3 -c 'import json,sys;print(json.load(sys.stdin)["access_token"])')"
echo "  jwt len=${#JWT}"

step "1. 经网关检查 L1–L5 容器服务"
for p in /api/l1/healthz /api/l2/healthz /api/l3/healthz /api/l4/healthz /api/l5/healthz; do
  printf "  %s: " "$p"; curl -fsS -m 10 "$GW$p" -H "Authorization: Bearer $JWT"; echo
done

step "2. 经网关调用 L1 数据面模型列表"
L1_KEY="$(cd "$ROOT/L1-model-gateway" && .venv/bin/python -m gateway keys create --tenant default --name full-smoke | python3 -c 'import json,sys;print(json.load(sys.stdin)["key"])')"
curl -fsS -m 10 "$GW/v1/models" -H "Authorization: Bearer $L1_KEY" \
  | python3 -c "import json,sys;d=json.load(sys.stdin);print('  models:',len(d.get('data',[])))"

step "3. 经网关调用 L4 运行时信息"
curl -fsS -m 10 "$GW/api/l4/v1/system/info" -H "Authorization: Bearer $JWT" \
  | python3 -c "import json,sys;d=json.load(sys.stdin);print('  llm_mode=',d.get('llm_mode'),'model=',d.get('model'))"

step "4. 生成一条 Trace 并验证 trace-service Tree"
TID="tr_$(python3 -c 'import uuid;print(uuid.uuid4().hex[:16])')"
python3 - "$TID" <<'PY'
import sys, subprocess
tid=sys.argv[1]
sql=(f"INSERT INTO traces.spans(trace_id,span_id,parent_id,layer,kind,name,status,ts,attrs) VALUES "
     f"('{tid}','sp_{tid[3:]}',NULL,'L1','llm','full_smoke','ok',NOW(),'{{}}'::jsonb),"
     f"('{tid}','sp_child_{tid[3:]}','sp_{tid[3:]}','L4','app_task','full_smoke_task','ok',NOW(),'{{}}'::jsonb);")
subprocess.run(['docker','exec','-i','aicoding-postgres','psql','-U','aicoding','-d','aicoding'],
               input=sql.encode(),check=True,stdout=subprocess.DEVNULL)
PY
curl -fsS -m 10 "$GW/api/traces/$TID/tree" -H "Authorization: Bearer $JWT" \
  | python3 -c "import json,sys;d=json.load(sys.stdin);assert d['span_count']==2;print('  tree:',d['span_count'],'spans')"

step "5. 审计验证"
curl -fsS -m 10 "$GW/api/audit/logs?limit=20" -H "Authorization: Bearer $JWT" \
  | python3 -c "import json,sys;d=json.load(sys.stdin);print('  audit items:',d['total'])"

echo
echo "✅ 经网关全栈冒烟通过"
