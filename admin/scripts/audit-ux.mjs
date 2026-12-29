#!/usr/bin/env node
/** 前端体验治理审计（UX Governance Audit）。
 *
 * 七维审计：架构合规 / 设计系统一致性 / 状态完备性 / 可访问性 / 性能与规模 / 内容规范 / 可测性与可观测性。
 * 输出：
 *  - reports/frontend-ux-audit.json               机器可读审计结果
 *  - docs/frontend/ux-governance-audit.md         自动重写 <!-- UX-AUDIT:BEGIN --> 区间快照
 *
 * 用法：
 *   node scripts/audit-ux.mjs          生成审计快照
 *   node scripts/audit-ux.mjs --check  门禁模式（P0/P1 不达标退出码 1）
 */
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";

const ADMIN = path.resolve(import.meta.dirname, "..");
const ROOT = path.resolve(ADMIN, "..");
const SRC = path.join(ADMIN, "src");
const DOCS = path.join(ROOT, "docs/frontend");
const REPORTS = path.join(ROOT, "reports");
const CHECK = process.argv.includes("--check");

const MAX_CHUNK_KB = 400;
const TOTAL_JS_KB = 1536;

const rel = (p) => path.relative(ADMIN, p).replace(/\\/g, "/");
const read = (p) => fs.readFileSync(p, "utf8");
const kb = (bytes) => Math.round((bytes / 1024) * 10) / 10;

function walk(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const full = path.join(dir, e.name);
    return e.isDirectory() ? walk(full) : [full];
  });
}

const sourceFiles = walk(SRC).filter((f) => /\.(vue|ts|css)$/.test(f));
const vueFiles = sourceFiles.filter((f) => f.endsWith(".vue"));
const styleCss = read(path.join(SRC, "style.css"));
const appVue = read(path.join(SRC, "host/App.vue"));

// ---------- 1. 页面清单（依赖 discover 产物） ----------
const inventoryPath = path.join(DOCS, "frontend-api-inventory.json");
if (!fs.existsSync(inventoryPath)) {
  execFileSync(process.execPath, [path.join(ADMIN, "scripts/discover.mjs")], { cwd: ADMIN });
}
const inventory = JSON.parse(read(inventoryPath));
const pages = inventory.pages || [];

// 静态页 / 表单页不要求空态与加载态
const STATIC_PAGES = new Set(["/directory", "/settings", "/forbidden", "/login", "/register"]);
const dataViews = pages.filter((p) => !STATIC_PAGES.has(p.path));

// ---------- 2. 设计系统一致性 ----------
const hardcodedHex = [];
const arbitraryFontSizes = [];
const arbitraryColorVars = [];
const layoutArbitraryPx = [];
const inlineLiteralPx = [];

for (const file of vueFiles) {
  const src = read(file);
  const r = rel(file);
  for (const m of src.matchAll(/#[0-9a-fA-F]{3,8}\b/g)) {
    hardcodedHex.push(`${r}: ${m[0]}`);
  }
  for (const m of src.matchAll(/\btext-\[[0-9.]+px\]/g)) {
    arbitraryFontSizes.push(`${r}: ${m[0]}`);
  }
  for (const m of src.matchAll(/\b(?:text|bg|border|fill|stroke)-\[var\(--[a-z0-9-]+\)\]/g)) {
    arbitraryColorVars.push(`${r}: ${m[0]}`);
  }
  for (const m of src.matchAll(/\b(?:w|h|min-w|min-h|max-w|max-h|grid-cols)-\[[^\]]*[0-9]px[^\]]*\]/g)) {
    layoutArbitraryPx.push(`${r}: ${m[0]}`);
  }
  for (const m of src.matchAll(/style="[^"]*[0-9]+px[^"]*"/g)) {
    inlineLiteralPx.push(`${r}: ${m[0].slice(0, 80)}`);
  }
}

const tokenChecks = {
  colors: /--bg\s*:/.test(styleCss) && /--accent\s*:/.test(styleCss),
  layerColors: /--layer-l0\s*:/.test(styleCss),
  typography: /--text-nano\s*:/.test(styleCss) && /--text-meta\s*:/.test(styleCss),
  radius: /--radius-md\s*:/.test(styleCss),
  shadow: /--shadow-md\s*:/.test(styleCss),
  duration: /--duration-normal\s*:/.test(styleCss),
};
const tokenCoverage = Math.round(
  (Object.values(tokenChecks).filter(Boolean).length / Object.keys(tokenChecks).length) * 100,
);

