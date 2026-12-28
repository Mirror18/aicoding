/** 简洁架构落地样例（Adapter / 防腐层）：后端 DTO → 领域实体。
 *
 * 负责空安全、脏枚举清洗与时间归一，防止后端字段漂移直接击穿视图层。
 */
import { normalizeStatus, type RunEntity, type RunStatus } from "../domain/status.entity";

export interface RunDto {
  id?: string;
  run_id?: string;
  workflow_id?: string;
  workflow?: string;
  status?: unknown;
  created_at?: string;
  started_at?: string;
  finished_at?: string;
  step_runs?: unknown[];
  steps?: unknown[];
  duration_ms?: number | string | null;
  error?: string | { message?: string } | null;
  error_message?: string | null;
}

export function dtoToRunEntity(dto: RunDto): RunEntity {
  const status: RunStatus = normalizeStatus(dto.status);
  const steps = dto.step_runs ?? dto.steps ?? [];
  const duration = Number(dto.duration_ms ?? 0);
  const errorText =
    typeof dto.error === "object" ? dto.error?.message ?? null : dto.error ?? dto.error_message ?? null;
  return {
    id: String(dto.id || dto.run_id || ""),
    workflowId: String(dto.workflow_id || dto.workflow || ""),
    status,
    createdAt: String(dto.created_at || dto.started_at || ""),
    stepCount: steps.length,
    durationMs: Number.isFinite(duration) && duration >= 0 ? duration : null,
    errorMessage: errorText ? String(errorText) : null,
  };
}

export function dtoListToRunEntities(raw: unknown): RunEntity[] {
  const list = Array.isArray(raw) ? raw : Array.isArray((raw as { runs?: unknown[] })?.runs)
    ? (raw as { runs: unknown[] }).runs
    : Array.isArray((raw as { items?: unknown[] })?.items)
      ? (raw as { items: unknown[] }).items
      : [];
  return list.map((item) => dtoToRunEntity(item as RunDto));
}
