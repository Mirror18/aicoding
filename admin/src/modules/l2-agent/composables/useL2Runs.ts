/** L2 用例层：Agent 运行列表、详情抽屉、调试发起与轮询。 */
import { onBeforeUnmount, reactive, ref } from "vue";
import { l2Api } from "../api/l2.api";
import { toAgentRuns } from "../domain/agent.entity";

export function useL2Runs() {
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

  async function load() {
    loading.value = true;
    error.value = "";
    try {
      const data = await l2Api.listRuns({
        limit: pageSize.value,
        offset: (page.value - 1) * pageSize.value,
        status: filters.status || undefined,
      });
      runs.value = toAgentRuns(data);
      total.value = data.total ?? runs.value.length;
    } catch (err) {
      error.value = l2Api.errorMessage(err);
    } finally {
      loading.value = false;
    }
  }

  async function openRunDetail(row: any) {
    drawerOpen.value = true;
    detailLoading.value = true;
    error.value = "";
    try {
      detail.value = await l2Api.getRun(row.run_id);
    } catch (err) {
      error.value = l2Api.errorMessage(err);
    } finally {
      detailLoading.value = false;
    }
  }

  async function refreshRun(runId: string) {
    detailLoading.value = true;
    try {
      detail.value = await l2Api.getRun(runId);
      await load();
    } catch (err) {
      error.value = l2Api.errorMessage(err);
    } finally {
      detailLoading.value = false;
    }
  }

  async function cancelRun(runId: string) {
    try {
      detail.value = await l2Api.cancelRun(runId);
      await load();
    } catch (err) {
      error.value = l2Api.errorMessage(err);
    }
  }

  function handlePageChange({ page: newPage, pageSize: newPageSize }: { page: number; pageSize: number }) {
    page.value = newPage;
    pageSize.value = newPageSize;
    void load();
  }

  return {
    runs, total, loading, error, detailLoading, detail, drawerOpen, page, pageSize, filters,
    load, openRunDetail, refreshRun, cancelRun, handlePageChange,
  };
}

export function useL2Debugger() {
  const form = reactive({
    task: "请调用 multiply 工具计算 12 * 7，然后只回答结果数字。",
    model: "qwen3-0.6b",
    tools_allow: ["*"] as string[],
    tools_deny: [] as string[],
    max_turns: 4,
    async_mode: false,
  });
  const running = ref(false);
  const error = ref("");
  const detail = ref<any>(null);
  const pollTimer = ref<number | null>(null);
  const startedAt = ref<number | null>(null);
  const elapsedMs = ref(0);
  let tickTimer: number | undefined;

  function stopPolling() {
    if (pollTimer.value) window.clearTimeout(pollTimer.value);
    pollTimer.value = null;
    if (tickTimer) window.clearInterval(tickTimer);
    tickTimer = undefined;
  }

  async function pollRun(runId: string) {
    try {
      const data = await l2Api.getRun(runId);
      detail.value = data;
      if (data.status === "running") {
        pollTimer.value = window.setTimeout(() => void pollRun(runId), 1500);
      } else {
        stopPolling();
      }
    } catch (err) {
      error.value = l2Api.errorMessage(err);
      stopPolling();
    }
  }

  async function submit() {
    if (running.value) return;
    error.value = "";
    detail.value = null;
    stopPolling();
    running.value = true;
    startedAt.value = Date.now();
    elapsedMs.value = 0;
    try {
      const resp = await l2Api.startRun({ ...form });
      detail.value = resp;
      const runId = resp.run_id || resp.run?.run_id;
      if (runId && (resp.status === "running" || form.async_mode)) {
        tickTimer = window.setInterval(() => {
          if (startedAt.value) elapsedMs.value = Date.now() - startedAt.value;
        }, 100);
        void pollRun(runId);
      }
    } catch (err) {
      error.value = l2Api.errorMessage(err);
    } finally {
      running.value = false;
    }
  }

  async function cancelRun() {
    const runId = detail.value?.run_id || detail.value?.run?.run_id;
    if (!runId) return;
    try {
      detail.value = await l2Api.cancelRun(runId);
      stopPolling();
    } catch (err) {
      error.value = l2Api.errorMessage(err);
    }
  }

  onBeforeUnmount(() => stopPolling());

  return { form, running, error, detail, elapsedMs, submit, cancelRun, stopPolling };
}