// ---------- 3. 交互状态完备性 ----------
function collectViewSource(file) {
  let src = read(file);
  const dir = path.dirname(file);
  const visited = new Set([file]);
  // 纳入相对导入的本地组件（例如 views 引入 ../components/TaskResultCard.vue）
  for (const m of src.matchAll(/from\s+["'](\.\.?\/[^"']+\.vue)["']/g)) {
    const target = path.resolve(dir, m[1]);
    if (visited.has(target) || !fs.existsSync(target)) continue;
    visited.add(target);
    src += "\n" + read(target);
  }
  return src;
}

const stateGaps = [];
for (const page of dataViews) {
  const file = path.join(ADMIN, page.file);
  if (!fs.existsSync(file)) continue;
  const src = collectViewSource(file);
  const hasEmpty = /PEmpty|PTable|gh-empty|empty-state|empty-text|暂无|尚无|尚未|空态|未捕获|no data/i.test(src);
  const hasLoading = /loading|gh-spin|加载中|等待|streaming|skeleton|spinner/i.test(src);
  const hasError = /error|catch|gh-error-box|失败|异常/i.test(src);
  const missing = [];
  if (!hasEmpty) missing.push("空态");
  if (!hasLoading) missing.push("加载态");
  if (!hasError) missing.push("错误态");
  if (missing.length) stateGaps.push({ path: page.path, file: page.file, missing });
}
const hasErrorBoundary = sourceFiles.some((f) => read(f).includes("onErrorCaptured"));

// ---------- 4. 可访问性 ----------
const pModalSrc = read(path.join(SRC, "shared/primer/PModal.vue"));
const pDrawerSrc = read(path.join(SRC, "shared/widgets/PDrawer.vue"));
const chartFiles = vueFiles.filter((f) => read(f).includes("<svg"));
const unlabeledCharts = chartFiles
  .filter((f) => {
    const s = read(f);
    return !/aria-label|aria-labelledby|<title>|aria-hidden="true"/.test(s);
  })
  .map(rel);
const imgsWithoutAlt = [];
for (const file of vueFiles) {
  const src = read(file);
  for (const m of src.matchAll(/<img\b[^>]*>/gs)) {
    if (!/\balt=/.test(m[0])) imgsWithoutAlt.push(rel(file));
  }
}
const a11yChecks = {
  modalDialogRole: /role="dialog"/.test(pModalSrc) && /aria-modal="true"/.test(pModalSrc),
  modalFocusTrap: /useFocusTrap/.test(pModalSrc) && /useFocusTrap/.test(pDrawerSrc),
  drawerDialogRole: /role="dialog"/.test(pDrawerSrc) && /aria-modal="true"/.test(pDrawerSrc),
  chartsLabeled: unlabeledCharts.length === 0,
  imagesHaveAlt: imgsWithoutAlt.length === 0,
  focusVisible: /:focus-visible/.test(styleCss),
  reducedMotion: /prefers-reduced-motion/.test(styleCss),
  skipLink: /gh-skip-link/.test(appVue) && /id="main-content"/.test(appVue),
  ariaCurrent: /aria-current/.test(appVue),
};
const a11yBlockers = [
  a11yChecks.modalDialogRole ? null : "PModal 缺少 role=dialog/aria-modal",
  a11yChecks.modalFocusTrap ? null : "PModal/PDrawer 缺少焦点陷阱",
  a11yChecks.drawerDialogRole ? null : "PDrawer 缺少 role=dialog/aria-modal",
  a11yChecks.chartsLabeled ? null : `图表缺少可读标签: ${unlabeledCharts.join(", ")}`,
  a11yChecks.imagesHaveAlt ? null : `图片缺少 alt: ${[...new Set(imgsWithoutAlt)].join(", ")}`,
  a11yChecks.focusVisible ? null : "缺少 :focus-visible 样式",
  a11yChecks.reducedMotion ? null : "缺少 prefers-reduced-motion 降级",
  a11yChecks.skipLink ? null : "缺少跳过导航主内容链接",
].filter(Boolean);

