<script setup lang="ts">
import { onMounted, reactive, ref } from "vue";
import { apiRequest, errorMessage } from "@/shared/api/client";
import PBadge from "@/shared/primer/PBadge.vue";
import PButton from "@/shared/primer/PButton.vue";
import PCard from "@/shared/primer/PCard.vue";
import PFormField from "@/shared/primer/PFormField.vue";
import PTable, { type TableColumn } from "@/shared/primer/PTable.vue";
import PPagination from "@/shared/primer/PPagination.vue";
import { PDrawer } from "@/shared/widgets";
import { useClientPagination } from "@/shared/hooks/usePagination";
import { useCredentialsStore, useEndpointsStore } from "@/shared/stores/env";

const endpoints = useEndpointsStore();
const credentials = useCredentialsStore();
const api = (path: string, opts: Record<string, any> = {}) =>
  apiRequest(endpoints.endpoints.l4, path, { token: credentials.credentials.l4, ...opts });

const tasks = ref<any[]>([]);
const { page, pageSize, total, pagedList } = useClientPagination(tasks, 10);
const loading = ref(false);
const error = ref("");
const notice = ref("");
const filters = reactive({ app_type: "", status: "", limit: 50 });
const drawerOpen = ref(false);
const selectedId = ref("");
const detail = ref<any>(null);
const steps = ref<any[]>([]);
const events = ref<any[]>([]);
const detailLoading = ref(false);

const columns: TableColumn[] = [
  { key: "id", label: "Task ID", width: "190px", mono: true },
  { key: "app_type", label: "应用", width: "86px" },
  { key: "title", label: "标题" },
  { key: "status", label: "状态", width: "108px" },
  { key: "total_tokens", label: "Tokens", width: "76px", align: "right" },
  { key: "total_cost_usd", label: "成本", width: "100px", align: "right", mono: true },
  { key: "latency_ms", label: "耗时", width: "76px", align: "right", mono: true },
  { key: "created_at", label: "创建时间", width: "150px", mono: true },
];

const stepColumns: TableColumn[] = [
  { key: "step_id", label: "步骤 ID", width: "150px", mono: true },
  { key: "name", label: "名称" },
  { key: "status", label: "状态", width: "110px" },
  { key: "started_at", label: "开始", width: "150px", mono: true },
  { key: "finished_at", label: "结束", width: "150px", mono: true },
];

async function load() {
  loading.value = true;
  error.value = "";
  try {
    const data = await api("/v1/tasks", {
      query: {
        app_type: filters.app_type || undefined,
        status: filters.status || undefined,
        limit: filters.limit,
      },
    });
    tasks.value = data.tasks || [];
  } catch (err) {
    error.value = errorMessage(err);
  } finally {
    loading.value = false;
  }
}

async function openDetail(task: any) {
  selectedId.value = task.id;
  drawerOpen.value = true;
  detailLoading.value = true;
  error.value = "";
  try {
    const [d, s, e] = await Promise.all([
      api(`/v1/tasks/${encodeURIComponent(task.id)}`),
      api(`/v1/tasks/${encodeURIComponent(task.id)}/steps`),
      api(`/v1/tasks/${encodeURIComponent(task.id)}/events/history`).catch(() => ({ events: [] })),
    ]);
    detail.value = d;
    steps.value = s.steps || [];
    events.value = e.events || [];
  } catch (err) {
    error.value = errorMessage(err);
  } finally {
    detailLoading.value = false;
  }
}

async function cancelTask() {
  if (!selectedId.value) return;
  if (!window.confirm("确认取消该任务？")) return;
  try {
    await api(`/v1/tasks/${encodeURIComponent(selectedId.value)}/cancel`, { method: "POST" });
    notice.value = "任务已取消";
    await openDetail({ id: selectedId.value });
    await load();
  } catch (err) {
    error.value = errorMessage(err);
  }
}

function statusTone(s: string) {
  if (["completed", "success"].includes(s)) return "success";
  if (["failed", "error", "cancelled"].includes(s)) return "danger";
  if (["running", "waiting_approval"].includes(s)) return "warning";
  return "neutral";
}

function eventPreview(ev: any) {
  try {
    return JSON.stringify(ev).slice(0, 400);
  } catch {
    return String(ev);
  }
}

function pretty(v: any) {
  try {
    return JSON.stringify(v, null, 2);
  } catch {
    return String(v);
  }
}

onMounted(() => void load());
</script>

