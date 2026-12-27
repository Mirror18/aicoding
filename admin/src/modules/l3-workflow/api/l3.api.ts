/** L3 工作流 API 层（基础设施与适配器层）：所有 L3 后端请求集中于此。 */
import { createModuleApi } from "@/shared/api/createModuleApi";
import { errorMessage } from "@/shared/api/client";

const api = createModuleApi("l3");

export const l3Api = {
  listRuns: (status?: string) => api.get("/v1/runs", { status: status || undefined }),
  getRun: (runId: string) => api.get(`/v1/runs/${encodeURIComponent(runId)}`),
  getRunTimeline: (runId: string) =>
    api.get(`/v1/runs/${encodeURIComponent(runId)}/timeline`).catch(() => null),
  resumeRun: (runId: string) =>
    api.post(`/v1/runs/${encodeURIComponent(runId)}/resume`, undefined, { timeoutMs: 300000 }),
  cancelRun: (runId: string) => api.post(`/v1/runs/${encodeURIComponent(runId)}/cancel`),
  startRun: (workflowId: string, inputs: Record<string, unknown>) =>
    api.post(`/v1/workflows/${encodeURIComponent(workflowId)}/runs`, { inputs }, { timeoutMs: 300000 }),
  decideApproval: (runId: string, stepId: string, body: { decision: string; comment?: string; approver?: string }) =>
    api.post(
      `/v1/runs/${encodeURIComponent(runId)}/approvals/${encodeURIComponent(stepId)}`,
      body,
    ),

  listWorkflows: () => api.get("/v1/workflows"),
  getWorkflow: (workflowId: string) => api.get(`/v1/workflows/${encodeURIComponent(workflowId)}`),
  createWorkflow: (body: { yaml: string; id?: string }) => api.post("/v1/workflows", body),

  listSchedules: () => api.get("/v1/schedules"),
  createSchedule: (body: Record<string, unknown>) => api.post("/v1/schedules", body),
  scheduleAction: (scheduleId: string, act: "activate" | "pause" | "fire") =>
    api.post(`/v1/schedules/${encodeURIComponent(scheduleId)}/${act}`, undefined, { timeoutMs: 120000 }),

  errorMessage,
};
