/** Workspace API 客户端：封装 L4 任务、空间、RAG、Research、Coding 及 SSE 事件流订阅。 */

import { createModuleApi } from "@/shared/api/createModuleApi";
import { errorMessage as sharedErrorMessage } from "@/shared/api/client";
import { useModuleClient } from "@/shared/api/moduleClient";
import type {
  AppType,
  ConnectionMode,
  DiffPatch,
  RagMessage,
  RagThread,
  SearchHit,
  Space,
  StreamEvent,
  StreamEventName,
  SystemInfo,
  Task,
  TaskStep,
} from "./types";

const client = () => useModuleClient("l4");

export const workspaceApi = {
  // ---- 系统状态
  systemInfo: () => client().request<SystemInfo>("/v1/system/info"),
  downstream: () => client().request<Record<string, any>>("/v1/system/downstream"),

  // ---- 空间资产
  listSpaces: () => client().request<{ spaces: Space[] }>("/v1/spaces"),
  createSpace: (payload: {
    name: string;
    space_type: Space["space_type"];
    description?: string;
    tenant_id?: string;
    is_public?: boolean;
    config?: Record<string, unknown>;
  }) => client().request<Space>("/v1/spaces", { method: "POST", body: payload }),
  deleteSpace: (spaceId: string) =>
    client().request<{ deleted: boolean }>(`/v1/spaces/${encodeURIComponent(spaceId)}`, {
      method: "DELETE",
    }),
  uploadDocument: (
    spaceId: string,
    payload: { uri: string; title?: string; content: string; kind?: string },
  ) =>
    client().request<{ artifact_id: string; chunk_count: number; skipped: boolean }>(
      `/v1/spaces/${encodeURIComponent(spaceId)}/documents`,
      { method: "POST", body: payload },
    ),
  mountDirectory: (spaceId: string, directory: string) =>
    client().request<{ count: number; files: { path: string }[] }>(
      `/v1/spaces/${encodeURIComponent(spaceId)}/mount-directory`,
      { method: "POST", body: { directory } },
    ),
  searchSpaces: (query: string, spaceIds: string[], topK = 5) =>
    client().request<{ hits: SearchHit[] }>("/v1/spaces/search", {
      method: "POST",
      body: { query, space_ids: spaceIds, top_k: topK },
    }),

  // ---- 任务全生命周期
  submitTask: (payload: {
    app_type: AppType;
    title: string;
    input_params: Record<string, unknown>;
    async_mode?: boolean;
  }) => client().request<Task>("/v1/tasks", { method: "POST", body: payload }),
  getTask: (taskId: string) =>
    client().request<Task>(`/v1/tasks/${encodeURIComponent(taskId)}`),
  getTaskSteps: (taskId: string) =>
    client().request<{ steps: TaskStep[] }>(
      `/v1/tasks/${encodeURIComponent(taskId)}/steps`,
    ),
  listTasks: (appType?: AppType) =>
    client().request<{ tasks: Task[] }>("/v1/tasks", {
      query: { app_type: appType },
    }),
  cancelTask: (taskId: string) =>
    client().request<{ status: string }>(
      `/v1/tasks/${encodeURIComponent(taskId)}/cancel`,
      { method: "POST" },
    ),
  eventHistory: (taskId: string) =>
    client().request<{ events: StreamEvent[] }>(
      `/v1/tasks/${encodeURIComponent(taskId)}/events/history`,
    ),

  // ---- RAG 对话与会话线程
  ragQuery: (payload: {
    query: string;
    space_ids: string[];
    top_k?: number;
    tenant_id?: string;
    async_mode?: boolean;
  }) => client().request<{ id?: string; task_id?: string }>("/v1/apps/rag/query", {
    method: "POST",
    body: payload,
  }),
  createThread: (payload: { title: string; selected_space_ids?: string[] }) =>
    client().request<RagThread>("/v1/apps/rag/threads", { method: "POST", body: payload }),
  listThreads: () =>
    client().request<{ threads: RagThread[] }>("/v1/apps/rag/threads"),
  listThreadMessages: (threadId: string) =>
    client().request<{ thread_id: string; messages: RagMessage[] }>(
      `/v1/apps/rag/threads/${encodeURIComponent(threadId)}/messages`,
    ),

  // ---- Deep Research
  researchTask: (payload: {
    topic: string;
    max_subquestions?: number;
    snapshot_space_id?: string | null;
    fetch_pages?: boolean;
    async_mode?: boolean;
  }) =>
    client().request<{ id?: string; task_id?: string }>("/v1/apps/research/tasks", {
      method: "POST",
      body: payload,
    }),
  reportUrl: (taskId: string) =>
    client().url(`/v1/apps/research/tasks/${encodeURIComponent(taskId)}/report`),

  // ---- Coding Agent
  codingTask: (payload: {
    instruction: string;
    space_ids: string[];
    files?: string[];
    workdir?: string;
    max_fix_rounds?: number;
    require_approval?: boolean;
    async_mode?: boolean;
  }) =>
    client().request<{ id?: string; task_id?: string }>("/v1/apps/coding/tasks", {
      method: "POST",
      body: payload,
    }),
  listPatches: (taskId: string) =>
    client().request<{ patches: DiffPatch[] }>(
      `/v1/apps/coding/tasks/${encodeURIComponent(taskId)}/patches`,
    ),
  reviewTask: (taskId: string, action: "approve" | "reject", comment?: string) =>
    client().request<{ status: string; review_status: string }>(
      `/v1/apps/coding/${encodeURIComponent(taskId)}/review`,
      { method: "POST", body: { action, comment } },
    ),
  getFileContent: (taskId: string, filePath: string) =>
    client().request<{ path: string; content: string }>(
      `/v1/apps/coding/tasks/${encodeURIComponent(taskId)}/files/${encodeURIComponent(filePath)}`,
    ),
};

