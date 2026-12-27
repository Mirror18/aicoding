<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import { apiRequest, errorMessage } from "@/shared/api/client";
import PBadge from "@/shared/primer/PBadge.vue";
import PButton from "@/shared/primer/PButton.vue";
import PCard from "@/shared/primer/PCard.vue";
import PTable, { type TableColumn } from "@/shared/primer/PTable.vue";
import PRadarChart from "@/shared/components/PRadarChart.vue";
import { useCredentialsStore, useEndpointsStore } from "@/shared/stores/env";

const endpoints = useEndpointsStore();
const credentials = useCredentialsStore();
const api = (path: string, opts: Record<string, any> = {}) =>
  apiRequest(endpoints.endpoints.l5, path, { token: credentials.credentials.l5, ...opts });

const reports = ref<any[]>([]);
const selected = ref("latest");
const report = ref<any>(null);
const loading = ref(false);
const error = ref("");

const summary = computed(() => report.value?.summary || null);
const radarAxes = computed(() => {
  const dims = summary.value?.dimension_scores || {};
  const axes = Object.entries(dims).map(([label, value]) => ({ label, value: Number(value) }));
  if (!axes.length) {
    const cats = summary.value?.category_pass_rates || {};
    for (const [label, value] of Object.entries(cats)) axes.push({ label, value: Number(value) });
  }
  return axes;
});
const passed = computed(() => report.value?.gate?.passed);

const caseColumns: TableColumn[] = [
  { key: "case_id", label: "Case", width: "200px", mono: true },
  { key: "case_name", label: "名称" },
  { key: "category", label: "分类", width: "110px" },
  { key: "passed", label: "通过", width: "70px" },
  { key: "total_score", label: "得分", width: "76px", align: "right" },
  { key: "latency_ms", label: "延迟", width: "76px", align: "right", mono: true },
  { key: "failure_tags", label: "失败标签" },
];

const failingCases = computed(() =>
  (report.value?.case_results || [])
    .filter((c: any) => !c.passed || (c.failure_tags || []).length)
    .sort((a: any, b: any) => Number(a.total_score) - Number(b.total_score))
    .slice(0, 30),
);

async function loadReports() {
  try {
    const data = await api("/reports");
    reports.value = data.reports || [];
  } catch {
    reports.value = [];
  }
}

async function loadReport() {
  loading.value = true;
  error.value = "";
  try {
    const path = selected.value === "latest" ? "/reports/latest" : `/reports/${encodeURIComponent(selected.value)}`;
    report.value = await api(path);
  } catch (err) {
    error.value = errorMessage(err);
    report.value = null;
  } finally {
    loading.value = false;
  }
}

async function selectReport() {
  await loadReport();
}

function scoreTone(score: number) {
  if (score >= 0.8) return "success";
  if (score >= 0.5) return "warning";
  return "danger";
}

onMounted(async () => {
  await loadReports();
  await loadReport();
});
</script>

