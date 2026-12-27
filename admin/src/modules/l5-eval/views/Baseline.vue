<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import { apiRequest, errorMessage } from "@/shared/api/client";
import PBadge from "@/shared/primer/PBadge.vue";
import PButton from "@/shared/primer/PButton.vue";
import PCard from "@/shared/primer/PCard.vue";
import PTable, { type TableColumn } from "@/shared/primer/PTable.vue";
import { useCredentialsStore, useEndpointsStore } from "@/shared/stores/env";

const endpoints = useEndpointsStore();
const credentials = useCredentialsStore();
const api = (path: string, opts: Record<string, any> = {}) =>
  apiRequest(endpoints.endpoints.l5, path, { token: credentials.credentials.l5, ...opts });

const reports = ref<any[]>([]);
const current = ref("latest");
const report = ref<any>(null);
const baseline = ref<any>(null);
const baselineMeta = ref<any>(null);
const diff = ref<any>(null);
const loading = ref(false);
const error = ref("");
const notice = ref("");
const promoting = ref(false);

const caseColumns: TableColumn[] = [
  { key: "case_id", label: "Case ID", width: "220px", mono: true },
  { key: "baseline_score", label: "基线得分", width: "90px", align: "right" },
  { key: "current_score", label: "当前得分", width: "90px", align: "right" },
  { key: "delta", label: "Delta", width: "90px", align: "right" },
  { key: "status", label: "状态", width: "100px" },
];

const dimensionRows = computed(() => {
  const dims = diff.value?.dimension_deltas || {};
  return Object.entries(dims).map(([dimension, delta]) => ({
    dimension,
    delta: Number(delta),
    status: Number(delta) > 0 ? "improved" : Number(delta) < 0 ? "regressed" : "same",
  }));
});

const dimColumns: TableColumn[] = [
  { key: "dimension", label: "维度", width: "160px", mono: true },
  { key: "delta", label: "Delta（current − baseline）", align: "right" },
  { key: "status", label: "变化", width: "100px" },
];

async function loadReports() {
  try {
    const data = await api("/reports");
    reports.value = data.reports || [];
  } catch {
    reports.value = [];
  }
}

async function loadAll() {
  loading.value = true;
  error.value = "";
  notice.value = "";
  try {
    const path = current.value === "latest" ? "/reports/latest" : `/reports/${encodeURIComponent(current.value)}`;
    const [rep, baseResp] = await Promise.all([
      api(path),
      api("/baseline"),
    ]);
    report.value = rep;
    baseline.value = baseResp?.baseline || null;
    baselineMeta.value = baseResp || null;
    diff.value = null;
    try {
      const diffResp = await api("/baseline/diff", { query: { current: current.value } });
      diff.value = diffResp?.diff || null;
    } catch {
      diff.value = rep.baseline_diff || null;
    }
  } catch (err) {
    error.value = errorMessage(err);
  } finally {
    loading.value = false;
  }
}

async function promote() {
  if (!window.confirm(`确认将报告「${current.value}」固化发布为系统最新基线？`)) return;
  promoting.value = true;
  error.value = "";
  try {
    const resp = await api("/baseline/promote", { method: "POST", body: { report: current.value } });
    notice.value = `已固化基线：${resp.source} → ${resp.baseline}（total_score=${resp.total_score}）`;
    await loadAll();
  } catch (err) {
    error.value = errorMessage(err);
  } finally {
    promoting.value = false;
  }
}

function deltaTone(value: number) {
  if (value > 0) return "success";
  if (value < 0) return "danger";
  return "neutral";
}

function deltaText(value: number) {
  return `${value > 0 ? "+" : ""}${Number(value).toFixed(6)}`;
}

function caseStatusTone(status: string) {
  if (status === "improved") return "success";
  if (status === "regressed") return "danger";
  return "neutral";
}

onMounted(async () => {
  await loadReports();
  await loadAll();
});
</script>

