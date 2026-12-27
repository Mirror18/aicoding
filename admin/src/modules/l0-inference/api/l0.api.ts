/** L0 API 层（基础设施与适配器层）：模型资产、引擎指标与流式推理。 */
import { createModuleApi } from "@/shared/api/createModuleApi";
import { errorMessage, type SSEHandlers } from "@/shared/api/client";

const api = createModuleApi("l0");

export const l0Api = {
  listModels: () => api.get("/v1/models"),
  getMetrics: () => api.get("/admin/metrics"),
  streamChat: (path: string, body: unknown, handlers: SSEHandlers, opts?: { signal?: AbortSignal }) =>
    api.client.sse(path, body, handlers, opts),
  base: api.client.base,
  token: api.client.token,
  errorMessage,
};
