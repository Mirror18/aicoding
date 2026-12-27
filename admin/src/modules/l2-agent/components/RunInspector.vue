<script setup lang="ts">
import { computed } from "vue";
import PBadge from "@/shared/primer/PBadge.vue";
import PButton from "@/shared/primer/PButton.vue";
import PCard from "@/shared/primer/PCard.vue";

const props = defineProps<{ detail: any; loading?: boolean }>();
const emit = defineEmits<{ (e: "cancel", runId: string): void; (e: "refresh", runId: string): void }>();

const run = computed(() => props.detail?.run || props.detail || null);
const turns = computed(() => props.detail?.turns_detail || props.detail?.turns || []);
const toolCalls = computed(() => props.detail?.tool_calls || []);

const statusTone = computed(() => {
  const s = run.value?.status;
  if (s === "ok") return "success";
  if (s === "running") return "info";
  if (s === "cancelled" || s === "max_turns") return "warning";
  return "danger";
});

function toolsForTurn(turnIndex: number) {
  return toolCalls.value.filter((tc: any) => Number(tc.turn_index ?? tc.turn) === Number(turnIndex));
}

function pretty(raw: any) {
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
</script>

<template>
  <div v-if="run" class="space-y-4">
    <PCard :title="`Run ${run.run_id}`" :subtitle="`trace=${run.trace_id || '—'} · model=${run.model || '—'}`">
      <template #actions>
        <PBadge :tone="statusTone">{{ run.status }}</PBadge>
        <PButton v-if="run.status === 'running'" size="sm" variant="danger" @click="emit('cancel', run.run_id)">Cancel 中止</PButton>
        <PButton size="sm" :loading="loading" @click="emit('refresh', run.run_id)">刷新</PButton>
      </template>
      <div class="grid gap-3 md:grid-cols-4">
        <div class="rounded-md border p-2" style="border-color: var(--border)">
          <div class="gh-subtitle">轮次 turns</div>
          <div class="text-lg font-semibold">{{ run.turns ?? turns.length }}</div>
        </div>
        <div class="rounded-md border p-2" style="border-color: var(--border)">
          <div class="gh-subtitle">工具调用</div>
          <div class="text-lg font-semibold">{{ run.tool_calls_count ?? toolCalls.length }}</div>
        </div>
        <div class="rounded-md border p-2" style="border-color: var(--border)">
          <div class="gh-subtitle">Token (in/out)</div>
          <div class="text-lg font-semibold">
            {{ run.usage?.input_tokens ?? run.input_tokens ?? 0 }} / {{ run.usage?.output_tokens ?? run.output_tokens ?? 0 }}
          </div>
        </div>
        <div class="rounded-md border p-2" style="border-color: var(--border)">
          <div class="gh-subtitle">总耗时</div>
          <div class="text-lg font-semibold">{{ Number(run.latency_ms || 0).toFixed(1) }} ms</div>
        </div>
      </div>
      <div v-if="run.error" class="gh-error-box mt-3">error: {{ run.error }}</div>
      <div v-if="run.task" class="mt-3 text-xs">
        <div class="gh-label">任务 Task</div>
        <div class="gh-code">{{ run.task }}</div>
      </div>
      <div v-if="run.final_answer" class="mt-3">
        <div class="gh-label">Final Answer</div>
        <pre class="gh-code">{{ run.final_answer }}</pre>
      </div>
    </PCard>

    <PCard title="多轮思考与工具执行时间轴" :subtitle="`${turns.length} 轮 · ${toolCalls.length} 次工具调用`">
      <div v-if="!turns.length && !toolCalls.length" class="gh-empty">暂无轮次明细</div>
      <div v-for="(t, idx) in turns" :key="t.turn_index ?? idx" class="mb-3 rounded-md border p-3" style="border-color: var(--border)">
        <div class="mb-2 flex flex-wrap items-center gap-2 text-xs">
          <PBadge tone="info">Turn {{ t.turn_index ?? t.turn ?? idx + 1 }}</PBadge>
          <PBadge :tone="t.finish_reason === 'stop' ? 'success' : 'neutral'">finish: {{ t.finish_reason || "—" }}</PBadge>
          <span class="gh-mono gh-muted">in={{ t.input_tokens ?? 0 }} out={{ t.output_tokens ?? 0 }}</span>
          <span class="gh-mono gh-muted">{{ Number(t.latency_ms || 0).toFixed(1) }}ms</span>
          <span class="gh-mono gh-muted">{{ t.created_at }}</span>
        </div>
        <div class="gh-label">Thought / Assistant Content</div>
        <pre class="gh-code max-h-64">{{ t.assistant_content || "（本轮无文本内容，仅发起工具调用）" }}</pre>

        <template v-if="toolsForTurn(t.turn_index ?? t.turn ?? idx + 1).length">
          <div class="gh-label mt-3">Tool Calls（参数 → 返回值）</div>
          <div
            v-for="tc in toolsForTurn(t.turn_index ?? t.turn ?? idx + 1)"
            :key="tc.call_id || tc.created_at"
            class="mb-2 rounded-md border p-2"
            :style="{ borderColor: tc.is_error || tc.denied ? 'var(--danger)' : 'var(--border)' }"
          >
            <div class="flex flex-wrap items-center gap-2 text-xs">
              <PBadge tone="purple">{{ tc.server }}.{{ tc.tool }}</PBadge>
              <span class="gh-mono gh-muted">{{ tc.call_id }}</span>
              <PBadge v-if="tc.denied" tone="danger">denied</PBadge>
              <PBadge v-if="tc.is_error" tone="danger">is_error</PBadge>
              <span class="gh-mono gh-muted">{{ Number(tc.latency_ms || 0).toFixed(1) }}ms</span>
            </div>
            <div class="mt-2 grid gap-2 md:grid-cols-2">
              <div>
                <div class="gh-hint">arguments</div>
                <pre class="gh-code max-h-40">{{ pretty(tc.arguments ?? tc.arguments_json) }}</pre>
              </div>
              <div>
                <div class="gh-hint">output</div>
                <pre class="gh-code max-h-40">{{ tc.result ?? tc.result_text ?? "" }}</pre>
              </div>
            </div>
          </div>
        </template>
      </div>

      <template v-if="!turns.length && toolCalls.length">
        <div class="gh-label">Tool Calls</div>
        <pre class="gh-code">{{ pretty(toolCalls) }}</pre>
      </template>
    </PCard>
  </div>
</template>
