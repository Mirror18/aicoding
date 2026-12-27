<script setup lang="ts">
import { computed, onMounted, reactive, ref } from "vue";
import { apiRequest, errorMessage } from "@/shared/api/client";
import PBadge from "@/shared/primer/PBadge.vue";
import PButton from "@/shared/primer/PButton.vue";
import PCard from "@/shared/primer/PCard.vue";
import PFormField from "@/shared/primer/PFormField.vue";
import PTable, { type TableColumn } from "@/shared/primer/PTable.vue";
import { useCredentialsStore, useEndpointsStore } from "@/shared/stores/env";

const endpoints = useEndpointsStore();
const credentials = useCredentialsStore();
const api = (path: string, opts: Record<string, any> = {}) =>
  apiRequest(endpoints.endpoints.l1, path, { token: credentials.credentials.l1, ...opts });

const filters = reactive({
  group_by: "day",
  since: "",
  until: "",
  model: "",
  backend: "",
  tenant: "",
  key_id: "",
});
const summary = ref<any>(null);
const rows = ref<any[]>([]);
const details = ref<any[]>([]);
const loading = ref(false);
const error = ref("");

const groupColumns: TableColumn[] = [
  { key: "group", label: "分组", mono: true },
  { key: "requests", label: "请求数", width: "80px", align: "right" },
  { key: "prompt_tokens", label: "Prompt", width: "96px", align: "right" },
  { key: "completion_tokens", label: "Completion", width: "100px", align: "right" },
  { key: "total_tokens", label: "Total Tokens", width: "104px", align: "right" },
  { key: "cost_usd", label: "成本 USD", width: "110px", align: "right", mono: true },
  { key: "errors", label: "错误", width: "64px", align: "right" },
  { key: "share", label: "Token 占比", width: "150px" },
];

const detailColumns: TableColumn[] = [
  { key: "ts", label: "时间", width: "150px", mono: true },
  { key: "trace_id", label: "Trace", width: "160px", mono: true },
  { key: "requested_model", label: "模型", width: "110px", mono: true },
  { key: "backend", label: "渠道", width: "100px", mono: true },
  { key: "total_tokens", label: "Tokens", width: "76px", align: "right" },
  { key: "latency_ms", label: "延迟", width: "76px", align: "right", mono: true },
  { key: "ttft_ms", label: "TTFT", width: "70px", align: "right", mono: true },
  { key: "cost_usd", label: "成本", width: "90px", align: "right", mono: true },
  { key: "status", label: "状态", width: "70px" },
];

const maxTokens = computed(() => Math.max(1, ...rows.value.map((r) => Number(r.total_tokens || 0))));

const query = () => ({
  group_by: filters.group_by,
  since: filters.since || undefined,
  until: filters.until || undefined,
  model: filters.model || undefined,
  backend: filters.backend || undefined,
  tenant: filters.tenant || undefined,
  key_id: filters.key_id || undefined,
});

async function load() {
  loading.value = true;
  error.value = "";
  try {
    const [usage, detailsResp] = await Promise.all([
      api("/admin/usage", { query: query() }),
      api("/admin/usage", {
        query: {
          limit: 30,
          since: filters.since || undefined,
          until: filters.until || undefined,
          model: filters.model || undefined,
          backend: filters.backend || undefined,
          tenant: filters.tenant || undefined,
          key_id: filters.key_id || undefined,
        },
      }),
    ]);
    summary.value = usage.summary || null;
    rows.value = usage.rows || [];
    details.value = detailsResp.items || [];
  } catch (err) {
    error.value = errorMessage(err);
  } finally {
    loading.value = false;
  }
}

onMounted(() => void load());
</script>

