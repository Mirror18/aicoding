<script setup lang="ts">
import { useL0Overview } from "../composables/useL0";
import PBadge from "@/shared/primer/PBadge.vue";
import PButton from "@/shared/primer/PButton.vue";
import PCard from "@/shared/primer/PCard.vue";
import PTable, { type TableColumn } from "@/shared/primer/PTable.vue";
import PLineChart from "@/shared/components/PLineChart.vue";

const { models, metrics, error, loading, autoRefresh, kvHistory, ttftHistory, tpsHistory, queueHistory, kvPercent, refresh } = useL0Overview();

const modelColumns: TableColumn[] = [
  { key: "id", label: "模型 ID", mono: true },
  { key: "object", label: "object" },
  { key: "owned_by", label: "owned_by" },
  { key: "created", label: "created", mono: true },
];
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
        <div class="gh-mono mt-1 text-[11px] gh-muted">{{ metrics?.kv_cache?.used_blocks ?? "—" }} / {{ metrics?.kv_cache?.num_blocks ?? "—" }} blocks · block_size={{ metrics?.kv_cache?.block_size ?? "—" }}</div>
      </PCard>
      <PCard>
        <div class="gh-subtitle">调度队列（Running / Waiting）</div>
        <div class="mt-1 text-2xl font-semibold">{{ metrics?.scheduler?.running ?? "—" }} <span class="gh-muted text-base">/</span> {{ metrics?.scheduler?.waiting ?? "—" }}</div>
        <div class="gh-mono mt-1 text-[11px] gh-muted">max_seqs={{ metrics?.scheduler?.max_num_seqs ?? "—" }} · batched_tokens={{ metrics?.scheduler?.max_num_batched_tokens ?? "—" }}</div>
      </PCard>
      <PCard>
        <div class="gh-subtitle">平均首字延迟 TTFT</div>
        <div class="mt-1 text-2xl font-semibold">{{ metrics?.requests?.avg_ttft_ms != null ? `${metrics.requests.avg_ttft_ms} ms` : "—" }}</div>
        <div class="gh-mono mt-1 text-[11px] gh-muted">基于首 token 到达时间 − 请求创建时间</div>
      </PCard>
      <PCard>
        <div class="gh-subtitle">生成吞吐</div>
        <div class="mt-1 text-2xl font-semibold">{{ metrics?.requests?.tokens_per_s ?? "—" }} <span class="text-xs">tok/s</span></div>
        <div class="gh-mono mt-1 text-[11px] gh-muted">累计 {{ metrics?.requests?.completed ?? 0 }} 完成 / {{ metrics?.requests?.total ?? 0 }} 总请求</div>
      </PCard>
    </div>

    <div class="grid gap-3 md:grid-cols-2">
      <PCard title="KV Cache 块使用水位 (%)"><PLineChart :values="kvHistory" color="var(--warning)" :min="0" :max="100" unit="%" /></PCard>
      <PCard title="TTFT 平均首字延迟 (ms)"><PLineChart :values="ttftHistory" color="var(--accent)" :min="0" unit=" ms" /></PCard>
      <PCard title="生成吞吐 (tokens/s)"><PLineChart :values="tpsHistory" color="var(--success)" :min="0" unit=" tok/s" /></PCard>
      <PCard title="活跃请求数 (Running + Waiting)"><PLineChart :values="queueHistory" color="var(--purple)" :min="0" unit=" req" /></PCard>
    </div>

    <PCard title="模型资产看板" :subtitle="`GET /v1/models · 当前模型 ${metrics?.model || '—'}`">
      <PTable :columns="modelColumns" :rows="models" row-key="id" empty-text="暂无模型" />
      <dl class="gh-kv mt-3">
        <dt>调度配置</dt>
        <dd class="gh-mono">max_model_len={{ metrics?.scheduler?.max_model_len ?? "—" }} · running={{ metrics?.scheduler?.running ?? 0 }} · waiting={{ metrics?.scheduler?.waiting ?? 0 }}</dd>
        <dt>累计 Token</dt>
        <dd class="gh-mono">prompt={{ metrics?.requests?.prompt_tokens ?? 0 }} · output={{ metrics?.requests?.output_tokens ?? 0 }}</dd>
        <dt>运行时长</dt>
        <dd class="gh-mono">{{ metrics?.requests?.uptime_s ?? 0 }} s</dd>
      </dl>
    </PCard>
  </div>
</template>
