/** 全局工作台响应式状态与任务控制器。 */

import { computed, reactive } from "vue";
import { subscribeTaskEvents, workspaceApi } from "./api";
import type {
  AppType,
  Citation,
  ConnectionMode,
  DiffPatch,
  Space,
  StreamEvent,
  SystemInfo,
  Task,
  TaskSession,
  ToastMessage,
  UsageMetrics,
} from "./types";

export const APP_TYPES: AppType[] = ["research", "coding", "rag"];

function emptyMetrics(): UsageMetrics {
  return {
    llm_calls: 0,
    input_tokens: 0,
    output_tokens: 0,
    total_tokens: 0,
    total_cost_usd: 0,
  };
}

function emptySession(appType: AppType): TaskSession {
  return {
    appType,
    taskId: null,
    task: null,
    steps: [],
    patches: [],
    subquestions: [],
    files: [],
    routedSpaces: [],
    loading: false,
    connection: "idle",
    error: null,
    reviewBusy: false,
  };
}

interface WorkspaceState {
  systemInfo: SystemInfo | null;
  downstream: Record<string, any> | null;
  spaces: Space[];
  spacesLoading: boolean;
  sessions: Record<AppType, TaskSession>;
  metrics: {
    current: UsageMetrics;
    cumulative: UsageMetrics;
    sessionBaseline: UsageMetrics;
  };
  drawer: {
    open: boolean;
    activeIndex: number | null;
    citations: Citation[];
  };
  recentTasks: Task[];
  toast: ToastMessage | null;
}

export const workspaceStore = reactive<WorkspaceState>({
  systemInfo: null,
  downstream: null,
  spaces: [],
  spacesLoading: false,
  sessions: {
    research: emptySession("research"),
    coding: emptySession("coding"),
    rag: emptySession("rag"),
  },
  metrics: {
    current: emptyMetrics(),
    cumulative: emptyMetrics(),
    sessionBaseline: emptyMetrics(),
  },
  drawer: { open: false, activeIndex: null, citations: [] },
  recentTasks: [],
  toast: null,
});

let toastTimer: number | null = null;

export function notify(
  message: string,
  tone: ToastMessage["tone"] = "info",
  duration = 3200,
) {
  workspaceStore.toast = { message, tone };
  if (toastTimer !== null) window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    if (workspaceStore.toast?.message === message) workspaceStore.toast = null;
  }, duration);
}

export const activeCitation = computed(
  () =>
    workspaceStore.drawer.citations.find(
      (c) => c.citation_index === workspaceStore.drawer.activeIndex,
    ) || null,
);

export const costRmb = computed(
  () =>
    workspaceStore.metrics.current.total_cost_usd *
    Number(workspaceStore.systemInfo?.usd_to_rmb_rate ?? 7.2),
);

export const cumulativeRmb = computed(
  () =>
    workspaceStore.metrics.cumulative.total_cost_usd *
    Number(workspaceStore.systemInfo?.usd_to_rmb_rate ?? 7.2),
);

export async function refreshSpaces() {
  workspaceStore.spacesLoading = true;
  try {
    const { spaces } = await workspaceApi.listSpaces();
    workspaceStore.spaces = spaces || [];
  } catch (error) {
    notify(`加载知识空间失败: ${error}`, "error");
  } finally {
    workspaceStore.spacesLoading = false;
  }
}

export async function loadSystemInfo() {
  try {
    workspaceStore.systemInfo = await workspaceApi.systemInfo();
  } catch {
    workspaceStore.systemInfo = null;
  }
  try {
    workspaceStore.downstream = await workspaceApi.downstream();
  } catch {
    workspaceStore.downstream = null;
  }
}

export async function loadRecentTasks() {
  try {
    const { tasks } = await workspaceApi.listTasks();
    workspaceStore.recentTasks = tasks || [];
  } catch (error) {
    notify(`加载任务历史失败: ${error}`, "error");
  }
}

function sumMetrics(list: UsageMetrics[]): UsageMetrics {
  return list.reduce<UsageMetrics>(
    (acc, item) => ({
      llm_calls: acc.llm_calls + item.llm_calls,
      input_tokens: acc.input_tokens + item.input_tokens,
      output_tokens: acc.output_tokens + item.output_tokens,
      total_tokens: acc.total_tokens + item.total_tokens,
      total_cost_usd: acc.total_cost_usd + item.total_cost_usd,
      latency_ms: item.latency_ms ?? acc.latency_ms,
    }),
    emptyMetrics(),
  );
}

function refreshCumulative() {
  workspaceStore.metrics.cumulative = sumMetrics([
    workspaceStore.metrics.sessionBaseline,
    workspaceStore.metrics.current,
  ]);
}

function beginTaskMetrics() {
  workspaceStore.metrics.sessionBaseline = sumMetrics([
    workspaceStore.metrics.sessionBaseline,
    workspaceStore.metrics.current,
  ]);
  workspaceStore.metrics.current = emptyMetrics();
  refreshCumulative();
}

