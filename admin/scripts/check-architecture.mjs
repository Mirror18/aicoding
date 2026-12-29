/** 架构边界自动化守护脚本（MCA-Vue3 四层依赖铁律 + 简洁架构端口约束）。
 *
 * 规则来源：docs/adr/0002-前端架构分层与工程解耦选型.md 与 docs/frontend/api-contract-design.md
 *   1. domain/ 为纯 TS 领域层：禁止 import vue / pinia / vue-router / shared/api / 其他模块。
 *   2. views/ 表现层：禁止直接调用 apiRequest / streamSSE / streamText / fetch / authFetch，
 *      禁止 import @/shared/api/*（应仅消费 composables）。
 *   3. composables/ 用例层：禁止直接 import @/shared/api/client 或 @/shared/stores/env（绕过端口与适配器）。
 *   4. 表现层与用例层：禁止硬编码 /l0~/l5 或 /workspace 裸路径（必须走 RouteNames）。
 *   5. 所有模块禁止 import @/host/*（保持微模块独立可运行）。
 *   6. host/views 也须遵守表现层禁令（此前仅检查 modules，属守护盲区）。
 *
 * 实现方式：使用 TypeScript 编译器 AST 解析 import/export 声明与调用表达式，
 * 而非脆弱的字符串匹配；同时解析 .vue 文件 <script> 块。
 *
 * 用法：node scripts/check-architecture.mjs [--json <reportPath>]
 */
import fs from "node:fs";
import path from "node:path";
import ts from "typescript";

const ROOT = path.resolve("src");
const violations = [];
const qualityWarnings = [];

function walk(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    return entry.isDirectory() ? walk(full) : [full];
  });
}

function scriptContent(src, file) {
  if (!file.endsWith(".vue")) return src;
  const blocks = [...src.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)];
  return blocks.map((b) => b[1]).join("\n");
}

function inspectAst(file, relPath, text) {
  const script = scriptContent(text, file);
  const sf = ts.createSourceFile(file, script, ts.ScriptTarget.Latest, true, file.endsWith(".vue") ? ts.ScriptKind.TS : undefined);
  const imports = [];
  const calls = [];

  function visit(node) {
    if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier)) {
      imports.push(node.moduleSpecifier.text);
    }
    if (ts.isCallExpression(node)) {
      let name = "";
      if (ts.isIdentifier(node.expression)) name = node.expression.text;
      else if (ts.isPropertyAccessExpression(node.expression)) name = node.expression.name.text;
      if (name) calls.push({ name, line: sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1 });
    }
    ts.forEachChild(node, visit);
  }
  visit(sf);
  return { imports, calls, lines: text.split("\n").length };
}

const FORBIDDEN_NETWORK = new Set(["apiRequest", "streamSSE", "streamText", "fetch", "authFetch"]);

for (const file of walk(ROOT)) {
  if (!/\.(ts|vue)$/.test(file)) continue;
  const relPath = path.relative(ROOT, file).replace(/\\/g, "/");
  const text = fs.readFileSync(file, "utf8");
  const { imports, calls, lines } = inspectAst(file, relPath, text);

  const isDomain = relPath.includes("/domain/");
  const isView = relPath.includes("/views/") || relPath.endsWith("Console.vue");
  const isComposable = relPath.includes("/composables/");
  const isModule = relPath.startsWith("modules/");
  const add = (msg) => violations.push(`${relPath}: ${msg}`);

  if (isDomain) {
    for (const spec of imports) {
      if (/^(vue|pinia|vue-router)(\/|$)/.test(spec) || spec.startsWith("@/shared/api") || spec.startsWith("@/modules/")) {
        add(`domain 层禁止依赖 ${spec}`);
      }
    }
  }

  if (isView) {
    for (const c of calls) {
      if (FORBIDDEN_NETWORK.has(c.name)) add(`view 层禁止直接网络调用 ${c.name}() (line ${c.line})`);
    }
    for (const spec of imports) {
      if (spec.startsWith("@/shared/api")) add(`view 层禁止 import ${spec}（须经 composables）`);
    }
  }

  if (isComposable) {
    for (const spec of imports) {
      if (spec === "@/shared/api/client" || spec.endsWith("/api/client")) {
        add(`composable 层禁止直接依赖 ${spec}（须经 api/ 端口，仅允许 errorMessage）`);
      }
      if (spec === "@/shared/stores/env" || spec.endsWith("/stores/env")) {
        add(`composable 层禁止直接依赖 ${spec}（端点/凭据由 moduleClient / platform.api 装配）`);
      }
      if (spec.startsWith("@/shared/api/") && !spec.endsWith("/client")) add(`composable 层禁止绕过 api/ 端口 import ${spec}`);
    }
  }

  if (isModule && imports.some((s) => s.startsWith("@/host/"))) add("模块禁止依赖 host 层");

  const hardRoutes = text.match(/router\.push\(\s*["'`]\/(workspace|l[0-5])\b/g);
  if (hardRoutes) add(`存在硬编码路由 ${hardRoutes.join(", ")}`);

  // 质量门禁（警告而非阻断）：ADR 建议 view < 80 行
  if (isView && lines > 80) qualityWarnings.push(`${relPath}: ${lines} 行（ADR 建议 view < 80 行）`);
}

let checkedAt = new Date().toISOString();
const outIdx = process.argv.indexOf("--json");
if (outIdx >= 0 && process.argv[outIdx + 1]) {
  const outPath = process.argv[outIdx + 1];
  try {
    const prev = JSON.parse(fs.readFileSync(outPath, "utf8"));
    if (
      JSON.stringify(prev.violations) === JSON.stringify(violations)
      && JSON.stringify(prev.qualityWarnings) === JSON.stringify(qualityWarnings)
      && typeof prev.checkedAt === "string"
    ) {
      checkedAt = prev.checkedAt;
    }
  } catch { /* 首次写入 */ }
  const report = { violations, qualityWarnings, checkedAt };
  fs.writeFileSync(outPath, JSON.stringify(report, null, 2));
}

if (violations.length) {
  console.error(`❌ 架构边界校验失败（MCA-Vue3 AST）：${violations.length} 处违规`);
  for (const v of violations) console.error("  -", v);
  process.exit(1);
}
console.log(`✅ 架构边界校验通过（MCA-Vue3 AST，${qualityWarnings.length} 条体积警告）`);
