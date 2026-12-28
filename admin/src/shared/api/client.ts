/** 统一 HTTP 客户端：超时捕获、动态注入 Bearer Token、错误归一、响应包络解包与 SSE / 文本流式读取。
 *
 * 契约见 docs/api-conventions.md：
 * - 平台管理面与业务层：成功 {code:0,message:"ok",data,trace_id}，自动解包为 data；
 *   错误 {code:<非零整数>,message,error:{type,code,details},data:null,trace_id}。
 * - 协议兼容层（OpenAI 入口）：保持协议原生，不解包。
 */

/** 协议兼容豁免（服务 + 路径，与 deploy/nacos/configs.yml 中 gateway.yaml 同源）。
 *  仅 L0/L1 的 OpenAI 入口豁免包络；业务层同名路径不豁免。 */
const PROTOCOL_NATIVE_SERVICES: Record<string, string[]> = {
  "/api/l0": ["/v1/chat/completions", "/v1/models", "/v1/embeddings", "/v1/count_tokens", "/v1/rerank"],
  "/api/l1": ["/v1/chat/completions", "/v1/models", "/v1/embeddings", "/v1/count_tokens", "/v1/rerank"],
  "/v1": ["/v1/chat/completions", "/v1/models", "/v1/embeddings", "/v1/count_tokens", "/v1/rerank"],
};
const PROTOCOL_NATIVE_PREFIXES = [
  "/v1/chat/completions",
  "/v1/models",
  "/v1/embeddings",
  "/v1/count_tokens",
  "/v1/rerank",
];

export function isProtocolNativePath(path: string): boolean {
  const normalized = path.split("?")[0].replace(/^https?:\/\/[^/]+/, "");
  for (const [service, paths] of Object.entries(PROTOCOL_NATIVE_SERVICES)) {
    if (!normalized.startsWith(service)) continue;
    const tail = service === "/v1" ? normalized : normalized.slice(service.length);
    if (paths.some((p) => tail === p || tail.startsWith(`${p}/`))) return true;
  }
  return false;
}

/** 判断是否为统一包络响应。 */
export function isEnvelope(data: unknown): data is {
  code: number;
  message: string;
  data: unknown;
  trace_id: string;
  error?: { type?: string; code?: string; message?: string; details?: unknown[] };
} {
  return (
    !!data &&
    typeof data === "object" &&
    "code" in data &&
    "message" in data &&
    "data" in data &&
    "trace_id" in data
  );
}

export class ApiError extends Error {
  status: number;
  code: string;
  bizCode: number;
  traceId: string;
  payload: unknown;

  constructor(
    status: number,
    message: string,
    code = "api_error",
    payload?: unknown,
    bizCode = 0,
    traceId = "",
  ) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.bizCode = bizCode;
    this.traceId = traceId;
    this.payload = payload;
  }
}

export interface RequestOptions {
  method?: string;
  body?: unknown;
  token?: string;
  headers?: Record<string, string>;
  timeoutMs?: number;
  signal?: AbortSignal;
  query?: Record<string, string | number | boolean | null | undefined>;
}

export function buildUrl(base: string, path: string, query?: RequestOptions["query"]): string {
  const url = new URL(path.startsWith("http") ? path : `${base.replace(/\/+$/, "")}${path}`);
  if (query) {
    for (const [key, value] of Object.entries(query)) {
      if (value === undefined || value === null || value === "") continue;
      url.searchParams.set(key, String(value));
    }
  }
  return url.toString();
}

async function parseError(resp: Response): Promise<ApiError> {
  const text = await resp.text().catch(() => "");
  let message = text || `HTTP ${resp.status}`;
  let code = "api_error";
  let bizCode = 0;
  let traceId = resp.headers.get("x-trace-id") || "";
  let payload: unknown = text;
  try {
    const data = JSON.parse(text);
    payload = data;
    if (isEnvelope(data)) {
      // 统一错误包络：非零整数 code + error.code 字符串
      bizCode = typeof data.code === "number" ? data.code : 0;
      message = typeof data.message === "string" ? data.message : message;
      traceId = typeof data.trace_id === "string" ? data.trace_id : traceId;
      const err = data.error;
      if (err && typeof err === "object") {
        if (typeof err.code === "string") code = err.code;
        if (typeof err.message === "string" && err.message) message = err.message;
      }
    } else {
      const err = data?.error ?? data?.detail;
      if (err && typeof err === "object") {
        if (typeof err.message === "string") message = err.message;
        if (typeof err.code === "string") code = err.code;
      } else if (typeof err === "string") {
        message = err;
      }
    }
  } catch {
    /* non-json error body */
  }
  return new ApiError(resp.status, message, code, payload, bizCode, traceId);
}

