#!/usr/bin/env bash
# 基础设施功能级验收（不是端口检查）：
#   PG 迁移/schema/Nacos 库/trace 写入可查；Redis 密码/策略/TTL；Nacos 配置 v3 可读 + 实例健康；
#   RabbitMQ 发布-消费 roundtrip + 队列消费者；SeaweedFS 匿名拒绝 + storage-service 上传/下载/预签名/删除；
#   Loki 有日志 label + 可查；Prometheus 全 target up + 指标可达；Grafana 有 dashboard。
#
# 用法：./scripts/smoke-infra.sh [compose|local]
#   compose（默认）：全容器形态（Nacos group aicoding，平台/Python target 为 compose 服务名）
#   local：dev-local 形态（Nacos group aicoding-local，应用在宿主机进程）
set -uo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
[ -f "$ROOT/scripts/load-env.sh" ] && source "$ROOT/scripts/load-env.sh"
MODE="compose"
for arg in "$@"; do
  case "$arg" in compose|local) MODE="$arg" ;; esac
done
if [ "$MODE" = "local" ]; then NACOS_GROUP="aicoding-local"; else NACOS_GROUP="aicoding"; fi
NACOS_URL="${NACOS_URL:-http://127.0.0.1:8848}"
LOKI_URL="${LOKI_URL:-http://127.0.0.1:3100}"
PROM_URL="${PROM_URL:-http://127.0.0.1:9090}"
GRAFANA_URL="${GRAFANA_URL:-http://127.0.0.1:3000}"
GW_URL="${AICODING_PLATFORM_GATEWAY:-http://127.0.0.1:18088}"
REDIS_PASSWORD="${REDIS_PASSWORD:-aicoding-redis}"
PG_U="${POSTGRES_USER:-aicoding}"; PG_D="${POSTGRES_DB:-aicoding}"
NACOS_USER="${NACOS_USER:-nacos}"; NACOS_PASSWORD="${NACOS_PASSWORD:-nacos}"
RABBITMQ_USER="${RABBITMQ_USER:-aicoding}"; RABBITMQ_PASSWORD="${RABBITMQ_PASSWORD:-aicoding}"
GRAFANA_USER="${GRAFANA_ADMIN_USER:-admin}"; GRAFANA_PASSWORD="${GRAFANA_ADMIN_PASSWORD:-aicoding}"
PASS=0; FAIL=0
ok()   { PASS=$((PASS+1)); echo "  ✅ $1"; }
fail() { FAIL=$((FAIL+1)); echo "  ❌ $1" >&2; }
step() { echo; echo "== $1"; }

step "0. 容器健康（基础设施）"
for c in aicoding-postgres aicoding-redis aicoding-rabbitmq aicoding-nacos aicoding-seaweedfs aicoding-loki; do
  st="$(docker inspect -f '{{if .State.Health}}{{.State.Health.Status}}{{else}}running{{end}}' "$c" 2>/dev/null || echo missing)"
  [ "$st" = "healthy" ] && ok "$c healthy" || fail "$c 状态=$st"
done

step "1. PostgreSQL：schema / Flyway / Nacos schema / traces 写入查询"
q() { docker exec aicoding-postgres psql -U "$PG_U" -d "$1" -tAc "$2" 2>/dev/null | tr -d ' \r\n'; }
SCHEMA_CNT="$(q "$PG_D" "SELECT count(*) FROM information_schema.schemata WHERE schema_name IN ('l1','l2','l3','l4','auth','audit','traces','storage','platform')")"
[ "$SCHEMA_CNT" = "9" ] && ok "9 个业务/平台 schema 就绪" || fail "schema 数量=$SCHEMA_CNT（期望 9）"
FLY_CNT="$(q "$PG_D" "SELECT count(*) FROM platform.flyway_schema_history WHERE success")"
[ "${FLY_CNT:-0}" -ge 6 ] && ok "Flyway 历史 $FLY_CNT 条成功" || fail "Flyway 历史=$FLY_CNT"
NACOS_TBL="$(q nacos "SELECT to_regclass('public.config_info')")"
[ -n "$NACOS_TBL" ] && ok "Nacos 库 schema 存在" || fail "Nacos 库 schema 缺失"
TID="tr_smoke_infra_$(date +%s)"
docker exec -i aicoding-postgres psql -v ON_ERROR_STOP=1 -U "$PG_U" -d "$PG_D" >/dev/null 2>&1 <<SQL
INSERT INTO traces.spans(trace_id, span_id, parent_id, layer, service, kind, name, status, ts)
VALUES ('$TID','sp_smoke_1',NULL,'L3','smoke','http','infra_smoke','ok',NOW())
ON CONFLICT (trace_id, span_id) DO NOTHING;
SQL
sleep 1
TREE="$(curl -fsS -m 5 "http://127.0.0.1:8600/api/traces/$TID/tree" \
  -H 'X-User-Id: smoke' -H 'X-Tenant-Id: default' -H 'X-Roles: admin' 2>/dev/null || true)"