export const STREAM_EVENT_NAMES: StreamEventName[] = [
  "task",
  "step",
  "evidence",
  "metrics",
  "spaces",
  "subquestions",
  "files",
  "approval",
  "approval_result",
  "done",
];

/** 订阅任务 SSE 事件流（EventSource 不可用或断开时平滑降级为轮询事件历史）。 */
export function subscribeTaskEvents(
  taskId: string,
  handlers: {
    onEvent: (event: StreamEvent) => void;
    onDone?: (event: StreamEvent) => void;
    onError?: (error: string) => void;
    onModeChange?: (mode: ConnectionMode) => void;
  },
): () => void {
  let closed = false;
  let source: EventSource | null = null;
  let pollTimer: number | null = null;
  let seen = 0;

  const handle = (event: StreamEvent) => {
    if (closed) return;
    handlers.onEvent(event);
    if (event.event === "done") {
      handlers.onDone?.(event);
      handlers.onModeChange?.("closed");
      cleanup();
    }
  };

  const cleanup = () => {
    closed = true;
    if (source) {
      source.close();
      source = null;
    }
    if (pollTimer !== null) {
      window.clearInterval(pollTimer);
      pollTimer = null;
    }
  };

  const startPolling = () => {
    if (closed || pollTimer !== null) return;
    handlers.onModeChange?.("polling");
    const poll = async () => {
      if (closed) return;
      try {
        const { events } = await workspaceApi.eventHistory(taskId);
        for (const event of events.slice(seen)) {
          seen += 1;
          handle(event);
        }
      } catch (error) {
        handlers.onError?.(String(error));
      }
    };
    pollTimer = window.setInterval(poll, 800);
    void poll();
  };

  if (typeof EventSource === "undefined") {
    startPolling();
    return cleanup;
  }

  const sseUrl = client().url(`/v1/tasks/${encodeURIComponent(taskId)}/events`);
  source = new EventSource(sseUrl);
  handlers.onModeChange?.("sse");

  for (const name of STREAM_EVENT_NAMES) {
    source.addEventListener(name, (raw: MessageEvent) => {
      try {
        const data = JSON.parse(raw.data);
        handle({ event: name, data, ts: new Date().toISOString() });
      } catch (error) {
        handlers.onError?.(String(error));
      }
    });
  }

  source.onerror = () => {
    if (closed) return;
    if (source) {
      source.close();
      source = null;
    }
    startPolling();
  };

  return cleanup;
}

/** 模型游乐场双端点 API（统一由 createModuleApi 走网关或 standalone 直连）。 */
export function useWorkspaceApi() {
  const targetClient = (target: "l0" | "l1") => createModuleApi(target);
  return {
    listModels: (target: "l0" | "l1") => targetClient(target).get("/v1/models"),
    streamChat: (
      target: "l0" | "l1",
      body: unknown,
      handlers: import("@/shared/api/client").SSEHandlers,
      signal?: AbortSignal,
    ) => targetClient(target).client.sse("/v1/chat/completions", body, handlers, { signal }),
    baseUrl: (target: "l0" | "l1") => targetClient(target).client.base(),
    errorMessage: sharedErrorMessage,
  };
}
