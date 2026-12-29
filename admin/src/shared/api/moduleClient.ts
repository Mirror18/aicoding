/** 基础设施层门面：统一封装各微服务的端点、凭据与流式传输装配。
 *
 * 属于 MCA-Vue3 第 4 层（Infrastructure / Adapter）：
 * 各业务模块的 `api/` 通过 useModuleClient 获取强类型的请求能力，
 * 表现层与用例层永远不直接接触 fetch / apiRequest。
 */
import {
  apiRequest,
  buildUrl,
  streamSSE,
  streamText,
  type RequestOptions,
  type SSEHandlers,
} from "./client";
import { useCredentialsStore, useEndpointsStore } from "../stores/env";
import { gatewayBase, getAccessToken, loadAuth } from "../auth";

export type ModuleKey = "l0" | "l1" | "l2" | "l3" | "l4" | "l5" | "ops";

/** 微服务模式（非 standalone）：统一走网关 + /api/{key} 前缀 + 登录 token；standalone 仍直连各层。 */
const GATEWAY_PATH_PREFIX: Record<ModuleKey, string> = {
  l0: "/api/l0",
  l1: "/api/l1",
  l2: "/api/l2",
  l3: "/api/l3",
  l4: "/api/l4",
  l5: "/api/l5",
  ops: "/api/ops",
};
const gatewayMode = () => !import.meta.env.VITE_STANDALONE_LAYER;

export interface ModuleClient {
  request: <T = any>(path: string, opts?: RequestOptions) => Promise<T>;
  sse: (path: string, body: unknown, handlers: SSEHandlers, opts?: { signal?: AbortSignal }) => Promise<void>;
  text: (
    url: string,
    onChunk: (text: string) => void,
    opts?: { method?: string; body?: unknown; signal?: AbortSignal },
  ) => Promise<void>;
  base: () => string;
  token: () => string | undefined;
  url: (path: string) => string;
}

export function useModuleClient(moduleKey: ModuleKey): ModuleClient {
  const endpoints = useEndpointsStore();
  const credentials = useCredentialsStore();

  const base = () => (gatewayMode() ? gatewayBase() : endpoints.endpoints[moduleKey] || "");
  const prefix = () => (gatewayMode() ? GATEWAY_PATH_PREFIX[moduleKey] : "");
  const tokenSync = () =>
    gatewayMode() ? loadAuth()?.access_token || undefined : credentials.credentials[moduleKey] || undefined;

  return {
    async request<T = any>(path: string, opts: RequestOptions = {}): Promise<T> {
      return apiRequest<T>(base(), `${prefix()}${path}`, { token: tokenSync(), ...opts });
    },
    async sse(path: string, body: unknown, handlers: SSEHandlers, opts: { signal?: AbortSignal } = {}): Promise<void> {
      return streamSSE(base(), `${prefix()}${path}`, body, handlers, {
        token: tokenSync(),
        signal: opts.signal,
      });
    },
    async text(
      url: string,
      onChunk: (text: string) => void,
      opts: { method?: string; body?: unknown; signal?: AbortSignal } = {},
    ): Promise<void> {
      if (gatewayMode()) {
        // 网关模式：调用方用 base() 拼的直连 URL 改写为网关路径并注入登录 token
        const gw = gatewayBase();
        const direct = endpoints.endpoints[moduleKey];
        const rewritten = direct && url.startsWith(direct) ? `${gw}${prefix()}${url.slice(direct.length)}` : url;
        return streamText(rewritten, onChunk, {
          ...opts,
          headers: { Authorization: `Bearer ${tokenSync() || ""}` },
        });
      }
      return streamText(url, onChunk, opts);
    },
    base,
    token: tokenSync,
    url(path: string): string {
      return buildUrl(base(), `${prefix()}${path}`);
    },
  };
}
