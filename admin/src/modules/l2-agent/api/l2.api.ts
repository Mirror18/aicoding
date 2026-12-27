/** L2 Agent API 层（基础设施与适配器层）。 */
import { createModuleApi } from "@/shared/api/createModuleApi";
import { errorMessage } from "@/shared/api/client";

const api = createModuleApi("l2");

export const l2Api = {
  listRuns: (query: import("@/shared/api/client").RequestOptions["query"]) => api.get("/v1/runs", query),
  getRun: (runId: string) => api.get(`/v1/runs/${encodeURIComponent(runId)}`),
  startRun: (body: Record<string, unknown>) => api.post("/v1/runs", body, { timeoutMs: 300000 }),
  cancelRun: (runId: string) => api.post(`/v1/runs/${encodeURIComponent(runId)}/cancel`),
  listMcpTools: () => api.get("/admin/mcp/tools"),
  errorMessage,
};
