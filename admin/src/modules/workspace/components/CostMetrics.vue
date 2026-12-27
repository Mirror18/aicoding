<script setup lang="ts">
import { computed } from "vue";
import { costRmb, cumulativeRmb, workspaceStore } from "../store";

const current = computed(() => workspaceStore.metrics.current);
const cumulative = computed(() => workspaceStore.metrics.cumulative);
const rate = computed(() => workspaceStore.systemInfo?.usd_to_rmb_rate ?? 7.2);
</script>

<template>
  <div
    class="flex flex-wrap items-center justify-between gap-3 rounded-lg border px-4 py-2.5 text-xs transition"
    :style="{ background: 'var(--panel)', borderColor: 'var(--border)' }"
  >
    <div class="flex flex-wrap items-center gap-x-5 gap-y-1.5">
      <span class="font-semibold uppercase tracking-wider text-[11px]" :style="{ color: 'var(--muted)' }">
        本次任务指标
      </span>
      <div class="flex items-center gap-1.5">
        <span :style="{ color: 'var(--muted)' }">LLM 调用:</span>
        <span class="font-semibold">{{ current.llm_calls }} 次</span>
      </div>
      <div class="flex items-center gap-1.5">
        <span :style="{ color: 'var(--muted)' }">Prompt:</span>
        <span class="font-mono font-medium">{{ current.input_tokens }}</span>
      </div>
      <div class="flex items-center gap-1.5">
        <span :style="{ color: 'var(--muted)' }">Completion:</span>
        <span class="font-mono font-medium">{{ current.output_tokens }}</span>
      </div>
      <div class="flex items-center gap-1.5">
        <span :style="{ color: 'var(--muted)' }">总 Token:</span>
        <span class="font-mono font-semibold text-blue-400">{{ current.total_tokens }}</span>
      </div>
      <div class="flex items-center gap-1.5">
        <span :style="{ color: 'var(--muted)' }">预估成本:</span>
        <span class="font-mono font-semibold text-emerald-400">
          ${{ current.total_cost_usd.toFixed(5) }}
          <span class="text-[11px] opacity-80">(¥{{ costRmb.toFixed(3) }})</span>
        </span>
      </div>
      <div v-if="current.latency_ms !== undefined && current.latency_ms > 0" class="flex items-center gap-1.5">
        <span :style="{ color: 'var(--muted)' }">耗时:</span>
        <span class="font-mono">{{ current.latency_ms }} ms</span>
      </div>
    </div>

    <div
      class="flex items-center gap-3 border-t pt-1.5 text-[11px] lg:border-l lg:border-t-0 lg:pl-4 lg:pt-0"
      :style="{ borderColor: 'var(--border)', color: 'var(--muted)' }"
    >
      <span>
        会话累计:
        <strong class="font-mono" :style="{ color: 'var(--text)' }">{{ cumulative.total_tokens }} tok</strong>
        · ${{ cumulative.total_cost_usd.toFixed(5) }} (¥{{ cumulativeRmb.toFixed(3) }})
      </span>
      <span class="rounded px-1.5 py-0.5 text-[10px]" :style="{ background: 'var(--panel2)' }">
        汇率 {{ rate }}
      </span>
    </div>
  </div>
</template>
