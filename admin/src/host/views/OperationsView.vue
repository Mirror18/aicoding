<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from "vue";
import { apiRequest, errorMessage, streamText } from "@/shared/api/client";
import PBadge from "@/shared/primer/PBadge.vue";
import PButton from "@/shared/primer/PButton.vue";
import PCard from "@/shared/primer/PCard.vue";
import PTable, { type TableColumn } from "@/shared/primer/PTable.vue";
import { LAYER_LABELS, useEndpointsStore } from "../stores/env";

const endpoints = useEndpointsStore();
const status = ref<any>(null);
const loading = ref(false);
const error = ref("");
const expandedLogs = ref<string | null>(null);

const smokeRunning = ref(false);
const smokeOutput = ref("");
const smokeError = ref("");
const termRef = ref<HTMLElement | null>(null);

const columns: TableColumn[] = [
  { key: "key", label: "层", width: "64px" },
  { key: "name", label: "服务", width: "180px" },
  { key: "url", label: "地址", mono: true },
  { key: "pid", label: "PID", width: "80px", mono: true },
  { key: "latency_ms", label: "延迟", width: "82px", align: "right", mono: true },
  { key: "up", label: "状态", width: "90px" },
  { key: "actions", label: "操作", width: "150px" },
];

async function loadStatus() {
  loading.value = true;
  error.value = "";
  try {
    status.value = await apiRequest(endpoints.endpoints.ops, "/ops/status", { query: { logs: 12 } });
  } catch (err) {
    error.value = errorMessage(err);
  } finally {
    loading.value = false;
  }
}

function scrollTerm() {
  window.requestAnimationFrame(() => {
    if (termRef.value) termRef.value.scrollTop = termRef.value.scrollHeight;
  });
}

async function runSmoke() {
  if (smokeRunning.value) return;
  smokeRunning.value = true;
  smokeError.value = "";
  smokeOutput.value = "▶ 启动 ./scripts/smoke.sh …\n";
  scrollTerm();
  try {
    await streamText(
      `${endpoints.endpoints.ops.replace(/\/+$/, "")}/ops/smoke`,
      (chunk) => {
        smokeOutput.value += chunk;
        scrollTerm();
      },
      { method: "POST" },
    );
  } catch (err) {
    smokeError.value = errorMessage(err);
    smokeOutput.value += `\n[error] ${errorMessage(err)}\n`;
  } finally {
    smokeRunning.value = false;
    void loadStatus();
  }
}

let timer: number | undefined;
onMounted(() => {
  void loadStatus();
  timer = window.setInterval(() => {
    if (!document.hidden) void loadStatus();
  }, 8000);
});
onBeforeUnmount(() => window.clearInterval(timer));
</script>

<template>
  <div class="space-y-4">
    <div class="flex flex-wrap items-start justify-between gap-2">
      <div>
        <h2 class="gh-title">全局统一运维控制台</h2>
        <p class="gh-subtitle mt-0.5">
          通过根目录 ops 代理（{{ endpoints.endpoints.ops }}）查看服务进程/基础设施实时状态，并一键触发
          <code class="gh-mono">./scripts/smoke.sh</code> 7 项冒烟验证
        </p>
      </div>
      <div class="flex gap-2">
        <PButton size="sm" :loading="loading" @click="loadStatus()">刷新状态</PButton>
        <PButton variant="primary" size="sm" :loading="smokeRunning" @click="runSmoke()">
          {{ smokeRunning ? "冒烟运行中…" : "运行冒烟测试 (7 项)" }}
        </PButton>
      </div>
    </div>

    <div v-if="error" class="gh-error-box">{{ error }}</div>

    <PCard title="服务与基础设施实时状态" :subtitle="status ? `检查时间 ${status.checked_at}` : ''">
      <PTable :columns="columns" :rows="status?.services || []" row-key="key" empty-text="无法连接 ops 代理（默认 :8090）">
        <template #cell-key="{ row }">
          <PBadge :tone="row.up ? 'success' : 'danger'">{{ row.key.toUpperCase() }}</PBadge>
        </template>
        <template #cell-latency_ms="{ row }">
          <span class="gh-mono">{{ row.latency_ms != null ? `${row.latency_ms}ms` : "—" }}</span>
        </template>
        <template #cell-up="{ row }">
          <PBadge :tone="row.up ? 'success' : 'danger'">{{ row.up ? "online" : "offline" }}</PBadge>
        </template>
        <template #cell-actions="{ row }">
          <div class="flex gap-1">
            <button class="gh-btn gh-btn-sm" @click="expandedLogs = expandedLogs === row.key ? null : row.key">
              {{ expandedLogs === row.key ? "收起日志" : "日志" }}
            </button>
          </div>
        </template>
      </PTable>

      <div v-if="expandedLogs" class="mt-3">
        <div class="mb-1 text-xs font-semibold">
          {{ LAYER_LABELS[expandedLogs] }} · 最近日志（来自 /ops/status）
        </div>
        <pre class="gh-code max-h-60">{{ (status?.services || []).find((s: any) => s.key === expandedLogs)?.log_tail?.join("\n") || "暂无日志" }}</pre>
      </div>

      <div class="mt-4">
        <div class="mb-2 text-xs font-semibold">共享基础设施（Docker）</div>
        <div v-if="status?.infra?.length" class="grid gap-2 md:grid-cols-3">
          <div v-for="c in status.infra" :key="c.name" class="rounded-md border px-3 py-2" style="border-color: var(--border)">
            <div class="flex items-center justify-between gap-2 text-xs font-semibold">
              <span class="gh-mono">{{ c.name }}</span>
              <PBadge :tone="c.state === 'running' ? 'success' : 'warning'">{{ c.state }}</PBadge>
            </div>
            <div class="gh-mono mt-1 text-[10px] gh-muted">{{ c.status }}</div>
            <div class="gh-mono mt-0.5 text-[10px] gh-muted">{{ c.ports }}</div>
          </div>
        </div>
        <div v-else class="text-xs gh-muted">未获取到 aicoding-* 容器（Docker 不可用或未启动基础设施）。</div>
      </div>
    </PCard>

    <PCard title="冒烟测试终端" subtitle="./scripts/smoke.sh · 7 项验证（L0→L1→L2→L3→L4→L5→Trace 串联）">
      <template #actions>
        <PButton size="sm" :disabled="smokeRunning" @click="smokeOutput = ''">清空输出</PButton>
      </template>
      <div v-if="smokeError" class="gh-error-box mb-2">{{ smokeError }}</div>
      <div ref="termRef" class="gh-term">
        <pre v-if="smokeOutput" class="gh-pre-wrap">{{ smokeOutput }}</pre>
        <div v-else class="gh-muted">点击右上角「运行冒烟测试 (7 项)」开始；输出将实时流式展示。ops 代理位于 /ops/smoke。</div>
      </div>
      <div v-if="status?.smoke && !smokeRunning" class="mt-2 flex gap-2 text-[11px] gh-muted">
        <span>上次运行开始：{{ status.smoke.started_at || "—" }}</span>
        <span>结束：{{ status.smoke.finished_at || "—" }}</span>
        <span>退出码：{{ status.smoke.exit_code ?? "—" }}</span>
      </div>
    </PCard>
  </div>
</template>
