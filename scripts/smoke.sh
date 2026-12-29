#!/usr/bin/env bash
# 全链路联调冒烟（docs/integration.md §4 的 7 项验收）：
#   L0 → L1 → L2 → L3（agent + approval）→ L4（自带冒烟）→ L5（评测 L2 / L3）→ Trace 同 trace_id 串联。
#
# 前置：./scripts/up.sh 或 ./scripts/dev-up.sh 已拉起 L0–L5；本脚本自动读取 .run/env.sh（若存在）。
# 用法：./scripts/smoke.sh
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
if [ -f "$ROOT/.run/env.sh" ]; then
  # shellcheck disable=SC1091
  source "$ROOT/.run/env.sh"
fi

export AICODING_TRACE_DIR="${AICODING_TRACE_DIR:-$ROOT/traces}"
: "${AICODING_GATEWAY_KEY:?请先运行 ./scripts/up.sh（或 export AICODING_GATEWAY_KEY）}"
# CPU 推理环境下单次 LLM 链路可能远超默认超时；统一放宽并允许环境变量覆盖。
SMOKE_LLM_TIMEOUT="${SMOKE_LLM_TIMEOUT:-1800}"
SMOKE_WORKFLOW_TIMEOUT="${SMOKE_WORKFLOW_TIMEOUT:-1800}"
SMOKE_EVAL_TIMEOUT="${SMOKE_EVAL_TIMEOUT:-1800}"
# L1 本地后端超时需 ≥ 本值，否则 CPU 推理下会先于 curl 超时失败
L1_LOCAL_BACKEND_TIMEOUT="${L1_LOCAL_BACKEND_TIMEOUT:-1800}"
L0_URL="${L0_URL:-http://127.0.0.1:8000}"
L1_URL="${L1_URL:-http://127.0.0.1:8100}"
L2_URL="${L2_URL:-http://127.0.0.1:8200}"
L3_URL="${L3_URL:-http://127.0.0.1:8300}"
L4_URL="${L4_URL:-http://127.0.0.1:8400}"
TMP_DIR="$(mktemp -d)"
trap 'rm -rf "$TMP_DIR"' EXIT

TID_L1="tr_$(python3 -c 'import uuid; print(uuid.uuid4().hex[:16])')"
TID_L2="tr_$(python3 -c 'import uuid; print(uuid.uuid4().hex[:16])')"
TID_L3="tr_$(python3 -c 'import uuid; print(uuid.uuid4().hex[:16])')"

step() { echo; echo "--- $1"; }
py() { python3 "$@"; }

step "0. 健康检查（L0–L5）"
for pair in "L0:$L0_URL" "L1:$L1_URL" "L2:$L2_URL" "L3:$L3_URL" "L4:$L4_URL"; do
  name="${pair%%:*}"; url="${pair#*:}"
  body="$(curl -fsS -m 3 "$url/healthz")"
  echo "  $name $body"
  echo "$body" | grep -q '"status":"ok"'
done

# 同步 L1 l0-local 后端超时，避免 CPU 推理下 L1 先于 curl 超时
if [ -f "$ROOT/.run/l0_backend.json" ]; then
  "$ROOT/L3-workflow-orchestration/.venv/bin/python" - "$ROOT/.run/l0_backend.json" "$L1_LOCAL_BACKEND_TIMEOUT" <<'PY'
import json, sys
path, timeout = sys.argv[1], float(sys.argv[2])
try:
    data = json.load(open(path, encoding="utf-8"))
except Exception:
    sys.exit(0)
if isinstance(data, list):
    for item in data:
        if isinstance(item, dict) and item.get("name") == "l0-local":
            item["timeout_s"] = timeout
    json.dump(data, open(path, "w", encoding="utf-8"), ensure_ascii=False)
PY
  if [ -n "${AICODING_L1_ADMIN_TOKEN:-}" ]; then
    curl -fsS -m 10 -X PUT "$L1_URL/admin/backends" \
      -H "Authorization: Bearer $AICODING_L1_ADMIN_TOKEN" -H 'Content-Type: application/json' \
      --data-binary @"$ROOT/.run/l0_backend.json" >/dev/null || true
  fi