<template>
  <div class="space-y-4">
    <div class="flex flex-wrap items-start justify-between gap-2">
      <div>
        <h3 class="gh-title">用量与成本账本</h3>
        <p class="gh-subtitle mt-0.5">
          按天 / 模型 / Key / 租户 / 渠道聚合的 Token 消耗与成本时序报表（GET /admin/usage · /admin/costs）
        </p>
      </div>
      <PButton size="sm" :loading="loading" @click="load()">查询</PButton>
    </div>
    <div v-if="error" class="gh-error-box">{{ error }}</div>

    <div class="grid gap-3 md:grid-cols-5">
      <PCard>
        <div class="gh-subtitle">请求数</div>
        <div class="mt-1 text-xl font-semibold">{{ summary?.requests ?? 0 }}</div>
      </PCard>
      <PCard>
        <div class="gh-subtitle">Prompt Tokens</div>
        <div class="mt-1 text-xl font-semibold">{{ summary?.prompt_tokens ?? 0 }}</div>
      </PCard>
      <PCard>
        <div class="gh-subtitle">Completion Tokens</div>
        <div class="mt-1 text-xl font-semibold">{{ summary?.completion_tokens ?? 0 }}</div>
      </PCard>
      <PCard>
        <div class="gh-subtitle">总 Token</div>
        <div class="mt-1 text-xl font-semibold">{{ summary?.total_tokens ?? 0 }}</div>
      </PCard>
      <PCard>
        <div class="gh-subtitle">总成本 USD</div>
        <div class="mt-1 text-xl font-semibold">${{ Number(summary?.cost_usd ?? 0).toFixed(6) }}</div>
        <div class="text-[11px] gh-muted">errors: {{ summary?.errors ?? 0 }}</div>
      </PCard>
    </div>

    <PCard title="聚合过滤">
      <div class="grid gap-3 md:grid-cols-4 lg:grid-cols-7">
        <PFormField label="group_by">
          <select v-model="filters.group_by" class="gh-select">
            <option v-for="g in ['day', 'model', 'key', 'tenant', 'backend']" :key="g" :value="g">{{ g }}</option>
          </select>
        </PFormField>
        <PFormField label="since (ISO)">
          <input v-model="filters.since" class="gh-input gh-mono" placeholder="2026-12-27" />
        </PFormField>
        <PFormField label="until (ISO)">
          <input v-model="filters.until" class="gh-input gh-mono" placeholder="2026-12-28" />
        </PFormField>
        <PFormField label="model">
          <input v-model="filters.model" class="gh-input" />
        </PFormField>
        <PFormField label="backend">
          <input v-model="filters.backend" class="gh-input" />
        </PFormField>
        <PFormField label="tenant">
          <input v-model="filters.tenant" class="gh-input" />
        </PFormField>
        <PFormField label="key_id">
          <input v-model="filters.key_id" class="gh-input" />
        </PFormField>
      </div>
    </PCard>

    <PCard :title="`聚合结果（group_by=${filters.group_by}）`" :subtitle="`共 ${rows.length} 组`">
      <PTable :columns="groupColumns" :rows="rows" row-key="group" empty-text="暂无用量记录">
        <template #cell-cost_usd="{ row }">
          <span class="gh-mono">${{ Number(row.cost_usd || 0).toFixed(6) }}</span>
        </template>
        <template #cell-share="{ row }">
          <div class="h-2 w-full rounded-sm" style="background: var(--bg)">
            <div
              class="h-2 rounded-sm"
              :style="{ width: `${Math.max(2, (Number(row.total_tokens || 0) / maxTokens) * 100)}%`, background: 'var(--accent)' }"
            />
          </div>
        </template>
      </PTable>
    </PCard>

    <PCard title="最近调用明细" :subtitle="`最近 ${details.length} 条（limit=30）`">
      <PTable :columns="detailColumns" :rows="details" row-key="id" empty-text="暂无调用明细">
        <template #cell-ts="{ row }">
          <span class="gh-mono text-[11px]">{{ row.ts }}</span>
        </template>
        <template #cell-trace_id="{ row }">
          <span class="gh-mono text-[11px]">{{ row.trace_id }}</span>
        </template>
        <template #cell-status="{ row }">
          <PBadge :tone="row.status === 'ok' ? 'success' : 'danger'">{{ row.status }}</PBadge>
        </template>
      </PTable>
    </PCard>
  </div>
</template>
