/** 宿主平台 API 适配器层（Ports & Adapters 第 4 层）。
 *
 * 统一封装所有 host/views 的后端请求：网关路径、Bearer Token、错误归一、
 * 流式读取与导出 URL。View 与 Composable 均不直接触碰 fetch/apiRequest。
 */
import {
  apiRequest,
  buildUrl,
  streamText,
  errorMessage,
  type RequestOptions,
} from "@/shared/api/client";
import { authFetch, gatewayBase, getAccessToken, loadAuth } from "@/shared/auth";
import { useModuleClient } from "@/shared/api/moduleClient";
import { useEndpointsStore, useCredentialsStore } from "@/shared/stores/env";

export { errorMessage };

export interface PlatformPort {
  request<T = any>(path: string, opts?: RequestOptions): Promise<T>;
  authGet(path: string): Promise<Response>;
  authFetch(path: string, init?: RequestInit): Promise<Response>;
  probe(url: string, init?: RequestInit): Promise<Response>;
  text(url: string, onChunk: (text: string) => void, opts?: { method?: string; body?: unknown; signal?: AbortSignal }): Promise<void>;
  upload(path: string, body: FormData): Promise<Response>;
  exportUrl(path: string): string;
  gatewayBase(): string;
  /** standalone 直连端点/凭据（仅用于独立模式，由适配器统一提供） */
  endpoint(key: string): string;
  credential(key: string): string;
}

export function usePlatformApi(): PlatformPort {
  return {
    request<T = any>(path: string, opts: RequestOptions = {}): Promise<T> {
      return apiRequest<T>(gatewayBase(), path, { token: loadAuth()?.access_token, ...opts });
    },
    authGet(path: string): Promise<Response> {
      return authFetch(path);
    },
    authFetch(path: string, init: RequestInit = {}): Promise<Response> {
      return authFetch(path, init);
    },
    probe(url: string, init: RequestInit = {}): Promise<Response> {
      return fetch(url, init);
    },
    text(url, onChunk, opts = {}): Promise<void> {
      return useModuleClient("ops").text(url, onChunk, opts);
    },
    upload(path: string, body: FormData): Promise<Response> {
      return authFetch(path, { method: "POST", body });
    },
    exportUrl(path: string): string {
      return buildUrl(gatewayBase(), path);
    },
    gatewayBase,
    endpoint(key: string): string {
      return useEndpointsStore().endpoints[key] || "";
    },
    credential(key: string): string {
      return useCredentialsStore().credentials[key] || "";
    },
  };
}
