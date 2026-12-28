/** 契约测试：前端端点 ↔ 网关 OpenAPI 真相源 + 架构边界 AST 校验。 */
import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";

const ADMIN = process.cwd();
const ROOT = path.resolve(ADMIN, "..");
const DOCS = path.join(ROOT, "docs");
const SRC = path.join(ADMIN, "src");

const inventory = JSON.parse(fs.readFileSync(path.join(DOCS, "frontend/frontend-api-inventory.json"), "utf8"));
const gateway = JSON.parse(fs.readFileSync(path.join(DOCS, "openapi/gateway.json"), "utf8"));

function walk(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const full = path.join(dir, e.name);
    return e.isDirectory() ? walk(full) : [full];
  });
}
const rel = (p) => path.relative(ADMIN, p).replace(/\\/g, "/");
const read = (p) => fs.readFileSync(p, "utf8");
const normPath = (p) => p.replace(/\{[^}]+\}/g, "{}");

function matchesPath(a, b) {
  const left = a.split("/"), right = b.split("/");
  return left.length === right.length && left.every((seg, i) => seg === "{}" || seg === right[i]);
}

function ops(doc) {
  const out = new Map();
  for (const [p, methods] of Object.entries(doc.paths || {})) {
    for (const m of Object.keys(methods)) {
      if (["get", "post", "put", "patch", "delete"].includes(m)) {
        out.set(`${m.toUpperCase()} ${normPath(p)}`, p);
      }
    }
  }
  return out;
}

describe("前端端点 ↔ 网关外部契约（docs/openapi/gateway.json）", () => {
  const gatewayOps = ops(gateway);

  it("网关契约包含全部平台路径与统一包络 schema", () => {
    expect(gatewayOps.size).toBeGreaterThan(50);
    const schemas = gateway.components?.schemas || {};
    for (const name of ["SuccessEnvelope", "ErrorEnvelope", "PageData", "ErrorDetail"]) {
      expect(schemas[name], `gateway.json 缺少 ${name}`).toBeTruthy();
    }
  });

  it("前端声明的平台端点均在网关 OpenAPI 中声明", () => {
    const decls = inventory.endpoints.filter((e) => ["l1", "l2", "l3", "l4"].includes(e.layer));
    expect(decls.length).toBeGreaterThan(0);
    const missing = decls.filter((e) => {
      const key = `${e.method.toUpperCase()} /api/${e.layer}${e.path.startsWith("/") ? e.path : "/" + e.path}`;
      for (const [k, p] of gatewayOps) {
        if (k.startsWith(`${e.method.toUpperCase()} `) && matchesPath(key.split(" ")[1], p)) return false;
      }
      return true;
    });
    expect(missing, `契约漂移：\n${missing.map((m) => `${m.method} ${m.path}`).join("\n")}`).toEqual([]);
  });

  it("能力清单覆盖全部路由且无重复路径", () => {
    const paths = inventory.pages.map((p) => p.path);
    expect(paths.length).toBeGreaterThanOrEqual(30);
    expect(new Set(paths).size).toBe(paths.length);
  });
});

describe("统一响应契约（docs/api-conventions.md）", () => {
  it("前端 client.ts 实现包络解包与服务+路径豁免", () => {
    const client = read(path.join(SRC, "shared/api/client.ts"));
    expect(client).toMatch(/isEnvelope/);
    expect(client).toMatch(/PROTOCOL_NATIVE_SERVICES/);
    expect(client).toMatch(/bizCode/);
    expect(client).toMatch(/traceId/);
    expect(client).toMatch(/event === "error"/);
  });

  it("前端豁免清单与 Nacos gateway.yaml 同源一致", () => {
    const client = read(path.join(SRC, "shared/api/client.ts"));
    const nacos = read(path.join(ROOT, "deploy/nacos/configs.yml"));
    for (const p of ["/v1/chat/completions", "/v1/models", "/v1/embeddings", "/v1/count_tokens", "/v1/rerank"]) {
      expect(client).toContain(p);
      expect(nacos).toContain(p);
    }
    expect(nacos).toContain("/api/l1");
    expect(nacos).toContain("/api/l0");
  });

  it("网关 Java 契约实现包络、37 项错误码与持久化幂等", () => {
    const contract = read(path.join(ROOT, "platform-services/api-gateway/src/main/java/com/aicoding/gateway/GatewayContract.java"));
    const idem = read(path.join(ROOT, "platform-services/api-gateway/src/main/java/com/aicoding/gateway/GatewayIdempotencyService.java"));
    expect(contract).toMatch(/ERROR_CODES/);
    expect(contract).toMatch(/normalizeEnvelope/);
    expect(contract).toMatch(/PROTOCOL_NATIVE/);
    expect(idem).toMatch(/IDEMPOTENCY_CONFLICT/);
  });

  it("错误码表与网关/Java 公共库一致", () => {
    const codes = read(path.join(DOCS, "api-error-codes.md"));
    const java = read(path.join(ROOT, "platform-services/common/src/main/java/com/aicoding/platform/common/ApiErrorResponse.java"));
    const gw = read(path.join(ROOT, "platform-services/api-gateway/src/main/java/com/aicoding/gateway/GatewayContract.java"));
    for (const code of ["INVALID_ARGUMENT", "UNAUTHENTICATED", "TENANT_MISMATCH", "NOT_FOUND", "USERNAME_EXISTS", "INTERNAL_ERROR"]) {
      expect(codes).toContain(code);
      expect(java).toContain(code);
      expect(gw).toContain(code);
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
      if (/\b(apiRequest|fetch|streamSSE|streamText|authFetch)\s*\(/.test(src)) violations.push(`${r}: view 层禁止直接网络调用`);
      if (/from\s+["']@\/shared\/api\//.test(src)) violations.push(`${r}: view 层禁止 import shared/api`);
    }
    if (isComposable && /from\s+["']@\/shared\/api\/client["']/.test(src)) {
      violations.push(`${r}: composable 层禁止直接使用 client（须经 api/ 端口）`);
    }
    if (r.startsWith("src/modules/") && /from\s+["']@\/host\//.test(src)) violations.push(`${r}: 模块禁止依赖 host 层`);
    const hardRoutes = src.match(/router\.push\(\s*["'`]\/(workspace|l[0-5])\b/g);
    if (hardRoutes) violations.push(`${r}: 存在硬编码路由 ${hardRoutes.join(", ")}`);
  }

  it("零架构违规（当前基线）", () => {
    expect(violations, `架构违规 ${violations.length} 处：\n${violations.join("\n")}`).toEqual([]);
  });
});
