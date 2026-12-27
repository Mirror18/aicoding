<script setup lang="ts">
import { computed, onMounted, reactive, ref } from "vue";
import { apiRequest, errorMessage } from "@/shared/api/client";
import PBadge from "@/shared/primer/PBadge.vue";
import PButton from "@/shared/primer/PButton.vue";
import PCard from "@/shared/primer/PCard.vue";
import PFormField from "@/shared/primer/PFormField.vue";
import PTable, { type TableColumn } from "@/shared/primer/PTable.vue";
import PPagination from "@/shared/primer/PPagination.vue";
import { PDrawer } from "@/shared/widgets";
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
const drawerOpen = ref(false);

const page = ref(1);
const pageSize = ref(15);
const filters = reactive({ status: "" });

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

async function load() {
  loading.value = true;
  error.value = "";
  try {
    const offset = (page.value - 1) * pageSize.value;
    const data = await api("/v1/runs", {
      query: {
        limit: pageSize.value,
        offset,
        status: filters.status || undefined,
      },
    });
    runs.value = (data.runs || []).map((r: any) => ({
      ...r,
      total_tokens: r.usage?.total_tokens ?? (r.input_tokens || 0) + (r.output_tokens || 0),
    }));
    total.value = data.total ?? runs.value.length;
  } catch (err) {
    error.value = errorMessage(err);
  } finally {
    loading.value = false;
  }
}

// 规范弹窗交互：点击 Run ID 呼出右侧滑出抽屉，绝不硬堆在表格下方
async function openRunDetail(row: any) {
  drawerOpen.value = true;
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

function handlePageChange({ page: newPage, pageSize: newPageSize }: { page: number; pageSize: number }) {
  page.value = newPage;
  pageSize.value = newPageSize;
  void load();
}

onMounted(() => void load());
</script>

<template>
  <div class="space-y-4">
    <!-- 顶部过滤栏 -->
    <div class="flex flex-wrap items-end justify-between gap-2">
      <div class="flex flex-wrap items-end gap-2">
        <PFormField label="状态过滤">
          <select
            v-model="filters.status"
            class="gh-select"
            style="width: 150px"
            @change="page = 1; load()"
          >
            <option value="">全部</option>
            <option v-for="s in ['ok', 'error', 'max_turns', 'cancelled', 'running']" :key="s" :value="s">{{ s }}</option>
          </select>
        </PFormField>
        <PButton size="sm" :loading="loading" @click="load()">刷新</PButton>
      </div>
      <span class="gh-subtitle">共 {{ total }} 条 Agent 运行记录 · 点击蓝色 Run ID 打开抽屉查看轨迹</span>
    </div>

    <div v-if="error" class="gh-error-box">{{ error }}</div>

    <!-- 运行实例主表格（点击蓝色 Run ID 唤出抽屉） -->
    <PCard title="智能体运行记录列表" subtitle="GET /v1/runs · 查看多轮思考链、工具调用参数与最终答复">
      <PTable :columns="columns" :rows="runs" row-key="run_id" empty-text="暂无运行记录">
        <template #cell-run_id="{ row }">
          <button
            class="gh-mono underline text-blue-400 hover:text-blue-300 transition text-left cursor-pointer"
            title="点击打开抽屉查看 Agent 运行轨迹与多轮思考"
            @click="openRunDetail(row)"
          >
            {{ row.run_id }}
          </button>
        </template>
        <template #cell-status="{ row }">
          <button class="cursor-pointer" @click="openRunDetail(row)">
            <PBadge :tone="row.status === 'ok' ? 'success' : row.status === 'running' ? 'info' : row.status === 'error' ? 'danger' : 'warning'">
              {{ row.status }}
            </PBadge>
          </button>
        </template>
        <template #cell-task="{ row }">
          <span class="line-clamp-1 break-words" :title="row.task">{{ row.task }}</span>
        </template>
        <template #cell-created_at="{ row }">
          <span class="gh-mono text-[11px]">{{ String(row.created_at || "").replace("T", " ").replace("Z", "") }}</span>
        </template>
        <template #cell-actions="{ row }">
          <button
            class="gh-btn gh-btn-sm !py-0.5 !px-2 text-[11px]"
            @click="openRunDetail(row)"
          >
            轨迹 ↗
          </button>
        </template>
      </PTable>

      <!-- 标准分页控件 -->
      <PPagination
        v-if="total > 0"
        :page="page"
        :page-size="pageSize"
        :total="total"
        :page-sizes="[10, 15, 30, 50]"
        @change="handlePageChange"
      />
    </PCard>

    <!-- L2 智能体运行详情【使用滑出抽屉 PDrawer 展示，绝不堆在列表下面】 -->
    <PDrawer
      v-model="drawerOpen"
      :title="`Agent 运行轨迹 · ${detail?.run?.run_id || detail?.run_id || ''}`"
      :subtitle="detail?.run ? `trace=${detail.run.trace_id || '—'} · model=${detail.run.model || '—'}` : '智能体执行轨迹监视器'"
      width="840px"
    >
      <div v-if="detailLoading && !detail" class="gh-empty py-12">
        <span class="text-xs">正在拉取多轮思考与工具执行树…</span>
      </div>
      <div v-else-if="detail" class="space-y-4">
        <RunInspector
          :detail="detail"
          :loading="detailLoading"
          @cancel="cancelRun"
          @refresh="refreshRun"
        />
      </div>
    </PDrawer>
  </div>
</template>
