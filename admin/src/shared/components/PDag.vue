<script setup lang="ts">
export interface DagNode {
  id: string;
  label: string;
  sub?: string;
  status?: string;
}
defineProps<{ nodes: DagNode[] }>();

const statusColor = (status?: string) => {
  const s = (status || "").toUpperCase();
  if (["COMPLETED", "SUCCESS", "OK"].includes(s)) return "var(--success)";
  if (["FAILED", "ERROR", "REJECTED"].includes(s)) return "var(--danger)";
  if (["RUNNING"].includes(s)) return "var(--accent)";
  if (["WAITING_APPROVAL", "SUSPENDED", "PENDING"].includes(s)) return "var(--warning)";
  return "var(--border)";
};
</script>

<template>
  <div
    class="overflow-x-auto rounded-md border p-4"
    style="border-color: var(--border); background: var(--bg)"
    role="group"
    aria-label="工作流 DAG 节点链路"
  >
    <div v-if="!nodes.length" role="status" class="text-xs gh-muted">暂无可视化节点</div>
    <div v-else class="flex min-w-max items-center gap-2">
      <template v-for="(node, i) in nodes" :key="node.id">
        <div
          class="min-w-[150px] rounded-md border px-3 py-2"
          :style="{ borderColor: statusColor(node.status), background: 'var(--panel)' }"
        >
          <div class="flex items-center justify-between gap-2 text-xs font-semibold">
            <span class="truncate">{{ node.label }}</span>
            <span
              class="inline-block h-2 w-2 rounded-full"
              :style="{ background: statusColor(node.status) }"
            />
          </div>
          <div class="mt-0.5 truncate text-meta" style="color: var(--muted)">
            {{ node.id }} · {{ node.status || "NOT_RUN" }}
          </div>
          <div v-if="node.sub" class="mt-0.5 truncate text-meta" style="color: var(--muted)">
            {{ node.sub }}
          </div>
        </div>
        <div v-if="i < nodes.length - 1" class="gh-muted text-sm">→</div>
      </template>
    </div>
  </div>
</template>
