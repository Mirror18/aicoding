<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from "vue";
import { apiRequest, errorMessage } from "@/shared/api/client";
import PBadge from "@/shared/primer/PBadge.vue";
import PButton from "@/shared/primer/PButton.vue";
import PCard from "@/shared/primer/PCard.vue";
import PDag, { type DagNode } from "@/shared/components/PDag.vue";
import PFormField from "@/shared/primer/PFormField.vue";
import PModal from "@/shared/primer/PModal.vue";
import PTable, { type TableColumn } from "@/shared/primer/PTable.vue";
import PPagination from "@/shared/primer/PPagination.vue";
import { PDrawer } from "@/shared/widgets";
import { useClientPagination } from "@/shared/hooks/usePagination";
import { useCredentialsStore, useEndpointsStore } from "@/shared/stores/env";
import POcticon from "@/shared/primer/POcticon.vue";

const endpoints = useEndpointsStore();
const credentials = useCredentialsStore();
const api = (path: string, opts: Record<string, any> = {}) =>
  apiRequest(endpoints.endpoints.l3, path, { token: credentials.credentials.l3, ...opts });

const runs = ref<any[]>([]);
const { page, pageSize, total, pagedList } = useClientPagination(runs, 10);

const workflows = ref<any[]>([]);
const loading = ref(false);
const error = ref("");
const notice = ref("");
const statusFilter = ref("");

// 抽屉状态替代原来的在页面底部硬堆
const detailDrawerOpen = ref(false);
const selectedRunId = ref("");
const detail = ref<any>(null);
const timeline = ref<any>(null);
const workflowSpec = ref<any>(null);
const detailLoading = ref(false);

// 启动表单与动态参数模型
const startOpen = ref(false);
const starting = ref(false);
const startForm = reactive<{ workflow_id: string }>({ workflow_id: "" });

// 可视化参数输入项列表，彻底告别必须纯手写 JSON
interface InputParamItem {
  id: string;
  key: string;
  type: "string" | "number" | "boolean" | "json";
  value: string;
}

const inputMode = ref<"form" | "json">("form");
const paramItems = ref<InputParamItem[]>([]);
const rawInputsJson = ref("{}");
const jsonError = ref("");

const runColumns: TableColumn[] = [
  { key: "run_id", label: "Run ID", width: "190px", mono: true },
  { key: "workflow_id", label: "工作流", width: "160px", mono: true },
  { key: "status", label: "状态", width: "110px" },
  { key: "current_step", label: "当前步骤", width: "120px" },
  { key: "trace_id", label: "Trace", width: "160px", mono: true },
  { key: "created_at", label: "创建时间", width: "150px", mono: true },
  { key: "actions", label: "操作", width: "90px" },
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
const selectedWorkflow = computed(() => workflows.value.find((w) => w.workflow_id === startForm.workflow_id));

function showNotice(msg: string) {
  notice.value = msg;
  window.setTimeout(() => {
    if (notice.value === msg) notice.value = "";
  }, 4000);
}

// 自动检测工作流中引用的模板变量并构建可视化表单控件
watch(
  () => startForm.workflow_id,
  (wfId) => {
    const wf = workflows.value.find((w) => w.workflow_id === wfId);
    if (!wf) return;

    const detectedKeys = new Set<string>();
    // 从 spec 或 raw yaml 中提取 inputs.xxx
    const content = JSON.stringify(wf);
    const matches = content.matchAll(/inputs\.([a-zA-Z0-9_-]+)/g);
    for (const m of matches) {
      if (m[1]) detectedKeys.add(m[1]);
    }

    if (detectedKeys.size > 0) {
      paramItems.value = Array.from(detectedKeys).map((key) => ({
        id: `param_${Math.random().toString(36).slice(2, 8)}`,
        key,
        type: "string",
        value: "",
      }));
    } else if (paramItems.value.length === 0) {
      // 默认提供一个常用参数项
      paramItems.value = [
        { id: "param_1", key: "message", type: "string", value: "Hello aicoding workflow" },
      ];
    }
    syncParamsToJson();
  },
);

function addParam(key = "", val = "", type: InputParamItem["type"] = "string") {
  paramItems.value.push({
    id: `param_${Math.random().toString(36).slice(2, 8)}`,
    key,
    type,
    value: val,
  });
  syncParamsToJson();
}

function removeParam(index: number) {
  paramItems.value.splice(index, 1);
  syncParamsToJson();
}

function syncParamsToJson() {
  const result: Record<string, any> = {};
  for (const item of paramItems.value) {
    const k = item.key.trim();
    if (!k) continue;
    if (item.type === "number") {
      result[k] = Number(item.value) || 0;
    } else if (item.type === "boolean") {
      result[k] = item.value === "true";
    } else if (item.type === "json") {
      try {
        result[k] = JSON.parse(item.value || "{}");
      } catch {
        result[k] = item.value;
      }
    } else {
      result[k] = item.value;
    }
  }
  rawInputsJson.value = JSON.stringify(result, null, 2);
  jsonError.value = "";
}

function onJsonInput(e: Event) {
  const text = (e.target as HTMLTextAreaElement).value;
  rawInputsJson.value = text;
  try {
    const parsed = JSON.parse(text || "{}");
    jsonError.value = "";
    // 将 JSON 解析回表单项
    if (typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)) {
      paramItems.value = Object.entries(parsed).map(([k, v]) => {
        let t: InputParamItem["type"] = "string";
        let strVal = String(v);
        if (typeof v === "number") t = "number";
        else if (typeof v === "boolean") t = "boolean";
        else if (typeof v === "object" && v !== null) {
          t = "json";
          strVal = JSON.stringify(v);
        }
        return {
          id: `param_${Math.random().toString(36).slice(2, 8)}`,
          key: k,
          type: t,
          value: strVal,
        };
      });
    }
  } catch (err) {
    jsonError.value = (err as Error).message;
  }
}