fi

step "1. L0 直连 chat/completions"
curl -fsS -m "$SMOKE_LLM_TIMEOUT" "$L0_URL/v1/chat/completions" \
  -H 'Content-Type: application/json' -H "X-Trace-Id: $TID_L1" \
  -d '{"model":"qwen3-0.6b","messages":[{"role":"user","content":"/no_think 用一个词回答：你好"}],"max_tokens":64}' \
  | py -c "import json,sys; d=json.load(sys.stdin); c=d['choices'][0]; print('  model=', d.get('model'), 'finish=', c.get('finish_reason'), 'usage=', d.get('usage')); assert c.get('message') is not None"

step "2. L1 网关鉴权调用 + 用量/成本查询（trace=$TID_L1）"
RESP_HEADERS="$TMP_DIR/l1_headers"
curl -fsS -m "$SMOKE_LLM_TIMEOUT" -D "$RESP_HEADERS" "$L1_URL/v1/chat/completions" \
  -H "Authorization: Bearer $AICODING_GATEWAY_KEY" -H 'Content-Type: application/json' \
  -H "X-Trace-Id: $TID_L1" \
  -d '{"model":"qwen3-0.6b","messages":[{"role":"user","content":"/no_think 只回答数字：2+2"}],"max_tokens":64}' \
  | py -c "import json,sys; d=json.load(sys.stdin); c=d['choices'][0]; print('  model=', d.get('model'), 'finish=', c.get('finish_reason'), 'usage=', d.get('usage')); assert c.get('message') is not None"
grep -qi "^x-trace-id: $TID_L1" "$RESP_HEADERS"
ADMIN_HEADERS=()
if [ -n "${AICODING_ADMIN_TOKEN:-}" ]; then
  ADMIN_HEADERS=(-H "Authorization: Bearer $AICODING_ADMIN_TOKEN")
fi
curl -fsS -m 10 "$L1_URL/admin/usage?limit=50" "${ADMIN_HEADERS[@]}" \
  | py -c "import json,sys; d=json.load(sys.stdin); items=[i for i in d['items'] if i.get('trace_id')=='$TID_L1']; assert items, 'usage 中未找到 trace'; print('  usage recorded:', items[0]['backend'], items[0]['total_tokens'], 'tokens, cost=', items[0]['cost_usd'])"

step "3. L2 Agent run（calc.multiply，trace=$TID_L2）"
curl -fsS -m "$SMOKE_LLM_TIMEOUT" "$L2_URL/v1/runs" \
  -H 'Content-Type: application/json' -H "X-Trace-Id: $TID_L2" \
  -d '{"task":"请调用 multiply 工具计算 12*7，然后只回答结果数字。","max_turns":4}' \
  | py -c "
import json,sys
d=json.load(sys.stdin)
print('  run=', d['run_id'], 'status=', d['status'], 'trace=', d['trace_id'], 'answer=', repr((d.get('final_answer') or '').strip()))
assert d['status']=='ok', d.get('error')
assert '84' in (d.get('final_answer') or '')
assert d['trace_id']=='$TID_L2', d['trace_id']
assert any(tc.get('server')=='calc' and tc.get('tool')=='multiply' for tc in d.get('tool_calls') or []), d.get('tool_calls')
"

step "4. L3 工作流：agent 步骤 + 审批步骤（trace=$TID_L3）"
WF_YAML="$(sed "s|\${SMOKE_WORKFLOW_TIMEOUT}|$SMOKE_WORKFLOW_TIMEOUT|g" <<'YAML'
name: it_agent_approval
version: "1"
description: 联调：agent 步骤 + 人工审批
steps:
  - id: agent_calc
    type: agent
    name: 调用 Agent 计算
    timeout_seconds: ${SMOKE_WORKFLOW_TIMEOUT}
    params:
      task: "请调用 multiply 工具计算 12*7，然后只回答结果数字。"
      max_turns: 4
  - id: review_gate
    type: approval
    name: 结果审批
    params:
      title: "确认 Agent 结果"
      prompt: "结果：{{ steps.agent_calc.output.final_answer }}"
  - id: done
    type: tool
    name: 结束回显
    params:
      tool: echo
      args:
        answer: "{{ steps.agent_calc.output.final_answer }}"
        approved: "{{ steps.review_gate.output.decision }}"