echo "$TREE" | grep -q '"span_count"' && echo "$TREE" | grep -q 'infra_smoke' \
  && ok "traces.spans 写入并经 trace-service 查出（$TID）" \
  || fail "trace-service 未查询到 smoke span: ${TREE:0:120}"

step "2. Redis：密码认证 / 淘汰策略 / key TTL 规范"
NOAUTH="$(docker exec aicoding-redis redis-cli ping 2>&1 | tr -d '\r')"
echo "$NOAUTH" | grep -q "NOAUTH" && ok "无密码访问被拒绝" || fail "无密码访问未被拒绝: $NOAUTH"
PONG="$(docker exec aicoding-redis redis-cli --no-auth-warning -a "$REDIS_PASSWORD" ping 2>&1 | tr -d '\r')"
[ "$PONG" = "PONG" ] && ok "密码认证 PING=PONG" || fail "密码认证失败: $PONG"
POLICY="$(docker exec aicoding-redis redis-cli --no-auth-warning -a "$REDIS_PASSWORD" config get maxmemory-policy | tail -1 | tr -d '\r')"
[ "$POLICY" = "volatile-ttl" ] && ok "maxmemory-policy=volatile-ttl" || fail "maxmemory-policy=$POLICY"
docker exec aicoding-redis redis-cli --no-auth-warning -a "$REDIS_PASSWORD" set aicoding:smoke:probe ok EX 30 >/dev/null 2>&1
TTL="$(docker exec aicoding-redis redis-cli --no-auth-warning -a "$REDIS_PASSWORD" ttl aicoding:smoke:probe | tr -d '\r')"
[ "${TTL:-0}" -gt 0 ] 2>/dev/null && ok "SET EX TTL=$TTL" || fail "TTL 校验失败: $TTL"
docker exec aicoding-redis redis-cli --no-auth-warning -a "$REDIS_PASSWORD" del aicoding:smoke:probe >/dev/null 2>&1
BAD_TTL=0
for k in $(docker exec aicoding-redis redis-cli --no-auth-warning -a "$REDIS_PASSWORD" --scan --pattern 'aicoding:*' 2>/dev/null | tr -d '\r'); do
  t="$(docker exec aicoding-redis redis-cli --no-auth-warning -a "$REDIS_PASSWORD" ttl "$k" 2>/dev/null | tr -d '\r')"
  [ "$t" = "-1" ] && BAD_TTL=$((BAD_TTL+1))
done
[ "$BAD_TTL" = "0" ] && ok "所有 aicoding:* key 均带 TTL" || fail "$BAD_TTL 个 aicoding:* key 无 TTL"
# 网关限流：必须走 Spring Cloud Gateway RedisRateLimiter（Redis 出现 request_rate_limiter.* 键 + 真实响应头）
curl -s -o /dev/null -D /tmp/_gw_rl -m 5 "$GW_URL/auth/api/login" -X POST -H 'Content-Type: application/json' \
  -d '{"username":"admin","password":"wrong"}' || true
grep -qi "X-RateLimit-Remaining" /tmp/_gw_rl && ok "网关返回原生 X-RateLimit-Remaining 头" || fail "网关缺少 X-RateLimit-Remaining 头"
RL_KEYS="$(docker exec aicoding-redis redis-cli --no-auth-warning -a "$REDIS_PASSWORD" --scan --pattern 'request_rate_limiter.*' 2>/dev/null | head -3 || true)"
[ -n "$RL_KEYS" ] && ok "Redis 存在官方限流桶键 request_rate_limiter.*" || fail "Redis 无 request_rate_limiter.* 键（网关原生限流未生效）"

