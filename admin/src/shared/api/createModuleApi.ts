/** 模块 API 层通用工厂：统一生成“后端路径 → 当前微服务地址 + 凭据”的请求能力。
 *
 * 属于 MCA-Vue3 第 4 层（Infrastructure / Adapter）。
 * 各模块的 api/*.api.ts 使用本工厂定义强类型端点方法，
 * 视图层通过 composables 间接消费，绝不直接触达网络。
 */
import { useModuleClient, type ModuleClient, type ModuleKey } from "@/shared/api/moduleClient";
import type { RequestOptions } from "@/shared/api/client";

export function createModuleApi<K extends ModuleKey>(
  key: K,
): {
  client: ModuleClient;
  get: <T = any>(path: string, query?: RequestOptions["query"], opts?: RequestOptions) => Promise<T>;
  post: <T = any>(path: string, body?: unknown, opts?: RequestOptions) => Promise<T>;
  patch: <T = any>(path: string, body?: unknown, opts?: RequestOptions) => Promise<T>;
  del: <T = any>(path: string, opts?: RequestOptions) => Promise<T>;
} {
  const client = useModuleClient(key);
  return {
    client,
    get<T = any>(path: string, query?: RequestOptions["query"], opts: RequestOptions = {}): Promise<T> {
      return client.request<T>(path, { ...opts, method: "GET", query });
    },
    post<T = any>(path: string, body?: unknown, opts: RequestOptions = {}): Promise<T> {
      return client.request<T>(path, { ...opts, method: "POST", body });
    },
    patch<T = any>(path: string, body?: unknown, opts: RequestOptions = {}): Promise<T> {
      return client.request<T>(path, { ...opts, method: "PATCH", body });
    },
    del<T = any>(path: string, opts: RequestOptions = {}): Promise<T> {
      return client.request<T>(path, { ...opts, method: "DELETE" });
    },
  };
}