function applyMetricsSnapshot(data: Record<string, any>) {
  workspaceStore.metrics.current = {
    llm_calls: Number(data.llm_calls ?? workspaceStore.metrics.current.llm_calls),
    input_tokens: Number(data.input_tokens ?? workspaceStore.metrics.current.input_tokens),
    output_tokens: Number(data.output_tokens ?? workspaceStore.metrics.current.output_tokens),
    total_tokens: Number(data.total_tokens ?? workspaceStore.metrics.current.total_tokens),
    total_cost_usd: Number(data.total_cost_usd ?? workspaceStore.metrics.current.total_cost_usd),
    latency_ms: Number(data.latency_ms ?? workspaceStore.metrics.current.latency_ms ?? 0),
  };
  refreshCumulative();
}

function upsertStep(session: TaskSession, data: Record<string, any>) {
  const id = String(data.step_id || "");
  if (!id) return;
  const next: TaskSession["steps"][number] = {
    task_id: String(data.task_id || session.taskId || ""),
    step_id: id,
    parent_step_id: data.parent_step_id ?? null,
    step_index: Number(data.step_index ?? 0),
    step_name: String(data.step_name || ""),
    step_type: String(data.step_type || ""),
    status: data.status || "pending",
    input_payload: data.input_payload || {},
    output_payload: data.output_payload || {},
    tokens_used: Number(data.tokens_used ?? 0),
    cost_usd: Number(data.cost_usd ?? 0),
    latency_ms: Number(data.latency_ms ?? 0),
  };
  const idx = session.steps.findIndex((s) => s.step_id === id);
  if (idx >= 0) session.steps[idx] = next;
  else session.steps.push(next);
}

function upsertPatch(session: TaskSession, data: Record<string, any>) {
  const patch: DiffPatch = {
    id: String(data.id || `${session.taskId}:${data.file_path || ""}`),
    task_id: String(data.task_id || session.taskId || ""),
    file_path: String(data.file_path || ""),
    original_code_snippet: data.original_code_snippet ?? null,
    modified_code_snippet: data.modified_code_snippet ?? null,
    unified_diff: String(data.unified_diff || ""),
    sandbox_status: data.sandbox_status || "pending",
    sandbox_output: data.sandbox_output ?? null,
    retry_count: Number(data.retry_count ?? 0),
    review_status: data.review_status || "pending",
    reviewer_comment: data.reviewer_comment ?? null,
  };
  const idx = session.patches.findIndex(
    (p) => p.id === patch.id || (p.file_path && p.file_path === patch.file_path),
  );
  if (idx >= 0) session.patches[idx] = patch;
  else session.patches.push(patch);
}

function reduceEvent(session: TaskSession, event: StreamEvent) {
  const { data } = event;
  switch (event.event) {
    case "task":
      if (data && typeof data === "object") {
        session.task = {
          id: String(data.id || session.taskId || ""),
          app_type: session.appType,
          title: String(data.title || ""),
          status: data.status || "pending",
          input_params: data.input_params || {},
          output_result: data.output_result ?? session.task?.output_result ?? null,
          total_tokens: Number(data.total_tokens ?? 0),
          input_tokens: Number(data.input_tokens ?? 0),
          output_tokens: Number(data.output_tokens ?? 0),
          total_cost_usd: Number(data.total_cost_usd ?? 0),
          latency_ms: Number(data.latency_ms ?? 0),
          trace_id: String(data.trace_id || ""),
          error_message: data.error_message ?? null,
          created_at: data.created_at || new Date().toISOString(),
          completed_at: data.completed_at ?? null,
          citations: data.citations || session.task?.citations || [],
        };
        if (session.task.citations.length) {
          workspaceStore.drawer.citations = session.task.citations;
        }
      }
      break;
    case "step":
      upsertStep(session, data);
      break;
    case "evidence":
      if (data) {
        const citation: Citation = {
          id: String(data.citation_id || data.id || `cit-${Date.now()}`),
          task_id: session.taskId || "",
          evidence_id: String(data.evidence_id || data.id || ""),
          citation_index: Number(data.citation_index ?? data.index ?? 1),
          claim_text: data.claim_text ?? null,
          is_verified: Boolean(data.is_verified ?? true),
          evidence: data.evidence || data,
        };
        const list = workspaceStore.drawer.citations;
        const existing = list.findIndex((c) => c.citation_index === citation.citation_index);
        if (existing >= 0) list[existing] = citation;
        else list.push(citation);
        if (session.task) session.task.citations = list;
      }
      break;
    case "metrics":
      applyMetricsSnapshot(data);
      break;
    case "spaces":
      if (Array.isArray(data.routed_space_ids)) {
        session.routedSpaces = data.routed_space_ids;
      }
      break;
    case "subquestions":
      if (Array.isArray(data.subquestions)) {
        session.subquestions = data.subquestions;
      }
      break;
    case "files":
      if (Array.isArray(data.files)) {
        session.files = data.files;
      }
      break;
    case "approval":
      upsertPatch(session, data);
      if (session.task) session.task.status = "waiting_approval";
      break;
    case "approval_result":
      upsertPatch(session, data);
      if (session.task && data.task_status) session.task.status = data.task_status;
      break;
    case "done":
      session.loading = false;
      session.connection = "closed";
      if (session.task) {
        session.task.status = data.status || session.task.status || "completed";
        if (data.output_result) session.task.output_result = data.output_result;
      }
      break;
  }
}

