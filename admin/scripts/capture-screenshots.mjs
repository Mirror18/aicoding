#!/usr/bin/env node
/** 拍摄当前统一控制台的真实运行截图（README 演示用）。 */
import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright-core";

const ROOT = path.resolve(import.meta.dirname, "../..");
const OUT = path.join(ROOT, "docs/screenshots");
const BASE = "http://127.0.0.1:8080";
const CHROME = "/home/mirror/.cache/ms-playwright/chromium-1148/chrome-linux/chrome";
fs.mkdirSync(OUT, { recursive: true });

const SHOTS = [
  { name: "01-console-topology", path: "/", wait: 1200 },
  { name: "02-workspace-rag", path: "/workspace/rag", wait: 1200 },
  { name: "03-workspace-research", path: "/workspace/research", wait: 900 },
  { name: "04-workspace-coding", path: "/workspace/coding", wait: 900 },
  { name: "05-l1-gateway", path: "/l1", wait: 1200 },
  { name: "06-l3-workflows", path: "/l3/workflows", wait: 1000 },
  { name: "07-l4-knowledge", path: "/l4", wait: 1200 },
  { name: "08-l5-eval", path: "/l5", wait: 1200 },
  { name: "09-ops", path: "/ops", wait: 1200 },
  { name: "10-directory", path: "/directory", wait: 900 },
];

const browser = await chromium.launch({
  executablePath: CHROME,
  headless: true,
  args: ["--no-sandbox", "--disable-gpu"],
});
const context = await browser.newContext({
  viewport: { width: 1440, height: 900 },
  deviceScaleFactor: 1,
});

// 登录
const login = await context.newPage();
await login.goto(`${BASE}/login`, { waitUntil: "domcontentloaded" });
await login.fill('input[type="text"]', "admin");
await login.fill('input[type="password"]', "admin123456");
await Promise.all([
  login.waitForURL((u) => !u.pathname.includes("/login"), { timeout: 15000 }).catch(() => {}),
  login.click('button[type="submit"]'),
]);
console.log("login ->", login.url());
await login.close();

for (const shot of SHOTS) {
  const page = await context.newPage();
  await page.goto(`${BASE}${shot.path}`, { waitUntil: "domcontentloaded", timeout: 20000 });
  await page.waitForTimeout(shot.wait);
  const file = path.join(OUT, `${shot.name}.png`);
  await page.screenshot({ path: file, fullPage: false });
  console.log("shot", shot.name, fs.statSync(file).size, "bytes");
  await page.close();
}

await browser.close();
