/** Workspace 任务与资产控制器：加载、启动、取消、审批与引用抽屉操作。 */

import { subscribeTaskEvents, workspaceApi } from "./api";
import { beginTaskMetrics } from "./metrics";
import { notify, workspaceStore } from "./state";
import { reduceEvent } from "./stream";
import type { AppType } from "./types";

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