// ---------- 5. 性能与规模 ----------
const distAssets = path.join(ADMIN, "dist/assets");
let perf;
if (fs.existsSync(distAssets)) {
  const jsFiles = fs.readdirSync(distAssets).filter((f) => f.endsWith(".js"));
  const sizes = jsFiles.map((f) => ({ file: f, kb: kb(fs.statSync(path.join(distAssets, f)).size) }));
  const totalJsKB = Math.round(sizes.reduce((a, b) => a + b.kb, 0) * 10) / 10;
  const maxChunk = sizes.sort((a, b) => b.kb - a.kb)[0] || { file: "-", kb: 0 };
  perf = {
    built: true,
    totalJsKB,
    maxChunkKB: maxChunk.kb,
    maxChunkFile: maxChunk.file,
    chunkCount: jsFiles.length,
    budgetOk: maxChunk.kb <= MAX_CHUNK_KB && totalJsKB <= TOTAL_JS_KB,
  };
} else {
  perf = { built: false, totalJsKB: null, maxChunkKB: null, maxChunkFile: null, chunkCount: 0, budgetOk: null };
}
const hasVirtualList = sourceFiles.some((f) =>
  /virtual|IntersectionObserver|requestIdleCallback/.test(read(f)),
);
const routeFiles = walk(SRC).filter((f) => f.endsWith("routes.ts"));
const lazyRoutes = routeFiles.length > 0 && routeFiles.every((f) => /\(\)\s*=>\s*import\(/.test(read(f)));

// ---------- 6. 架构合规（复用既有 AST 校验） ----------
let arch = { violations: [], qualityWarnings: [] };
const archReportPath = path.join(DOCS, "architecture-report.json");
try {
  fs.mkdirSync(path.dirname(archReportPath), { recursive: true });
  execFileSync(process.execPath, [path.join(ADMIN, "scripts/check-architecture.mjs"), "--json", archReportPath], {
    cwd: ADMIN,
    stdio: "pipe",
  });
} catch {
  /* 有违规时 check-architecture 退出码非 0，但仍会写出报告 */
}
if (fs.existsSync(archReportPath)) {
  try {
    arch = JSON.parse(read(archReportPath));
  } catch {
    /* ignore */
  }
}

// ---------- 7. 可测性与可观测性 ----------
const testability = {
  unit: fs.existsSync(path.join(ADMIN, "tests/unit")),
  contract: fs.existsSync(path.join(ADMIN, "tests/contract")),
  e2e: fs.existsSync(path.join(ADMIN, "tests/e2e")),
  visualRegression: false,
  axeScan: false,
  rum: false,
};
const testabilityScore = Math.round(
  (Object.values(testability).filter(Boolean).length / Object.keys(testability).length) * 100,
);

// ---------- 8. 评分 ----------
const designScore = Math.max(
  0,
  Math.round(
    100 -
      hardcodedHex.length * 8 -
      arbitraryFontSizes.length * 1.5 -
      arbitraryColorVars.length * 2 -
      (100 - tokenCoverage) * 0.2,
  ),
);
const stateScore = Math.max(0, 100 - stateGaps.length * 20 - (hasErrorBoundary ? 0 : 20));
const a11yScore = Math.round(
  (Object.values(a11yChecks).filter(Boolean).length / Object.keys(a11yChecks).length) * 100,
);
const perfScore = Math.round(
  (lazyRoutes ? 40 : 0) + (perf.budgetOk === false ? 0 : perf.budgetOk === null ? 20 : 30) + (hasVirtualList ? 20 : 0) + 10,
);
const archScore = arch.violations.length === 0 ? 100 : Math.max(0, 100 - arch.violations.length * 20);

const dimensions = [
  { key: "arch", label: "架构合规（MCA-Vue3）", weight: 15, score: archScore },
  { key: "design", label: "设计系统一致性", weight: 20, score: designScore },
  { key: "state", label: "交互状态完备性", weight: 20, score: stateScore },
  { key: "a11y", label: "可访问性（A11y）", weight: 20, score: a11yScore },
  { key: "perf", label: "性能与规模", weight: 10, score: perfScore },
  { key: "content", label: "内容与文案规范（人工）", weight: 5, score: 100 },
  { key: "testability", label: "可测性与可观测性", weight: 10, score: testabilityScore },
];
const totalScore = Math.round(
  dimensions.reduce((sum, d) => sum + (d.score * d.weight) / 100, 0),
);

// ---------- 9. 门禁 ----------
const p0Blockers = [
  ...arch.violations.map((v) => `架构违规: ${v}`),
  ...(hardcodedHex.length ? [`页面硬编码十六进制色 ${hardcodedHex.length} 处`] : []),
  ...(arbitraryFontSizes.length ? [`任意值字号 ${arbitraryFontSizes.length} 处`] : []),
  ...(arbitraryColorVars.length ? [`任意值色值 ${arbitraryColorVars.length} 处`] : []),
  ...stateGaps.map((g) => `页面缺状态(${g.missing.join("/")}): ${g.path}`),
  ...(hasErrorBoundary ? [] : ["缺少全局 ErrorBoundary（onErrorCaptured）"]),
  ...a11yBlockers,
];
const p1Blockers = [];
if (perf.budgetOk === false) {
  p1Blockers.push(
    `bundle 超预算: 最大 chunk ${perf.maxChunkKB}KB（上限 ${MAX_CHUNK_KB}KB）/ JS 总量 ${perf.totalJsKB}KB（上限 ${TOTAL_JS_KB}KB）`,
  );
}
const gatePassed = p0Blockers.length === 0 && p1Blockers.length === 0;

const maturity = !gatePassed || arch.violations.length > 0
  ? "L1"
  : perf.budgetOk && hasVirtualList && testability.visualRegression && testability.axeScan
    ? "L3"
    : "L2";

const infoItems = [
  ...(layoutArbitraryPx.length ? [`布局尺寸任意值 ${layoutArbitraryPx.length} 处（信息项，持续收敛）`] : []),
  ...(inlineLiteralPx.length ? [`内联样式字面量 px ${inlineLiteralPx.length} 处（信息项）`] : []),
  ...(hasVirtualList ? [] : ["长列表尚未虚拟化（P2）"]),
  ...(testability.visualRegression ? [] : ["未接入视觉回归截图（P2）"]),
  ...(testability.axeScan ? [] : ["未接入自动化 axe 扫描（P2）"]),
  ...(testability.rum ? [] : ["未接入前端错误采集/RUM（P2）"]),
  ...(perf.built ? [] : ["dist 未构建，bundle 预算未评估（先执行 npm run build）"]),
];

// ---------- 10. 输出 ----------
const now = new Date().toISOString();
const result = {
  generatedAt: now,
  totalScore,
  maturity,
  gatePassed,
  dimensions,
  metrics: {
    archViolations: arch.violations.length,
    viewSizeWarnings: arch.qualityWarnings?.length || 0,
    hardcodedHex,
    arbitraryFontSizes,
    arbitraryColorVars,
    layoutArbitraryPx,
    inlineLiteralPx,
    tokenCoverage,
    tokenChecks,
    dataViewCount: dataViews.length,
    stateGaps,
    hasErrorBoundary,
    a11yChecks,
    unlabeledCharts,
    imgsWithoutAlt: [...new Set(imgsWithoutAlt)],
    perf,
    hasVirtualList,
    lazyRoutes,
    testability,
  },
  p0Blockers,
  p1Blockers,
  infoItems,
};

fs.mkdirSync(REPORTS, { recursive: true });
const auditJsonPath = path.join(REPORTS, "frontend-ux-audit.json");
try {
  const prev = JSON.parse(fs.readFileSync(auditJsonPath, "utf8"));
  const strip = ({ generatedAt: _ts, ...rest }) => JSON.stringify(rest);
  if (typeof prev.generatedAt === "string" && strip(prev) === strip(result)) {
    result.generatedAt = prev.generatedAt;
  }
} catch { /* 首次写入 */ }
fs.writeFileSync(auditJsonPath, JSON.stringify(result, null, 2));

const pass = (ok) => (ok ? "✅" : "❌");
const snap = [
  `> 生成时间：${now} · 来源：\`npm run audit:ux\` · 总分 **${totalScore}/100** · 成熟度 **${maturity}** · 门禁 **${gatePassed ? "通过" : "未通过"}**`,
  "",
  "### 评分卡",
  "",
  "| 维度 | 权重 | 得分 |",
  "|---|---:|---:|",
  ...dimensions.map((d) => `| ${d.label} | ${d.weight} | ${d.score} |`),
  "",
  "### 度量指标",
  "",
  "| 指标 | 现状 | 目标 | 结果 |",
  "|---|---|---|---|",
  `| 架构违规 | ${arch.violations.length} | 0 | ${pass(arch.violations.length === 0)} |`,
  `| 页面硬编码十六进制色 | ${hardcodedHex.length} | 0 | ${pass(hardcodedHex.length === 0)} |`,
  `| 任意值字号 | ${arbitraryFontSizes.length} | 0 | ${pass(arbitraryFontSizes.length === 0)} |`,
  `| 任意值色值 | ${arbitraryColorVars.length} | 0 | ${pass(arbitraryColorVars.length === 0)} |`,
  `| 设计 token 覆盖率 | ${tokenCoverage}% | 100% | ${pass(tokenCoverage === 100)} |`,
  `| 数据视图状态缺口 | ${stateGaps.length}（共 ${dataViews.length} 个数据视图） | 0 | ${pass(stateGaps.length === 0)} |`,
  `| 全局 ErrorBoundary | ${hasErrorBoundary ? "有" : "无"} | 有 | ${pass(hasErrorBoundary)} |`,
  `| A11y 检查项 | ${Object.values(a11yChecks).filter(Boolean).length}/${Object.keys(a11yChecks).length} | 全部通过 | ${pass(a11yBlockers.length === 0)} |`,
  `| 路由懒加载 | ${lazyRoutes ? "已启用" : "未启用"} | 已启用 | ${pass(lazyRoutes)} |`,
  `| bundle 预算 | ${perf.built ? `最大 chunk ${perf.maxChunkKB}KB / JS 总量 ${perf.totalJsKB}KB` : "dist 未构建"} | ≤${MAX_CHUNK_KB}KB / ≤${TOTAL_JS_KB}KB | ${perf.budgetOk === null ? "⏳" : pass(perf.budgetOk)} |`,
  `| 长列表虚拟化 | ${hasVirtualList ? "已启用" : "未启用"} | P2 | ℹ️ |`,
  `| 布局尺寸任意值（信息项） | ${layoutArbitraryPx.length} | 持续收敛 | ℹ️ |`,
  "",
  "### 问题清单",
  "",
  ...(p0Blockers.length
    ? ["**P0 阻断**", "", ...p0Blockers.map((b) => `- ${b}`)]
    : ["**P0 阻断**：无 ✅"]),
  "",
  ...(p1Blockers.length
    ? ["**P1 门禁**", "", ...p1Blockers.map((b) => `- ${b}`)]
    : ["**P1 门禁**：通过 ✅"]),
  "",
  "**P2 信息项 / 后续路线**",
  "",
  ...(infoItems.length ? infoItems.map((i) => `- ${i}`) : ["- 无"]),
].join("\n");

const docPath = path.join(DOCS, "ux-governance-audit.md");
const BEGIN = "<!-- UX-AUDIT:BEGIN -->";
const END = "<!-- UX-AUDIT:END -->";
let doc = fs.existsSync(docPath) ? read(docPath) : `${BEGIN}\n${END}\n`;
const start = doc.indexOf(BEGIN);
const finish = doc.indexOf(END);
if (start >= 0 && finish > start) {
  doc = doc.slice(0, start + BEGIN.length) + "\n" + snap + "\n" + doc.slice(finish);
} else {
  doc += `\n${BEGIN}\n${snap}\n${END}\n`;
}
try {
  const prevDoc = fs.existsSync(docPath) ? read(docPath) : "";
  const stripTs = (s) => s.replace(/> 生成时间：[^\s·]+/, "> 生成时间：<TS>");
  if (prevDoc && stripTs(prevDoc) === stripTs(doc)) doc = prevDoc;
} catch { /* 写入失败继续常规写入 */ }
fs.writeFileSync(docPath, doc);

console.log(
  `UX audit: 总分 ${totalScore}/100 · 成熟度 ${maturity} · 门禁 ${gatePassed ? "通过" : "未通过"} · P0 ${p0Blockers.length} / P1 ${p1Blockers.length}`,
);
if (p0Blockers.length) console.log("  P0:\n" + p0Blockers.map((b) => `   - ${b}`).join("\n"));
if (p1Blockers.length) console.log("  P1:\n" + p1Blockers.map((b) => `   - ${b}`).join("\n"));

if (CHECK && !gatePassed) {
  console.error("❌ 前端体验治理门禁未通过");
  process.exit(1);
}
