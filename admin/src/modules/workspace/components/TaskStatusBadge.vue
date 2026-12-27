<script setup lang="ts">
import { computed } from "vue";
import type { TaskStatus } from "../types";

const props = defineProps<{ status: TaskStatus | string; label?: string }>();

const badgeTone = computed<"neutral" | "info" | "success" | "warning" | "danger">(() => {
  switch (props.status) {
    case "running":
      return "info";
    case "waiting_approval":
      return "warning";
    case "completed":
      return "success";
    case "failed":
      return "danger";
    case "cancelled":
    case "pending":
    default:
      return "neutral";
  }
});

const textMap: Record<string, string> = {
  pending: "等待中",
  idle: "待就绪",
  running: "执行中",
  waiting_approval: "待审批",
  completed: "已完成",
  failed: "失败",
  cancelled: "已取消",
};

const display = computed(() => props.label || textMap[props.status] || props.status);
</script>

<template>
  <span
    class="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium transition"
    :class="[
      badgeTone === 'info' && 'bg-blue-500/15 text-blue-400 border border-blue-500/30',
      badgeTone === 'warning' && 'bg-amber-500/15 text-amber-400 border border-amber-500/30',
      badgeTone === 'success' && 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30',
      badgeTone === 'danger' && 'bg-rose-500/15 text-rose-400 border border-rose-500/30',
      badgeTone === 'neutral' && 'bg-slate-500/15 text-slate-300 border border-slate-500/20',
    ]"
  >
    <span
      v-if="status === 'running'"
      class="inline-block h-1.5 w-1.5 animate-pulse rounded-full bg-blue-400"
    />
    {{ display }}
  </span>
</template>
