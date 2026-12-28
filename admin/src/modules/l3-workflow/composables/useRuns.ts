/** L3 用例层：运行实例列表、详情抽屉、触发运行的响应式业务编排。 */
import { computed, reactive, ref, watch } from "vue";
import { l3Api } from "../api/l3.api";
import { formatTimestamp, toRunEntities, toStepEntities } from "../api/l3.adapter";
import {
  computeDagNodes,
  deserializeInputFields,
  detectInputFields,
  makeFieldId,
  serializeInputFields,
  type InputParamField,
} from "../domain/run.entity";

export function useRunList() {
  const runs = ref<any[]>([]);
  const loading = ref(false);
  const error = ref("");
  const notice = ref("");
  const statusFilter = ref("");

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
      const data = await l3Api.listRuns(statusFilter.value);
      runs.value = toRunEntities(data).sort((a, b) =>
        String(b.created_at || "").localeCompare(String(a.created_at || "")),
      );
    } catch (err) {
      error.value = l3Api.errorMessage(err);
    } finally {
      loading.value = false;
    }
  }

  return { runs, loading, error, notice, statusFilter, showNotice, load };
}

export function useRunDetail(showNotice: (msg: string) => void) {
  const drawerOpen = ref(false);
  const selectedRunId = ref("");
  const detail = ref<any>(null);
  const timeline = ref<any>(null);
  const workflowSpec = ref<any>(null);
  const detailLoading = ref(false);
  const error = ref("");

  const dagNodes = computed(() =>
    computeDagNodes(
      toStepEntities(detail.value?.steps || []),
      workflowSpec.value?.spec?.steps || [],
    ),
  );
  const pendingApprovals = computed(() => detail.value?.pending_approvals || []);
  const steps = computed(() => toStepEntities(timeline.value?.steps || detail.value?.steps || []));

  async function openDetail(runId: string) {
    selectedRunId.value = runId;
    drawerOpen.value = true;
    detailLoading.value = true;
    error.value = "";
    try {
      const [d, tl] = await Promise.all([l3Api.getRun(runId), l3Api.getRunTimeline(runId)]);
      detail.value = d;
      timeline.value = tl;
      const wfId = d?.run?.workflow_id;
      workflowSpec.value = wfId ? await l3Api.getWorkflow(wfId).catch(() => null) : null;
    } catch (err) {
      error.value = l3Api.errorMessage(err);
    } finally {
      detailLoading.value = false;
    }
  }

  async function resumeRun() {
    if (!selectedRunId.value) return;
    detailLoading.value = true;
    try {
      await l3Api.resumeRun(selectedRunId.value);
      showNotice("已从 Checkpoint 断点续跑");
      await openDetail(selectedRunId.value);
    } catch (err) {
      error.value = l3Api.errorMessage(err);
    } finally {
      detailLoading.value = false;
    }
  }

  async function cancelRun() {
    if (!selectedRunId.value) return;
    if (!window.confirm("确认取消该工作流运行实例？")) return;
    try {
      await l3Api.cancelRun(selectedRunId.value);
      showNotice("已取消运行实例");
      await openDetail(selectedRunId.value);
    } catch (err) {
      error.value = l3Api.errorMessage(err);
    }
  }

  return {
    drawerOpen,
    selectedRunId,
    detail,
    timeline,
    workflowSpec,
    detailLoading,
    error,
    dagNodes,
    pendingApprovals,
    steps,
    openDetail,
    resumeRun,
    cancelRun,
  };
}

export function useRunStarter(showNotice: (msg: string) => void, onStarted: (runId: string) => Promise<void>) {
  const workflows = ref<any[]>([]);
  const startOpen = ref(false);
  const starting = ref(false);
  const error = ref("");
  const startForm = reactive<{ workflow_id: string }>({ workflow_id: "" });
  const inputMode = ref<"form" | "json">("form");
  const paramItems = ref<InputParamField[]>([]);
  const rawInputsJson = ref("{}");
  const jsonError = ref("");

  const selectedWorkflow = computed(() =>
    workflows.value.find((w) => w.workflow_id === startForm.workflow_id),
  );

  function syncParamsToJson() {
    rawInputsJson.value = JSON.stringify(serializeInputFields(paramItems.value), null, 2);
    jsonError.value = "";
  }

  watch(
    () => startForm.workflow_id,
    (wfId) => {
      const wf = workflows.value.find((w) => w.workflow_id === wfId);
      if (!wf) return;
      paramItems.value = detectInputFields(wf);
      syncParamsToJson();
    },
  );

  function addParam(key = "", val = "", type: InputParamField["type"] = "string") {
    paramItems.value.push({ id: makeFieldId(), key, type, value: val });
    syncParamsToJson();
  }

  function removeParam(index: number) {
    paramItems.value.splice(index, 1);
    syncParamsToJson();
  }

  function onJsonInput(text: string) {
    rawInputsJson.value = text;
    try {
      const parsed = JSON.parse(text || "{}");
      jsonError.value = "";
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        paramItems.value = deserializeInputFields(parsed);
      }
    } catch (err) {
      jsonError.value = (err as Error).message;
    }
  }

  function applyPreset(presetType: "rag" | "coding" | "research") {
    if (presetType === "rag") {
      paramItems.value = [
        { id: makeFieldId(), key: "query", type: "string", value: "如何快速部署本地 L0 引擎？" },
        { id: makeFieldId(), key: "top_k", type: "number", value: "5" },
      ];
    } else if (presetType === "coding") {
      paramItems.value = [
        { id: makeFieldId(), key: "repo_path", type: "string", value: "/home/mirror/projects/dev/aicoding" },
        { id: makeFieldId(), key: "task_instruction", type: "string", value: "优化表格分页与抽屉交互" },
      ];
    } else {
      paramItems.value = [
        { id: makeFieldId(), key: "topic", type: "string", value: "2026 年现代推理引擎性能演进" },
        { id: makeFieldId(), key: "max_depth", type: "number", value: "3" },
      ];
    }
    syncParamsToJson();
  }

  async function loadWorkflows() {
    try {
      const data = await l3Api.listWorkflows();
      workflows.value = data.workflows || [];
      if (!startForm.workflow_id && workflows.value.length) {
        startForm.workflow_id = workflows.value[0].workflow_id;
      }
    } catch (err) {
      error.value = l3Api.errorMessage(err);
    }
  }

  async function startRun() {
    if (!startForm.workflow_id) {
      error.value = "请先选择目标工作流";
      return;
    }
    let finalInputs: Record<string, unknown>;
    try {
      finalInputs = JSON.parse(rawInputsJson.value || "{}");
    } catch {
      error.value = "入参 JSON 语法不合法，请在表单检查";
      return;
    }
    starting.value = true;
    error.value = "";
    try {
      const resp = await l3Api.startRun(startForm.workflow_id, finalInputs);
      startOpen.value = false;
      showNotice(`已触发运行 ${resp.run_id}（status=${resp.status}）`);
      await onStarted(resp.run_id);
    } catch (err) {
      error.value = l3Api.errorMessage(err);
    } finally {
      starting.value = false;
    }
  }

  return {
    workflows,
    startOpen,
    starting,
    error,
    startForm,
    inputMode,
    paramItems,
    rawInputsJson,
    jsonError,
    selectedWorkflow,
    addParam,
    removeParam,
    syncParamsToJson,
    onJsonInput,
    applyPreset,
    loadWorkflows,
    startRun,
  };
}
