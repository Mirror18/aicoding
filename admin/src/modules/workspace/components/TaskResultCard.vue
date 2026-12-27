<script setup lang="ts">
import { computed } from "vue";
import type { TaskSession } from "../types";
import MarkdownView from "./MarkdownView.vue";
import TaskStatusBadge from "./TaskStatusBadge.vue";

const props = defineProps<{
  session: TaskSession;
  reportUrl?: string | null;
  title?: string;
}>();

const emit = defineEmits<{
  (e: "cancel"): void;
}>();

const canCancel = computed(() =>
  ["pending", "running", "waiting_approval"].includes(props.session.task?.status || ""),
);

const connectionLabel: Record<string, string> = {
  idle: "待连接",
  sse: "SSE 实时流",
  polling: "轮询回退",
  closed: "已就绪",
};
</script>

<template>
  <div
    v-if="session.task || session.error"
    class="rounded-lg border p-4 transition"
    :style="{ background: 'var(--panel)', borderColor: 'var(--border)' }"
  >
    <div class="mb-3 flex flex-wrap items-center justify-between gap-2 border-b pb-2.5" :style="{ borderColor: 'var(--border)' }">
      <div class="flex flex-wrap items-center gap-2">
        <h4 v-if="title" class="text-sm font-semibold" :style="{ color: 'var(--text)' }">{{ title }}</h4>
        <TaskStatusBadge :status="session.task?.status || 'failed'" />
        <span v-if="session.task" class="gh-mono text-xs" :style="{ color: 'var(--muted)' }">
          任务: {{ session.task.id.slice(0, 12) }}...
        </span>
        <span v-if="session.task?.trace_id" class="gh-mono text-xs" :style="{ color: 'var(--muted)' }">
          trace: {{ session.task.trace_id.slice(0, 8) }}
        </span>
        <span v-if="session.task?.citations?.length" class="text-xs text-blue-400">
          关联引用: {{ session.task.citations.length }} 条
        </span>
        <span
          v-if="session.connection !== 'idle'"
          class="rounded px-1.5 py-0.5 text-[10px]"
          :style="{ background: 'var(--panel2)', color: 'var(--muted)' }"
          title="数据订阅状态"
        >
          {{ connectionLabel[session.connection] || session.connection }}
        </span>
      </div>

      <div class="flex items-center gap-2">
        <a
          v-if="reportUrl && session.task?.status === 'completed'"
          :href="reportUrl"
          target="_blank"
          rel="noreferrer"
          class="gh-btn gh-btn-sm text-blue-400 hover:text-blue-300"
        >
          ↓ 导出 Markdown 长报告
        </a>
        <button
          v-if="canCancel"
          class="gh-btn gh-btn-danger gh-btn-sm"
          @click="emit('cancel')"
        >
          取消执行
        </button>
      </div>
    </div>

    <!-- 错误反馈框 -->
    <div
      v-if="session.error"
      class="mb-3 rounded-md border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-300"
    >
      {{ session.error }}
    </div>

    <!-- 正文结果 -->
    <div v-if="session.task?.output_result" class="p-1">
      <MarkdownView :text="session.task.output_result" />
    </div>
    <div v-else-if="session.loading" class="py-8 text-center text-xs" :style="{ color: 'var(--muted)' }">
      <span class="inline-block animate-pulse">正在执行任务，实时同步子步骤与检索证据...</span>
    </div>
    <div v-else-if="!session.error" class="py-6 text-center text-xs" :style="{ color: 'var(--muted)' }">
      任务执行完毕，无直接文本输出。
    </div>
  </div>
</template>
