/** 契约测试：前端端点清单 vs 后端 OpenAPI 快照 + 架构边界 AST 校验 + 质量门禁。 */
import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";

const ADMIN = process.cwd();
const ROOT = path.resolve(ADMIN, "..");
const DOCS = path.join(ROOT, "docs/frontend");
const SRC = path.join(ADMIN, "src");

const inventory = JSON.parse(fs.readFileSync(path.join(DOCS, "frontend-api-inventory.json"), "utf8"));
const snapshot = JSON.parse(fs.readFileSync(path.join(DOCS, "openapi-snapshot.json"), "utf8"));

function walk(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const full = path.join(dir, e.name);
    return e.isDirectory() ? walk(full) : [full];
  });
}
const rel = (p) => path.relative(ADMIN, p).replace(/\\/g, "/");
const read = (p) => fs.readFileSync(p, "utf8");

/** 将 OpenAPI 路径模板转为与前端清单一致的归一化格式。 */
function normPath(p) {
  return p.replace(/\{[^}]+\}/g, "{}");
}

/** 前端清单中的 `{}` 可匹配后端任意单段（含动态动作枚举 activate/pause/fire）。 */
function matchesPath(frontendPath, backendPath) {
  const a = frontendPath.split("/");
  const b = backendPath.split("/");
  if (a.length !== b.length) return false;
  return a.every((seg, i) => seg === "{}" || seg === b[i]);
}

function matchEntry(method, frontendPath, paths) {
  for (const [key, backendPath] of paths) {
    if (key.startsWith(`${method} `) && matchesPath(frontendPath, backendPath)) return backendPath;
  }
  return null;
}

function openapiPaths(layer) {
  const doc = snapshot.services?.[layer];
  if (!doc?.paths) return null;
  const out = new Map();
  for (const [p, methods] of Object.entries(doc.paths)) {
    for (const m of Object.keys(methods)) {
      if (["get", "post", "put", "patch", "delete"].includes(m)) {
        out.set(`${m.toUpperCase()} ${normPath(p)}`, p);
      }
    }
  }
  return out;
}

describe("前端 API 端点 ↔ 后端 OpenAPI 契约", () => {
  const layers = ["l1", "l2", "l3", "l4"];
  for (const layer of layers) {
    it(`${layer} 前端端点均在后端 OpenAPI 中声明`, () => {
      const paths = openapiPaths(layer);
      expect(paths, `${layer} 缺少 OpenAPI 快照，请运行 node scripts/discover.mjs --snapshot`).toBeTruthy();
      const decls = inventory.endpoints.filter((e) => e.layer === layer);
      expect(decls.length, `${layer} 未提取到前端端点`).toBeGreaterThan(0);
      const missing = decls.filter((e) => !matchEntry(e.method, e.path, paths));
      expect(missing, `${layer} 存在契约漂移：\n${missing.map((m) => `${m.method} ${m.path} (${m.file})`).join("\n")}`).toEqual([]);
    });
  }

  it("能力清单覆盖全部路由且无重复路径", () => {
    const paths = inventory.pages.map((p) => p.path);
    expect(paths.length).toBeGreaterThanOrEqual(30);
    expect(new Set(paths).size).toBe(paths.length);
  });
});

