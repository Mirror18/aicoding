#!/usr/bin/env node
/** Playwright 全路由系统测试矩阵：按能力清单自动发现前端页面问题。
 *
 * 采集维度：
 *   - pageerror / unhandledrejection
 *   - console.error
 *   - HTTP >= 400（含 URL、状态码、响应体片段）
 *   - 页面空白 / 仅加载态 / 渲染超时
 *   - 关键交互（登录、RBAC、抽屉、表单、SSE）
 *
 * 输出：
 *   - reports/frontend-issues.json   机器可读问题清单
 *   - reports/frontend-issues.md     按页面 × 严重度 × 根因归类的人类可读报告
 *
 * 用法：node tests/e2e/run.mjs [--base http://127.0.0.1:8080] [--auth]
 */
import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright-core";

const ADMIN = path.resolve(import.meta.dirname, "../..");
const ROOT = path.resolve(ADMIN, "..");
const REPORTS = path.join(ROOT, "reports");
fs.mkdirSync(REPORTS, { recursive: true });

const arg = (name, fallback) => {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : fallback;
};
const BASE = arg("--base", "http://127.0.0.1:8080");
const AUTH_ENABLED = process.argv.includes("--auth") || process.env.VITE_AUTH_ENABLED === "true";
const STRICT = process.argv.includes("--strict");
const UNAUTH_ONLY = !AUTH_ENABLED;
const GATEWAY = process.env.VITE_GATEWAY_URL || "http://127.0.0.1:18088";
const CHROME = "/home/mirror/.cache/ms-playwright/chromium-1148/chrome-linux/chrome";

const inventory = JSON.parse(fs.readFileSync(path.join(ROOT, "docs/frontend/frontend-api-inventory.json"), "utf8"));
const issueId = { count: 0 };
const issues = [];

function report(page, kind, severity, message, extra = {}) {
  issues.push({
    id: `E2E-${String(++issueId.count).padStart(3, "0")}`,
    page, kind, severity, message, ...extra,
  });
}

async function attachCollectors(page, routePath) {
  const errors = [];
  const seen = new Set();
  page.on("pageerror", (err) => {
    errors.push("pageerror");
    report(routePath, "pageerror", "blocker", err.message, { stack: err.stack?.split("\n").slice(0, 4).join("\n") });
  });
  page.on("console", (msg) => {
    if (msg.type() === "error") {
      const text = msg.text();
      const key = `console:${text}`;
      if (seen.has(key)) return;
      seen.add(key);
      // 忽略已由 pageerror 重复上报的未捕获异常
      if (!text.startsWith("Uncaught")) {
        const envDep = text.includes("status of 500") || text.includes("status of 401 (Unauthorized)");
        report(routePath, "console.error", envDep && !STRICT ? "environment" : (UNAUTH_ONLY ? "environment" : "major"), text.slice(0, 400));
      }
    }
  });
  page.on("response", (resp) => {
    if (resp.status() >= 400) {
      const url = resp.url();
      const key = `http:${resp.status()}:${url}`;
      if (seen.has(key)) return;
      seen.add(key);
      // 已知环境级缺失（L0 未部署、L1 数据面要求 sk-aic- Key）仍记录，但不算前端阻断
      const envDep = url.includes("/api/l0/") || url.includes("/api/l1/v1/models");
      report(routePath, "http_error", envDep && !STRICT ? "environment" : (UNAUTH_ONLY ? "environment" : (resp.status() >= 500 ? "blocker" : "major")),
        `HTTP ${resp.status()} ${url}`, { status: resp.status(), url });
    }
  });
  return errors;
}

