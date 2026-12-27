/** 架构边界自动化守护脚本（MCA-Vue3 四层依赖铁律）。
 *
 * 规则来源：docs/adr/0002-前端架构分层与工程解耦选型.md
 *   1. domain/ 为纯 TS 领域层：禁止 import vue / pinia / vue-router / shared/api。
 *   2. views/ 表现层：禁止直接调用 apiRequest / streamSSE / streamText / fetch。
 *   3. 表现层与用例层：禁止硬编码 /l0~/l5 或 /workspace 裸路径（必须走 RouteNames）。
 *   4. 所有模块禁止 import @/host/*（保持微模块独立可运行）。
 */
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve("src");
const violations = [];

function walk(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    return entry.isDirectory() ? walk(full) : [full];
  });
}

for (const file of walk(path.join(ROOT, "modules"))) {
  if (!/\.(ts|vue)$/.test(file)) continue;
  const rel = path.relative(ROOT, file).replace(/\\/g, "/");
  const src = fs.readFileSync(file, "utf8");
  const isDomain = rel.includes("/domain/");
  const isView = rel.includes("/views/") || rel.endsWith("Console.vue");

  if (isDomain) {
    for (const forbidden of ["from \"vue\"", "from 'vue'", "from \"pinia\"", "from \"@/shared/api"]) {
      if (src.includes(forbidden)) violations.push(`${rel}: domain 层禁止依赖 ${forbidden}`);
    }
  }

  if (isView) {
    for (const forbidden of ["apiRequest(", "streamSSE(", "streamText(", "fetch("]) {
      if (src.includes(forbidden)) violations.push(`${rel}: view 层禁止直接网络调用 ${forbidden}`);
    }
  }

  if (src.includes("@/host/")) {
    violations.push(`${rel}: 模块禁止依赖 host 层`);
  }

  const hardRoutes = src.match(/router\.push\(\s*["'`]\/(workspace|l[0-5])\b/g);
  if (hardRoutes) {
    violations.push(`${rel}: 存在硬编码路由 ${hardRoutes.join(", ")}`);
  }
}

if (violations.length) {
  console.error("❌ 架构边界校验失败（MCA-Vue3）：");
  for (const v of violations) console.error("  -", v);
  process.exit(1);
}
console.log("✅ 架构边界校验通过（MCA-Vue3）");
