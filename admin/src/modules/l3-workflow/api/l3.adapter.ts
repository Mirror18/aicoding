/** L3 防腐适配器层：把后端原始 DTO 清洗为前端安全领域实体。 */
import type { RunEntity, StepEntity } from "../domain/run.entity";

export function toRunEntity(raw: any): RunEntity {
  return {
    run_id: String(raw?.run_id || ""),
    workflow_id: String(raw?.workflow_id || ""),
    status: raw?.status || "PENDING",
    current_step: raw?.current_step || undefined,
    trace_id: raw?.trace_id || undefined,
    created_at: raw?.created_at || undefined,
    error: raw?.error || undefined,
  };
}

export function toRunEntities(raw: any): RunEntity[] {
  return (raw?.runs || []).map(toRunEntity);
}

export function toStepEntities(raw: any): StepEntity[] {
  return (raw?.steps || []).map((s: any) => ({
    step_id: String(s?.step_id || ""),
    step_type: s?.step_type || undefined,
    status: String(s?.status || "PENDING"),
    attempt: s?.attempt !== undefined ? Number(s.attempt) : undefined,
    started_at: s?.started_at || undefined,
    finished_at: s?.finished_at || undefined,
    duration_ms: s?.duration_ms !== undefined ? Number(s.duration_ms) : null,
    output: s?.output && typeof s.output === "object" ? s.output : undefined,
    error: s?.error || undefined,
  }));
}

export function formatTimestamp(ts?: string): string {
  return String(ts || "").replace("T", " ").replace("Z", "").slice(0, 19);
}
