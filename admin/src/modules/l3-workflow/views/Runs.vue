<script setup lang="ts">
import { computed, onMounted, reactive, ref } from "vue";
import { apiRequest, errorMessage } from "@/shared/api/client";
import PBadge from "@/shared/primer/PBadge.vue";
import PButton from "@/shared/primer/PButton.vue";
import PCard from "@/shared/primer/PCard.vue";
import PDag, { type DagNode } from "@/shared/components/PDag.vue";
import PFormField from "@/shared/primer/PFormField.vue";
import PModal from "@/shared/primer/PModal.vue";
import PTable, { type TableColumn } from "@/shared/primer/PTable.vue";
import { PSchemaForm } from "@/shared/widgets";
import { useCredentialsStore, useEndpointsStore } from "@/host/stores/env";

const endpoints = useEndpointsStore();
const credentials = useCredentialsStore();
const api = (path: string, opts: Record<string, any> = {}) =>
  apiRequest(endpoints.endpoints.l3, path, { token: credentials.credentials.l3, ...opts });

const runs = ref<any[]>([]);
const workflows = ref<any[]>([]);
const loading = ref(false);
const error = ref("");
const notice = ref("");
const statusFilter = ref("");

const selectedRunId = ref("");
const detail = ref<any>(null);
const timeline = ref<any>(null);
const workflowSpec = ref<any>(null);
const detailLoading = ref(false);

const startOpen = ref(false);
const startForm = reactive<{ workflow_id: string; inputs: Record<string, any> }>({ workflow_id: "", inputs: {} });
const starting = ref(false);

const runColumns: TableColumn[] = [
  { key: "run_id", label: "Run ID", width: "190px", mono: true },
  { key: "workflow_id", label: "工作流", width: "160px", mono: true },
  { key: "status", label: "状态", width: "110px" },
  { key: "current_step", label: "当前步骤", width: "120px" },
  { key: "trace_id", label: "Trace", width: "160px", mono: true },
  { key: "created_at", label: "创建时间", width: "150px", mono: true },
];

const stepColumns: TableColumn[] = [
  { key: "step_id", label: "步骤", width: "140px", mono: true },
  { key: "step_type", label: "类型", width: "90px" },
  { key: "attempt", label: "尝试", width: "56px", align: "right" },
  { key: "status", label: "状态", width: "130px" },
  { key: "started_at", label: "开始", width: "150px", mono: true },
  { key: "finished_at", label: "结束", width: "150px", mono: true },
  { key: "duration_ms", label: "耗时", width: "80px", align: "right", mono: true },
];

const dagNodes = computed<DagNode[]>(() => {
  const steps = detail.value?.steps || [];
  const latestByStep: Record<string, any> = {};
  for (const s of steps) {
    const prev = latestByStep[s.step_id];
    if (!prev || Number(s.attempt) >= Number(prev.attempt)) latestByStep[s.step_id] = s;
  }
  const specSteps = workflowSpec.value?.spec?.steps || [];
  if (specSteps.length) {
    return specSteps.map((s: any) => ({
      id: s.id,
      label: s.name || s.id,
      sub: s.type,
      status: latestByStep[s.id]?.status || "PENDING",
    }));
  }
  return Object.values(latestByStep).map((s: any) => ({
    id: s.step_id,
    label: s.step_id,
    sub: s.step_type,
    status: s.status,
  }));
});

const pendingApprovals = computed(() => detail.value?.pending_approvals || []);

function showNotice(msg: string) {
  notice.value = msg;
  window.setTimeout(() => {
    if (notice.value === msg) notice.value = "";
  }, 4000);
}

async function load() {
  loading.value = true;
  error.value = "";
  try {
    const [r, w] = await Promise.all([
      api("/v1/runs", { query: { status: statusFilter.value || undefined } }),
      api("/v1/workflows"),
    ]);
    runs.value = r.runs || [];
    workflows.value = w.workflows || [];
    if (!startForm.workflow_id && workflows.value.length) startForm.workflow_id = workflows.value[0].workflow_id;
    if (!statusFilter.value) runs.value.sort((a, b) => String(b.created_at || "").localeCompare(String(a.created_at || "")));
  } catch (err) {
    error.value = errorMessage(err);
  } finally {
    loading.value = false;
  }
}