step "3. Nacos：v3 配置读取（Python 客户端真读）+ 实例健康"
NACOS_OUT="$(cd "$ROOT/L3-workflow-orchestration" && AICODING_NACOS_SERVER="$NACOS_URL" AICODING_NACOS_GROUP="$NACOS_GROUP" \
  .venv/bin/python - "$ROOT" <<'PY' 2>&1
import sys
sys.path.insert(0, sys.argv[1])
from platform_bridge import nacos_config as n
try:
    n.clear_cache()
    print("server=", n.nacos_server())
    print("trace_backend=", n.get("aicoding.trace-backend", ""))
    print("storage_backend=", n.get("aicoding.storage-backend", ""))
    print("rabbit=", "yes" if n.get("aicoding.rabbitmq.url", "").startswith("amqp://") else "no")
    print("redis=", "yes" if n.get("aicoding.redis.url", "").startswith("redis://") else "no")
except Exception as exc:
    print("ERROR", exc)
PY
)"
echo "$NACOS_OUT" | grep -q "trace_backend= db" && echo "$NACOS_OUT" | grep -q "storage_backend= service" \
  && ok "Python nacos_config v3 读取 $NACOS_GROUP 成功（trace=db / storage=service）" \
  || fail "Nacos 配置读取失败: $(echo "$NACOS_OUT" | tr '\n' ' ' | head -c 200)"
for layer_spec in "L1-model-gateway:l1-gateway" "L2-agent-runtime:l2-agent" "L3-workflow-orchestration:l3-workflow"; do
  layer_dir="${layer_spec%%:*}"; layer_svc="${layer_spec##*:}"
  OUT="$(cd "$ROOT/$layer_dir" && AICODING_NACOS_SERVER="$NACOS_URL" AICODING_NACOS_GROUP="$NACOS_GROUP" \
    .venv/bin/python - "$ROOT" "$layer_svc" <<'PY' 2>&1
import sys
sys.path.insert(0, sys.argv[1])
from platform_bridge import nacos_config as n
try:
    n.clear_cache()
    flat = n.load(sys.argv[2])
    print("keys=", len(flat), "gateway=", bool(flat.get("aicoding.gateway-url")), "db=", bool(flat.get("aicoding.database.url")), "redis=", str(flat.get("aicoding.redis.url") or "").startswith("redis://"))
except Exception as exc:
    print("ERROR", exc)
PY
)"
  echo "$OUT" | grep -q "keys= [1-9].*db= True.*redis= True" && ok "$layer_dir Nacos YAML 解析生效（$OUT）" || fail "$layer_dir Nacos 配置为空/失败: $OUT"
done
# Python Trace 真写 PG（经 platform_bridge.trace_client -> traces.spans + span_attributes）
TRACE_PROBE_ID="tr_py_probe_$(date +%s)"
TRACE_OUT="$(cd "$ROOT/L3-workflow-orchestration" && AICODING_NACOS_SERVER="$NACOS_URL" AICODING_NACOS_GROUP="$NACOS_GROUP" \
  AICODING_TRACE_DB_URL="postgresql://${PG_U}:${POSTGRES_PASSWORD:-aicoding}@127.0.0.1:55432/${PG_D}" \
  AICODING_TRACE_BACKEND=db .venv/bin/python - "$ROOT" "$TRACE_PROBE_ID" <<'PY' 2>&1
import sys
sys.path.insert(0, sys.argv[1])
from platform_bridge import trace_client
trace_client.write_event({"trace_id": sys.argv[2], "span_id": "sp_probe", "layer": "L3", "kind": "workflow_run",
                          "name": "python_trace_probe", "status": "ok", "model": "probe-model", "attrs": {"probe": "1"}})
print("written")
PY
)"
sleep 0.5
TREE_P="$(curl -fsS -m 5 "http://127.0.0.1:8600/api/traces/$TRACE_PROBE_ID/tree" -H 'X-User-Id: smoke' -H 'X-Tenant-Id: default' -H 'X-Roles: admin' 2>/dev/null || true)"
echo "$TREE_P" | python3 -c 'import json,sys;d=json.load(sys.stdin)["data"]["tree"][0];assert d["name"]=="python_trace_probe" and d["attrs"].get("probe")=="1"' 2>/dev/null \
  && ok "Python Trace 经 platform_bridge 写入 PG 且属性可查（$TRACE_PROBE_ID）" \
  || fail "Python Trace 未落 PG: ${TRACE_OUT} ${TREE_P:0:160}"
