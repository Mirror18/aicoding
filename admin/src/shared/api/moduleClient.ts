/** 基础设施层门面：统一封装各微服务的端点、凭据与流式传输装配。
 *
 * 属于 MCA-Vue3 第 4 层（Infrastructure / Adapter）：
 * 各业务模块的 `api/` 通过 useModuleClient 获取强类型的请求能力，
 * 表现层与用例层永远不直接接触 fetch / apiRequest。
 */
import {
  apiRequest,
  streamSSE,
  streamText,
  type RequestOptions,
  type SSEHandlers,
} from "./client";
import { useCredentialsStore, useEndpointsStore } from "../stores/env";

export type ModuleKey = "l0" | "l1" | "l2" | "l3" | "l4" | "l5" | "ops";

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
}

export function useModuleClient(moduleKey: ModuleKey): ModuleClient {
  const endpoints = useEndpointsStore();
  const credentials = useCredentialsStore();

  const base = () => endpoints.endpoints[moduleKey] || "";
  const token = () => credentials.credentials[moduleKey] || undefined;

  return {
    request<T = any>(path: string, opts: RequestOptions = {}): Promise<T> {
      return apiRequest<T>(base(), path, { token: token(), ...opts });
    },
    sse(path: string, body: unknown, handlers: SSEHandlers, opts: { signal?: AbortSignal } = {}): Promise<void> {
      return streamSSE(base(), path, body, handlers, { token: token(), signal: opts.signal });
    },
    text(
      url: string,
      onChunk: (text: string) => void,
      opts: { method?: string; body?: unknown; signal?: AbortSignal } = {},
    ): Promise<void> {
      return streamText(url, onChunk, opts);
    },
    base,
    token,
  };
}
