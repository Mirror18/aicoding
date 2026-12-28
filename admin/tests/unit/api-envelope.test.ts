/** 统一契约客户端测试：包络解包、错误码归一、协议原生路径直通。 */
import { describe, it, expect, vi, afterAll } from "vitest";
import { ApiError, isEnvelope, isProtocolNativePath, errorMessage } from "../../src/shared/api/client";

// client.ts 使用 window.setTimeout / clearTimeout
(globalThis as any).window = { setTimeout, clearTimeout, location: { pathname: "/" } };

describe("统一响应契约 — 前端 client.ts", () => {
  it("isEnvelope 识别标准包络", () => {
    expect(isEnvelope({ code: 0, message: "ok", data: { a: 1 }, trace_id: "tr_1" })).toBe(true);
    expect(isEnvelope({ status: "ok" })).toBe(false);
  });

  it("isProtocolNativePath 显式豁免 OpenAI 入口", () => {
    expect(isProtocolNativePath("/v1/chat/completions")).toBe(true);
    expect(isProtocolNativePath("/v1/models?foo=1")).toBe(true);
    expect(isProtocolNativePath("/v1/runs")).toBe(false);
    expect(isProtocolNativePath("/api/traces")).toBe(false);
    expect(isProtocolNativePath("/api/l1/v1/chat/completions")).toBe(true);
    expect(isProtocolNativePath("/api/l2/v1/models")).toBe(false);
    expect(isProtocolNativePath("/api/l4/v1/chat/completions")).toBe(false);
  });

  it("ApiError 保留整数业务码与 error.code 字符串", () => {
    const e = new ApiError(400, "参数非法", "INVALID_ARGUMENT", {}, 40000, "tr_abc");
    expect(e.bizCode).toBe(40000);
    expect(e.code).toBe("INVALID_ARGUMENT");
    expect(e.traceId).toBe("tr_abc");
    expect(errorMessage(e)).toContain("INVALID_ARGUMENT");
    expect(errorMessage(e)).toContain("tr_abc");
  });
});

describe("apiRequest 包络解包", () => {
  const originalFetch = globalThis.fetch;

  function mockFetch(body: unknown, status = 200, headers: Record<string, string> = {}) {
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: status >= 200 && status < 300,
      status,
      headers: new Map([
        ["content-type", "application/json"],
        ...Object.entries(headers),
      ]),
      json: async () => body,
      text: async () => JSON.stringify(body),
    });
  }

  it("平台包络成功响应自动解包为 data", async () => {
    const { apiRequest } = await import("../../src/shared/api/client");
    mockFetch({ code: 0, message: "ok", data: { items: [1, 2], total: 2 }, trace_id: "tr_1" });
    const result = await apiRequest("http://localhost", "/v1/runs");
    expect(result).toEqual({ items: [1, 2], total: 2 });
  });

  it("协议原生路径直通不解包", async () => {
    const { apiRequest } = await import("../../src/shared/api/client");
    const native = { id: "chatcmpl-1", object: "chat.completion", choices: [] };
    mockFetch(native);
    const result = await apiRequest("http://localhost", "/v1/chat/completions");
    expect(result).toEqual(native);
  });

  it("统一错误包络归一为 ApiError", async () => {
    const { apiRequest } = await import("../../src/shared/api/client");
    mockFetch({
      code: 40000,
      message: "参数非法",
      error: { type: "invalid_request_error", code: "INVALID_ARGUMENT", details: [] },
      data: null,
      trace_id: "tr_err",
    }, 400);
    await expect(apiRequest("http://localhost", "/v1/runs")).rejects.toMatchObject({
      status: 400,
      bizCode: 40000,
      code: "INVALID_ARGUMENT",
      message: "参数非法",
      traceId: "tr_err",
    });
  });

  it("成功 HTTP 200 但非零 code 也抛业务错误", async () => {
    const { apiRequest } = await import("../../src/shared/api/client");
    mockFetch({
      code: 40901,
      message: "用户名已被占用",
      error: { type: "conflict", code: "USERNAME_EXISTS", details: [] },
      data: null,
      trace_id: "tr_biz",
    });
    await expect(apiRequest("http://localhost", "/auth/api/register")).rejects.toMatchObject({
      bizCode: 40901,
      code: "USERNAME_EXISTS",
    });
  });

  afterAll(() => {
    globalThis.fetch = originalFetch;
  });
});