TOKEN="$(curl -s -m 10 -X POST "$NACOS_URL/nacos/v3/auth/user/login" \
  -H 'Content-Type: application/x-www-form-urlencoded' \
  --data-urlencode "username=$NACOS_USER" --data-urlencode "password=$NACOS_PASSWORD" --data-urlencode "tenant=public" | python3 -c 'import json,sys;print(json.load(sys.stdin).get("accessToken",""))' 2>/dev/null)"
if [ -n "$TOKEN" ]; then
  CFG_CNT="$(curl -s -m 5 "$NACOS_URL/nacos/v3/admin/cs/config/list?pageNo=1&pageSize=50&namespaceId=public&groupName=$NACOS_GROUP" \
    -H "Authorization: Bearer $TOKEN" | python3 -c 'import json,sys;print(len((json.load(sys.stdin).get("data") or {}).get("pageItems") or []))' 2>/dev/null)"
  [ "${CFG_CNT:-0}" -ge 10 ] && ok "Nacos group=$NACOS_GROUP 配置数=$CFG_CNT" || fail "Nacos 配置数=${CFG_CNT:-0}"
  MISSING=""
  for svc in api-gateway auth-service trace-service storage-service audit-service l1-gateway l2-agent l3-workflow l4-app l5-eval; do
    HEALTHY="$(curl -s -m 5 "$NACOS_URL/nacos/v3/client/ns/instance/list?serviceName=$svc" -H "Authorization: Bearer $TOKEN" \
      | python3 -c 'import json,sys
d=json.load(sys.stdin)
print("1" if any(i.get("healthy") for i in (d.get("data") or [])) else "0")' 2>/dev/null)"
    [ "$HEALTHY" = "1" ] || MISSING="$MISSING $svc"
  done
  [ -z "$MISSING" ] && ok "10 个服务实例在 Nacos 均 healthy" || fail "Nacos 缺实例/不健康:$MISSING"
else
  fail "Nacos 登录失败"
fi

step "4. RabbitMQ：发布-消费 roundtrip + 队列消费者 + 事件可达"
MQ_OUT="$(cd "$ROOT/L3-workflow-orchestration" && RABBITMQ_URL="amqp://${RABBITMQ_USER}:${RABBITMQ_PASSWORD}@127.0.0.1:5672/" .venv/bin/python - <<'PY' 2>&1
import asyncio, json, os, uuid
import aio_pika

URL = os.environ.get("RABBITMQ_URL", "amqp://aicoding:aicoding@127.0.0.1:5672/")
async def main():
    conn = await aio_pika.connect_robust(URL)
    ch = await conn.channel()
    ex = await ch.declare_exchange("aicoding.events", aio_pika.ExchangeType.TOPIC, durable=True)
    qname = f"smoke.infra.{uuid.uuid4().hex[:8]}"
    q = await ch.declare_queue(qname, durable=False, auto_delete=True, exclusive=True)
    await q.bind(ex, routing_key="smoke.infra.#")
    got = asyncio.get_event_loop().create_future()
    async def cb(msg):
        async with msg.process():
            if not got.done():
                got.set_result(json.loads(msg.body.decode()))
    await q.consume(cb)
    await ex.publish(aio_pika.Message(body=json.dumps({"probe": 1}).encode()), routing_key="smoke.infra.probe")
    try:
        payload = await asyncio.wait_for(got, timeout=5)
        print("roundtrip_ok", payload)
    except Exception as exc:
        print("roundtrip_fail", exc)
    await q.delete(if_unused=False, if_empty=False)
    await conn.close()
asyncio.run(main())
PY
)"
echo "$MQ_OUT" | grep -q "roundtrip_ok {'probe': 1}" && ok "RabbitMQ 发布-消费 roundtrip 成功" || fail "RabbitMQ roundtrip 失败: $MQ_OUT"
QUEUES="$(curl -s -m 5 -u "${RABBITMQ_USER}:${RABBITMQ_PASSWORD}" http://127.0.0.1:15672/api/queues 2>/dev/null | python3 -c 'import json,sys
items=json.load(sys.stdin)
print(";".join(str(q["name"])+"|"+str(q.get("consumers",0)) for q in items))' 2>/dev/null || true)"
echo "$QUEUES" | grep -qE '(^|;)l3\.workflow\.schedule\|1(;|$)' && ok "l3.workflow.schedule consumer=1" || fail "l3.workflow.schedule 无消费者: $QUEUES"
echo "$QUEUES" | grep -qE 'l4\.task\.node\.[^|]*\|1' && ok "l4.task.node.* consumer=1" || fail "l4.task.node 队列无消费者: $QUEUES"