const activeUnsubs: Record<AppType, (() => void) | null> = {
  research: null,
  coding: null,
  rag: null,
};

export function bindTaskEvents(appType: AppType, taskId: string) {
  if (activeUnsubs[appType]) {
    activeUnsubs[appType]!();
    activeUnsubs[appType] = null;
  }
  const session = workspaceStore.sessions[appType];
  activeUnsubs[appType] = subscribeTaskEvents(taskId, {
    onEvent: (event) => reduceEvent(session, event),
    onDone: (event) => {
      session.loading = false;
      reduceEvent(session, event);
      void refreshTaskDetail(appType, taskId);
    },
    onError: (err) => {
      session.error = err;
    },
    onModeChange: (mode) => {
      session.connection = mode;
    },
  });
}

export async function refreshTaskDetail(appType: AppType, taskId: string) {
  const session = workspaceStore.sessions[appType];
  try {
    const [task, { steps }] = await Promise.all([
      workspaceApi.getTask(taskId),
      workspaceApi.getTaskSteps(taskId).catch(() => ({ steps: [] })),
    ]);
    session.task = task;
    session.steps = steps;
    if (task.citations?.length) {
      workspaceStore.drawer.citations = task.citations;
    }
    if (appType === "coding") {
      try {
        const { patches } = await workspaceApi.listPatches(taskId);
        session.patches = patches;
      } catch {
        /* no patches */
      }
    }
  } catch (error) {
    session.error = `拉取任务详情失败: ${error}`;
  }
}

export async function startTask(
  appType: AppType,
  launcher: () => Promise<{ id?: string; task_id?: string }>,
) {
  const session = workspaceStore.sessions[appType];
  session.loading = true;
  session.error = null;
  session.steps = [];
  session.patches = [];
  session.subquestions = [];
  session.files = [];
  session.routedSpaces = [];
  workspaceStore.drawer.citations = [];
  workspaceStore.drawer.activeIndex = null;
  beginTaskMetrics();

  try {
    const resp = await launcher();
    const taskId = resp.task_id || resp.id;
    if (!taskId) throw new Error("后端未返回 task_id");
    session.taskId = taskId;
    session.task = {
      id: taskId,
      app_type: appType,
      title: `${appType} 任务`,
      status: "pending",
      input_params: {},
      total_tokens: 0,
      input_tokens: 0,
      output_tokens: 0,
      total_cost_usd: 0,
      latency_ms: 0,
      trace_id: "",
      created_at: new Date().toISOString(),
      citations: [],
    };
    bindTaskEvents(appType, taskId);
  } catch (error) {
    session.loading = false;
    session.error = String(error);
    notify(`启动任务失败: ${error}`, "error");
  }
}

export async function cancelCurrentTask(appType: AppType) {
  const session = workspaceStore.sessions[appType];
  if (!session.taskId) return;
  try {
    await workspaceApi.cancelTask(session.taskId);
    session.loading = false;
    if (session.task) session.task.status = "cancelled";
    notify("任务已取消", "info");
  } catch (error) {
    notify(`取消失败: ${error}`, "error");
  }
}

export async function reviewPatch(
  taskId: string,
  action: "approve" | "reject",
  comment?: string,
) {
  const session = workspaceStore.sessions.coding;
  session.reviewBusy = true;
  try {
    const result = await workspaceApi.reviewTask(taskId, action, comment);
    notify(action === "approve" ? "已批准补丁合并" : "已拒绝补丁", "success");
    if (session.task) session.task.status = result.status as any;
    await refreshTaskDetail("coding", taskId);
  } catch (error) {
    notify(`审批失败: ${error}`, "error");
  } finally {
    session.reviewBusy = false;
  }
}

export function openCitation(index: number) {
  workspaceStore.drawer.activeIndex = index;
  workspaceStore.drawer.open = true;
}

export function closeDrawer() {
  workspaceStore.drawer.open = false;
}

export function shiftCitation(delta: number) {
  const list = workspaceStore.drawer.citations;
  if (!list.length) return;
  const current = workspaceStore.drawer.activeIndex ?? list[0].citation_index;
  const idx = list.findIndex((c) => c.citation_index === current);
  const next = (idx + delta + list.length) % list.length;
  workspaceStore.drawer.activeIndex = list[next].citation_index;
}
