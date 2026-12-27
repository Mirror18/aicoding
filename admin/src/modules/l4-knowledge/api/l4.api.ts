/** L4 API 层（基础设施与适配器层）。 */
import { createModuleApi } from "@/shared/api/createModuleApi";
import { errorMessage } from "@/shared/api/client";

const api = createModuleApi("l4");

export const l4Api = {
  listSpaces: () => api.get("/v1/spaces"),
  createSpace: (body: Record<string, unknown>) => api.post("/v1/spaces", body),
  deleteSpace: (id: string) => api.del(`/v1/spaces/${encodeURIComponent(id)}`),
  uploadDocument: (id: string, body: Record<string, unknown>) =>
    api.post(`/v1/spaces/${encodeURIComponent(id)}/documents`, body),
  mountDirectory: (id: string, body: Record<string, unknown>) =>
    api.post(`/v1/spaces/${encodeURIComponent(id)}/mount-directory`, body),
  reindexSpace: (id: string, body: Record<string, unknown>) =>
    api.post(`/v1/spaces/${encodeURIComponent(id)}/reindex`, body, { timeoutMs: 180000 }),

  listTasks: (query: Record<string, any>) => api.get("/v1/tasks", query),
  getTask: (id: string) => api.get(`/v1/tasks/${encodeURIComponent(id)}`),
  getTaskSteps: (id: string) => api.get(`/v1/tasks/${encodeURIComponent(id)}/steps`),
  getTaskEvents: (id: string) => api.get(`/v1/tasks/${encodeURIComponent(id)}/events/history`).catch(() => ({ events: [] })),
  cancelTask: (id: string) => api.post(`/v1/tasks/${encodeURIComponent(id)}/cancel`),

  searchSpaces: (body: Record<string, unknown>) => api.post("/v1/spaces/search", body),
  ragQuery: (body: Record<string, unknown>) => api.post("/v1/apps/rag/query", body),
  errorMessage,
};