<template>
  <div class="space-y-4">
    <div class="flex flex-wrap items-end justify-between gap-2">
      <div class="flex flex-wrap items-end gap-2">
        <PFormField label="app_type">
          <select v-model="filters.app_type" class="gh-select" style="width: 130px" @change="load()">
            <option value="">全部</option>
            <option value="rag">rag</option>
            <option value="research">research</option>
            <option value="coding">coding</option>
          </select>
        </PFormField>
        <PFormField label="status">
          <select v-model="filters.status" class="gh-select" style="width: 140px" @change="load()">
            <option value="">全部</option>
            <option v-for="s in ['pending', 'running', 'waiting_approval', 'completed', 'failed', 'cancelled']" :key="s" :value="s">{{ s }}</option>
          </select>
        </PFormField>
        <PButton size="sm" :loading="loading" @click="load()">刷新</PButton>
      </div>
      <span class="gh-subtitle">最近 {{ tasks.length }} 条任务</span>
    </div>
    <div v-if="error" class="gh-error-box">{{ error }}</div>
    <div v-if="notice" class="gh-success-box">{{ notice }}</div>

    <PCard title="业务任务审计流" subtitle="GET /v1/tasks · Coding Agent / Research Agent / RAG 任务事件与步骤审计">
      <PTable :columns="columns" :rows="pagedList" row-key="id" empty-text="暂无业务任务记录">
        <template #cell-id="{ row }">
          <button class="gh-mono underline" style="color: var(--accent)" @click="openDetail(row)">{{ row.id }}</button>
        </template>
        <template #cell-app_type="{ row }">
          <PBadge :tone="row.app_type === 'coding' ? 'purple' : row.app_type === 'research' ? 'info' : 'neutral'">{{ row.app_type }}</PBadge>
        </template>
        <template #cell-status="{ row }">
          <PBadge :tone="statusTone(row.status)">{{ row.status }}</PBadge>
        </template>
        <template #cell-total_cost_usd="{ row }">
          <span class="gh-mono">${{ Number(row.total_cost_usd || 0).toFixed(6) }}</span>
        </template>
        <template #cell-created_at="{ row }">
          <span class="gh-mono text-[11px]">{{ String(row.created_at || "").replace("T", " ").slice(0, 19) }}</span>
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

    <!-- 任务审计详情【使用滑出抽屉 PDrawer 展示，绝不堆在列表下面】 -->
    <PDrawer
      v-model="drawerOpen"
      :title="`任务审计详情 · ${selectedId}`"
      :subtitle="detail ? `${detail.app_type} · ${detail.title} · trace=${detail.trace_id}` : '业务任务执行时序与事件流审计'"
      width="820px"
    >
      <div v-if="detailLoading && !detail" class="gh-empty py-12">加载中…</div>
      <div v-else-if="detail" class="space-y-4">
        <!-- 控制栏 -->
        <div class="flex items-center justify-between p-3 rounded-md border" :style="{ borderColor: 'var(--border)', background: 'var(--panel2)' }">
          <div class="flex flex-wrap items-center gap-2">
            <PBadge :tone="statusTone(detail.status)">{{ detail.status }}</PBadge>
            <PBadge>tokens={{ detail.total_tokens }}</PBadge>
            <PBadge>cost=${{ Number(detail.total_cost_usd || 0).toFixed(6) }}</PBadge>
            <PBadge>latency={{ detail.latency_ms }}ms</PBadge>
            <PBadge v-if="detail.l3_run_id">l3_run={{ detail.l3_run_id }}</PBadge>
          </div>
          <div class="flex items-center gap-2">
            <PButton size="sm" :loading="detailLoading" @click="openDetail({ id: selectedId })">刷新</PButton>
            <PButton
              v-if="detail && !['completed', 'failed', 'cancelled'].includes(detail.status)"
              variant="danger"
              size="sm"
              @click="cancelTask()"
            >
              Cancel 取消任务
            </PButton>
          </div>
        </div>

        <div v-if="detail.error_message" class="gh-error-box">{{ detail.error_message }}</div>

        <div class="grid gap-4 lg:grid-cols-2">
          <div>
            <div class="gh-label">输入参数 input_params</div>
            <pre class="gh-code max-h-52">{{ pretty(detail.input_params) }}</pre>
            <div class="gh-label mt-3">输出结果 output_result</div>
            <pre class="gh-code max-h-64">{{ typeof detail.output_result === "string" ? detail.output_result : pretty(detail.output_result) }}</pre>
            <div v-if="detail.citations?.length" class="gh-label mt-3">引用（{{ detail.citations.length }}）</div>
            <pre v-if="detail.citations?.length" class="gh-code max-h-52">{{ pretty(detail.citations) }}</pre>
          </div>
          <div>
            <div class="gh-label">步骤时序（{{ steps.length }}）</div>
            <PTable :columns="stepColumns" :rows="steps" :row-key="'step_id'" empty-text="暂无步骤" />
            <div class="gh-label mt-3">事件历史（{{ events.length }}）</div>
            <div v-if="!events.length" class="text-xs gh-muted">暂无事件历史</div>
            <div v-else class="max-h-72 space-y-1 overflow-y-auto rounded-md border p-2" style="border-color: var(--border); background: var(--bg)">
              <div v-for="(ev, i) in events" :key="i" class="gh-mono border-b pb-1 text-[11px] last:border-b-0" style="border-color: var(--border-soft)">
                <span style="color: var(--accent)">{{ ev.event_type || ev.type || ev.kind || "event" }}</span>
                <span class="gh-muted"> · {{ ev.ts || ev.created_at || ev.timestamp || "" }}</span>
                <div class="gh-muted">{{ eventPreview(ev.data ?? ev.payload ?? ev) }}</div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </PDrawer>
  </div>
</template>
