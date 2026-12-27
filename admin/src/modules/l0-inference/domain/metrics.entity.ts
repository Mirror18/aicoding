/** L0 推理引擎领域层：纯 TS，指标清洗与历史序列维护。 */
export interface L0MetricsEntity {
  kv_utilization_pct: number;
  kv_used_blocks: number | null;
  kv_num_blocks: number | null;
  kv_block_size: number | null;
  scheduler_running: number | null;
  scheduler_waiting: number | null;
  avg_ttft_ms: number | null;
  tokens_per_s: number | null;
  model: string | null;
  raw: any;
}

export function toL0Metrics(raw: any): L0MetricsEntity {
  return {
    kv_utilization_pct: Math.round((raw?.kv_cache?.utilization ?? 0) * 1000) / 10,
    kv_used_blocks: raw?.kv_cache?.used_blocks ?? null,
    kv_num_blocks: raw?.kv_cache?.num_blocks ?? null,
    kv_block_size: raw?.kv_cache?.block_size ?? null,
    scheduler_running: raw?.scheduler?.running ?? null,
    scheduler_waiting: raw?.scheduler?.waiting ?? null,
    avg_ttft_ms: raw?.requests?.avg_ttft_ms ?? null,
    tokens_per_s: raw?.requests?.tokens_per_s ?? null,
    model: raw?.model ?? null,
    raw: raw || {},
  };
}

export function pushSample(arr: number[], value: number | null | undefined, maxLen = 40): void {
  if (value === null || value === undefined || Number.isNaN(value)) return;
  arr.push(Number(value));
  if (arr.length > maxLen) arr.shift();
}
