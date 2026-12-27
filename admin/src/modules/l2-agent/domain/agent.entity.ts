/** L2 Agent 领域层：纯 TS，轮次/工具调用/运行状态计算。 */
export type L2RunStatus = "ok" | "error" | "max_turns" | "cancelled" | "running";

export interface AgentRunEntity {
  run_id: string;
  status: L2RunStatus;
  task: string;
  model: string;
  turns: number;
  tool_calls_count: number;
  input_tokens: number;
  output_tokens: number;
  total_tokens: number;
  latency_ms: number;
  created_at: string;
  trace_id?: string;
  error?: string;
}

export function l2StatusTone(status: string): "success" | "info" | "danger" | "warning" {
  if (status === "ok") return "success";
  if (status === "running") return "info";
  if (status === "error") return "danger";
  return "warning";
}

export function toAgentRun(raw: any): AgentRunEntity {
  return {
    run_id: String(raw?.run_id || ""),
    status: raw?.status || "running",
    task: String(raw?.task || ""),
    model: String(raw?.model || ""),
    turns: Number(raw?.turns ?? 0),
    tool_calls_count: Number(raw?.tool_calls_count ?? 0),
    input_tokens: Number(raw?.usage?.input_tokens ?? raw?.input_tokens ?? 0),
    output_tokens: Number(raw?.usage?.output_tokens ?? raw?.output_tokens ?? 0),
    total_tokens: Number(raw?.usage?.total_tokens ?? 0),
    latency_ms: Number(raw?.latency_ms ?? 0),
    created_at: String(raw?.created_at || ""),
    trace_id: raw?.trace_id || undefined,
    error: raw?.error || undefined,
  };
}

export function toAgentRuns(raw: any): AgentRunEntity[] {
  return (raw?.runs || []).map(toAgentRun).map((r: AgentRunEntity) => ({
    ...r,
    total_tokens: r.total_tokens || r.input_tokens + r.output_tokens,
  }));
}

export function prettyJson(raw: unknown): string {
  if (raw === null || raw === undefined) return "";
  if (typeof raw === "string") {
    try {
      return JSON.stringify(JSON.parse(raw), null, 2);
    } catch {
      return raw;
    }
  }
  return JSON.stringify(raw, null, 2);
}