/** 按统一契约解包成功响应；协议原生路径或旧格式直通。 */
function unwrapSuccess(data: unknown, path: string): unknown {
  if (isProtocolNativePath(path)) return data;
  if (isEnvelope(data)) {
    if (data.code !== 0) {
      throw new ApiError(200, data.message || "业务错误", data.error?.code || "business_error", data, data.code, data.trace_id);
    }
    return data.data;
  }
  return data;
}

export async function apiRequest<T = any>(
  base: string,
  path: string,
  options: RequestOptions = {},
): Promise<T> {
  const controller = new AbortController();
  const timeout = options.timeoutMs ?? 30000;
  const timer = window.setTimeout(() => controller.abort(), timeout);
  const abortHandler = () => controller.abort();
  if (options.signal) {
    if (options.signal.aborted) controller.abort();
    else options.signal.addEventListener("abort", abortHandler, { once: true });
  }
  const headers: Record<string, string> = { ...(options.headers || {}) };
  if (options.body !== undefined) headers["Content-Type"] = "application/json";
  if (options.token) headers["Authorization"] = `Bearer ${options.token}`;
  try {
    const resp = await fetch(buildUrl(base, path, options.query), {
      method: options.method || (options.body !== undefined ? "POST" : "GET"),
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      signal: controller.signal,
    });
    if (!resp.ok) {
      // 统一 401 处理：先尝试 refresh 轮换一次，仍 401 才清登录态回登录页。
      if (resp.status === 401) {
        const refreshed = await tryRefreshToken(path);
        if (refreshed) {
          return apiRequest<T>(base, path, { ...options, token: refreshed });
        }
      }
      throw await parseError(resp);
    }
    if (resp.status === 204) return undefined as T;
    const contentType = resp.headers.get("content-type") || "";
    if (contentType.includes("application/json")) {
      return unwrapSuccess(await resp.json(), path) as T;
    }
    return (await resp.text()) as unknown as T;
  } catch (err) {
    if (err instanceof ApiError) throw err;
    if ((err as Error)?.name === "AbortError") {
      throw new ApiError(408, `请求超时（${timeout}ms）：${path}`, "timeout");
    }
    throw new ApiError(0, `网络错误：${(err as Error)?.message || err}`, "network_error");
  } finally {
    window.clearTimeout(timer);
    options.signal?.removeEventListener("abort", abortHandler);
  }
}

export interface SSEHandlers {
  onEvent: (event: any) => void;
  onDone?: () => void;
  onRaw?: (data: string) => void;
}

/** 401 时尝试 refresh 轮换一次，返回可用于重试的新 token；不适用时返回 null。 */
async function tryRefreshToken(path: string): Promise<string | null> {
  if (path.includes("/auth/api/login") || path.includes("/auth/api/refresh")
      || window.location.pathname.startsWith("/login")
      || import.meta.env.VITE_STANDALONE_LAYER) return null;
  const { refreshAuth } = await import("@/shared/auth");
  const refreshed = await refreshAuth();
  if (!refreshed) {
    window.location.href = `/login?redirect=${encodeURIComponent(window.location.pathname)}`;
    return null;
  }
  return refreshed.access_token;
}

function injectAuthHeaders(headers: Record<string, string>, token?: string) {
  if (token) headers["Authorization"] = `Bearer ${token}`;
}

