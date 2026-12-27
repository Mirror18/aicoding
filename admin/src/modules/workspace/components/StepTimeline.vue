<script setup lang="ts">
import { computed, ref } from "vue";
import type { TaskStep } from "../types";
import TaskStatusBadge from "./TaskStatusBadge.vue";

const props = defineProps<{ steps: TaskStep[]; loading?: boolean }>();

const expanded = ref<Record<string, boolean>>({});

/** 按 parent_step_id 递归构建树并保持拓扑顺序。 */
const tree = computed(() => {
  const ordered = [...props.steps].sort((a, b) => a.step_index - b.step_index);
  const children = new Map<string, TaskStep[]>();
  for (const step of ordered) {
    if (step.parent_step_id) {
      const list = children.get(step.parent_step_id) || [];
      list.push(step);
      children.set(step.parent_step_id, list);
    }
  }
  const rows: { step: TaskStep; depth: number }[] = [];
  const visit = (step: TaskStep, depth: number, seen: Set<string>) => {
    if (seen.has(step.step_id)) return;
    seen.add(step.step_id);
    rows.push({ step, depth });
    for (const child of children.get(step.step_id) || []) {
      visit(child, depth + 1, seen);
    }
  };
  const seen = new Set<string>();
  for (const root of ordered.filter(
    (s) => !s.parent_step_id || !ordered.some((o) => o.step_id === s.parent_step_id),
  )) {
    visit(root, 0, seen);
  }
  for (const step of ordered) {
    if (!seen.has(step.step_id)) visit(step, 0, seen);
  }
  return rows;
});

const doneCount = computed(() => props.steps.filter((s) => s.status === "completed").length);
</script>

<template>
  <div class="gh-card">
    <div class="mb-3 flex items-center justify-between border-b pb-2" :style="{ borderColor: 'var(--border)' }">
      <div class="flex items-center gap-2">
        <h4 class="text-xs font-semibold uppercase tracking-wider" :style="{ color: 'var(--muted)' }">
          任务执行时间线
        </h4>
        <span v-if="steps.length" class="rounded px-1.5 py-0.5 text-[11px]" :style="{ background: 'var(--panel2)' }">
          {{ doneCount }} / {{ steps.length }}
        </span>
      </div>
      <span v-if="loading" class="animate-pulse text-[11px] text-blue-400">运行中...</span>
    </div>

    <div v-if="tree.length === 0" class="py-6 text-center text-xs" :style="{ color: 'var(--muted)' }">
      暂无执行步骤，提交任务后实时展示阶段流
    </div>

    <ol v-else class="space-y-2">
      <li
        v-for="{ step, depth } in tree"
        :key="step.step_id"
        class="rounded-md border p-2.5 transition"
        :style="{
          marginLeft: `${Math.min(depth, 3) * 16}px`,
          background: 'var(--panel2)',
          borderColor: 'var(--border)',
        }"
      >
        <button
          type="button"
          class="flex w-full flex-wrap items-center justify-between gap-2 text-left"
          @click="expanded[step.step_id] = !expanded[step.step_id]"
        >
          <div class="flex items-center gap-2">
            <span class="font-mono text-xs text-blue-400">#{{ step.step_index }}</span>
            <span class="text-xs font-semibold" :style="{ color: 'var(--text)' }">{{ step.step_name }}</span>
            <span class="rounded px-1 py-0.2 text-[10px]" :style="{ background: 'var(--bg)', color: 'var(--muted)' }">
              {{ step.step_type }}
            </span>
          </div>
          <div class="flex items-center gap-2">
            <span v-if="step.latency_ms" class="font-mono text-[11px]" :style="{ color: 'var(--muted)' }">
              {{ step.latency_ms }}ms
            </span>
            <span v-if="step.tokens_used" class="font-mono text-[11px]" :style="{ color: 'var(--muted)' }">
              {{ step.tokens_used }}tok
            </span>
            <TaskStatusBadge :status="step.status" />
          </div>
        </button>

        <p
          v-if="step.output_payload && Object.keys(step.output_payload).length && !expanded[step.step_id]"
          class="mt-1.5 truncate font-mono text-[11px]"
          :style="{ color: 'var(--muted)' }"
        >
          {{ JSON.stringify(step.output_payload).slice(0, 180) }}
        </p>

        <pre
          v-if="expanded[step.step_id]"
          class="mt-2 max-h-52 overflow-auto rounded p-2 font-mono text-[11px]"
          :style="{ background: 'var(--bg)', color: 'var(--text)' }"
        >{{ JSON.stringify({ input: step.input_payload, output: step.output_payload }, null, 2) }}</pre>
      </li>
    </ol>
  </div>
</template>