YAML
)"
py -c "import json,sys; print(json.dumps({'id':'wf_smoke_agent_approval','yaml':sys.stdin.read()}))" <<<"$WF_YAML" >"$TMP_DIR/wf.json"
curl -fsS -m 15 "$L3_URL/v1/workflows" -H 'Content-Type: application/json' --data-binary @"$TMP_DIR/wf.json" >/dev/null
TRIGGER="$(curl -fsS -m "$SMOKE_WORKFLOW_TIMEOUT" "$L3_URL/v1/workflows/wf_smoke_agent_approval/runs" \
  -H 'Content-Type: application/json' -H "X-Trace-Id: $TID_L3" \
  -d "{\"inputs\":{},\"trace_id\":\"$TID_L3\"}")"
RUN_ID="$(echo "$TRIGGER" | py -c "import json,sys; print(json.load(sys.stdin)['run_id'])")"
STATUS="$(echo "$TRIGGER" | py -c "import json,sys; print(json.load(sys.stdin)['status'])")"
echo "  run=$RUN_ID initial_status=$STATUS"
if [ "$STATUS" = "SUSPENDED" ]; then
  curl -fsS -m 30 -X POST "$L3_URL/v1/runs/$RUN_ID/approvals/review_gate" \
    -H 'Content-Type: application/json' -d '{"decision":"approve","comment":"smoke"}' >/dev/null
fi
for _ in $(seq 1 90); do
  DETAIL="$(curl -fsS -m 10 "$L3_URL/v1/runs/$RUN_ID")"
  STATUS="$(echo "$DETAIL" | py -c "import json,sys; print(json.load(sys.stdin)['run']['status'])")"
  [ "$STATUS" = "COMPLETED" ] && break
  [ "$STATUS" = "FAILED" ] && break
  sleep 1
done
echo "$DETAIL" | py -c "
import json,sys
d=json.load(sys.stdin); r=d['run']
print('  status=', r['status'], 'trace=', r['trace_id'], 'steps=', [(s['step_id'], s['status']) for s in d['steps']])
assert r['status']=='COMPLETED', r.get('error')
assert r['trace_id']=='$TID_L3', r['trace_id']
done_out=[s.get('output_json') for s in d['steps'] if s['step_id']=='done']
assert done_out and '84' in json.dumps(done_out, ensure_ascii=False), done_out
"

step "5. L4 应用层冒烟（自带 9 步：RAG 带引用 + Deep Research + Coding Agent 补丁/沙箱/审批）"
BASE_URL="$L4_URL" bash "$ROOT/L4-application-knowledge/scripts/smoke.sh" >"$TMP_DIR/l4_smoke.log" 2>&1 || {
  tail -40 "$TMP_DIR/l4_smoke.log"; exit 1;
}
tail -3 "$TMP_DIR/l4_smoke.log"

step "6. L5 评测飞轮：对 L2 跑用例并生成报告"
cat >"$TMP_DIR/suite.yaml" <<YAML
name: integration-small-suite
version: "1.0"
target:
  kind: agent
  timeout_s: ${SMOKE_EVAL_TIMEOUT}.0
  retries: 0
