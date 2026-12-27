<script setup lang="ts">
import PTable, { type TableColumn } from "@/shared/primer/PTable.vue";
import { PDrawer } from "@/shared/widgets";
import RunInspector from "../components/RunInspector.vue";
import { useL2Runs } from "../composables/useL2Runs";
import { l2StatusTone } from "../domain/agent.entity";

const { runs, total, loading, error, detailLoading, detail, drawerOpen, page, pageSize, filters, load, openRunDetail, refreshRun, cancelRun, handlePageChange } = useL2Runs();

const columns: TableColumn[] = [
  { key: "run_id", label: "Run ID", width: "190px", mono: true },
  { key: "status", label: "状态", width: "96px" },
  { key: "task", label: "任务" },
  { key: "model", label: "模型", width: "110px", mono: true },
  { key: "turns", label: "轮次", width: "56px", align: "right" },
  { key: "tool_calls_count", label: "工具", width: "56px", align: "right" },
  { key: "total_tokens", label: "Tokens", width: "78px", align: "right" },
  { key: "latency_ms", label: "耗时", width: "78px", align: "right", mono: true },
  { key: "created_at", label: "创建时间", width: "150px", mono: true },
  { key: "actions", label: "操作", width: "88px" },
];
</script>

<template>
  <div class="space-y-4">
    <div class="flex flex-wrap items-end justify-between gap-2">
      <div class="flex flex-wrap items-end gap-2">
        <PFormField label="状态过滤">
          <select v-model="filters.status" class="gh-select" style="width: 150px" @change="page = 1; load()">
            <option value="">全部</option>
            <option v-for="s in ['ok', 'error', 'max_turns', 'cancelled', 'running']" :key="s" :value="s">{{ s }}</option>
          </select>
        </PFormField>
        <PButton size="sm" :loading="loading" @click="load()">刷新</PButton>
      </div>
      <span class="gh-subtitle">共 {{ total }} 条 Agent 运行记录 · 点击蓝色 Run ID 打开抽屉查看轨迹</span>
    </div>
    <div v-if="error" class="gh-error-box">{{ error }}</div>

    <PCard title="智能体运行记录列表" subtitle="GET /v1/runs · 查看多轮思考链、工具调用参数与最终答复">
      <PTable :columns="columns" :rows="runs" row-key="run_id" empty-text="暂无运行记录">
        <template #cell-run_id="{ row }">
          <button class="gh-mono underline text-blue-400 hover:text-blue-300 transition text-left cursor-pointer" @click="openRunDetail(row)">{{ row.run_id }}</button>
        </template>
        <template #cell-status="{ row }">
          <button class="cursor-pointer" @click="openRunDetail(row)"><PBadge :tone="l2StatusTone(row.status)">{{ row.status }}</PBadge></button>
        </template>
        <template #cell-task="{ row }"><span class="line-clamp-1 break-words" :title="row.task">{{ row.task }}</span></template>
        <template #cell-latency_ms="{ row }"><span class="gh-mono">{{ Number(row.latency_ms || 0).toFixed(1) }}ms</span></template>
        <template #cell-created_at="{ row }"><span class="gh-mono text-[11px]">{{ String(row.created_at || "").replace("T", " ").replace("Z", "") }}</span></template>
        <template #cell-actions="{ row }">
          <button class="gh-btn gh-btn-sm !py-0.5 !px-2 text-[11px]" @click="openRunDetail(row)">轨迹 ↗</button>
        </template>
      </PTable>
      <PPagination v-if="total > 0" :page="page" :page-size="pageSize" :total="total" :page-sizes="[10, 15, 30, 50]" @change="handlePageChange" />
    </PCard>

    <PDrawer
      v-model="drawerOpen"
      :title="`Agent 运行轨迹 · ${detail?.run?.run_id || detail?.run_id || ''}`"
      :subtitle="detail?.run ? `trace=${detail.run.trace_id || '—'} · model=${detail.run.model || '—'}` : '智能体执行轨迹监视器'"
      width="840px"
    >
      <div v-if="detailLoading && !detail" class="gh-empty py-12"><span class="text-xs">正在拉取多轮思考与工具执行树…</span></div>
      <div v-else-if="detail" class="space-y-4">
        <RunInspector :detail="detail" :loading="detailLoading" @cancel="cancelRun" @refresh="refreshRun" />
      </div>
    </PDrawer>
  </div>
</template>
