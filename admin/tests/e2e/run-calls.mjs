#!/usr/bin/env node
/** 前端接口全量调用审计：按前端能力清单（docs/frontend/frontend-api-inventory.json）
 *  + 宿主平台 composable 实际路径，经网关逐条真实调用并记录状态。
 *
 * 用法：node tests/e2e/run-calls.mjs
 * 输出：reports/frontend-call-matrix.json / .md
 */
import fs from "node:fs";
import path from "node:path";

const ADMIN = path.resolve(import.meta.dirname, "../..");
const ROOT = path.resolve(ADMIN, "..");
const REPORTS = path.join(ROOT, "reports");
fs.mkdirSync(REPORTS, { recursive: true });

const GW = (process.env.VITE_GATEWAY_URL || "http://127.0.0.1:18088").replace(/\/+$/, "");
const ADMIN_USER = process.env.AICODING_ADMIN_USER || "admin";
const ADMIN_PASS = process.env.AICODING_ADMIN_PASS || "admin123456";
const GATEWAY_KEY = process.env.AICODING_GATEWAY_KEY || fs.readFileSync(path.join(ROOT, ".run/gateway_key"), "utf8").trim();

const results = [];
const state = { token: "", tenant: "default", ids: {} };

function unwrap(json) {
  if (json && typeof json === "object" && "data" in json && "code" in json && "message" in json) return json.data;
  return json;
}
function snippet(v) {
  try { return JSON.stringify(v).slice(0, 300); } catch { return String(v).slice(0, 300); }
}

async function call(name, method, p, opts = {}) {
  const { body, token = state.token, headers = {}, form, rawPath = false, timeoutMs = 180000, expect } = opts;
  const url = rawPath ? p : `${GW}${p}`;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  const started = Date.now();
  let status = 0, payload = null, errorText = "";
  try {
    const h = { "Accept-Encoding": "identity", ...headers };
    if (token) h.Authorization = `Bearer ${token}`;
    let fetchBody;
    if (form) fetchBody = form;
    else if (body !== undefined) { h["Content-Type"] = "application/json"; fetchBody = JSON.stringify(body); }
    const resp = await fetch(url, { method, headers: h, body: fetchBody, signal: ctrl.signal });
    status = resp.status;
    const ct = resp.headers.get("content-type") || "";
    if (ct.includes("json")) payload = await resp.json();
    else payload = await resp.text();
  } catch (err) {
    errorText = String(err?.name === "AbortError" ? "timeout" : err?.message || err);
  } finally {
    clearTimeout(timer);
  }
  const ms = Date.now() - started;
  const expected = expect ? (Array.isArray(expect) ? expect : [expect]) : [200, 201, 202, 204];
  // 包络业务码检查
  let bizOk = true, bizCode = null, bizMsg = "";
  if (payload && typeof payload === "object" && "code" in payload && "message" in payload) {
    bizCode = payload.code; bizMsg = payload.message;
    if (bizCode !== 0) bizOk = false;
  }
  const ok = expected.includes(status) && bizOk && !errorText;
  const rec = {
    name, method, path: rawPath ? p : p.split("?")[0],
    status, ok, ms, bizCode: bizCode ?? undefined, bizMsg: bizMsg || undefined,
    error: errorText || undefined,
    detail: ok ? undefined : snippet(unwrap(payload) ?? payload ?? errorText),
  };
  results.push(rec);
  console.log(`${ok ? "PASS" : "FAIL"} ${String(status).padStart(3)} ${method} ${p}  (${ms}ms)${ok ? "" : `  ${rec.error || rec.detail}`}`);
  return { ok, status, data: unwrap(payload), payload, rec };
}

function mkForm(field, filename, content, contentType = "text/plain") {
  const fd = new FormData();
  fd.append(field, new Blob([content], { type: contentType }), filename);
  return fd;
}