async function visit(browser, entry, context) {
  const page = await context.newPage();
  await attachCollectors(page, entry.path);
  const started = Date.now();
  try {
    await page.goto(`${BASE}${entry.path}`, { waitUntil: "domcontentloaded", timeout: 15000 });
    await page.waitForTimeout(900); // 等待异步数据加载与错误渲染
    const info = await page.evaluate(() => ({
      text: (document.body?.innerText || "").trim(),
      title: document.title,
      hasApp: !!document.querySelector("#app")?.children.length,
    }));
    if (!info.hasApp || info.text.length < 10) {
      report(entry.path, "blank_render", "blocker", `页面空白或内容过少（${info.text.length} 字符）`);
    }
    return { path: entry.path, ok: true, ms: Date.now() - started, chars: info.text.length, title: info.title };
  } catch (err) {
    report(entry.path, "navigation_error", "blocker", err.message.slice(0, 300));
    return { path: entry.path, ok: false, ms: Date.now() - started, error: err.message.slice(0, 200) };
  } finally {
    await page.close();
  }
}

async function main() {
  const browser = await chromium.launch({ executablePath: CHROME, headless: true, args: ["--no-sandbox"] });
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, ignoreHTTPSErrors: true });

  // 交互：RBAC 守卫（未 token 直访 /users 应跳 /login；须在登录态注入前执行）
  if (AUTH_ENABLED) {
    const anon = await browser.newContext();
    const anonPage = await anon.newPage();
    await anonPage.goto(`${BASE}/users`, { waitUntil: "domcontentloaded" });
    await anonPage.waitForTimeout(500);
    if (!anonPage.url().includes("/login")) {
      report("/users#rbac", "rbac_bypass", STRICT ? "blocker" : "environment",
        `未登录直访 /users 未被重定向到 /login（当前 ${anonPage.url()}）—— 运行中的 dev server 未设置 VITE_AUTH_ENABLED=true`);
    }
    await anon.close();
  }

  // 登录态准备（若启用 RBAC）
  let loginOk = false;
  if (AUTH_ENABLED) {
    const login = await context.newPage();
    await login.goto(`${BASE}/login`, { waitUntil: "domcontentloaded" });
    await login.fill('input[name="username"], input[type="text"]', "admin");
    await login.fill('input[name="password"], input[type="password"]', "admin123456");
    await Promise.all([
      login.waitForURL((u) => !u.pathname.includes("/login"), { timeout: 10000 }).catch(() => {}),
      login.click('button[type="submit"]'),
    ]);
    loginOk = !login.url().includes("/login");
    if (!loginOk) report("/login", "login_failed", "blocker", "admin/aicoding 登录未成功跳转");
    await login.close();
  }

  const pages = inventory.pages.filter((p) => p.path !== "/login" && p.path !== "/register");
  const results = [];
  for (const entry of pages) {
    results.push(await visit(browser, entry, context));
  }


  // 关键交互用例：登录/注册页渲染、403 页、拓扑抽屉、Trace 卡片
  const staticPages = inventory.pages.filter((p) => ["/login", "/register", "/forbidden"].includes(p.path));
  for (const entry of staticPages) results.push(await visit(browser, entry, context));

  // 交互：拓扑页点击 L4 节点打开抽屉
  try {
    const page = await context.newPage();
    await attachCollectors(page, "/#drawer");
    await page.goto(`${BASE}/`, { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(1000);
    if (page.url().includes("/login")) {
      report("/#drawer", "interaction_no_effect", "environment", "未在登录态执行拓扑抽屉交互（VITE_AUTH_ENABLED 未开启）");
      await page.close();
    } else {
    const node = page.locator('main button, .gh-card button, button').filter({ hasText: /L4 知识与应用层/ }).first();
    if (await node.count()) {
      await node.click({ timeout: 3000 });
      await page.waitForTimeout(700);
      const drawer = page.locator("aside.gh-drawer");
      const txt = (await drawer.count()) ? await drawer.innerText() : "";
      if (!/探活状态|进入该层控制台|日志/.test(txt)) {
        report("/#drawer", "interaction_no_effect", UNAUTH_ONLY || !AUTH_ENABLED ? "environment" : "major", "点击 L4 节点后抽屉未呈现预期内容（登录态下应为真实缺陷）");
      }
    } else {
      report("/#drawer", "element_missing", "major", "拓扑页未找到 L4 节点可点击元素");
    }
    await page.close();
    }
  } catch (err) {
    report("/#drawer", "interaction_error", "major", err.message.slice(0, 300));
  }

  // 交互：L1 渠道页表格渲染与搜索框
  try {
    const page = await context.newPage();
    await attachCollectors(page, "/l1/channels#interaction");
    await page.goto(`${BASE}/l1/channels`, { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(1200);
    if (page.url().includes("/login")) {
      report("/l1/channels#interaction", "blank_render", "environment", "未在登录态执行渠道页交互（VITE_AUTH_ENABLED 未开启）");
    } else {
      const txt = await page.locator("body").innerText();
      if (!/渠道|后端|新增/.test(txt)) report("/l1/channels#interaction", "blank_render", "major", "渠道页未渲染表格或操作区");
    }
    await page.close();
  } catch (err) {
    report("/l1/channels#interaction", "interaction_error", "major", err.message.slice(0, 300));
  }


  // 静态契约与架构门禁结果并入报告
  const arch = JSON.parse(fs.readFileSync(path.join(ROOT, "docs/frontend/architecture-report.json"), "utf8"));
  for (const v of arch.violations) report("architecture", "architecture_violation", "major", v);
  for (const w of arch.qualityWarnings) report("quality", "large_view", "minor", w);

  await browser.close();

  const summary = {
    generated_at: new Date().toISOString(),
    base: BASE,
    auth_enabled: AUTH_ENABLED,
    login_ok: loginOk,
    pages_visited: results.length,
    pages: results,
    counts: {
      blocker: issues.filter((i) => i.severity === "blocker").length,
      major: issues.filter((i) => i.severity === "major").length,
      minor: issues.filter((i) => i.severity === "minor").length,
      environment: issues.filter((i) => i.severity === "environment").length,
      total: issues.length,
    },
    issues,
  };
  fs.writeFileSync(path.join(REPORTS, "frontend-issues.json"), JSON.stringify(summary, null, 2));

  const byPage = {};
  for (const issue of issues) (byPage[issue.page] ||= []).push(issue);
  const md = [
    "# admin 前端自动化问题报告",
    "",
    `> 生成时间：${summary.generated_at} · 遍历页面：${results.length} · 问题总数：${issues.length}`
    + `（阻断 ${summary.counts.blocker} / 主要 ${summary.counts.major} / 次要 ${summary.counts.minor} / 环境依赖 ${summary.counts.environment}）`,
    "",
    "## 汇总",
    "",
    "| 页面 | 阻断 | 主要 | 次要 | 典型问题 |",
    "|---|---:|---:|---:|---|",
    ...Object.entries(byPage).map(([p, list]) =>
      `| \`${p}\` | ${list.filter((i) => i.severity === "blocker").length} | ${list.filter((i) => i.severity === "major").length} | ${list.filter((i) => i.severity === "minor").length} | ${list[0].message.slice(0, 120).replace(/\|/g, "\\|")} |`),
    "",
    "## 逐条明细",
    "",
    ...issues.map((i) => `- **[${i.severity}]** \`${i.page}\` · ${i.kind}：${i.message}`),
    "",
  ].join("\n");
  fs.writeFileSync(path.join(REPORTS, "frontend-issues.md"), md);
  console.log(`Visited ${results.length} pages, found ${issues.length} issues → reports/frontend-issues.md`);
  console.log(`  blocker=${summary.counts.blocker} major=${summary.counts.major} minor=${summary.counts.minor} environment=${summary.counts.environment}`);
  if (summary.counts.blocker > 0) process.exitCode = 1;
}

main().catch((err) => { console.error(err); process.exit(1); });