async function loadDetail(runId: string) {
  selectedRunId.value = runId;
  detailLoading.value = true;
  error.value = "";
  try {
    const [d, tl] = await Promise.all([
      api(`/v1/runs/${encodeURIComponent(runId)}`),
      api(`/v1/runs/${encodeURIComponent(runId)}/timeline`).catch(() => null),
    ]);
    detail.value = d;
    timeline.value = tl;
    const wfId = d?.run?.workflow_id;
    if (wfId) {
      try {
        workflowSpec.value = await api(`/v1/workflows/${encodeURIComponent(wfId)}`);
      } catch {
        workflowSpec.value = null;
      }
    }
  } catch (err) {
    error.value = errorMessage(err);
  } finally {
    detailLoading.value = false;
  }
}

const selectedWorkflow = computed(() => workflows.value.find((w) => w.workflow_id === startForm.workflow_id));

async function startRun() {
  if (!startForm.workflow_id) {
    error.value = "请先选择工作流（若列表为空，请到「工作流定义」注册）";
    return;
  }
  const inputs = { ...startForm.inputs };
  starting.value = true;
  error.value = "";
  try {
    const resp = await api(`/v1/workflows/${encodeURIComponent(startForm.workflow_id)}/runs`, {
      method: "POST",
      body: { inputs },
      timeoutMs: 300000,
    });
    startOpen.value = false;
    showNotice(`已触发运行 ${resp.run_id}（status=${resp.status}）`);
    await load();
    await loadDetail(resp.run_id);
  } catch (err) {
    error.value = errorMessage(err);
  } finally {
    starting.value = false;
  }
}

async function resumeRun() {
  if (!selectedRunId.value) return;
  detailLoading.value = true;
  try {
    await api(`/v1/runs/${encodeURIComponent(selectedRunId.value)}/resume`, { method: "POST", timeoutMs: 300000 });
    showNotice("已从 Checkpoint 断点续跑");
    await loadDetail(selectedRunId.value);
    await load();
  } catch (err) {
    error.value = errorMessage(err);
  } finally {
    detailLoading.value = false;
  }
}

async function cancelRun() {
  if (!selectedRunId.value) return;
  if (!window.confirm("确认取消该工作流运行实例？")) return;
  try {
    await api(`/v1/runs/${encodeURIComponent(selectedRunId.value)}/cancel`, { method: "POST" });
    showNotice("已取消运行实例");
    await loadDetail(selectedRunId.value);
    await load();
  } catch (err) {
    error.value = errorMessage(err);
  }
}

function runTone(status: string) {
  if (status === "COMPLETED") return "success";
  if (status === "FAILED") return "danger";
  if (status === "SUSPENDED") return "warning";
  if (status === "RUNNING") return "info";
  return "neutral";
}

onMounted(() => void load());
</script>