function applyPreset(presetType: "rag" | "coding" | "research") {
  if (presetType === "rag") {
    paramItems.value = [
      { id: "p1", key: "query", type: "string", value: "如何快速部署本地 L0 引擎？" },
      { id: "p2", key: "top_k", type: "number", value: "5" },
    ];
  } else if (presetType === "coding") {
    paramItems.value = [
      { id: "p1", key: "repo_path", type: "string", value: "/home/mirror/projects/dev/aicoding" },
      { id: "p2", key: "task_instruction", type: "string", value: "优化表格分页与抽屉交互" },
    ];
  } else {
    paramItems.value = [
      { id: "p1", key: "topic", type: "string", value: "2026 年现代推理引擎性能演进" },
      { id: "p2", key: "max_depth", type: "number", value: "3" },
    ];
  }
  syncParamsToJson();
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

// 采用弹窗/抽屉展示运行实例详情，绝不堆在列表下方
async function openRunDetail(runId: string) {
  selectedRunId.value = runId;
  detailDrawerOpen.value = true;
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

async function startRun() {
  if (!startForm.workflow_id) {
    error.value = "请先选择目标工作流";
    return;
  }
  let finalInputs: Record<string, any> = {};
  try {
    finalInputs = JSON.parse(rawInputsJson.value || "{}");
  } catch {
    error.value = "入参 JSON 语法不合法，请在表单检查";
    return;
  }

  starting.value = true;
  error.value = "";
  try {
    const resp = await api(`/v1/workflows/${encodeURIComponent(startForm.workflow_id)}/runs`, {
      method: "POST",
      body: { inputs: finalInputs },
      timeoutMs: 300000,
    });
    startOpen.value = false;
    showNotice(`已触发运行 ${resp.run_id}（status=${resp.status}）`);
    await load();
    await openRunDetail(resp.run_id);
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
    await openRunDetail(selectedRunId.value);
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
    await openRunDetail(selectedRunId.value);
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
    <!-- 顶端过滤与发起按钮 -->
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

    <!-- 运行实例主表格（带分页，点击直接唤出抽屉弹窗） -->
    <PCard title="运行实例列表" subtitle="GET /v1/runs · 点击 Run ID 打开抽屉弹窗查看 DAG 与执行步骤">
      <PTable :columns="runColumns" :rows="pagedList" row-key="run_id" empty-text="暂无运行记录">
        <template #cell-run_id="{ row }">
          <button
            class="gh-mono underline text-blue-400 hover:text-blue-300 transition text-left cursor-pointer"
            title="点击打开抽屉查看运行详情"
            @click="openRunDetail(row.run_id)"
          >
            {{ row.run_id }}
          </button>
        </template>
        <template #cell-status="{ row }">
          <button class="cursor-pointer" @click="openRunDetail(row.run_id)">
            <PBadge :tone="runTone(row.status)">{{ row.status }}</PBadge>
          </button>
        </template>
        <template #cell-created_at="{ row }">
          <span class="gh-mono text-[11px]">{{ String(row.created_at || "").replace("T", " ").replace("Z", "") }}</span>
        </template>
        <template #cell-actions="{ row }">
          <button
            class="gh-btn gh-btn-sm !py-0.5 !px-2 text-[11px]"
            @click="openRunDetail(row.run_id)"
          >
            详情 ↗
          </button>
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

    <!-- 运行实例详情【使用滑出抽屉 PDrawer 展示，绝不堆在列表下面】 -->
    <PDrawer
      v-model="detailDrawerOpen"
      :title="`运行详情 · ${selectedRunId}`"
      :subtitle="detail?.run ? `workflow=${detail.run.workflow_id} · status=${detail.run.status} · trace=${detail.run.trace_id}` : '工作流运行实例执行轨迹与上下文'"
      width="820px"
    >
      <div v-if="detailLoading && !detail" class="gh-empty py-12">
        <POcticon name="refresh" class="gh-spin text-2xl" :size="24" />
        <span class="mt-2 text-xs">正在重组 DAG 拓扑与执行时间线…</span>
      </div>

      <div v-else-if="detail" class="space-y-4">
        <!-- 头部状态与控制栏 -->
        <div class="flex flex-wrap items-center justify-between gap-2 p-3 rounded-md border" :style="{ borderColor: 'var(--border)', background: 'var(--panel2)' }">
          <div class="flex flex-wrap items-center gap-2">
            <PBadge :tone="runTone(detail.run.status)">{{ detail.run.status }}</PBadge>
            <span class="text-xs text-[var(--muted)]">当前步骤:</span>
            <span class="gh-mono font-semibold text-xs">{{ detail.run.current_step || "—" }}</span>
            <PBadge v-if="pendingApprovals.length" tone="warning">等待审批 ({{ pendingApprovals.length }})</PBadge>
          </div>

          <div class="flex items-center gap-2">
            <PButton size="sm" :loading="detailLoading" @click="openRunDetail(selectedRunId)">刷新</PButton>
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
              取消运行
            </PButton>
          </div>
        </div>

        <div v-if="detail.run.error" class="gh-error-box">
          {{ detail.run.error }}
        </div>

        <!-- DAG 画布 -->
        <div>
          <div class="gh-label mb-1.5 flex items-center justify-between">
            <span>DAG 步骤执行依赖拓扑图</span>
            <span class="text-[11px] text-[var(--muted)]">绿色完成 / 蓝色运行 / 黄色挂起 / 红色失败</span>
          </div>
          <PDag :nodes="dagNodes" />
        </div>

        <!-- 人工审批提醒 -->
        <div v-if="pendingApprovals.length" class="gh-warn-box">
          <div class="font-semibold mb-1">当前运行已在 Approval 节点挂起：</div>
          <div v-for="ap in pendingApprovals" :key="ap.approval_id" class="gh-mono text-[11px]">
            • 步骤 {{ ap.step_id }}：{{ ap.title || "人工审批确认" }}（{{ ap.prompt || "请审核后放行" }}）
          </div>
          <div class="mt-2 text-xs">请点击侧栏或目录进入「人工审批中心」处理该决议。</div>
        </div>

        <!-- 步骤时间线表格 -->
        <div>
          <div class="gh-label mb-1.5">步骤执行时间线 (Timeline)</div>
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
        </div>

        <!-- 步骤最新输出 JSON -->
        <div v-if="(timeline?.steps || []).some((s: any) => s.output && Object.keys(s.output).length)">
          <div class="gh-label mb-1.5">步骤输出详情记录</div>
          <pre class="gh-code max-h-60 text-xs">{{ JSON.stringify((timeline.steps).map((s: any) => ({ step_id: s.step_id, status: s.status, output: s.output, error: s.error })), null, 2) }}</pre>
        </div>
      </div>
    </PDrawer>

    <!-- 触发工作流运行模态弹窗（带结构化可视化表单，绝不强迫手写 JSON） -->
    <PModal v-model="startOpen" title="🚀 触发工作流运行 (Start Workflow Run)" width="680px">
      <div class="space-y-4">
        <!-- 目标工作流下拉选择 -->
        <PFormField label="目标工作流定义" hint="选择已在 L3 注册的工作流 DSL">
          <select v-model="startForm.workflow_id" class="gh-select">
            <option value="">— 选择工作流 —</option>
            <option v-for="w in workflows" :key="w.workflow_id" :value="w.workflow_id">
              {{ w.name }}（{{ w.workflow_id }}）
            </option>
          </select>
        </PFormField>

        <!-- 输入模式切换：可视化动态表单 vs 专家 JSON -->
        <div class="rounded-lg border p-3" :style="{ borderColor: 'var(--border)', background: 'var(--panel2)' }">
          <div class="flex items-center justify-between mb-3 border-b pb-2" :style="{ borderColor: 'var(--border-soft)' }">
            <div>
              <div class="text-xs font-bold text-[var(--text)]">工作流启动入参设置</div>
              <div class="text-[11px] text-[var(--muted)]">可视化字段输入，自动转换为后端执行入参</div>
            </div>

            <!-- Tab 切换 -->
            <div class="flex rounded-md border p-0.5 text-[11px]" :style="{ borderColor: 'var(--border)', background: 'var(--panel)' }">
              <button
                type="button"
                class="rounded px-2.5 py-1 font-medium transition cursor-pointer"
                :class="inputMode === 'form' ? 'bg-blue-600 text-white shadow-sm' : 'text-[var(--muted)]'"
                @click="inputMode = 'form'"
              >
                📋 可视化表单
              </button>
              <button
                type="button"
                class="rounded px-2.5 py-1 font-medium transition cursor-pointer"
                :class="inputMode === 'json' ? 'bg-blue-600 text-white shadow-sm' : 'text-[var(--muted)]'"
                @click="inputMode = 'json'"
              >
                ⌨️ JSON 视图
              </button>
            </div>
          </div>

          <!-- 模式 A：可视化结构化表单（无需手动敲 JSON） -->
          <div v-if="inputMode === 'form'" class="space-y-2.5">
            <!-- 快捷预设按钮 -->
            <div class="flex flex-wrap items-center gap-1.5 text-xs">
              <span class="text-[11px] text-[var(--muted)]">快捷填入常用入参：</span>
              <button type="button" class="gh-btn gh-btn-sm !py-0.5 !px-2" @click="applyPreset('rag')">
                + RAG 检索问答
              </button>
              <button type="button" class="gh-btn gh-btn-sm !py-0.5 !px-2" @click="applyPreset('coding')">
                + 代码审查修补
              </button>
              <button type="button" class="gh-btn gh-btn-sm !py-0.5 !px-2" @click="applyPreset('research')">
                + 深度研报探索
              </button>
            </div>

            <!-- 动态参数列表 -->
            <div class="space-y-2 max-h-64 overflow-y-auto pr-1">
              <div
                v-for="(item, idx) in paramItems"
                :key="item.id"
                class="flex items-center gap-2 rounded border p-2"
                :style="{ borderColor: 'var(--border-soft)', background: 'var(--panel)' }"
              >
                <!-- 参数名 -->
                <div class="w-36 shrink-0">
                  <input
                    v-model="item.key"
                    class="gh-input !py-1 text-xs gh-mono"
                    placeholder="参数名 (key)"
                    @input="syncParamsToJson"
                  />
                </div>

                <!-- 类型下拉选择 -->
                <div class="w-24 shrink-0">
                  <select
                    v-model="item.type"
                    class="gh-select !py-1 text-xs"
                    @change="syncParamsToJson"
                  >
                    <option value="string">字符串</option>
                    <option value="number">数字</option>
                    <option value="boolean">布尔</option>
                    <option value="json">JSON对象</option>
                  </select>
                </div>

                <!-- 参数值输入框（按类型提供控件） -->
                <div class="flex-1 min-w-0">
                  <select
                    v-if="item.type === 'boolean'"
                    v-model="item.value"
                    class="gh-select !py-1 text-xs"
                    @change="syncParamsToJson"
                  >
                    <option value="true">true (真)</option>
                    <option value="false">false (假)</option>
                  </select>
                  <input
                    v-else
                    v-model="item.value"
                    :type="item.type === 'number' ? 'number' : 'text'"
                    class="gh-input !py-1 text-xs"
                    :placeholder="item.type === 'json' ? '例如: { &quot;k&quot;: &quot;v&quot; }' : '请输入参数值'"
                    @input="syncParamsToJson"
                  />
                </div>

                <!-- 删除按钮 -->
                <button
                  type="button"
                  class="gh-btn gh-btn-danger gh-btn-sm !py-1 !px-2 shrink-0"
                  title="删除该参数"
                  @click="removeParam(idx)"
                >
                  ✕
                </button>
              </div>

              <div v-if="!paramItems.length" class="p-4 text-center text-xs text-[var(--muted)] border border-dashed rounded">
                当前暂无入参，点击下方按键新增参数字段，或点击快捷预设。
              </div>
            </div>

            <button
              type="button"
              class="gh-btn gh-btn-sm w-full justify-center !py-1.5"
              @click="addParam()"
            >
              + 新增一个入参字段
            </button>
          </div>

          <!-- 模式 B：高级 JSON 模式 -->
          <div v-else class="space-y-1.5">
            <textarea
              :value="rawInputsJson"
              class="gh-textarea gh-mono text-xs w-full"
              rows="8"
              placeholder="{ ... }"
              @input="onJsonInput"
            />
            <div v-if="jsonError" class="text-[11px] text-red-400">
              语法解析错误: {{ jsonError }}
            </div>
            <div v-else class="text-[10px] text-emerald-400">
              ✓ JSON 格式正确，已与可视化动态表单双向同步
            </div>
          </div>
        </div>
      </div>

      <template #footer>
        <PButton @click="startOpen = false">取消</PButton>
        <PButton variant="accent" :loading="starting" @click="startRun()">确认开始执行</PButton>
      </template>
    </PModal>
  </div>
</template>
