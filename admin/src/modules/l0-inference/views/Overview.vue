<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from "vue";
import { apiRequest, errorMessage } from "@/shared/api/client";
import PBadge from "@/shared/primer/PBadge.vue";
import PButton from "@/shared/primer/PButton.vue";
import PCard from "@/shared/primer/PCard.vue";
import PTable, { type TableColumn } from "@/shared/primer/PTable.vue";
import PLineChart from "@/shared/components/PLineChart.vue";
import { useCredentialsStore, useEndpointsStore } from "@/shared/stores/env";

const endpoints = useEndpointsStore();
const credentials = useCredentialsStore();
const base = () => endpoints.endpoints.l0;
const token = () => credentials.credentials.l0 || undefined;

const models = ref<any[]>([]);
const metrics = ref<any>(null);
const error = ref("");
const loading = ref(false);
const autoRefresh = ref(true);
let timer: number | undefined;

const kvHistory = ref<number[]>([]);
const ttftHistory = ref<number[]>([]);
const tpsHistory = ref<number[]>([]);
const queueHistory = ref<number[]>([]);

const modelColumns: TableColumn[] = [
  { key: "id", label: "模型 ID", mono: true },
  { key: "object", label: "object" },
  { key: "owned_by", label: "owned_by" },
  { key: "created", label: "created", mono: true },
];

const kvPercent = computed(() => Math.round((metrics.value?.kv_cache?.utilization ?? 0) * 1000) / 10);

async function refresh() {
  loading.value = true;
  error.value = "";
  try {
    const [m, met] = await Promise.all([
      apiRequest<{ data: any[] }>(base(), "/v1/models", { token: token() }),
      apiRequest<any>(base(), "/admin/metrics", { token: token() }),
    ]);
    models.value = m.data || [];
    metrics.value = met;
    const push = (arr: any[], value: number | null | undefined) => {
      if (value === null || value === undefined || Number.isNaN(value)) return;
      arr.push(Number(value));
      if (arr.length > 40) arr.shift();
    };
    push(kvHistory.value, (met.kv_cache?.utilization ?? 0) * 100);
    push(ttftHistory.value, met.requests?.avg_ttft_ms ?? 0);
    push(tpsHistory.value, met.requests?.tokens_per_s ?? 0);
    push(queueHistory.value, (met.scheduler?.running ?? 0) + (met.scheduler?.waiting ?? 0));
  } catch (err) {
    error.value = errorMessage(err);
  } finally {
    loading.value = false;
  }
}

onMounted(() => {
  void refresh();
  timer = window.setInterval(() => {
    if (autoRefresh.value && !document.hidden) void refresh();
  }, 2000);
});
onBeforeUnmount(() => window.clearInterval(timer));
</script>

<template>
  <div class="space-y-4">
    <div class="flex flex-wrap items-center justify-between gap-2">
      <p class="gh-subtitle">实时监视 TTFT、生成吞吐与分页 KV Cache 物理块水位（每 2 秒轮询 /admin/metrics）</p>
      <div class="flex items-center gap-2">
        <PButton size="sm" @click="autoRefresh = !autoRefresh">{{ autoRefresh ? "暂停自动刷新" : "恢复自动刷新" }}</PButton>
        <PButton size="sm" :loading="loading" @click="refresh()">刷新</PButton>
      </div>
    </div>

    <div v-if="error" class="gh-error-box">{{ error }}</div>

    <div class="grid gap-3 md:grid-cols-4">
      <PCard>
        <div class="gh-subtitle">KV Cache 块水位</div>
        <div class="mt-1 text-2xl font-semibold">{{ kvPercent }}%</div>
        <div class="gh-mono mt-1 text-[11px] gh-muted">
          {{ metrics?.kv_cache?.used_blocks ?? "—" }} / {{ metrics?.kv_cache?.num_blocks ?? "—" }} blocks ·
          block_size={{ metrics?.kv_cache?.block_size ?? "—" }}
        </div>
      </PCard>
      <PCard>
        <div class="gh-subtitle">调度队列（Running / Waiting）</div>
        <div class="mt-1 text-2xl font-semibold">
          {{ metrics?.scheduler?.running ?? "—" }} <span class="gh-muted text-base">/</span>
          {{ metrics?.scheduler?.waiting ?? "—" }}
        </div>
        <div class="gh-mono mt-1 text-[11px] gh-muted">
          max_seqs={{ metrics?.scheduler?.max_num_seqs ?? "—" }} · batched_tokens={{ metrics?.scheduler?.max_num_batched_tokens ?? "—" }}
        </div>
      </PCard>
      <PCard>
        <div class="gh-subtitle">平均首字延迟 TTFT</div>
        <div class="mt-1 text-2xl font-semibold">
          {{ metrics?.requests?.avg_ttft_ms != null ? `${metrics.requests.avg_ttft_ms} ms` : "—" }}
        </div>
        <div class="gh-mono mt-1 text-[11px] gh-muted">基于首 token 到达时间 − 请求创建时间</div>
      </PCard>
      <PCard>
        <div class="gh-subtitle">生成吞吐</div>
        <div class="mt-1 text-2xl font-semibold">{{ metrics?.requests?.tokens_per_s ?? "—" }} <span class="text-xs">tok/s</span></div>
        <div class="gh-mono mt-1 text-[11px] gh-muted">
          累计 {{ metrics?.requests?.completed ?? 0 }} 完成 / {{ metrics?.requests?.total ?? 0 }} 总请求
        </div>
      </PCard>
    </div>

    <div class="grid gap-3 md:grid-cols-2">
      <PCard title="KV Cache 块使用水位 (%)">
        <PLineChart :values="kvHistory" color="var(--warning)" :min="0" :max="100" unit="%">
          <template #label>最近 40 个采样点</template>
        </PLineChart>
      </PCard>
      <PCard title="TTFT 平均首字延迟 (ms)">
        <PLineChart :values="ttftHistory" color="var(--accent)" :min="0" unit=" ms">
          <template #label>最近 40 个采样点</template>
        </PLineChart>
      </PCard>
      <PCard title="生成吞吐 (tokens/s)">
        <PLineChart :values="tpsHistory" color="var(--success)" :min="0" unit=" tok/s">
          <template #label>最近 40 个采样点</template>
        </PLineChart>
      </PCard>
      <PCard title="活跃请求数 (Running + Waiting)">
        <PLineChart :values="queueHistory" color="var(--purple)" :min="0" unit=" req">
          <template #label>最近 40 个采样点</template>
        </PLineChart>
      </PCard>
    </div>

    <PCard title="模型资产看板" :subtitle="`GET /v1/models · 当前模型 ${metrics?.model || '—'}`">
      <PTable :columns="modelColumns" :rows="models" row-key="id" empty-text="暂无模型" />
      <dl class="gh-kv mt-3">
        <dt>调度配置</dt>
        <dd class="gh-mono">
          max_model_len={{ metrics?.scheduler?.max_model_len ?? "—" }} · running={{ metrics?.scheduler?.running ?? 0 }} ·
          waiting={{ metrics?.scheduler?.waiting ?? 0 }}
        </dd>
        <dt>累计 Token</dt>
        <dd class="gh-mono">prompt={{ metrics?.requests?.prompt_tokens ?? 0 }} · output={{ metrics?.requests?.output_tokens ?? 0 }}</dd>
        <dt>运行时长</dt>
        <dd class="gh-mono">{{ metrics?.requests?.uptime_s ?? 0 }} s</dd>
      </dl>
    </PCard>
  </div>
</template>
