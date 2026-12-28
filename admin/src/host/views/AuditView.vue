<script setup lang="ts">
import { onMounted, ref } from "vue";
import PBadge from "@/shared/primer/PBadge.vue";
import PButton from "@/shared/primer/PButton.vue";
import PCard from "@/shared/primer/PCard.vue";
import PTable, { type TableColumn } from "@/shared/primer/PTable.vue";
import AuditFilters from "../components/AuditFilters.vue";
import { useAuditLogs } from "../composables/useAuditLogs";

const { items, total, loading, error, cursorStack, hasMore, nextPage, prevPage } = useAuditLogs();

const columns: TableColumn[] = [
  { key: "id", label: "ID", width: "70px", mono: true },
  { key: "ts", label: "时间", width: "170px", mono: true },
  { key: "actor_id", label: "操作者", width: "130px", mono: true },
  { key: "action", label: "动作", width: "150px" },
  { key: "resource", label: "资源", width: "180px", mono: true },
  { key: "result", label: "结果", width: "90px" },
  { key: "trace_id", label: "Trace ID", width: "150px", mono: true },
];

function resultTone(result: string): "success" | "danger" | "neutral" {
  if (result === "success") return "success";
  if (result === "failure" || result === "error") return "danger";
  return "neutral";
}
</script>

<template>
  <div class="space-y-4">
    <div>
      <h2 class="gh-title">审计日志</h2>
      <p class="gh-subtitle mt-0.5">
        audit-service（append-only，PG audit 分区表）：登录、用户管理、平台操作审计流。支持多维过滤、时间范围、游标分页与 JSONL 导出。
      </p>
    </div>

    <AuditFilters />

    <PCard title="审计记录" :subtitle="`${total >= 0 ? `共 ${total} 条` : '游标翻页'} · 第 ${cursorStack.length} 页`">
      <template #actions>
        <div class="flex items-center gap-2">
          <PButton size="xs" variant="ghost" :disabled="cursorStack.length <= 1 || loading" @click="prevPage">上一页</PButton>
          <PButton size="xs" variant="ghost" :disabled="!hasMore || loading" @click="nextPage">下一页</PButton>
        </div>
      </template>
      <p v-if="error" class="gh-error-box">{{ error }}</p>
      <PTable :columns="columns" :rows="items" empty-text="暂无审计记录">
        <template #cell-result="{ row }">
          <PBadge :tone="resultTone(row.result)">{{ row.result }}</PBadge>
        </template>
        <template #cell-trace_id="{ value }">
          <span class="gh-mono text-[11px]">{{ value || "-" }}</span>
        </template>
      </PTable>
    </PCard>
  </div>
</template>
