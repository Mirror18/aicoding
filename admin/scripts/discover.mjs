#!/usr/bin/env node
/** 从 Vue3/TS 源码静态提取前端能力清单与 API 端点清单。
 *
 * 输出：
 *  - docs/frontend/capability-checklist.md         页面 × 能力 × 接口 × 权限 × 分层矩阵
 *  - docs/frontend/frontend-api-inventory.json     机器可读的前端端点清单（供契约测试使用）
 *  - docs/frontend/openapi-snapshot.json           各层后端 OpenAPI 快照（真相源）
 *
 * 用法：node scripts/discover.mjs [--snapshot]   （--snapshot 同时抓取在线 OpenAPI）
 */
import fs from "node:fs";
import path from "node:path";

const ADMIN = path.resolve(import.meta.dirname, "..");
const ROOT = path.resolve(ADMIN, "..");
const DOCS = path.join(ROOT, "docs/frontend");
const SRC = path.join(ADMIN, "src");
fs.mkdirSync(DOCS, { recursive: true });

function walk(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const full = path.join(dir, e.name);
    return e.isDirectory() ? walk(full) : [full];
  });
}

const rel = (p) => path.relative(ADMIN, p).replace(/\\/g, "/");
const read = (p) => fs.readFileSync(p, "utf8");

// ---------- 1. 路由能力清单 ----------
const HOST_PAGES = [
  { path: "/", name: "全景微服务拓扑", file: "src/host/views/TopologyView.vue", category: "observability", roles: "all" },
  { path: "/directory", name: "服务与功能导航目录", file: "src/host/views/ServiceDirectoryView.vue", category: "observability", roles: "all" },
  { path: "/traces", name: "全链路分布式 Trace", file: "src/host/views/TracesView.vue", category: "observability", roles: "admin,operator" },
  { path: "/users", name: "用户与角色管理", file: "src/host/views/UsersView.vue", category: "observability", roles: "admin" },
  { path: "/storage", name: "对象存储浏览器", file: "src/host/views/StorageView.vue", category: "observability", roles: "admin,operator" },
  { path: "/audit", name: "审计日志", file: "src/host/views/AuditView.vue", category: "observability", roles: "admin,operator" },
  { path: "/ops", name: "全局运维与健康巡检", file: "src/host/views/OperationsView.vue", category: "observability", roles: "all" },
  { path: "/settings", name: "微服务端点与凭据配置", file: "src/host/views/SettingsView.vue", category: "observability", roles: "all" },
  { path: "/forbidden", name: "403 无权访问", file: "src/host/views/ForbiddenView.vue", category: "observability", roles: "all" },
  { path: "/login", name: "登录", file: "src/modules/auth/views/LoginView.vue", category: "auth", roles: "public" },
  { path: "/register", name: "注册", file: "src/modules/auth/views/RegisterView.vue", category: "auth", roles: "public" },
];

const MODULE_ROUTES = [
  { prefix: "/workspace", dir: "src/modules/workspace" },
  { prefix: "/l0", dir: "src/modules/l0-inference" },
  { prefix: "/l1", dir: "src/modules/l1-gateway" },
  { prefix: "/l2", dir: "src/modules/l2-agent" },
  { prefix: "/l3", dir: "src/modules/l3-workflow" },
  { prefix: "/l4", dir: "src/modules/l4-knowledge" },
  { prefix: "/l5", dir: "src/modules/l5-eval" },
];