weights: {tool: 0.35, task: 0.35, citation: 0.10, judge: 0.20}
thresholds: {min_total_score: 0.5, case_pass_score: 0.5}
cases:
  - id: single_calc_multiply
    name: 乘法计算
    category: single_tool
    task: 计算 128 乘以 37 的结果
    expected_tools:
      - name: calc.multiply
        params: {a: 128, b: 37}
    expected_answer: "128 × 37 = 4736"
    must_include: ["4736"]
  - id: single_calc_add
    name: 加法计算
    category: single_tool
    task: 把 258 和 977 相加
    expected_tools:
      - name: calc.add
        params: {a: 258, b: 977}
    expected_answer: "258 + 977 = 1235"
    must_include: ["1235"]
YAML
( cd "$ROOT/L5-eval-flywheel" && .venv/bin/eval run \
    --suite "$TMP_DIR/suite.yaml" --target "$L2_URL" --judge-model qwen3-0.6b \
    --report "$TMP_DIR/l5-report" --timeout "$SMOKE_EVAL_TIMEOUT" --concurrency 1 --quiet )
L5_TIDS=()
while IFS= read -r tid; do
  [ -n "$tid" ] && L5_TIDS+=("$tid")
done < <(py -c "import json; r=json.load(open('$TMP_DIR/l5-report/report.json')); print('\n'.join(c['trace_id'] for c in r['case_results']))")

step "7. 全链路 Trace：同一 trace_id 串成调用链"
# Trace 后端以 Nacos 为准（dev-local 下 env 不带 AICODING_TRACE_BACKEND，不能误判为 file）
if [ -z "${AICODING_TRACE_BACKEND:-}" ] && [ -n "${AICODING_NACOS_SERVER:-}" ]; then
  NACOS_PY="$ROOT/L3-workflow-orchestration/.venv/bin/python"
  [ -x "$NACOS_PY" ] || NACOS_PY="$(command -v python3)"
  AICODING_TRACE_BACKEND="$("$NACOS_PY" - "$ROOT" <<'PY2' 2>/dev/null || true
import sys
sys.path.insert(0, sys.argv[1])
try:
    from platform_bridge import nacos_config
    print(nacos_config.get("aicoding.trace-backend", "") or "")
except Exception:
    pass
PY2
)"
fi
export AICODING_TRACE_BACKEND="${AICODING_TRACE_BACKEND:-file}"
py - "$AICODING_TRACE_DIR" "$TID_L1" "$TID_L2" "$TID_L3" "${L5_TIDS[@]}" <<'PY'
import collections, json, os, pathlib, sys
trace_dir = pathlib.Path(sys.argv[1])
tids = [a for a in sys.argv[2:] if a]
rows = []
if os.environ.get("AICODING_TRACE_BACKEND", "file").lower() == "db":
    import subprocess
    sql = "SELECT trace_id, layer FROM traces.spans ORDER BY ts ASC;"
    out = subprocess.check_output(['docker','exec','-i','aicoding-postgres','psql','-U','aicoding','-d','aicoding','-A','-F','|','-t','-c',sql], text=True)
    for line in out.splitlines():
        parts = line.split('|')
        if len(parts) == 2: rows.append({'trace_id': parts[0], 'layer': parts[1]})
else:
    path = trace_dir / "trace.jsonl"
    for line in path.read_text(encoding="utf-8").splitlines():
        try:
            rows.append(json.loads(line))
        except json.JSONDecodeError:
            continue
by = collections.defaultdict(set)
for row in rows:
    by[row.get("trace_id")].add(row.get("layer"))
expected = {
    tids[0]: {"L1", "L0"},        # L1 → L0
    tids[1]: {"L2", "L1", "L0"},  # L2 → L1 → L0
    tids[2]: {"L3", "L2", "L1", "L0"},  # L3 → L2 → L1 → L0
}
for tid in tids[3:]:              # L5 → L2 → L1 → L0
    expected[tid] = {"L5", "L2", "L1", "L0"}
for tid, layers in expected.items():
    got = by.get(tid, set())
    print(f"  {tid}: {'/'.join(sorted(layers))} -> {'/'.join(sorted(got))}")
    missing = layers - got
    assert not missing, f"{tid} 缺少层事件: {missing}"
PY

echo
echo "✅ 全链路联调冒烟通过"
