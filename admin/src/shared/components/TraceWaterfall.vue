<script setup lang="ts">
import { computed } from "vue";
import PBadge from "@/shared/primer/PBadge.vue";

export interface SpanNode {
  span_id: string;
  parent_id: string | null;
  layer: string;
  kind: string;
  name: string;
  model?: string | null;
  status?: string;
  error?: string | null;
  ts?: string;
  latency_ms: number;
  start_offset_ms: number;
  end_offset_ms: number;
  input_tokens?: number;
  output_tokens?: number;
  cost_usd?: number;
  attrs?: Record<string, any>;
  depth: number;
  children: SpanNode[];
}

const props = defineProps<{
  tree: SpanNode[];
  totalLatencyMs: number;
}>();

const flat = computed(() => {
  const out: SpanNode[] = [];
  const walk = (nodes: SpanNode[]) => {
    for (const node of nodes) {
      out.push(node);
      if (node.children?.length) walk(node.children);
    }
  };
  walk(props.tree || []);
  return out;
});

const layerColor: Record<string, string> = {
  L0: "var(--layer-l0)",
  L1: "var(--layer-l1)",
  L2: "var(--layer-l2)",
  L3: "var(--layer-l3)",
  L4: "var(--layer-l4)",
  L5: "var(--layer-l5)",
};

function barStyle(node: SpanNode) {
  const total = Math.max(props.totalLatencyMs, node.end_offset_ms, 1);
  const left = Math.min(100, (node.start_offset_ms / total) * 100);
  const width = Math.max(1.5, Math.min(100 - left, (node.latency_ms / total) * 100));
  const color =
    node.status && !["ok", "success", "completed"].includes(node.status)
      ? "var(--danger)"
      : layerColor[node.layer] || "var(--accent)";
  return { left: `${left}%`, width: `${width}%`, background: color };
}

function statusTone(status?: string) {
  if (!status) return "neutral";
  if (["ok", "success", "completed"].includes(status)) return "success";
  if (["error", "failed"].includes(status)) return "danger";
  return "warning";
}
</script>

<template>
  <div class="rounded-md border" style="border-color: var(--border)">
    <div
      class="grid grid-cols-[minmax(300px,1.1fr)_minmax(260px,1fr)_110px] gap-2 border-b px-3 py-2 text-meta font-semibold"
      style="border-color: var(--border); background: var(--panel2); color: var(--muted)"
    >
      <span>Span（层级 / 名称 / 模型）</span>
      <span>瀑布流时间轴（相对链路起点）</span>
      <span class="text-right">耗时 / 状态</span>
    </div>
    <div class="max-h-[520px] overflow-y-auto">
      <div
        v-for="node in flat"
        :key="node.span_id"
        class="grid grid-cols-[minmax(300px,1.1fr)_minmax(260px,1fr)_110px] items-center gap-2 border-b px-3 py-1.5 text-xs last:border-b-0"
        :style="{
          borderColor: 'var(--border-soft)',
          background: node.status && !['ok', 'success', 'completed'].includes(node.status) ? 'var(--danger-bg)' : 'transparent',
        }"
      >
        <div class="flex min-w-0 items-center gap-1.5" :style="{ paddingLeft: `${node.depth * 14}px` }">
          <span class="gh-mono text-micro" style="color: var(--muted)">{{ node.depth > 0 ? "└" : "" }}</span>
          <PBadge :tone="node.layer === 'L1' ? 'purple' : node.layer === 'L0' ? 'info' : 'neutral'">
            {{ node.layer }}
          </PBadge>
          <span class="truncate font-medium" :title="`${node.kind}:${node.name}`">{{ node.name }}</span>
          <span v-if="node.model" class="gh-mono truncate text-micro gh-muted">{{ node.model }}</span>
        </div>
        <div class="relative h-4 rounded-sm" style="background: var(--bg)">
          <div class="absolute top-0.5 h-3 rounded-sm opacity-90" :style="barStyle(node)" />
        </div>
        <div class="text-right">
          <div class="gh-mono text-meta">{{ node.latency_ms.toFixed(1) }}ms</div>
          <div class="mt-0.5 flex items-center justify-end gap-1">
            <PBadge :tone="statusTone(node.status)">{{ node.status || "unknown" }}</PBadge>
          </div>
        </div>
      </div>
      <div v-if="!flat.length" class="px-4 py-6 text-center text-xs gh-muted">无可展示的 Span</div>
    </div>
  </div>
</template>