async function main() {
  // ---------- Auth ----------
  await call("auth.register", "POST", "/auth/api/register", {
    token: "", body: { username: `e2e_u_${Date.now()}`, password: "Test123456!", tenant_id: "default" }, expect: [200, 201, 409],
  });
  const login = await call("auth.login", "POST", "/auth/api/login", {
    token: "", body: { username: ADMIN_USER, password: ADMIN_PASS }, expect: [200],
  });
  state.token = login.data?.access_token || "";
  if (!state.token) throw new Error("登录失败，无法继续调用审计");
  await call("auth.me", "GET", "/userinfo", { expect: [200, 404] });

  // ---------- Host: platform / users / audit / traces / storage / ops ----------
  await call("platform.stats", "GET", "/api/platform/stats");
  const users = await call("users.list", "GET", "/auth/api/users");
  const uname = `e2e_user_${Date.now().toString(36)}`;
  await call("users.create", "POST", "/auth/api/users", {
    body: { username: uname, password: "Test123456!", tenant_id: "default", roles: ["viewer"], enabled: true },
  });
  await call("users.patch", "PATCH", `/auth/api/users/${encodeURIComponent(uname)}`, { body: { enabled: false, roles: ["viewer"] } });
  await call("users.delete", "DELETE", `/auth/api/users/${encodeURIComponent(uname)}`);

  await call("audit.logs", "GET", "/api/audit/logs?limit=5");
  await call("audit.export", "GET", "/api/audit/export?limit=100");

  const traces = await call("traces.list", "GET", "/api/traces?limit=5");
  const traceId = traces.data?.items?.[0]?.trace_id;
  if (traceId) {
    await call("traces.tree", "GET", `/api/traces/${encodeURIComponent(traceId)}/tree`);
    await call("traces.detail", "GET", `/api/traces/${encodeURIComponent(traceId)}`);
  } else {
    console.log("WARN: 无 trace 可用于 tree/detail 调用");
  }
  await call("traces.export", "GET", "/api/traces/export?limit=5", { expect: [200, 404] });

  const uploaded = await call("storage.upload", "POST", "/api/storage/objects?tenant=default", {
    form: mkForm("file", "call-audit.txt", `frontend call audit ${new Date().toISOString()}\n`),
    token: state.token,
  });
  const objKey = uploaded.data?.key || uploaded.data?.object_key;
  state.ids.storageKey = objKey;
  await call("storage.list", "GET", "/api/storage/objects?tenant=default");
  if (objKey) {
    await call("storage.download", "GET", `/api/storage/objects/${encodeURIComponent(objKey)}`);
    await call("storage.presign", "GET", `/api/storage/presign?key=${encodeURIComponent(objKey)}`);
    await call("storage.delete", "DELETE", `/api/storage/objects/${encodeURIComponent(objKey)}?tenant=default`);
  }

  await call("ops.status", "GET", "/api/ops/status?logs=5");
  await call("ops.logs", "GET", "/api/ops/logs/l4-app?tail=5");
  await call("ops.smoke", "POST", "/api/ops/smoke", { timeoutMs: 1800000, expect: [200, 404] });

  // ---------- L0 ----------
  await call("l0.models", "GET", "/api/l0/v1/models");
  await call("l0.metrics", "GET", "/api/l0/admin/metrics");
  await call("l0.chat", "POST", "/api/l0/v1/chat/completions", {
    body: { model: "qwen3-0.6b", messages: [{ role: "user", content: "/no_think 只回答：ok" }], max_tokens: 8 },
    timeoutMs: 180000,
  });

  // ---------- L1 ----------
  await call("l1.keys.list", "GET", "/api/l1/admin/keys");
  const issued = await call("l1.keys.issue", "POST", "/api/l1/admin/keys", {
    body: { tenant: "local", name: "e2e-audit-key", rpm_limit: 60, tpm_limit: 0, daily_token_quota: 100000, daily_cost_budget_usd: 0 },
  });
  const keyId = issued.data?.id;
  if (keyId) {
    await call("l1.keys.patch", "PATCH", `/api/l1/admin/keys/${encodeURIComponent(keyId)}`, { body: { status: "disabled" } });
    await call("l1.keys.delete", "DELETE", `/api/l1/admin/keys/${encodeURIComponent(keyId)}`);
  }
  await call("l1.backends", "GET", "/api/l1/admin/backends");
  await call("l1.presets", "GET", "/api/l1/admin/backend-presets");
  await call("l1.routing.get", "GET", "/api/l1/admin/routing");
  await call("l1.routing.patch", "PATCH", "/api/l1/admin/routing", { body: { strategy: "priority" } });
  await call("l1.usage", "GET", "/api/l1/admin/usage?limit=5");
  await call("l1.costs", "GET", "/api/l1/admin/costs");
  await call("l1.chat", "POST", "/api/l1/v1/chat/completions", {
    token: GATEWAY_KEY,
    body: { model: "qwen3-0.6b", messages: [{ role: "user", content: "/no_think 只回答：ok" }], max_tokens: 8 },
    timeoutMs: 180000,
  });

  // ---------- L2 ----------
  await call("l2.mcp.list", "GET", "/api/l2/admin/mcp/tools");
  await call("l2.runs.list", "GET", "/api/l2/v1/runs?limit=5");
  const l2run = await call("l2.runs.start", "POST", "/api/l2/v1/runs", {
    body: { task: "/no_think 只回答：ok", max_turns: 2, async_mode: false },
    timeoutMs: 240000,
  });
  const l2runId = l2run.data?.run_id;
  if (l2runId) {
    await call("l2.runs.get", "GET", `/api/l2/v1/runs/${encodeURIComponent(l2runId)}`);
    await call("l2.runs.cancel", "POST", `/api/l2/v1/runs/${encodeURIComponent(l2runId)}/cancel`, { expect: [200, 404, 409] });
  }

  // ---------- L3 ----------
  await call("l3.workflows.list", "GET", "/api/l3/v1/workflows");
  const wfYaml = `name: e2e_call_audit
version: "1"
steps:
  - id: echo_step
    type: tool
    name: 回显
    params:
      tool: echo
      args:
        msg: "{{ inputs.msg }}"
`;
  const wfApprovalYaml = `name: e2e_approval_audit
version: "1"
steps:
  - id: gate
    type: approval
    name: 审批
  - id: echo_after
    type: tool
    name: 回显
    params:
      tool: echo
      args:
        msg: ok
`;
  const wf = await call("l3.workflows.create", "POST", "/api/l3/v1/workflows", {
    body: { yaml: wfYaml, id: `wf_e2e_call_${Date.now().toString(36)}` },
  });
  const wfId = wf.data?.workflow_id || wf.data?.id;
  if (wfId) {
    await call("l3.workflows.get", "GET", `/api/l3/v1/workflows/${encodeURIComponent(wfId)}`);
    const l3run = await call("l3.workflows.start", "POST", `/api/l3/v1/workflows/${encodeURIComponent(wfId)}/runs`, {
      body: { inputs: { msg: "hi" } },
    });
    const runId = l3run.data?.run_id;
    if (runId) {
      await call("l3.runs.get", "GET", `/api/l3/v1/runs/${encodeURIComponent(runId)}`);
      await call("l3.runs.timeline", "GET", `/api/l3/v1/runs/${encodeURIComponent(runId)}/timeline`);
      await call("l3.runs.resume", "POST", `/api/l3/v1/runs/${encodeURIComponent(runId)}/resume`, { expect: [200, 404, 409] });
    }
  }
  const wfAp = await call("l3.workflows.create.approval", "POST", "/api/l3/v1/workflows", {
    body: { yaml: wfApprovalYaml, id: `wf_e2e_ap_${Date.now().toString(36)}` },
  });
  const wfApId = wfAp.data?.workflow_id || wfAp.data?.id;
  if (wfApId) {
    const apRun = await call("l3.approvalRun.start", "POST", `/api/l3/v1/workflows/${encodeURIComponent(wfApId)}/runs`, { body: { inputs: {} } });
    const apRunId = apRun.data?.run_id;
    if (apRunId) {
      await call("l3.approvals", "POST", `/api/l3/v1/runs/${encodeURIComponent(apRunId)}/approvals/gate`, {
        body: { decision: "approve", comment: "e2e", approver: "admin" },
      });
    }
    const apRun2 = await call("l3.approvalRun2.start", "POST", `/api/l3/v1/workflows/${encodeURIComponent(wfApId)}/runs`, { body: { inputs: {} } });
    if (apRun2.data?.run_id) {
      await call("l3.runs.cancel", "POST", `/api/l3/v1/runs/${encodeURIComponent(apRun2.data.run_id)}/cancel`, { expect: [200, 404, 409] });
    }
  }
  await call("l3.runs.list", "GET", "/api/l3/v1/runs?limit=5");
  const sched = await call("l3.schedules.create", "POST", "/api/l3/v1/schedules", {
    body: { workflow_id: wfId || "wf_e2e_call", cron_expr: "*/30 * * * *", inputs: {}, is_active: false },
  });
  const sid = sched.data?.schedule_id;
  if (sid) {
    await call("l3.schedules.activate", "POST", `/api/l3/v1/schedules/${encodeURIComponent(sid)}/activate`);
    await call("l3.schedules.pause", "POST", `/api/l3/v1/schedules/${encodeURIComponent(sid)}/pause`);
    await call("l3.schedules.fire", "POST", `/api/l3/v1/schedules/${encodeURIComponent(sid)}/fire`, { expect: [200, 202, 404, 409] });
  }
  await call("l3.schedules.list", "GET", "/api/l3/v1/schedules");

  // ---------- L4 ----------
  await call("l4.system.info", "GET", "/api/l4/v1/system/info");
  const spaces = await call("l4.spaces.list", "GET", "/api/l4/v1/spaces");
  const space = await call("l4.spaces.create", "POST", "/api/l4/v1/spaces", {
    body: { name: `e2e-space-${Date.now().toString(36)}`, space_type: "document", tenant_id: "default", is_public: true, config: { chunk_size: 400, chunk_overlap: 40 } },
  });
  const spaceId = space.data?.id || spaces.data?.spaces?.[0]?.id;
  state.ids.spaceId = spaceId;
  if (spaceId) {
    await call("l4.documents.upload", "POST", `/api/l4/v1/spaces/${encodeURIComponent(spaceId)}/documents`, {
      body: { uri: "docs/e2e-call-audit.md", title: "调用审计", content: "退货期限为七天。订单可在七天内申请退货。" },
    });
    await call("l4.spaces.mount", "POST", `/api/l4/v1/spaces/${encodeURIComponent(spaceId)}/mount-directory`, {
      body: { directory: "docs" }, expect: [200, 400, 404],
    });
    await call("l4.spaces.reindex", "POST", `/api/l4/v1/spaces/${encodeURIComponent(spaceId)}/reindex`, { body: {} });
    await call("l4.spaces.search", "POST", "/api/l4/v1/spaces/search", {
      body: { query: "退货期限", space_ids: [spaceId], top_k: 3 },
    });
  }
  await call("l4.rag.query", "POST", "/api/l4/v1/apps/rag/query", {
    body: { query: "/no_think 退货期限是多久？", space_ids: spaceId ? [spaceId] : [], top_k: 3 },
    timeoutMs: 300000,
  });
  const thread = await call("l4.rag.threads.create", "POST", "/api/l4/v1/apps/rag/threads", {
    body: { title: "e2e thread", selected_space_ids: spaceId ? [spaceId] : [] },
  });
  const threadId = thread.data?.id;
  await call("l4.rag.threads.list", "GET", "/api/l4/v1/apps/rag/threads");
  if (threadId) await call("l4.rag.threads.messages", "GET", `/api/l4/v1/apps/rag/threads/${encodeURIComponent(threadId)}/messages`, { expect: [200, 404] });

  const tasks = await call("l4.tasks.list", "GET", "/api/l4/v1/tasks?limit=5");
  const taskId = tasks.data?.tasks?.[0]?.id || tasks.data?.items?.[0]?.id;
  if (taskId) {
    await call("l4.tasks.get", "GET", `/api/l4/v1/tasks/${encodeURIComponent(taskId)}`);
    await call("l4.tasks.steps", "GET", `/api/l4/v1/tasks/${encodeURIComponent(taskId)}/steps`);
    await call("l4.tasks.events", "GET", `/api/l4/v1/tasks/${encodeURIComponent(taskId)}/events/history`);
    // 已终态任务取消返回 400 invalid_transition 属契约预期（前端仅对运行中任务展示取消）
    await call("l4.tasks.cancel", "POST", `/api/l4/v1/tasks/${encodeURIComponent(taskId)}/cancel`, { expect: [200, 400, 404, 409] });
  }
  const research = await call("l4.research.task", "POST", "/api/l4/v1/apps/research/tasks", {
    body: { topic: "/no_think 退货政策", max_subquestions: 1, fetch_pages: false },
    timeoutMs: 300000,
  });
  state.ids.researchTaskId = research.data?.id || research.data?.task_id;
  const coding = await call("l4.coding.task", "POST", "/api/l4/v1/apps/coding/tasks", {
    body: { instruction: "/no_think 修复 add 函数返回 a+b", space_ids: spaceId ? [spaceId] : [], files: [], require_approval: false },
    timeoutMs: 300000,
  });
  const codingId = coding.data?.id || coding.data?.task_id;
  if (codingId) {
    await call("l4.coding.patches", "GET", `/api/l4/v1/apps/coding/tasks/${encodeURIComponent(codingId)}/patches`);
    await call("l4.coding.file", "GET", `/api/l4/v1/apps/coding/tasks/${encodeURIComponent(codingId)}/files/${encodeURIComponent("main.py")}`, { expect: [200, 404] });
    await call("l4.coding.review", "POST", `/api/l4/v1/apps/coding/${encodeURIComponent(codingId)}/review`, {
      body: { action: "approve", comment: "e2e" }, expect: [200, 404, 409],
    });
  }
  await call("l4.tasks.create", "POST", "/api/l4/v1/tasks", {
    body: { app_type: "rag", title: "e2e task", input_params: { query: "/no_think hi", space_ids: spaceId ? [spaceId] : [] } },
    timeoutMs: 240000,
  });
  if (spaceId) await call("l4.spaces.delete", "DELETE", `/api/l4/v1/spaces/${encodeURIComponent(spaceId)}`, { expect: [200, 404, 409] });

  // ---------- L5 ----------
  await call("l5.reports", "GET", "/api/l5/reports");
  await call("l5.reports.latest", "GET", "/api/l5/reports/latest", { expect: [200, 404] });
  await call("l5.baseline", "GET", "/api/l5/baseline");
  await call("l5.baseline.diff", "GET", "/api/l5/baseline/diff?current=latest", { expect: [200, 404] });
  await call("l5.baseline.promote", "POST", "/api/l5/baseline/promote", { body: { report: "latest" }, expect: [200, 400, 404] });

  // ---------- Gateway protocol / OIDC ----------
  await call("gateway.models", "GET", "/v1/models", { token: GATEWAY_KEY });
  await call("oidc.discovery", "GET", "/.well-known/openid-configuration");
  await call("oidc.userinfo", "GET", "/userinfo");
  await call("auth.logout", "POST", "/auth/api/logout", { body: { refresh_token: "" }, expect: [200, 400, 401] });

  // 覆盖统计：清单端点 vs 已调用路径
  const inventory = JSON.parse(fs.readFileSync(path.join(ROOT, "docs/frontend/frontend-api-inventory.json"), "utf8"));
  const calledPaths = new Set(results.filter((r) => r.status > 0).map((r) => r.path));
  const normalize = (p) => p.replace(/\/+/g, "/").replace(/\/$/, "");
  const toRegex = (p) => new RegExp("^" + normalize(p).replace(/\{\}/g, "[^/]+") + "(/|$)");
  const inventoryRows = inventory.endpoints.map((e) => {
    const layerPrefix = ["l0", "l1", "l2", "l3", "l4", "l5"].includes(e.layer) ? `/api/${e.layer}` : "";
    const p = layerPrefix + e.path;
    const re = toRegex(p);
    const matched = results.filter((r) => re.test(normalize(r.path)));
    const hit = matched.length > 0;
    return { ...e, expectedPath: normalize(p).replace(/\{\}/g, "{param}"), covered: hit, worstStatus: matched.some((r) => !r.ok) ? "fail" : hit ? "ok" : "uncovered" };
  });

  const failed = results.filter((r) => !r.ok);
  const summary = {
    generated_at: new Date().toISOString(),
    gateway: GW,
    total_calls: results.length,
    passed: results.length - failed.length,
    failed: failed.length,
    inventory_total: inventoryRows.length,
    inventory_covered: inventoryRows.filter((r) => r.covered).length,
    inventory_uncovered: inventoryRows.filter((r) => !r.covered).map((r) => `${r.method} ${r.expectedPath}`),
    results,
    inventory: inventoryRows,
  };
  fs.writeFileSync(path.join(REPORTS, "frontend-call-matrix.json"), JSON.stringify(summary, null, 2));
  const md = [
    "# 前端接口全量调用矩阵",
    "",
    `> 生成时间：${summary.generated_at} · 网关：${GW} · 调用 ${summary.total_calls} 次（通过 ${summary.passed} / 失败 ${summary.failed}）`,
    `> 前端清单端点覆盖：${summary.inventory_covered}/${summary.inventory_total}（未覆盖：${summary.inventory_uncovered.join("、") || "无"}）`,
    "",
    "## 失败项",
    "",
    ...(failed.length ? failed.map((r) => `- **${r.name}** \`${r.method} ${r.path}\` → HTTP ${r.status || "ERR"}${r.bizCode ? ` / code=${r.bizCode} ${r.bizMsg || ""}` : ""}${r.error ? ` / ${r.error}` : ""}：${r.detail || ""}`) : ["（无）"]),
    "",
    "## 全部调用",
    "",
    "| 名称 | 方法 | 路径 | 状态 | 耗时(ms) | 结果 |",
    "|---|---|---|---:|---:|---|",
    ...results.map((r) => `| ${r.name} | ${r.method} | \`${r.path}\` | ${r.status} | ${r.ms} | ${r.ok ? "✅" : "❌"} |`),
    "",
  ].join("\n");
  fs.writeFileSync(path.join(REPORTS, "frontend-call-matrix.md"), md);
  console.log(`\nCalls ${results.length}, passed ${summary.passed}, failed ${summary.failed}; inventory covered ${summary.inventory_covered}/${summary.inventory_total}`);
  if (failed.length) process.exitCode = 1;
}

main().catch((err) => { console.error(err); process.exit(1); });