<template>
  <div class="space-y-4">
    <div class="flex flex-wrap items-end justify-between gap-2">
      <div class="flex flex-wrap items-end gap-2">
        <div>
          <div class="gh-label">报告选择</div>
          <select v-model="selected" class="gh-select" style="width: 240px" @change="selectReport()">
            <option value="latest">latest（最新）</option>
            <option v-for="r in reports.filter((x) => x.name !== 'latest')" :key="r.name" :value="r.name">{{ r.name }}</option>
          </select>
        </div>
        <PButton size="sm" :loading="loading" @click="loadReport(); loadReports()">刷新</PButton>
      </div>
      <div v-if="reports.length" class="gh-subtitle">
        报告目录共 {{ reports.length }} 份 · 最近：{{ reports[0].name }}（{{ reports[0].modified_at }}）
      </div>
    </div>
    <div v-if="error" class="gh-error-box">{{ error }}（请确认 L5 报表服务已启动：<code class="gh-mono">eval serve --port 8500</code>）</div>

    <template v-if="report && summary">
      <div class="grid gap-3 md:grid-cols-5">
        <PCard>
          <div class="gh-subtitle">综合得分 total_score</div>
          <div class="mt-1 text-2xl font-semibold">{{ Number(summary.total_score).toFixed(4) }}</div>
          <PBadge :tone="scoreTone(Number(summary.total_score))" class="mt-1">满分 1.0</PBadge>
        </PCard>
        <PCard>
          <div class="gh-subtitle">通过率 pass_rate</div>
          <div class="mt-1 text-2xl font-semibold">{{ (Number(summary.pass_rate) * 100).toFixed(1) }}%</div>
          <div class="gh-mono mt-1 text-[11px] gh-muted">{{ summary.passed_cases }} / {{ summary.total_cases }} cases</div>
        </PCard>
        <PCard>
          <div class="gh-subtitle">失败用例</div>
          <div class="mt-1 text-2xl font-semibold" :style="{ color: summary.failed_cases > 0 ? 'var(--danger)' : 'var(--success)' }">
            {{ summary.failed_cases }}
          </div>
          <div class="gh-mono mt-1 text-[11px] gh-muted">avg latency {{ summary.avg_latency_ms }} ms</div>
        </PCard>
        <PCard>
          <div class="gh-subtitle">成本 / Token</div>
          <div class="mt-1 text-2xl font-semibold">${{ Number(summary.total_cost_usd).toFixed(4) }}</div>
          <div class="gh-mono mt-1 text-[11px] gh-muted">in {{ summary.total_input_tokens }} · out {{ summary.total_output_tokens }}</div>
        </PCard>
        <PCard>
          <div class="gh-subtitle">回归门禁 Gate</div>
          <div class="mt-1 text-2xl font-semibold" :style="{ color: passed ? 'var(--success)' : 'var(--danger)' }">
            {{ report.gate ? (passed ? "PASS" : "BLOCK") : "—" }}
          </div>
          <div class="gh-mono mt-1 text-[11px] gh-muted">
            {{ report.gate ? `threshold=${report.gate.threshold} exit=${report.gate.exit_code}` : "无门禁结果" }}
          </div>
        </PCard>
      </div>

      <div class="grid gap-4 lg:grid-cols-[320px_minmax(0,1fr)]">
        <PCard title="评测雷达图" :subtitle="`${report.suite_name} v${report.suite_version} · target=${report.target?.kind || '—'}`">
          <PRadarChart v-if="radarAxes.length" :axes="radarAxes" />
          <div v-else class="gh-empty">报告缺少维度分数</div>
          <dl class="gh-kv mt-2">
            <dt>生成时间</dt>
            <dd class="gh-mono">{{ report.generated_at }}</dd>
            <dt>Judge 模型</dt>
            <dd class="gh-mono">{{ report.judge_model || "（未启用）" }}</dd>
            <dt>用例数</dt>
            <dd class="gh-mono">{{ report.case_results?.length ?? 0 }}</dd>
          </dl>
        </PCard>

        <div class="space-y-4">
          <PCard title="维度得分 / 分类通过率">
            <div class="grid gap-4 md:grid-cols-2">
              <div>
                <div class="gh-label">dimension_scores</div>
                <div v-for="(v, k) in summary.dimension_scores" :key="k" class="mb-2">
                  <div class="flex items-center justify-between text-xs">
                    <span class="gh-mono">{{ k }}</span>
                    <span class="gh-mono">{{ (Number(v) * 100).toFixed(1) }}%</span>
                  </div>
                  <div class="mt-1 h-2 rounded-sm" style="background: var(--bg)">
                    <div class="h-2 rounded-sm" :style="{ width: `${Math.min(100, Number(v) * 100)}%`, background: 'var(--accent)' }" />
                  </div>
                </div>
              </div>
              <div>
                <div class="gh-label">category_pass_rates</div>
                <div v-for="(v, k) in summary.category_pass_rates" :key="k" class="mb-2">
                  <div class="flex items-center justify-between text-xs">
                    <span class="gh-mono">{{ k }}</span>
                    <span class="gh-mono">{{ (Number(v) * 100).toFixed(1) }}%</span>
                  </div>
                  <div class="mt-1 h-2 rounded-sm" style="background: var(--bg)">
                    <div class="h-2 rounded-sm" :style="{ width: `${Math.min(100, Number(v) * 100)}%`, background: 'var(--success)' }" />
                  </div>
                </div>
              </div>
            </div>
          </PCard>

          <PCard v-if="report.gate?.checks?.length" title="门禁规则检查">
            <div class="space-y-1.5">
              <div v-for="c in report.gate.checks" :key="c.name" class="flex items-start justify-between gap-2 rounded-md border px-2 py-1.5 text-xs" style="border-color: var(--border)">
                <div>
                  <div class="font-semibold">{{ c.name }}</div>
                  <div class="gh-muted text-[11px]">{{ c.detail }}</div>
                </div>
                <PBadge :tone="c.passed ? 'success' : 'danger'">{{ c.passed ? "pass" : "fail" }}</PBadge>
              </div>
              <div v-if="report.gate.reasons?.length" class="gh-error-box mt-2">{{ report.gate.reasons.join("\n") }}</div>
            </div>
          </PCard>
        </div>
      </div>

      <div class="grid gap-4 lg:grid-cols-2">
        <PCard title="失败归因聚类（failure_clusters）" :subtitle="`${report.failure_clusters?.length ?? 0} 类`">
          <div v-if="!report.failure_clusters?.length" class="gh-empty">无失败聚类（全部通过或未启用归因）</div>
          <div v-for="c in report.failure_clusters" :key="c.pattern" class="mb-2 rounded-md border p-2 text-xs" style="border-color: var(--border)">
            <div class="flex items-center justify-between gap-2">
              <span class="gh-mono font-semibold">{{ c.pattern }}</span>
              <PBadge tone="danger">{{ c.count }} 例 · {{ (Number(c.share) * 100).toFixed(1) }}%</PBadge>
            </div>
            <div class="mt-1 gh-muted">{{ c.description }}</div>
            <div class="gh-mono mt-1 text-[11px]">cases: {{ (c.case_ids || []).join(", ") }}</div>
          </div>
          <div v-if="summary.failure_tag_counts && Object.keys(summary.failure_tag_counts).length" class="mt-3 flex flex-wrap gap-1">
            <PBadge v-for="(cnt, tag) in summary.failure_tag_counts" :key="tag" tone="warning">{{ tag }} × {{ cnt }}</PBadge>
          </div>
        </PCard>

        <PCard title="优化建议（advices）" :subtitle="`${report.advices?.length ?? 0} 条`">
          <div v-if="!report.advices?.length" class="gh-empty">暂无优化建议</div>
          <div v-for="(a, i) in report.advices" :key="i" class="mb-2 rounded-md border p-2 text-xs" style="border-color: var(--border)">
            <div class="flex items-center justify-between gap-2">
              <span class="font-semibold">{{ a.title }}</span>
              <PBadge :tone="a.priority === 'high' ? 'danger' : a.priority === 'medium' ? 'warning' : 'neutral'">{{ a.priority }}</PBadge>
            </div>
            <div class="mt-1 gh-muted">{{ a.suggestion }}</div>
            <div class="gh-mono mt-1 text-[11px] gh-muted">target={{ a.target }} · pattern={{ a.pattern }}</div>
          </div>
        </PCard>
      </div>

      <PCard title="低分 / 失败用例明细" :subtitle="`最多展示 30 条（失败用例优先）`">
        <PTable :columns="caseColumns" :rows="failingCases" row-key="case_id" empty-text="没有失败用例 🎉">
          <template #cell-passed="{ row }">
            <PBadge :tone="row.passed ? 'success' : 'danger'">{{ row.passed ? "pass" : "fail" }}</PBadge>
          </template>
          <template #cell-total_score="{ row }">
            <span class="gh-mono">{{ Number(row.total_score).toFixed(4) }}</span>
          </template>
          <template #cell-latency_ms="{ row }">
            <span class="gh-mono">{{ Number(row.latency_ms || 0).toFixed(1) }}</span>
          </template>
          <template #cell-failure_tags="{ row }">
            <div class="flex flex-wrap gap-1">
              <PBadge v-for="t in row.failure_tags || []" :key="t" tone="warning">{{ t }}</PBadge>
              <span v-if="!(row.failure_tags || []).length" class="gh-muted">—</span>
            </div>
          </template>
        </PTable>
      </PCard>
    </template>

    <PCard v-else-if="!loading" title="评测雷达大盘">
      <div class="gh-empty">
        <div>暂无评测报告</div>
        <div class="text-[11px]">
          在 L5 目录执行：<code class="gh-mono">eval run --suite suites/standard_l2_suite.yaml --target mock --report reports/latest</code>
          后刷新本页
        </div>
      </div>
    </PCard>
  </div>
</template>
