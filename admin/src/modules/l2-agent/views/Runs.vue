<script setup lang="ts">
import { onMounted, reactive, ref } from "vue";
import { apiRequest, errorMessage } from "@/shared/api/client";
import PBadge from "@/shared/primer/PBadge.vue";
import PButton from "@/shared/primer/PButton.vue";
import PCard from "@/shared/primer/PCard.vue";
import PFormField from "@/shared/primer/PFormField.vue";
import PTable, { type TableColumn } from "@/shared/primer/PTable.vue";
import RunInspector from "../components/RunInspector.vue";
import { useCredentialsStore, useEndpointsStore } from "@/host/stores/env";

const endpoints = useEndpointsStore();
const credentials = useCredentialsStore();
const api = (path: string, opts: Record<string, any> = {}) =>
  apiRequest(endpoints.endpoints.l2, path, { token: credentials.credentials.l2, ...opts });

const runs = ref<any[]>([]);
const total = ref(0);
const loading = ref(false);
const error = ref("");
const detailLoading = ref(false);
const detail = ref<any>(null);
const filters = reactive({ status: "", limit: 50, offset: 0 });

const columns: TableColumn[] = [
  { key: "run_id", label: "Run ID", width: "188px", mono: true },
  { key: "status", label: "状态", width: "90px" },
  { key: "task", label: "任务" },
  { key: "model", label: "模型", width: "110px", mono: true },
  { key: "turns", label: "轮次", width: "56px", align: "right" },
  { key: "tool_calls_count", label: "工具", width: "56px", align: "right" },
  { key: "total_tokens", label: "Tokens", width: "78px", align: "right" },
  { key: "latency_ms", label: "耗时", width: "78px", align: "right", mono: true },
  { key: "created_at", label: "创建时间", width: "150px", mono: true },
];

async function load() {
  loading.value = true;
  error.value = "";
  try {
    const data = await api("/v1/runs", {
      query: {
        limit: filters.limit,
        offset: filters.offset,
        status: filters.status || undefined,
      },
    });
    runs.value = (data.runs || []).map((r: any) => ({
      ...r,
      total_tokens: r.usage?.total_tokens ?? (r.input_tokens || 0) + (r.output_tokens || 0),
    }));
    total.value = data.total ?? 0;
  } catch (err) {
    error.value = errorMessage(err);
  } finally {
    loading.value = false;
  }
}

async function openDetail(row: any) {
  detailLoading.value = true;
  error.value = "";
  try {
    detail.value = await api(`/v1/runs/${encodeURIComponent(row.run_id)}`);
  } catch (err) {
    error.value = errorMessage(err);
  } finally {
    detailLoading.value = false;
  }
}

async function refreshRun(runId: string) {
  detailLoading.value = true;
  try {
    detail.value = await api(`/v1/runs/${encodeURIComponent(runId)}`);
    await load();
  } catch (err) {
    error.value = errorMessage(err);
  } finally {
    detailLoading.value = false;
  }
}

async function cancelRun(runId: string) {
  try {
    detail.value = await api(`/v1/runs/${encodeURIComponent(runId)}/cancel`, { method: "POST" });
    await load();
  } catch (err) {
    error.value = errorMessage(err);
  }
}

function prevPage() {
  filters.offset = Math.max(0, filters.offset - filters.limit);
  void load();
}
function nextPage() {
  if (filters.offset + filters.limit < total.value) {
    filters.offset += filters.limit;
    void load();
  }
}

onMounted(() => void load());
</script>

<template>
  <div class="space-y-4">
    <div class="flex flex-wrap items-end justify-between gap-2">
      <div class="flex flex-wrap items-end gap-2">
        <PFormField label="状态过滤">
          <select v-model="filters.status" class="gh-select" style="width: 150px" @change="filters.offset = 0; load()">
            <option value="">全部</option>
            <option v-for="s in ['ok', 'error', 'max_turns', 'cancelled', 'running']" :key="s" :value="s">{{ s }}</option>
          </select>
        </PFormField>
        <PButton size="sm" :loading="loading" @click="load()">刷新</PButton>
      </div>
      <span class="gh-subtitle">共 {{ total }} 条 · 当前 {{ filters.offset + 1 }}–{{ Math.min(filters.offset + runs.length, total) }}</span>
    </div>
    <div v-if="error" class="gh-error-box">{{ error }}</div>

    <PCard title="运行记录" subtitle="GET /v1/runs · 点击 Run 查看多轮思考与工具执行树，或 Cancel 强制中止">
      <PTable :columns="columns" :rows="runs" row-key="run_id" empty-text="暂无运行记录">
        <template #cell-run_id="{ row }">
          <button class="gh-mono underline" style="color: var(--accent)" @click="openDetail(row)">{{ row.run_id }}</button>
        </template>
        <template #cell-status="{ row }">
          <PBadge :tone="row.status === 'ok' ? 'success' : row.status === 'running' ? 'info' : row.status === 'error' ? 'danger' : 'warning'">
            {{ row.status }}
          </PBadge>
        </template>
        <template #cell-task="{ row }">
          <span class="line-clamp-1" :title="row.task">{{ row.task }}</span>
        </template>
        <template #cell-created_at="{ row }">
          <span class="gh-mono text-[11px]">{{ String(row.created_at || "").replace("T", " ").replace("Z", "") }}</span>
        </template>
      </PTable>
      <div class="mt-3 flex justify-end gap-2">
        <PButton size="sm" :disabled="filters.offset <= 0" @click="prevPage()">上一页</PButton>
        <PButton size="sm" :disabled="filters.offset + filters.limit >= total" @click="nextPage()">下一页</PButton>
      </div>
    </PCard>

    <RunInspector
      v-if="detail"
      :detail="detail"
      :loading="detailLoading"
      @cancel="cancelRun"
      @refresh="refreshRun"
    />
  </div>
</template>