<template>
  <div class="space-y-4">
    <div class="flex flex-wrap items-end justify-between gap-2">
      <div class="flex flex-wrap items-end gap-2">
        <div>
          <div class="gh-label">当前报告</div>
          <select v-model="current" class="gh-select" style="width: 240px" @change="loadAll()">
            <option value="latest">latest（最新）</option>
            <option v-for="r in reports.filter((x) => x.name !== 'latest')" :key="r.name" :value="r.name">{{ r.name }}</option>
          </select>
        </div>
        <PButton size="sm" :loading="loading" @click="loadAll(); loadReports()">刷新</PButton>
      </div>
      <PButton variant="primary" size="sm" :loading="promoting" :disabled="!report" @click="promote()">
        一键固化当前报告为基线
      </PButton>
    </div>
    <div v-if="error" class="gh-error-box">{{ error }}</div>
    <div v-if="notice" class="gh-success-box">{{ notice }}</div>

    <PCard title="基线状态" :subtitle="`GET /baseline · 当前基线文件：${baselineMeta?.path || '—'}`">
      <div v-if="baseline" class="flex flex-wrap items-center gap-2 text-xs">
        <PBadge tone="success">已固化基线</PBadge>
        <span class="gh-mono">{{ baseline.suite_name }} v{{ baseline.suite_version }}</span>
        <PBadge>score={{ Number(baseline.summary?.total_score ?? 0).toFixed(4) }}</PBadge>
        <PBadge>{{ baseline.generated_at }}</PBadge>
      </div>
      <div v-else class="gh-warn-box">
        尚未固化系统基线。可将某份报告一键固化为最新基线；也可先在 L5 执行
        <code class="gh-mono">eval run --baseline baselines/l2_baseline.json</code> 生成带基线 Diff 的报告。
        <span v-if="baselineMeta?.available?.length" class="gh-mono"> 可用基线文件：{{ baselineMeta.available.join(", ") }}</span>
      </div>
    </PCard>

    <template v-if="report && report.summary">
      <div class="grid gap-3 md:grid-cols-4">
        <PCard>
          <div class="gh-subtitle">当前得分</div>
          <div class="mt-1 text-2xl font-semibold">{{ Number(report.summary.total_score).toFixed(4) }}</div>
        </PCard>
        <PCard>
          <div class="gh-subtitle">基线得分</div>
          <div class="mt-1 text-2xl font-semibold">
            {{ diff ? Number(diff.baseline_score).toFixed(4) : baseline ? Number(baseline.summary.total_score).toFixed(4) : "—" }}
          </div>
        </PCard>
        <PCard>
          <div class="gh-subtitle">总分 Delta</div>
          <div class="mt-1 text-2xl font-semibold" :style="{ color: diff ? (diff.delta > 0 ? 'var(--success)' : diff.delta < 0 ? 'var(--danger)' : 'var(--text)') : 'var(--muted)' }">
            {{ diff ? deltaText(diff.delta) : "—" }}
          </div>
          <div v-if="diff" class="gh-mono mt-1 text-[11px] gh-muted">{{ diff.delta_pct > 0 ? "+" : "" }}{{ diff.delta_pct }}%</div>
        </PCard>
        <PCard>
          <div class="gh-subtitle">通过率 Delta</div>
          <div class="mt-1 text-2xl font-semibold">
            {{ diff ? deltaText(diff.pass_rate_delta) : "—" }}
          </div>
          <div class="gh-mono mt-1 text-[11px] gh-muted">
            current pass_rate={{ (Number(report.summary.pass_rate) * 100).toFixed(1) }}%
          </div>
        </PCard>
      </div>

      <PCard v-if="diff" title="基线 Diff 对比视图" subtitle="类似 GitHub PR 差异比较：直观高亮相对 Baseline 的提升与退步">
        <div class="mb-3 flex flex-wrap gap-2 text-xs">
          <PBadge tone="success">提升用例 {{ diff.improved_cases?.length ?? 0 }}</PBadge>
          <PBadge tone="danger">退化用例 {{ diff.regressed_cases?.length ?? 0 }}</PBadge>
          <PBadge>新增用例 {{ diff.added_cases?.length ?? 0 }}</PBadge>
          <PBadge>移除用例 {{ diff.removed_cases?.length ?? 0 }}</PBadge>
          <PBadge v-if="diff.improved_dimensions?.length" tone="success">提升维度 {{ diff.improved_dimensions.join(", ") }}</PBadge>
          <PBadge v-if="diff.regressed_dimensions?.length" tone="danger">退化维度 {{ diff.regressed_dimensions.join(", ") }}</PBadge>
        </div>

        <div class="grid gap-4 lg:grid-cols-2">
          <div>
            <div class="gh-label">维度 Delta</div>
            <PTable :columns="dimColumns" :rows="dimensionRows" row-key="dimension" empty-text="无维度差异">
              <template #cell-delta="{ row }">
                <span class="gh-mono" :style="{ color: row.delta > 0 ? 'var(--success)' : row.delta < 0 ? 'var(--danger)' : 'var(--muted)' }">
                  {{ deltaText(row.delta) }}
                </span>
              </template>
              <template #cell-status="{ row }">
                <PBadge :tone="caseStatusTone(row.status)">{{ row.status }}</PBadge>
              </template>
            </PTable>
          </div>
          <div>
            <div class="gh-label">用例级 Diff</div>
            <div class="max-h-[360px] overflow-y-auto">
              <PTable :columns="caseColumns" :rows="diff.case_deltas || []" row-key="case_id" empty-text="无共有用例差异">
                <template #cell-baseline_score="{ row }">
                  <span class="gh-mono">{{ Number(row.baseline_score).toFixed(4) }}</span>
                </template>
                <template #cell-current_score="{ row }">
                  <span class="gh-mono">{{ Number(row.current_score).toFixed(4) }}</span>
                </template>
                <template #cell-delta="{ row }">
                  <span class="gh-mono" :style="{ color: row.delta > 0 ? 'var(--success)' : row.delta < 0 ? 'var(--danger)' : 'var(--muted)' }">
                    {{ deltaText(row.delta) }}
                  </span>
                </template>
                <template #cell-status="{ row }">
                  <PBadge :tone="caseStatusTone(row.status)">{{ row.status }}</PBadge>
                </template>
              </PTable>
            </div>
          </div>
        </div>
      </PCard>

      <PCard v-else title="基线 Diff 对比视图">
        <div class="gh-warn-box">
          当前无法计算 Diff（缺少已固化基线，或报告未携带 baseline_diff）。可在上方点击「一键固化当前报告为基线」后，
          再对后续报告进行比较；或在 L5 用 <code class="gh-mono">--baseline</code> 运行评测生成内置 diff。
        </div>
      </PCard>
    </template>

    <PCard v-else-if="!loading">
      <div class="gh-empty">暂无报告可供对比</div>
    </PCard>
  </div>
</template>
