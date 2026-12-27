<script setup lang="ts">
import { onMounted } from "vue";
import PBadge from "@/shared/primer/PBadge.vue";
import PButton from "@/shared/primer/PButton.vue";
import PCard from "@/shared/primer/PCard.vue";
import PFormField from "@/shared/primer/PFormField.vue";
import PTable, { type TableColumn } from "@/shared/primer/PTable.vue";
import PPagination from "@/shared/primer/PPagination.vue";
import { useClientPagination } from "@/shared/hooks/usePagination";
import { useRunList, useRunDetail, useRunStarter } from "../composables/useRuns";
import { formatTimestamp } from "../api/l3.adapter";
import { runStatusTone } from "../domain/run.entity";
import RunDetailDrawer from "../components/RunDetailDrawer.vue";
import RunStartModal from "../components/RunStartModal.vue";

const { runs, loading, error, notice, statusFilter, showNotice, load } = useRunList();
const detail = useRunDetail(showNotice);
const starter = useRunStarter(showNotice, async (runId) => {
  await load();
  await detail.openDetail(runId);
});
const { page, pageSize, total, pagedList } = useClientPagination(runs, 10);

const runColumns: TableColumn[] = [
  { key: "run_id", label: "Run ID", width: "190px", mono: true },
  { key: "workflow_id", label: "工作流", width: "160px", mono: true },
  { key: "status", label: "状态", width: "110px" },
  { key: "current_step", label: "当前步骤", width: "120px" },
  { key: "trace_id", label: "Trace", width: "160px", mono: true },
  { key: "created_at", label: "创建时间", width: "150px", mono: true },
  { key: "actions", label: "操作", width: "90px" },
];

onMounted(async () => {
  await load();
  await starter.loadWorkflows();
});
</script>

<template>
  <div class="space-y-4">
    <div class="flex flex-wrap items-end justify-between gap-2">
      <div class="flex flex-wrap items-end gap-2">
        <PFormField label="状态过滤">
          <select v-model="statusFilter" class="gh-select" style="width: 150px" @change="load()">
            <option value="">全部</option>
            <option v-for="s in ['PENDING', 'RUNNING', 'SUSPENDED', 'COMPLETED', 'FAILED', 'CANCELLED']" :key="s" :value="s">{{ s }}</option>
          </select>
        </PFormField>
        <PButton size="sm" :loading="loading" @click="load()">刷新</PButton>
      </div>
      <PButton variant="accent" size="sm" @click="starter.startOpen.value = true">+ 触发工作流运行</PButton>
    </div>

    <div v-if="error || starter.error.value || detail.error.value" class="gh-error-box">
      {{ error || starter.error.value || detail.error.value }}
    </div>
    <div v-if="notice" class="gh-success-box">{{ notice }}</div>

    <PCard title="运行实例列表" subtitle="GET /v1/runs · 点击 Run ID 打开抽屉弹窗查看 DAG 与执行步骤">
      <PTable :columns="runColumns" :rows="pagedList" row-key="run_id" empty-text="暂无运行记录">
        <template #cell-run_id="{ row }">
          <button class="gh-mono underline text-blue-400 hover:text-blue-300 transition text-left cursor-pointer" @click="detail.openDetail(row.run_id)">
            {{ row.run_id }}
          </button>
        </template>
        <template #cell-status="{ row }">
          <button class="cursor-pointer" @click="detail.openDetail(row.run_id)">
            <PBadge :tone="runStatusTone(row.status)">{{ row.status }}</PBadge>
          </button>
        </template>
        <template #cell-created_at="{ row }">
          <span class="gh-mono text-[11px]">{{ formatTimestamp(row.created_at) }}</span>
        </template>
        <template #cell-actions="{ row }">
          <button class="gh-btn gh-btn-sm !py-0.5 !px-2 text-[11px]" @click="detail.openDetail(row.run_id)">详情 ↗</button>
        </template>
      </PTable>

      <PPagination
        v-if="total > 0"
        v-model:page="page"
        v-model:pageSize="pageSize"
        :total="total"
        :page-sizes="[10, 20, 50]"
      />
    </PCard>

    <RunDetailDrawer
      v-model="detail.drawerOpen.value"
      :run-id="detail.selectedRunId.value"
      :detail="detail.detail.value"
      :detail-loading="detail.detailLoading.value"
      :dag-nodes="detail.dagNodes.value"
      :pending-approvals="detail.pendingApprovals.value"
      :steps="detail.steps.value"
      :timeline="detail.timeline.value"
      @refresh="detail.openDetail(detail.selectedRunId.value)"
      @resume="detail.resumeRun()"
      @cancel="detail.cancelRun()"
    />

    <RunStartModal
      v-model="starter.startOpen.value"
      :workflows="starter.workflows.value"
      :workflow-id="starter.startForm.workflow_id"
      :starting="starter.starting.value"
      :input-mode="starter.inputMode.value"
      :param-items="starter.paramItems.value"
      :raw-inputs-json="starter.rawInputsJson.value"
      :json-error="starter.jsonError.value"
      @update:workflow-id="starter.startForm.workflow_id = $event"
      @update:input-mode="starter.inputMode.value = $event"
      @add-param="starter.addParam()"
      @remove-param="starter.removeParam($event)"
      @sync="starter.syncParamsToJson()"
      @json-input="starter.onJsonInput($event)"
      @preset="starter.applyPreset($event)"
      @submit="starter.startRun()"
    />
  </div>
</template>
