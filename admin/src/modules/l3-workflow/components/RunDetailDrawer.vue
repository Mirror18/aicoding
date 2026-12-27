/** L3 展现组件：运行实例详情抽屉（DAG 拓扑 + 步骤时间线 + 续跑控制）。 */
<script setup lang="ts">
import PBadge from "@/shared/primer/PBadge.vue";
import PButton from "@/shared/primer/PButton.vue";
import PTable, { type TableColumn } from "@/shared/primer/PTable.vue";
import { PDrawer } from "@/shared/widgets";
import PDag from "@/shared/components/PDag.vue";
import POcticon from "@/shared/primer/POcticon.vue";
import { runStatusTone, stepStatusTone } from "../domain/run.entity";
import { formatTimestamp } from "../api/l3.adapter";

defineProps<{
  modelValue: boolean;
  runId: string;
  detail: any;
  detailLoading: boolean;
  dagNodes: any[];
  pendingApprovals: any[];
  steps: any[];
  timeline: any;
}>();

const emit = defineEmits<{
  (e: "update:modelValue", val: boolean): void;
  (e: "refresh"): void;
  (e: "resume"): void;
  (e: "cancel"): void;
}>();

const stepColumns: TableColumn[] = [
  { key: "step_id", label: "步骤", width: "140px", mono: true },
  { key: "step_type", label: "类型", width: "90px" },
  { key: "attempt", label: "尝试", width: "56px", align: "right" },
  { key: "status", label: "状态", width: "130px" },
  { key: "started_at", label: "开始", width: "150px", mono: true },
  { key: "finished_at", label: "结束", width: "150px", mono: true },
  { key: "duration_ms", label: "耗时", width: "80px", align: "right", mono: true },
];
</script>

<template>
  <PDrawer
    :model-value="modelValue"
    :title="`运行详情 · ${runId}`"
    :subtitle="detail?.run ? `workflow=${detail.run.workflow_id} · status=${detail.run.status} · trace=${detail.run.trace_id}` : '工作流运行实例执行轨迹与上下文'"
    width="820px"
    @update:model-value="emit('update:modelValue', $event)"
  >
    <div v-if="detailLoading && !detail" class="gh-empty py-12">
      <POcticon name="refresh" class="gh-spin text-2xl" :size="24" />
      <span class="mt-2 text-xs">正在重组 DAG 拓扑与执行时间线…</span>
    </div>

    <div v-else-if="detail" class="space-y-4">
      <div class="flex flex-wrap items-center justify-between gap-2 p-3 rounded-md border" :style="{ borderColor: 'var(--border)', background: 'var(--panel2)' }">
        <div class="flex flex-wrap items-center gap-2">
          <PBadge :tone="runStatusTone(detail.run.status)">{{ detail.run.status }}</PBadge>
          <span class="text-xs text-[var(--muted)]">当前步骤:</span>
          <span class="gh-mono font-semibold text-xs">{{ detail.run.current_step || "—" }}</span>
          <PBadge v-if="pendingApprovals.length" tone="warning">等待审批 ({{ pendingApprovals.length }})</PBadge>
        </div>
        <div class="flex items-center gap-2">
          <PButton size="sm" :loading="detailLoading" @click="emit('refresh')">刷新</PButton>
          <PButton
            v-if="detail?.run && !['COMPLETED', 'CANCELLED'].includes(detail.run.status)"
            variant="accent"
            size="sm"
            :loading="detailLoading"
            @click="emit('resume')"
          >
            Resume 断点续跑
          </PButton>
          <PButton
            v-if="detail?.run && !['COMPLETED', 'CANCELLED', 'FAILED'].includes(detail.run.status)"
            variant="danger"
            size="sm"
            @click="emit('cancel')"
          >
            取消运行
          </PButton>
        </div>
      </div>

      <div v-if="detail.run.error" class="gh-error-box">{{ detail.run.error }}</div>

      <div>
        <div class="gh-label mb-1.5 flex items-center justify-between">
          <span>DAG 步骤执行依赖拓扑图</span>
          <span class="text-[11px] text-[var(--muted)]">绿色完成 / 蓝色运行 / 黄色挂起 / 红色失败</span>
        </div>
        <PDag :nodes="dagNodes" />
      </div>

      <div v-if="pendingApprovals.length" class="gh-warn-box">
        <div class="font-semibold mb-1">当前运行已在 Approval 节点挂起：</div>
        <div v-for="ap in pendingApprovals" :key="ap.approval_id" class="gh-mono text-[11px]">
          • 步骤 {{ ap.step_id }}：{{ ap.title || "人工审批确认" }}（{{ ap.prompt || "请审核后放行" }}）
        </div>
        <div class="mt-2 text-xs">请点击侧栏或目录进入「人工审批中心」处理该决议。</div>
      </div>

      <div>
        <div class="gh-label mb-1.5">步骤执行时间线 (Timeline)</div>
        <PTable :columns="stepColumns" :rows="steps" row-key="step_run_id" empty-text="暂无步骤执行记录">
          <template #cell-step_id="{ row }"><span class="gh-mono">{{ row.step_id }}</span></template>
          <template #cell-status="{ row }">
            <PBadge :tone="stepStatusTone(row.status)">{{ row.status }}</PBadge>
          </template>
          <template #cell-started_at="{ row }"><span class="gh-mono text-[11px]">{{ formatTimestamp(row.started_at) }}</span></template>
          <template #cell-finished_at="{ row }"><span class="gh-mono text-[11px]">{{ formatTimestamp(row.finished_at) }}</span></template>
          <template #cell-duration_ms="{ row }"><span class="gh-mono">{{ row.duration_ms != null ? `${row.duration_ms}ms` : "—" }}</span></template>
        </PTable>
      </div>

      <div v-if="steps.some((s: any) => s.output && Object.keys(s.output).length)">
        <div class="gh-label mb-1.5">步骤输出详情记录</div>
        <pre class="gh-code max-h-60 text-xs">{{ JSON.stringify(steps.map((s: any) => ({ step_id: s.step_id, status: s.status, output: s.output, error: s.error })), null, 2) }}</pre>
      </div>
    </div>
  </PDrawer>
</template>
