<script setup lang="ts">
import PBadge from "@/shared/primer/PBadge.vue";
import PButton from "@/shared/primer/PButton.vue";
import PCard from "@/shared/primer/PCard.vue";
import PFormField from "@/shared/primer/PFormField.vue";
import PTable, { type TableColumn } from "@/shared/primer/PTable.vue";
import PPagination from "@/shared/primer/PPagination.vue";
import TraceWaterfall from "@/shared/components/TraceWaterfall.vue";
import { useTraces } from "../composables/useTraces";

const {
  filters, loading, error, events, pagedList, page, pageSize, total, hasMore,
  treeLoading, treeError, selectedTraceId, tree, summary, selectedErrorNode,
  loadEvents, loadMore, loadTree, resetFilters, fillPlayground, gotoConsoleOf, rowClass,
} = useTraces();

const columns: TableColumn[] = [
  { key: "ts", label: "时间", width: "150px", mono: true },
  { key: "trace_id", label: "Trace ID", width: "170px", mono: true },
  { key: "layer", label: "层", width: "52px" },
  { key: "kind", label: "Kind", width: "80px" },
  { key: "name", label: "名称", width: "160px", mono: true },
  { key: "model", label: "模型", width: "110px", mono: true },
  { key: "latency_ms", label: "耗时", width: "80px", align: "right", mono: true },
  { key: "status", label: "状态", width: "76px" },
];
</script>

