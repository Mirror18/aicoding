/** Workspace 响应式状态、通知与派生指标。 */

import { computed, reactive } from "vue";
import type {
  AppType,
  Citation,
  Space,
  SystemInfo,
  Task,
  TaskSession,
  ToastMessage,
  UsageMetrics,
} from "./types";

export const APP_TYPES: AppType[] = ["research", "coding", "rag"];

export function emptyMetrics(): UsageMetrics {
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