const pages = [...HOST_PAGES];
for (const m of MODULE_ROUTES) {
  const src = read(path.join(ADMIN, m.dir, "routes.ts"));
  for (const match of src.matchAll(/path:\s*"([^"]*)",\s*(?:name:\s*[^,]+,\s*)?component:\s*\(\)\s*=>\s*import\("([^"]+)"\)/g)) {
    const [, sub, comp] = match;
    const fullPath = sub ? `${m.prefix}/${sub}` : m.prefix;
    const title = (src.match(new RegExp(`path:\\s*"${sub}",[\\s\\S]*?title:\\s*"([^"]+)"`)) || [])[1]
      || (comp.match(/views\/([^/]+)\.vue$/) || [])[1] || fullPath;
    pages.push({
      path: fullPath, name: title,
      file: path.posix.join(m.dir, comp.replace(/^\.\//, "")),
      category: fullPath.startsWith("/workspace") ? "workspace" : "console", roles: "all",
    });
  }
}

// ---------- 2. 前端端点提取（词法扫描首个字符串参数） ----------
const METHOD_RE = /\.(get|post|patch|del|put|delete)\s*(?:<[^>]*>)?\s*\(/g;
const DIRECT_RE = /apiRequest(?:<[^>]*>)?\s*\(/g;
const WORKSPACE_RE = /apiRequest(?:<[^>]*>)?\s*\(\s*getBaseUrl\(\)\s*,\s*getPath\(/g;
const WORKSPACE_CLIENT_RE = /\bclient\(\)\.request(?:<[^>]*>)?\s*\(/g;

function extractFirstStringArg(src, start) {
  let i = start;
  while (i < src.length && /\s/.test(src[i])) i++;
  const quote = src[i];
  if (!["'", '"', "`"].includes(quote)) return null;
  let j = i + 1;
  let out = "";
  while (j < src.length && src[j] !== quote) {
    if (src[j] === "\\" && j + 1 < src.length) { j += 2; continue; }
    if (quote === "`" && src.slice(j, j + 2) === "${") {
      let depth = 1;
      let k = j + 2;
      while (k < src.length && depth > 0) {
        if (src[k] === "{") depth++;
        else if (src[k] === "}") depth--;
        k++;
      }
      if (depth > 0) return null;
      const expr = src.slice(j + 2, k - 1).trim();
      if (expr.includes("?")) break; // 条件拼接查询串，保留静态前缀
      out += "{}";
      j = k;
      continue;
    }
    out += src[j];
    j++;
  }
  if (j >= src.length) return null;
  return out;
}

function inferLayer(r, rawPath = "") {
  if (r.includes("modules/workspace/api/workspace.api.ts")) return "gateway";
  // 游乐场双端点（L0/L1 原生协议）不属于 L4 网关契约，单独归类为 gateway
  if (r.includes("modules/workspace/api.ts") && /^\/v1\/(models|chat\/completions)$/.test(rawPath)) {
    return "gateway";
  }
  if (r.includes("modules/workspace/")) return "l4";
  const m = r.match(/modules\/(l[0-5])-|modules\/auth/);
  if (m) return m[1] || "auth";
  if (r.includes("host/views/")) return "host";
  if (r.includes("shared/api/")) return "shared";
  return "";
}

const inventory = [];
function addEndpoint(file, method, rawPath, style) {
  if (!rawPath || !rawPath.startsWith("/")) return;
  const norm = rawPath.split("?")[0].replace(/\{[^}]*\}/g, "{}").replace(/\{\}\/?$/g, "{}");
  const normMethod = method === "DEL" ? "DELETE" : method.toUpperCase();
  inventory.push({ file: rel(file), method: normMethod, path: norm, layer: inferLayer(rel(file), rawPath), style });
}

for (const file of walk(SRC)) {
  if (!/\.(ts|vue)$/.test(file)) continue;
  const src = read(file);
  for (const m of src.matchAll(METHOD_RE)) {
    const arg = extractFirstStringArg(src, m.index + m[0].length);
    if (arg) addEndpoint(file, m[1].toUpperCase(), arg, "moduleApi");
  }
  for (const m of src.matchAll(WORKSPACE_RE)) {
    const arg = extractFirstStringArg(src, m.index + m[0].length);
    if (arg) {
      const ctx = src.slice(m.index, Math.min(src.length, m.index + 200));
      const bounded = ctx.split(/\n\s*(?:[a-zA-Z_]+:\s*\()?apiRequest<|buildUrl\(/)[0];
      const methodMatch = bounded.match(/method:\s*["'](GET|POST|PATCH|PUT|DELETE)["']/);
      addEndpoint(file, methodMatch ? methodMatch[1] : "GET", arg, "workspaceApi");
    }
  }
  for (const m of src.matchAll(WORKSPACE_CLIENT_RE)) {
    const arg = extractFirstStringArg(src, m.index + m[0].length);
    if (arg) {
      const ctx = src.slice(m.index, Math.min(src.length, m.index + 300));
      const bounded = ctx.split(/\n\s*(?:[a-zA-Z_]+:\s*\()?client\(\)\.request|buildUrl\(/)[0];
      const methodMatch = bounded.match(/method:\s*["'](GET|POST|PATCH|PUT|DELETE)["']/);
      addEndpoint(file, methodMatch ? methodMatch[1] : "GET", arg, "workspaceApi");
    }
  }
  for (const m of src.matchAll(DIRECT_RE)) {
    if (m.index > 0 && src.slice(Math.max(0, m.index - 120), m.index).includes("getPath(")) continue;
    const start = m.index + m[0].length;
    // 跳过第一个参数（base），取第二个字符串参数
    let i = start;
    let depth = 0;
    let comma = -1;
    while (i < src.length) {
      if (src[i] === "(" || src[i] === "{" || src[i] === "[") depth++;
      else if (src[i] === ")" || src[i] === "}" || src[i] === "]") depth--;
      else if (src[i] === "," && depth === 0) { comma = i; break; }
      i++;
    }
    if (comma > 0) {
      const arg = extractFirstStringArg(src, comma + 1);
      if (arg) {
        // 从 apiRequest 调用附近回溯 method 字段
        const ctx = src.slice(m.index, Math.min(src.length, m.index + 400));
        const bounded = ctx.split(/\n\s*(?:[a-zA-Z_]+:\s*\()?apiRequest<|buildUrl\(/)[0];
        const methodMatch = bounded.match(/method:\s*["'](GET|POST|PATCH|PUT|DELETE)["']/);
        addEndpoint(file, methodMatch ? methodMatch[1] : "GET", arg, "apiRequest");
      }
    }
  }
}

const seen = new Set();
const endpoints = inventory.filter((e) => {
  const k = `${e.file}|${e.method}|${e.path}|${e.style}`;
  if (seen.has(k)) return false;
  seen.add(k);
  return true;
}).sort((a, b) => a.file.localeCompare(b.file) || a.path.localeCompare(b.path));

// ---------- 3. 页面能力矩阵 ----------
function pageAnalysis(page) {
  const file = path.join(ADMIN, page.file);
  if (!fs.existsSync(file)) return { lines: 0, calls: "missing", apis: "-", hasError: false, hasEmpty: false, hasLoading: false };
  const src = read(file);
  const lines = src.split("\n").length;
  const imports = [...src.matchAll(/^import\s+.*?from\s+["']([^"']+)["']/gm)].map((m) => m[1]);
  const composables = imports.filter((i) => /composables|\/store|use[A-Z]/.test(i));
  const direct = /apiRequest\(|fetch\(|streamText\(|authFetch\(|streamSSE\(/.test(src);
  const apis = [...new Set([...src.matchAll(/\/api\/[a-z0-9/_{}-]+|\/v1\/[a-z0-9/_{}-]+|\/admin\/[a-z0-9/_{}-]+/gi)].map((m) => m[0]))]
    .filter((p) => !p.startsWith("/api/client") && !p.startsWith("/api/auth"));
  return {
    lines,
    calls: direct ? "⚠️ 直接网络调用" : (composables.length ? composables.join(", ") : "静态/纯展示"),
    apis: apis.length ? apis.slice(0, 5).join(" ") + (apis.length > 5 ? " …" : "") : "-",
    hasError: /error|catch|err/i.test(src),
    hasEmpty: /PEmpty|空|暂无|no data/i.test(src),
    hasLoading: /loading|spinning|加载中/i.test(src),
  };
}

const rows = pages.map((p) => ({ ...p, ...pageAnalysis(p) }));
const generatedAt = new Date().toISOString();
let checklistMd = [
  "# admin 前端能力清单（自动生成）",
  "",
  `> 生成时间：${generatedAt} · 来源：\`node scripts/discover.mjs\` · 共 ${rows.length} 个页面、${endpoints.length} 处前端端点声明`,
  "",
  "权限列：`all`=所有登录用户（`VITE_AUTH_ENABLED=true` 时才强制守卫）；`public`=无需登录；其余为角色白名单。",
  "",
  "| # | 路由 | 页面 | 行数 | 能力来源（Composable/直连） | 涉及端点（静态提取） | 权限 | 错误态 | 空态 | 加载态 |",
  "|---|---|---|---:|---|---|---|---|---|---|",
  ...rows.map((r, i) => `| ${i + 1} | \`${r.path}\` | ${r.name} | ${r.lines} | ${r.calls} | ${r.apis} | ${r.roles} | ${r.hasError ? "✓" : "—"} | ${r.hasEmpty ? "✓" : "—"} | ${r.hasLoading ? "✓" : "—"} |`),
  "",
  "## 分层健康度速览",
  "",
  `- 视图层直接网络调用：${rows.filter((r) => r.calls.startsWith("⚠️")).length} 页（MCA-Vue3 要求 View 仅消费 Composable）`,
  `- 超过 ADR 建议 80 行的页面：${rows.filter((r) => r.lines > 80).length} 页`,
  `- 缺少空态处理：${rows.filter((r) => !r.hasEmpty).length} 页`,
  `- 缺少加载态：${rows.filter((r) => !r.hasLoading).length} 页`,
  "",
  "## 端点清单",
  "",
  "详见 [`frontend-api-inventory.json`](frontend-api-inventory.json)；契约比对：`npm run test:contract`。",
  "",
].join("\n");

function writeJsonStable(file, payload) {
  let previous;
  try { previous = JSON.parse(fs.readFileSync(file, "utf8")); } catch { /* 首次生成 */ }
  if (previous && typeof previous.generated_at === "string") {
    const strip = ({ generated_at: _ts, ...rest }) => JSON.stringify(rest);
    if (strip(previous) === strip(payload)) payload.generated_at = previous.generated_at;
  }
  fs.writeFileSync(file, JSON.stringify(payload, null, 2));
}

const checklistPath = path.join(DOCS, "capability-checklist.md");
if (fs.existsSync(checklistPath)) {
  const prevChecklist = read(checklistPath);
  const stripTs = (s) => s.replace(/> 生成时间：[^\s·]+/, "> 生成时间：<TS>");
  if (stripTs(prevChecklist) === stripTs(checklistMd)) checklistMd = prevChecklist;
}
fs.writeFileSync(checklistPath, checklistMd);
writeJsonStable(
  path.join(DOCS, "frontend-api-inventory.json"),
  { generated_at: generatedAt, pages: rows, endpoints },
);

// ---------- 4. OpenAPI 快照 ----------
if (process.argv.includes("--snapshot")) {
  const ports = { l1: 8100, l2: 8200, l3: 8300, l4: 8400, ops: 8090 };
  const openapi = {};
  for (const [k, port] of Object.entries(ports)) {
    for (const p of ["/openapi.json", "/openapi.yaml", "/docs"]) {
      try {
        const resp = await fetch(`http://127.0.0.1:${port}${p}`);
        if (resp.ok) {
          const txt = await resp.text();
          openapi[k] = p === "/openapi.json" ? JSON.parse(txt) : txt;
          break;
        }
      } catch { /* unreachable */ }
    }
  }
  if (Object.keys(openapi).length === 0) {
    // 无服务在线（例如 CI 环境）时不覆盖已提交的快照，保留真相源
    console.log("OpenAPI snapshot: (none reachable, keeping existing snapshot)");
  } else {
    writeJsonStable(path.join(DOCS, "openapi-snapshot.json"), { generated_at: new Date().toISOString(), services: openapi });
    console.log(`OpenAPI snapshot: ${Object.keys(openapi).join(", ")}`);
  }
}
console.log(`Discovered ${rows.length} pages and ${endpoints.length} endpoint declarations → docs/frontend/`);
