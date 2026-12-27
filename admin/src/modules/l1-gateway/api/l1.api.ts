/** L1 API 层（基础设施与适配器层）：Key 资产、用量报表与路由策略。 */
import { createModuleApi } from "@/shared/api/createModuleApi";
import { errorMessage } from "@/shared/api/client";

const api = createModuleApi("l1");

export const l1Api = {
  listKeys: () => api.get("/admin/keys"),
  issueKey: (body: Record<string, unknown>) => api.post("/admin/keys", body),
  toggleKey: (id: string, status: string) => api.patch(`/admin/keys/${encodeURIComponent(id)}`, { status }),
  revokeKey: (id: string) => api.del(`/admin/keys/${encodeURIComponent(id)}`),
  getUsage: (query: Record<string, any>) => api.get("/admin/usage", query),
  getRouting: () => api.get("/admin/routing"),
  updateRouting: (body: Record<string, unknown>) => api.patch("/admin/routing", body),
  getBackends: () => api.get("/admin/backends"),
  getPresets: () => api.get("/admin/backend-presets"),
  errorMessage,
  raw: (path: string, opts: Record<string, any> = {}) => api.client.request(path, opts),
};
