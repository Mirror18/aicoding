/** AI 工作台与任务流程类型定义（与 L4 后端 API 契约完全对齐）。 */

export type AppType = "research" | "coding" | "rag";
export type TabKey = AppType | "spaces" | "playground";

export type TaskStatus =
  | "pending"
  | "running"
  | "waiting_approval"
  | "completed"
  | "failed"
  | "cancelled";

export type StepStatus =
  | "pending"
  | "running"
  | "waiting_approval"
  | "completed"
  | "failed";

export interface SpaceStats {
  artifacts: number;
  chunks: number;
  evidences: number;
}

export interface Space {
  id: string;
  name: string;
  space_type: "document" | "code_repo" | "web_snapshot";
  description?: string | null;
  tenant_id: string;
  is_public: boolean;
  config: Record<string, unknown>;
  created_at: string;
  updated_at: string;
  stats?: SpaceStats;
}

export interface EvidenceItem {
  id: string;
  space_id?: string | null;
  artifact_id?: string | null;
  chunk_id?: string | null;
  source_type: "web_url" | "code_file" | "doc_chunk";
  uri: string;
  title: string;
  line_start?: number | null;
  line_end?: number | null;
  snippet: string;
  confidence: number;
  created_at?: string | null;
}

export interface Citation {
  id: string;
  task_id: string;
  evidence_id: string;
  citation_index: number;
  claim_text?: string | null;
  is_verified: boolean;
  evidence?: EvidenceItem | null;
}

export interface TaskStep {
  task_id: string;
  step_id: string;
  parent_step_id?: string | null;
  step_index: number;
  step_name: string;
  step_type: string;
  status: StepStatus;
  input_payload: Record<string, unknown>;
  output_payload: Record<string, unknown>;
  tokens_used: number;
  cost_usd: number;
  latency_ms: number;
}

export interface DiffPatch {
  id: string;
  task_id: string;
  file_path: string;
  original_code_snippet?: string | null;
  modified_code_snippet?: string | null;
  unified_diff: string;
  sandbox_status: "pending" | "passed" | "failed" | "skipped";
  sandbox_output?: string | null;
  retry_count: number;
  review_status: "pending" | "approved" | "rejected";
  reviewer_comment?: string | null;
}

export interface Task {
  id: string;
  app_type: AppType;
  title: string;
  status: TaskStatus;
  input_params: Record<string, unknown>;
  output_result?: string | null;
  total_tokens: number;
  input_tokens: number;
  output_tokens: number;
  total_cost_usd: number;
  latency_ms: number;
  trace_id: string;
  error_message?: string | null;
  created_at: string;
  completed_at?: string | null;
  citations: Citation[];
}

export interface UsageMetrics {
  llm_calls: number;
  input_tokens: number;
  output_tokens: number;
  total_tokens: number;
  total_cost_usd: number;
  latency_ms?: number;
}

export type StreamEventName =
  | "task"
  | "step"
  | "evidence"
  | "metrics"
  | "spaces"
  | "subquestions"
  | "files"
  | "approval"
  | "approval_result"
  | "done";

export interface StreamEvent<N extends StreamEventName = StreamEventName> {
  event: N;
  data: Record<string, any>;
  ts: string;
}

export type ConnectionMode = "idle" | "sse" | "polling" | "closed";

export interface TaskSession {
  appType: AppType;
  taskId: string | null;
  task: Task | null;
  steps: TaskStep[];
  patches: DiffPatch[];
  subquestions: string[];
  files: string[];
  routedSpaces: string[];
  loading: boolean;
  connection: ConnectionMode;
  error: string | null;
  reviewBusy: boolean;
}

export interface SystemInfo {
  version: string;
  llm_mode: string;
  sandbox_mode: string;
  search_provider: string;
  default_model: string;
  gateway_url: string;
  agent_url: string;
  workflow_url: string;
  retrieval_top_k: number;
  usd_to_rmb_rate: number;
  trace_dir: string;
}

export interface SearchHit {
  chunk_id: string;
  space_id: string;
  uri: string;
  title: string;
  line_start?: number | null;
  line_end?: number | null;
  score: number;
  dense_score: number;
  bm25_score: number;
  content: string;
}

export interface ToastMessage {
  message: string;
  tone: "info" | "success" | "warning" | "error";
}

export interface RagThread {
  id: string;
  title: string;
  selected_space_ids: string[];
  created_at: string;
}

export interface RagMessage {
  id: string;
  role: "user" | "assistant" | "system";
  content: string;
  tokens_used?: number;
  cost_usd?: number;
  trace_id?: string;
  created_at: string;
}