<template>
  <div class="space-y-4">
    <div class="flex flex-wrap items-start justify-between gap-2">
      <div>
        <h2 class="gh-title">全链路 Trace 分布式观测中心</h2>
        <p class="gh-subtitle mt-0.5">
          流式倒序解析 <code class="gh-mono">$AICODING_TRACE_DIR/*.jsonl</code>，点击任意事件加载 Span 调用拓扑树与甘特瀑布流
        </p>
      </div>
      <div class="flex gap-2">
        <PButton size="sm" :loading="loading" @click="loadEvents()">刷新</PButton>
        <PButton size="sm" @click="resetFilters()">重置过滤</PButton>
      </div>
    </div>

    <PCard title="事件过滤" subtitle="来自 L1 /admin/traces（需要在凭据中配置 L1 admin token，或本机 loopback 免令牌）">
      <div class="grid gap-3 md:grid-cols-6">
        <PFormField label="Trace ID">
          <input v-model="filters.trace_id" class="gh-input" placeholder="tr_xxx" @keyup.enter="loadEvents()" />
        </PFormField>
        <PFormField label="层级">
          <select v-model="filters.layer" class="gh-select">
            <option value="">全部</option>
            <option v-for="l in ['L0', 'L1', 'L2', 'L3', 'L4', 'L5']" :key="l" :value="l">{{ l }}</option>
          </select>
        </PFormField>
        <PFormField label="状态">
          <select v-model="filters.status" class="gh-select">
            <option value="">全部</option>
            <option value="ok">ok</option>
            <option value="error">error</option>
          </select>
        </PFormField>
        <PFormField label="Kind">
          <select v-model="filters.kind" class="gh-select">
            <option value="">全部</option>
            <option v-for="k in ['llm', 'tool', 'agent_run', 'workflow_step', 'workflow_run', 'approval', 'eval', 'app_task']" :key="k" :value="k">{{ k }}</option>
          </select>
        </PFormField>
        <PFormField label="每页条数">
          <select v-model.number="filters.limit" class="gh-select">
            <option :value="20">20</option>
            <option :value="50">50</option>
            <option :value="100">100</option>
          </select>
        </PFormField>
        <div class="flex items-end">
          <PButton variant="accent" size="sm" :loading="loading" class="w-full" @click="loadEvents()">查询</PButton>
        </div>
      </div>
      <div v-if="error" class="gh-error-box mt-3">{{ error }}</div>
      <p class="mt-2 text-[11px]" style="color: var(--muted)">
        数据源：trace-service（PG traces.spans 按 trace_id 聚合）；状态/Kind/Trace ID 为前端过滤，点击 trace_id 加载 Span 调用树。
      </p>
    </PCard>

    <PCard title="Trace 事件流" :subtitle="`当前已加载 ${events.length} 条（倒序）${hasMore ? '，可向服务端拉取更多历史' : ''}`">
      <PTable :columns="columns" :rows="pagedList" row-key="span_id" :row-class="rowClass" empty-text="暂无 Trace 事件">
        <template #cell-ts="{ row }">
          <span class="gh-mono">{{ String(row.ts || "").replace("T", " ").replace("Z", "") }}</span>
        </template>
        <template #cell-trace_id="{ row }">
          <button class="gh-mono underline" style="color: var(--accent)" @click="loadTree(row.trace_id)">
            {{ row.trace_id }}
          </button>
        </template>
        <template #cell-layer="{ row }">
          <PBadge :tone="row.layer === 'L0' ? 'info' : row.layer === 'L1' ? 'purple' : 'neutral'">{{ row.layer }}</PBadge>
        </template>
        <template #cell-latency_ms="{ row }">
          <span class="gh-mono">{{ Number(row.latency_ms || 0).toFixed(1) }}ms</span>
        </template>
        <template #cell-status="{ row }">
          <PBadge :tone="row.status === 'ok' ? 'success' : 'danger'">{{ row.status }}</PBadge>
        </template>
      </PTable>

      <!-- 列表分页与继续加载融合 -->
      <PPagination
        v-if="total > 0"
        v-model:page="page"
        v-model:pageSize="pageSize"
        :total="total"
        :page-sizes="[10, 15, 30, 50]"
      />

      <div v-if="hasMore" class="mt-2.5 flex justify-center border-t pt-2" :style="{ borderColor: 'var(--border-soft)' }">
        <PButton size="sm" :loading="loading" @click="loadMore()">从后端抓取更多事件历史 (Offset +{{ filters.limit }})</PButton>
      </div>
    </PCard>

    <PCard
      v-if="selectedTraceId || treeLoading || treeError"
      :title="`Span 调用树 · ${selectedTraceId}`"
      :subtitle="summary ? `${summary.span_count} spans · ${(summary.layers || []).join('/')} · 总耗时 ${summary.total_latency_ms}ms · 成本 $${summary.total_cost_usd}` : ''"
    >
      <template #actions>
        <PButton size="sm" :loading="treeLoading" @click="loadTree(selectedTraceId)">重新加载</PButton>
      </template>
      <div v-if="treeError" class="gh-error-box">{{ treeError }}</div>
      <div v-else-if="treeLoading" class="py-6 text-center text-xs gh-muted">正在重组 Span Tree…</div>
      <template v-else>
        <div v-if="summary" class="mb-3 flex flex-wrap gap-2">
          <PBadge :tone="summary.status === 'ok' ? 'success' : 'danger'">
            {{ summary.status }} · errors={{ summary.error_count }}
          </PBadge>
          <PBadge>roots={{ summary.root_count }}</PBadge>
          <PBadge>input={{ summary.total_input_tokens }} / output={{ summary.total_output_tokens }} tokens</PBadge>
          <PBadge>{{ summary.started_at }} → {{ summary.finished_at }}</PBadge>
        </div>
        <TraceWaterfall :tree="tree" :total-latency-ms="Number(summary?.total_latency_ms || 0)" />

        <div v-if="selectedErrorNode" class="mt-4 rounded-md border p-3" style="border-color: var(--danger); background: var(--danger-bg)">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div class="text-xs font-semibold" style="color: var(--danger)">
              出错 Span 上下文：{{ selectedErrorNode.layer }} · {{ selectedErrorNode.name }}
            </div>
            <div class="flex gap-2">
              <PButton size="sm" @click="gotoConsoleOf(selectedErrorNode)">进入该层控制台</PButton>
              <PButton variant="accent" size="sm" @click="fillPlayground(selectedErrorNode)">
                🚀 前往「模型游乐场工作区」复现
              </PButton>
            </div>
          </div>
          <pre class="gh-code mt-2 max-h-56">{{ JSON.stringify({
            span_id: selectedErrorNode.span_id,
            parent_id: selectedErrorNode.parent_id,
            status: selectedErrorNode.status,
            error: selectedErrorNode.error,
            model: selectedErrorNode.model,
            ts: selectedErrorNode.ts,
            latency_ms: selectedErrorNode.latency_ms,
            input_tokens: selectedErrorNode.input_tokens,
            output_tokens: selectedErrorNode.output_tokens,
            attrs: selectedErrorNode.attrs,
          }, null, 2) }}</pre>
          <div v-if="summary?.errors?.length" class="mt-2 space-y-1">
            <div v-for="err in summary.errors" :key="err.span_id" class="gh-mono text-[11px]" style="color: var(--danger)">
              {{ err.layer }} · {{ err.name }} · {{ err.status }} · {{ err.error || "(no error message)" }}
            </div>
          </div>
        </div>
      </template>
    </PCard>
  </div>
</template>
