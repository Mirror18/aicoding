/** Workspace 用量指标累计逻辑。 */

import { emptyMetrics, workspaceStore } from "./state";
import type { UsageMetrics } from "./types";

export function sumMetrics(list: UsageMetrics[]): UsageMetrics {
  return list.reduce<UsageMetrics>(
    (acc, item) => ({
      llm_calls: acc.llm_calls + item.llm_calls,
      input_tokens: acc.input_tokens + item.input_tokens,
      output_tokens: acc.output_tokens + item.output_tokens,
      total_tokens: acc.total_tokens + item.total_tokens,
      total_cost_usd: acc.total_cost_usd + item.total_cost_usd,
      latency_ms: item.latency_ms ?? acc.latency_ms,
    }),
    emptyMetrics(),
  );
}

export function refreshCumulative() {
  workspaceStore.metrics.cumulative = sumMetrics([
    workspaceStore.metrics.sessionBaseline,
    workspaceStore.metrics.current,
  ]);
}

export function beginTaskMetrics() {
  workspaceStore.metrics.sessionBaseline = sumMetrics([
    workspaceStore.metrics.sessionBaseline,
    workspaceStore.metrics.current,
  ]);
  workspaceStore.metrics.current = emptyMetrics();
  refreshCumulative();
}

export function applyMetricsSnapshot(data: Record<string, any>) {
  workspaceStore.metrics.current = {
    llm_calls: Number(data.llm_calls ?? workspaceStore.metrics.current.llm_calls),
    input_tokens: Number(data.input_tokens ?? workspaceStore.metrics.current.input_tokens),
    output_tokens: Number(data.output_tokens ?? workspaceStore.metrics.current.output_tokens),
    total_tokens: Number(data.total_tokens ?? workspaceStore.metrics.current.total_tokens),
    total_cost_usd: Number(data.total_cost_usd ?? workspaceStore.metrics.current.total_cost_usd),
    latency_ms: Number(data.latency_ms ?? workspaceStore.metrics.current.latency_ms ?? 0),
  };
  refreshCumulative();
}