step "5. SeaweedFS：匿名拒绝 + storage-service 上传/下载/预签名/删除"
ANON_CODE="$(curl -s -o /dev/null -w '%{http_code}' -m 5 http://127.0.0.1:8333/aicoding/)"
case "$ANON_CODE" in
  401|403) ok "匿名 S3 ListBucket 被拒绝（HTTP $ANON_CODE）" ;;
  *) fail "匿名 S3 ListBucket 未被拒绝（HTTP $ANON_CODE）" ;;
esac
BACKEND="$(curl -s -m 5 http://127.0.0.1:8650/api/storage/healthz | python3 -c 'import json,sys;print((json.load(sys.stdin).get("data") or {}).get("backend",""))' 2>/dev/null)"
[ "$BACKEND" = "seaweedfs" ] && ok "storage-service backend=seaweedfs" || fail "storage-service backend=$BACKEND"
TMP_F="$(mktemp)"; echo "infra smoke $(date -u)" > "$TMP_F"
UP_JSON="$(curl -s -m 10 -X POST "http://127.0.0.1:8650/api/storage/objects?tenant=default" \
  -H 'X-User-Id: smoke' -H 'X-Tenant-Id: default' -H 'X-Roles: admin' -F "file=@$TMP_F;filename=smoke.txt")"
KEY="$(echo "$UP_JSON" | python3 -c 'import json,sys;print((json.load(sys.stdin).get("data") or {}).get("key",""))' 2>/dev/null)"
if [ -n "$KEY" ]; then
  ok "上传成功 key=$KEY"
  DL="$(curl -s -m 5 "http://127.0.0.1:8650/api/storage/objects/$KEY" -H 'X-Tenant-Id: default' -H 'X-Roles: admin')"
  echo "$DL" | grep -q "infra smoke" && ok "下载内容一致" || fail "下载内容不一致"
  PRE="$(curl -s -m 5 "http://127.0.0.1:8650/api/storage/presign?key=$KEY" -H 'X-Tenant-Id: default' -H 'X-Roles: admin' \
    | python3 -c 'import json,sys;print((json.load(sys.stdin).get("data") or {}).get("url",""))' 2>/dev/null)"
  echo "$PRE" | grep -q "X-Amz-Signature" && ok "S3 预签名 URL 签发成功" || fail "预签名失败: $PRE"
  if [ -n "$PRE" ]; then
    PRE_BODY="$(curl -s -m 5 "$PRE" 2>/dev/null || true)"
    echo "$PRE_BODY" | grep -q "infra smoke" && ok "S3 预签名 URL 可从宿主机实际下载（对外端点可达）" || fail "预签名 URL 宿主机不可达: ${PRE:0:120}"
  fi
  curl -s -m 5 -X DELETE "http://127.0.0.1:8650/api/storage/objects/$KEY" -H 'X-Tenant-Id: default' -H 'X-Roles: admin' >/dev/null
  DEL_CODE="$(curl -s -o /dev/null -w '%{http_code}' -m 5 "http://127.0.0.1:8650/api/storage/objects/$KEY" -H 'X-Tenant-Id: default')"
  [ "$DEL_CODE" = "404" ] && ok "删除后对象不可达（404）" || fail "删除后仍可访问 code=$DEL_CODE"
else
  fail "上传失败: ${UP_JSON:0:200}"
fi
rm -f "$TMP_F"

step "6. Loki + Promtail：日志可查 + label 完备"
LBL_OK=0
for _ in $(seq 1 20); do
  LABELS="$(curl -s -m 5 "$LOKI_URL/loki/api/v1/labels" 2>/dev/null)"
  echo "$LABELS" | grep -q '"service"' && echo "$LABELS" | grep -q '"job"' && LBL_OK=1 && break
  sleep 1
done
[ "$LBL_OK" = "1" ] && ok "Loki labels 含 service/job" || fail "Loki labels 为空或缺少 service: $LABELS"
Q="$(curl -s -m 5 --get "$LOKI_URL/loki/api/v1/query_range" \
  --data-urlencode 'query={job="aicoding"}' --data-urlencode 'limit=5' --data-urlencode "start=$(($(date +%s)-3600))000000000" 2>/dev/null)"