<template>
  <div class="space-y-4">
    <div class="flex flex-wrap items-end justify-between gap-2">
      <div class="flex flex-wrap items-end gap-2">
        <PFormField label="状态过滤">
          <select v-model="statusFilter" class="gh-select" style="width: 150px" @change="load()">
            <option value="">全部</option>
            <option v-for="s in ['PENDING', 'RUNNING', 'SUSPENDED', 'COMPLETED', 'FAILED', 'CANCELLED']" :key="s" :value="s">{{ s }}</option>
          </select>
        </PFormField>
        <PButton size="sm" :loading="loading" @click="load()">刷新</PButton>
      </div>
      <PButton variant="accent" size="sm" @click="startOpen = true">+ 触发工作流运行</PButton>
    </div>
    <div v-if="error" class="gh-error-box">{{ error }}</div>
    <div v-if="notice" class="gh-success-box">{{ notice }}</div>

    <PCard title="运行实例列表" subtitle="GET /v1/runs · 点击 Run 查看 DAG 状态、步骤时间线与断点续跑控制">
      <PTable :columns="runColumns" :rows="runs" row-key="run_id" empty-text="暂无运行记录">
        <template #cell-run_id="{ row }">
          <button class="gh-mono underline" style="color: var(--accent)" @click="loadDetail(row.run_id)">{{ row.run_id }}</button>
        </template>
        <template #cell-status="{ row }">
          <button @click="loadDetail(row.run_id)">
            <PBadge :tone="runTone(row.status)">{{ row.status }}</PBadge>
          </button>
        </template>
        <template #cell-created_at="{ row }">
          <span class="gh-mono text-[11px]">{{ String(row.created_at || "").replace("T", " ").replace("Z", "") }}</span>
        </template>
      </PTable>
    </PCard>

    <PCard
      v-if="selectedRunId"
      :title="`运行详情 · ${selectedRunId}`"
      :subtitle="detail?.run ? `workflow=${detail.run.workflow_id} · status=${detail.run.status} · trace=${detail.run.trace_id}` : ''"
    >
      <template #actions>
        <PButton size="sm" :loading="detailLoading" @click="loadDetail(selectedRunId)">刷新</PButton>
        <PButton
          v-if="detail?.run && !['COMPLETED', 'CANCELLED'].includes(detail.run.status)"
          variant="accent"
          size="sm"
          :loading="detailLoading"
          @click="resumeRun()"
        >
          Resume 断点续跑
        </PButton>
        <PButton
          v-if="detail?.run && !['COMPLETED', 'CANCELLED', 'FAILED'].includes(detail.run.status)"
          variant="danger"
          size="sm"
          @click="cancelRun()"
        >
          Cancel
        </PButton>
      </template>

      <div v-if="detailLoading && !detail" class="gh-empty">加载中…</div>
      <template v-else-if="detail">
        <div class="mb-3 flex flex-wrap gap-2">
          <PBadge :tone="runTone(detail.run.status)">{{ detail.run.status }}</PBadge>
          <PBadge>current_step={{ detail.run.current_step || "—" }}</PBadge>
          <PBadge v-if="detail.run.error" tone="danger">error={{ detail.run.error }}</PBadge>
          <PBadge v-if="pendingApprovals.length" tone="warning">等待审批 {{ pendingApprovals.length }}</PBadge>
        </div>

        <div class="gh-label">DAG 画布（步骤执行状态）</div>
        <PDag :nodes="dagNodes" />

        <div v-if="pendingApprovals.length" class="gh-warn-box mt-3">
          当前运行挂起等待人工审批：
          <span v-for="ap in pendingApprovals" :key="ap.approval_id" class="gh-mono">
            {{ ap.step_id }}（{{ ap.title || "审批" }}）
          </span>
          —— 请到「人工审批中心」处理。
        </div>

        <div class="gh-label mt-4">步骤执行时间线（timeline）</div>
        <PTable :columns="stepColumns" :rows="timeline?.steps || detail.steps || []" row-key="step_run_id" empty-text="暂无步骤执行记录">
          <template #cell-step_id="{ row }">
            <span class="gh-mono">{{ row.step_id }}</span>
          </template>
          <template #cell-status="{ row }">
            <PBadge :tone="row.status === 'COMPLETED' ? 'success' : row.status === 'FAILED' || row.status === 'REJECTED' ? 'danger' : row.status === 'WAITING_APPROVAL' ? 'warning' : 'neutral'">
              {{ row.status }}
            </PBadge>
          </template>
          <template #cell-duration_ms="{ row }">
            <span class="gh-mono">{{ row.duration_ms != null ? `${row.duration_ms}ms` : "—" }}</span>
          </template>
        </PTable>

        <div v-if="(timeline?.steps || []).some((s: any) => s.output && Object.keys(s.output).length)" class="mt-3">
          <div class="gh-label">步骤输出（最新记录）</div>
          <pre class="gh-code max-h-72">{{ JSON.stringify((timeline.steps).map((s: any) => ({ step_id: s.step_id, status: s.status, output: s.output, error: s.error })), null, 2) }}</pre>
        </div>
      </template>
    </PCard>

    <PModal v-model="startOpen" title="触发工作流运行" width="620px">
      <div class="space-y-4">
        <PFormField label="目标工作流定义">
          <select v-model="startForm.workflow_id" class="gh-select">
            <option value="">— 选择工作流 —</option>
            <option v-for="w in workflows" :key="w.workflow_id" :value="w.workflow_id">
              {{ w.name }}（{{ w.workflow_id }}）
            </option>
          </select>
        </PFormField>

        <div>
          <div class="gh-label mb-1.5">工作流启动入参 (Workflow Inputs)</div>
          <PSchemaForm
            :schema="selectedWorkflow?.inputs_schema"
            v-model="startForm.inputs"
          />
        </div>
      </div>
      <template #footer>
        <PButton @click="startOpen = false">取消</PButton>
        <PButton variant="accent" :loading="starting" @click="startRun()">开始运行</PButton>
      </template>
    </PModal>
  </div>
</template>
