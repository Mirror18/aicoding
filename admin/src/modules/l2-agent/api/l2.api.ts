/** L2 Agent API 层（基础设施与适配器层）。 */
import { createModuleApi } from "@/shared/api/createModuleApi";
import { errorMessage } from "@/shared/api/client";

export interface McpServerDto {
  name: string;
  transport: string;
  connected: boolean;
  unavailable?: boolean;
  enabled?: boolean;
  sandbox?: boolean;
}

export interface McpToolDto {
  canonical_name: string;
  server: string;
  tool: string;
  description?: string;
  parameters?: Record<string, any>;
}

const api = createModuleApi("l2");

export const l2Api = {
  listRuns: (query: import("@/shared/api/client").RequestOptions["query"]) => api.get("/v1/runs", query),
  getRun: (runId: string) => api.get(`/v1/runs/${encodeURIComponent(runId)}`),
  startRun: (body: Record<string, unknown>) => api.post("/v1/runs", body, { timeoutMs: 300000 }),
  cancelRun: (runId: string) => api.post(`/v1/runs/${encodeURIComponent(runId)}/cancel`),
  listMcpTools: () => api.get("/admin/mcp/tools"),
  errorMessage,
  raw: (path: string, opts: Record<string, any> = {}) => api.client.request(path, opts),
};
