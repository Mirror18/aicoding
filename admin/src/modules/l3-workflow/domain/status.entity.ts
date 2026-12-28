/** 简洁架构落地样例（Domain 层）：状态机断言与纯计算，零框架/网络依赖。
 *
 * 依据 docs/adr/0002 与 docs/frontend/api-contract-design.md：
 * Domain 层为前端核心资产，可脱离 Vue 与浏览器在 Node 环境直接单测。
 */
export type RunStatus = "PENDING" | "RUNNING" | "SUSPENDED" | "SUCCEEDED" | "FAILED" | "CANCELLED";

export interface RunEntity {
  id: string;
  workflowId: string;
  status: RunStatus;
  createdAt: string;
  stepCount: number;
  durationMs: number | null;
  errorMessage: string | null;
}

export const TERMINAL_STATUSES: readonly RunStatus[] = ["SUCCEEDED", "FAILED", "CANCELLED"];

export function isTerminal(status: RunStatus): boolean {
  return TERMINAL_STATUSES.includes(status);
}

export function canResume(status: RunStatus): boolean {
  return status === "SUSPENDED" || status === "FAILED";
}

export function canCancel(status: RunStatus): boolean {
  return status === "PENDING" || status === "RUNNING" || status === "SUSPENDED";
}

/** 将任意后端状态字符串归一为受控枚举，避免脏值渗入视图层。 */
export function normalizeStatus(raw: unknown): RunStatus {
  const upper = String(raw ?? "").toUpperCase();
  const allowed: RunStatus[] = ["PENDING", "RUNNING", "SUSPENDED", "SUCCEEDED", "FAILED", "CANCELLED"];
  return allowed.find((s) => s === upper) || "PENDING";
}

export function summarizeRuns(runs: RunEntity[]): {
  total: number;
  active: number;
  suspended: number;
  succeeded: number;
  failed: number;
  avgDurationMs: number | null;
} {
  const durations = runs.map((r) => r.durationMs).filter((d): d is number => typeof d === "number" && d >= 0);
  return {
    total: runs.length,
    active: runs.filter((r) => r.status === "PENDING" || r.status === "RUNNING").length,
    suspended: runs.filter((r) => r.status === "SUSPENDED").length,
    succeeded: runs.filter((r) => r.status === "SUCCEEDED").length,
    failed: runs.filter((r) => r.status === "FAILED" || r.status === "CANCELLED").length,
    avgDurationMs: durations.length ? Math.round(durations.reduce((a, b) => a + b, 0) / durations.length) : null,
  };
}