describe("统一响应契约（docs/api-conventions.md）", () => {
  it("前端 client.ts 实现包络解包与协议原生豁免", () => {
    const client = read(path.join(SRC, "shared/api/client.ts"));
    expect(client).toMatch(/isEnvelope/);
    expect(client).toMatch(/isProtocolNativePath/);
    expect(client).toMatch(/bizCode/);
    expect(client).toMatch(/traceId/);
  });

  it("后端公共包络模块存在且声明协议原生路径", () => {
    const envelope = read(path.join(ROOT, "platform_bridge/envelope.py"));
    expect(envelope).toMatch(/PROTOCOL_NATIVE_PREFIXES/);
    expect(envelope).toMatch(/def success_envelope/);
    expect(envelope).toMatch(/def error_envelope/);
  });

  it("前端与后端协议原生路径清单一致", () => {
    const client = read(path.join(SRC, "shared/api/client.ts"));
    const envelope = read(path.join(ROOT, "platform_bridge/envelope.py"));
    const nativePaths = ["/v1/chat/completions", "/v1/models", "/v1/embeddings", "/v1/count_tokens", "/v1/rerank"];
    for (const p of nativePaths) {
      expect(client, `client 缺少 ${p}`).toContain(p);
      expect(envelope, `envelope 缺少 ${p}`).toContain(p);
    }
  });

  it("OpenAPI 快照包含请求/响应 schema（非仅路径）", () => {
    for (const layer of ["l1", "l2", "l3", "l4"]) {
      const doc = snapshot.services?.[layer];
      expect(doc?.components?.schemas, `${layer} 缺少 components.schemas`).toBeTruthy();
      expect(Object.keys(doc.components.schemas).length, `${layer} schema 为空`).toBeGreaterThan(0);
    }
  });

  it("错误码表与后端枚举一致", () => {
    const codes = read(path.join(ROOT, "docs/api-error-codes.md"));
    const pyEnvelope = read(path.join(ROOT, "platform_bridge/envelope.py"));
    const javaEnvelope = read(path.join(ROOT, "platform-services/common/src/main/java/com/aicoding/platform/common/ApiErrorResponse.java"));
    for (const code of ["INVALID_ARGUMENT", "UNAUTHENTICATED", "TENANT_MISMATCH", "NOT_FOUND", "USERNAME_EXISTS", "INTERNAL_ERROR"]) {
      expect(codes).toContain(code);
      expect(pyEnvelope).toContain(code);
      expect(javaEnvelope).toContain(code);
    }
  });
});

describe("架构边界（MCA-Vue3 四层依赖铁律，覆盖 modules + host）", () => {
  const files = walk(SRC).filter((f) => /\.(ts|vue)$/.test(f));
  const violations = [];

  for (const file of files) {
    const r = rel(file);
    const src = read(file);
    const isDomain = r.includes("/domain/");
    const isView = r.includes("/views/") || r.endsWith("Console.vue");
    const isComposable = r.includes("/composables/");

    if (isDomain) {
      for (const forbidden of [/from\s+["']vue["']/, /from\s+["']pinia["']/, /from\s+["']vue-router["']/, /from\s+["']@\/shared\/api/, /from\s+["']@\/modules/]) {
        if (forbidden.test(src)) violations.push(`${r}: domain 层禁止依赖 ${forbidden}`);
      }
    }
    if (isView) {
      if (/\b(apiRequest|fetch|streamSSE|streamText|authFetch)\s*\(/.test(src)) {
        violations.push(`${r}: view 层禁止直接网络调用`);
      }
      if (/from\s+["']@\/shared\/api\//.test(src)) {
        violations.push(`${r}: view 层禁止 import shared/api`);
      }
    }
    if (isComposable && /from\s+["']@\/shared\/api\/client["']/.test(src)) {
      violations.push(`${r}: composable 层禁止直接使用 client（须经 api/ 端口）`);
    }
    if (r.startsWith("src/modules/") && /from\s+["']@\/host\//.test(src)) {
      violations.push(`${r}: 模块禁止依赖 host 层`);
    }
    const hardRoutes = src.match(/router\.push\(\s*["'`]\/(workspace|l[0-5])\b/g);
    if (hardRoutes) violations.push(`${r}: 存在硬编码路由 ${hardRoutes.join(", ")}`);
  }

  it("列出全部架构违规（用于生成问题报告）", () => {
    // 不直接 fail，交由架构门禁脚本汇总到 issues 报告
    expect(Array.isArray(violations)).toBe(true);
  });

  it("零架构违规（当前基线）", () => {
    expect(violations, `架构违规 ${violations.length} 处：\n${violations.join("\n")}`).toEqual([]);
  });
});
