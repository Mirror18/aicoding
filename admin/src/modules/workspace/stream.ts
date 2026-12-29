/** Workspace 任务 SSE 事件归约器：把事件流合并进会话状态。 */

import { applyMetricsSnapshot } from "./metrics";
import { workspaceStore } from "./state";
import type { Citation, DiffPatch, StreamEvent, TaskSession } from "./types";

export function upsertStep(session: TaskSession, data: Record<string, any>) {
  const id = String(data.step_id || "");
  if (!id) return;
  const next: TaskSession["steps"][number] = {
    task_id: String(data.task_id || session.taskId || ""),
    step_id: id,
    parent_step_id: data.parent_step_id ?? null,
    step_index: Number(data.step_index ?? 0),
    step_name: String(data.step_name || ""),
    step_type: String(data.step_type || ""),
    status: data.status || "pending",
    input_payload: data.input_payload || {},
    output_payload: data.output_payload || {},
    tokens_used: Number(data.tokens_used ?? 0),
    cost_usd: Number(data.cost_usd ?? 0),
    latency_ms: Number(data.latency_ms ?? 0),
  };
  const idx = session.steps.findIndex((s) => s.step_id === id);
  if (idx >= 0) session.steps[idx] = next;
  else session.steps.push(next);
}

export function upsertPatch(session: TaskSession, data: Record<string, any>) {
  const patch: DiffPatch = {
    id: String(data.id || `${session.taskId}:${data.file_path || ""}`),
    task_id: String(data.task_id || session.taskId || ""),
    file_path: String(data.file_path || ""),
    original_code_snippet: data.original_code_snippet ?? null,
    modified_code_snippet: data.modified_code_snippet ?? null,
    unified_diff: String(data.unified_diff || ""),
    sandbox_status: data.sandbox_status || "pending",
    sandbox_output: data.sandbox_output ?? null,
    retry_count: Number(data.retry_count ?? 0),
    review_status: data.review_status || "pending",
    reviewer_comment: data.reviewer_comment ?? null,
  };
  const idx = session.patches.findIndex(
    (p) => p.id === patch.id || (p.file_path && p.file_path === patch.file_path),
  );
  if (idx >= 0) session.patches[idx] = patch;
  else session.patches.push(patch);
}

export function reduceEvent(session: TaskSession, event: StreamEvent) {
  const { data } = event;
  switch (event.event) {
    case "task":
      if (data && typeof data === "object") {
        session.task = {
          id: String(data.id || session.taskId || ""),
          app_type: session.appType,
          title: String(data.title || ""),
          status: data.status || "pending",
          input_params: data.input_params || {},
          output_result: data.output_result ?? session.task?.output_result ?? null,
          total_tokens: Number(data.total_tokens ?? 0),
          input_tokens: Number(data.input_tokens ?? 0),
          output_tokens: Number(data.output_tokens ?? 0),
          total_cost_usd: Number(data.total_cost_usd ?? 0),
          latency_ms: Number(data.latency_ms ?? 0),
          trace_id: String(data.trace_id || ""),
          error_message: data.error_message ?? null,
          created_at: data.created_at || new Date().toISOString(),
          completed_at: data.completed_at ?? null,
          citations: data.citations || session.task?.citations || [],
        };
        if (session.task.citations.length) {
          workspaceStore.drawer.citations = session.task.citations;
        }
      }
      break;
    case "step":
      upsertStep(session, data);
      break;
    case "evidence":
      if (data) {
        const citation: Citation = {
          id: String(data.citation_id || data.id || `cit-${Date.now()}`),
          task_id: session.taskId || "",
          evidence_id: String(data.evidence_id || data.id || ""),
          citation_index: Number(data.citation_index ?? data.index ?? 1),
          claim_text: data.claim_text ?? null,
          is_verified: Boolean(data.is_verified ?? true),
          evidence: data.evidence || data,
        };
        const list = workspaceStore.drawer.citations;
        const existing = list.findIndex((c) => c.citation_index === citation.citation_index);
        if (existing >= 0) list[existing] = citation;
        else list.push(citation);
        if (session.task) session.task.citations = list;
      }
      break;
    case "metrics":
      applyMetricsSnapshot(data);
      break;
    case "spaces":
      if (Array.isArray(data.routed_space_ids)) {
        session.routedSpaces = data.routed_space_ids;
      }
      break;
    case "subquestions":
      if (Array.isArray(data.subquestions)) {
        session.subquestions = data.subquestions;
      }
      break;
    case "files":
      if (Array.isArray(data.files)) {
        session.files = data.files;
      }
      break;
    case "approval":
      upsertPatch(session, data);
      if (session.task) session.task.status = "waiting_approval";
      break;
    case "approval_result":
      upsertPatch(session, data);
      if (session.task && data.task_status) session.task.status = data.task_status;
      break;
    case "done":
      session.loading = false;
      session.connection = "closed";
      if (session.task) {
        session.task.status = data.status || session.task.status || "completed";
        if (data.output_result) session.task.output_result = data.output_result;
      }
      break;
  }
}