echo "$Q" | grep -q '"values"' && ok "Loki 能查到 {job=\"aicoding\"} 日志" || fail "Loki 查询不到日志"
if curl -fsS -m 2 http://127.0.0.1:8090/healthz >/dev/null 2>&1; then
  OPS_LOGS="$(curl -s -m 5 "http://127.0.0.1:8090/ops/logs/l3?lines=5" || true)"
  echo "$OPS_LOGS" | grep -q '"source": "loki"' && ok "ops 日志端点走 Loki API" || fail "ops /ops/logs/l3 未走 Loki: ${OPS_LOGS:0:120}"
else
  echo "  （ops 代理未运行，跳过 ops-log→Loki 断言）"
fi

step "7. Prometheus + Grafana：全 target up + 指标 + dashboard"
TARGETS="$(curl -s -m 5 "$PROM_URL/api/v1/targets" 2>/dev/null)"
python3 - "$TARGETS" <<'PY'
import json, sys
try:
    d = json.loads(sys.argv[1])["data"]["activeTargets"]
except Exception as exc:
    print("TARGETS_PARSE_FAIL", exc); sys.exit(0)
down = [f"{t['labels'].get('job')}@{t['scrapeUrl']}:{t.get('lastError','')[:60]}" for t in d if t["health"] != "up"]
print(f"TARGETS up={sum(1 for t in d if t['health']=='up')} total={len(d)}")
if down:
    print("DOWN:", " | ".join(down))
PY
T_SUMMARY="$(echo "$TARGETS" | python3 -c 'import json,sys
d=json.load(sys.stdin)["data"]["activeTargets"]
print(sum(1 for t in d if t["health"]=="up"), len(d))' 2>/dev/null)"
UP_CNT="${T_SUMMARY% *}"; TOTAL="${T_SUMMARY#* }"
MIN_TARGETS=13
[ "$MODE" = "local" ] && MIN_TARGETS=14
if [ "${UP_CNT:-0}" = "${TOTAL:-1}" ] && [ "${UP_CNT:-0}" -ge "$MIN_TARGETS" ]; then
  ok "Prometheus 全部 $UP_CNT/$TOTAL target up"
else
  fail "Prometheus target 异常: up=${UP_CNT:-?} total=${TOTAL:-?}（详情见上）"
  curl -s -m 5 "$PROM_URL/api/v1/targets" | python3 -c 'import json,sys
for t in json.load(sys.stdin)["data"]["activeTargets"]:
    if t["health"]!="up": print("   down:", t["labels"].get("job"), t["scrapeUrl"], t.get("lastError"))' 2>/dev/null || true
fi
PROM_BODY="$(curl -s -m 5 http://127.0.0.1:8180/actuator/prometheus)"
echo "$PROM_BODY" | grep -q "http_server_requests_seconds_count" && ok "auth-service /actuator/prometheus 含 HTTP 指标" || fail "actuator 指标缺失"
MET_BODY="$(curl -s -m 5 http://127.0.0.1:8300/metrics)"
echo "$MET_BODY" | grep -q "aicoding_http_requests_total" && ok "l3 /metrics 含 aicoding_http_requests_total" || fail "L3 /metrics 指标缺失"
RULES="$(curl -s -m 5 "$PROM_URL/api/v1/rules" 2>/dev/null)"
echo "$RULES" | python3 -c 'import json,sys;d=json.load(sys.stdin);assert d["status"]=="success" and len(d["data"]["groups"])>=1' 2>/dev/null \
  && ok "Prometheus alert rules 已加载" || fail "Prometheus alert rules 未加载"
curl -fsS -m 5 http://127.0.0.1:9093/-/ready >/dev/null 2>&1 \
  && ok "Alertmanager 已就绪" || fail "Alertmanager 未就绪"
DASH="$(curl -s -m 5 -u "${GRAFANA_USER}:${GRAFANA_PASSWORD}" "$GRAFANA_URL/api/search" 2>/dev/null)"
echo "$DASH" | python3 -c 'import json,sys;d=json.load(sys.stdin);assert len(d)>=2' 2>/dev/null \
  && ok "Grafana provisioning dashboards >= 2" || fail "Grafana dashboard 缺失: ${DASH:0:120}"

echo
echo "===== smoke-infra [$MODE]: PASS=$PASS FAIL=$FAIL ====="
[ "$FAIL" = "0" ]