/** POST 请求并解析 SSE（`data: {...}\n\n` / `data: [DONE]`），支持 401 刷新与超时。 */
export async function streamSSE(
  base: string,
  path: string,
  body: unknown,
  handlers: SSEHandlers,
  options: { token?: string; signal?: AbortSignal; timeoutMs?: number } = {},
): Promise<void> {
  const timeoutMs = options.timeoutMs ?? 300000;
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  const abortHandler = () => controller.abort();
  if (options.signal) {
    if (options.signal.aborted) controller.abort();
    else options.signal.addEventListener("abort", abortHandler, { once: true });
  }
  const headers: Record<string, string> = { "Content-Type": "application/json", Accept: "text/event-stream" };
  injectAuthHeaders(headers, options.token);
  const fullUrl = buildUrl(base, path);
  try {
    let resp = await fetch(fullUrl, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    if (resp.status === 401) {
      const refreshed = await tryRefreshToken(path);
      if (refreshed) {
        injectAuthHeaders(headers, refreshed);
        resp = await fetch(fullUrl, { method: "POST", headers, body: JSON.stringify(body), signal: controller.signal });
      }
    }
    if (!resp.ok) throw await parseError(resp);
    if (!resp.body) throw new ApiError(500, "响应不支持流式读取", "stream_unsupported");
    const reader = resp.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    let finished = false;
    const flushEvent = (rawEvent: string) => {
      const dataLines = rawEvent
        .split("\n")
        .filter((line) => line.startsWith("data:"))
        .map((line) => line.slice(5).trim());
      if (!dataLines.length) return;
      const data = dataLines.join("\n");
      if (data === "[DONE]") {
        finished = true;
        handlers.onDone?.();
        return;
      }
      try {
        const parsed = JSON.parse(data);
        // 网关统一错误事件帧：{"event":"error","error":{...}} 或统一错误包络
        if (parsed?.event === "error" || (parsed?.code && parsed?.code !== 0 && parsed?.error)) {
          const errData = parsed.error || parsed;
          throw new ApiError(200, errData.message || "流式业务错误", errData.code || "stream_error", parsed,
            typeof errData.bizCode === "number" ? errData.bizCode : typeof parsed.code === "number" ? parsed.code : 0,
            errData.traceId || parsed.trace_id || "");
        }
        handlers.onEvent(isEnvelope(parsed) && parsed.code === 0 ? parsed.data : parsed);
      } catch (err) {
        if (err instanceof ApiError) throw err;
        handlers.onRaw?.(data);
      }
    };
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true }).replace(/\r\n/g, "\n");
      let idx = buffer.indexOf("\n\n");
      while (idx >= 0) {
        const rawEvent = buffer.slice(0, idx);
        buffer = buffer.slice(idx + 2);
        flushEvent(rawEvent);
        idx = buffer.indexOf("\n\n");
      }
    }
    if (buffer.trim()) flushEvent(buffer);
    if (!finished) handlers.onDone?.();
  } catch (err) {
    if (err instanceof ApiError) throw err;
    if ((err as Error)?.name === "AbortError") {
      throw new ApiError(408, `流式请求超时（${timeoutMs}ms）：${path}`, "timeout");
    }
    throw new ApiError(0, `网络错误：${(err as Error)?.message || err}`, "network_error");
  } finally {
    window.clearTimeout(timer);
    options.signal?.removeEventListener("abort", abortHandler);
  }
}

/** POST 并流式读取纯文本输出（用于 ops smoke 终端日志），支持 401 刷新与超时。 */
export async function streamText(
  url: string,
  onChunk: (text: string) => void,
  options: { method?: string; body?: unknown; signal?: AbortSignal; headers?: Record<string, string>; timeoutMs?: number } = {},
): Promise<void> {
  const timeoutMs = options.timeoutMs ?? 300000;
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  const abortHandler = () => controller.abort();
  if (options.signal) {
    if (options.signal.aborted) controller.abort();
    else options.signal.addEventListener("abort", abortHandler, { once: true });
  }
  const headers: Record<string, string> = {
    ...(options.body !== undefined ? { "Content-Type": "application/json" } : {}),
    ...(options.headers || {}),
  };
  const send = () => fetch(url, {
    method: options.method || "POST",
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    signal: controller.signal,
  });
  try {
    let resp = await send();
    if (resp.status === 401) {
      const refreshed = await tryRefreshToken(url);
      if (refreshed) {
        injectAuthHeaders(headers, refreshed);
        resp = await send();
      }
    }
    if (!resp.ok) throw await parseError(resp);
    if (!resp.body) {
      onChunk(await resp.text());
      return;
    }
    const reader = resp.body.getReader();
    const decoder = new TextDecoder();
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      onChunk(decoder.decode(value, { stream: true }));
    }
  } catch (err) {
    if (err instanceof ApiError) throw err;
    if ((err as Error)?.name === "AbortError") {
      throw new ApiError(408, `流式请求超时（${timeoutMs}ms）：${url}`, "timeout");
    }
    throw new ApiError(0, `网络错误：${(err as Error)?.message || err}`, "network_error");
  } finally {
    window.clearTimeout(timer);
    options.signal?.removeEventListener("abort", abortHandler);
  }
}

export function errorMessage(err: unknown): string {
  if (err instanceof ApiError) {
    const suffix = err.traceId ? ` [${err.traceId}]` : "";
    return `${err.code && err.code !== "api_error" ? `${err.message} (${err.code})` : err.message}${suffix}`;
  }
  return (err as Error)?.message || String(err);
}
