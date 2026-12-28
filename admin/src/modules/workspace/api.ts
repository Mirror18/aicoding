/** Workspace API 客户端：封装 L4 任务、空间、RAG、Research、Coding 及 SSE 事件流订阅。 */

import { apiRequest, buildUrl } from "@/shared/api/client";
import { gatewayBase, loadAuth } from "@/shared/auth";
import { useCredentialsStore, useEndpointsStore } from "@/shared/stores/env";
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

function getBaseUrl() {
  if (!import.meta.env.VITE_STANDALONE_LAYER) return gatewayBase();
  const endpoints = useEndpointsStore();
  return endpoints.endpoints.l4 || "http://127.0.0.1:8400";
}

function getPath(path: string) {
  if (!import.meta.env.VITE_STANDALONE_LAYER) return `/api/l4${path}`;
  return path;
}

function getToken() {
  if (!import.meta.env.VITE_STANDALONE_LAYER) return loadAuth()?.access_token || undefined;
  const credentials = useCredentialsStore();
  return credentials.credentials.l4 || undefined;
}

export const workspaceApi = {
  // ---- 系统状态
  systemInfo: () =>
    apiRequest<SystemInfo>(getBaseUrl(), getPath("/v1/system/info"), { token: getToken() }),
  downstream: () =>
    apiRequest<Record<string, any>>(getBaseUrl(), getPath("/v1/system/downstream"), { token: getToken() }),

  // ---- 空间资产
  listSpaces: () =>
    apiRequest<{ spaces: Space[] }>(getBaseUrl(), getPath("/v1/spaces"), { token: getToken() }),
  createSpace: (payload: {
    name: string;
    space_type: Space["space_type"];
    description?: string;
    tenant_id?: string;
    is_public?: boolean;
    config?: Record<string, unknown>;
  }) =>
    apiRequest<Space>(getBaseUrl(), getPath("/v1/spaces"), {
      method: "POST",
      body: payload,
      token: getToken(),
    }),
  deleteSpace: (spaceId: string) =>
    apiRequest<{ deleted: boolean }>(getBaseUrl(), getPath(`/v1/spaces/${encodeURIComponent(spaceId)}`), {
      method: "DELETE",
      token: getToken(),
    }),
  uploadDocument: (
    spaceId: string,
    payload: { uri: string; title?: string; content: string; kind?: string },
  ) =>
    apiRequest<{ artifact_id: string; chunk_count: number; skipped: boolean }>(
      getBaseUrl(),
      getPath(`/v1/spaces/${encodeURIComponent(spaceId)}/documents`),
      { method: "POST", body: payload, token: getToken() },
    ),
  mountDirectory: (spaceId: string, directory: string) =>
    apiRequest<{ count: number; files: { path: string }[] }>(
      getBaseUrl(),
      getPath(`/v1/spaces/${encodeURIComponent(spaceId)}/mount-directory`),
      { method: "POST", body: { directory }, token: getToken() },
    ),
  searchSpaces: (query: string, spaceIds: string[], topK = 5) =>
    apiRequest<{ hits: SearchHit[] }>(getBaseUrl(), getPath("/v1/spaces/search"), {
      method: "POST",
      body: { query, space_ids: spaceIds, top_k: topK },
      token: getToken(),
    }),

  // ---- 任务全生命周期
  submitTask: (payload: {
    app_type: AppType;
    title: string;
    input_params: Record<string, unknown>;
    async_mode?: boolean;
  }) =>
    apiRequest<Task>(getBaseUrl(), getPath("/v1/tasks"), {
      method: "POST",
      body: payload,
      token: getToken(),
    }),
  getTask: (taskId: string) =>
    apiRequest<Task>(getBaseUrl(), getPath(`/v1/tasks/${encodeURIComponent(taskId)}`), {
      token: getToken(),
    }),
  getTaskSteps: (taskId: string) =>
    apiRequest<{ steps: TaskStep[] }>(
      getBaseUrl(),
      getPath(`/v1/tasks/${encodeURIComponent(taskId)}/steps`),
      { token: getToken() },
    ),
  listTasks: (appType?: AppType) =>
    apiRequest<{ tasks: Task[] }>(
      getBaseUrl(),
      getPath(`/v1/tasks${appType ? `?app_type=${encodeURIComponent(appType)}` : ""}`),
      { token: getToken() },
    ),
  cancelTask: (taskId: string) =>
    apiRequest<{ status: string }>(
      getBaseUrl(),
      getPath(`/v1/tasks/${encodeURIComponent(taskId)}/cancel`),
      { method: "POST", token: getToken() },
    ),
  eventHistory: (taskId: string) =>
    apiRequest<{ events: StreamEvent[] }>(
      getBaseUrl(),
      getPath(`/v1/tasks/${encodeURIComponent(taskId)}/events/history`),
      { token: getToken() },
    ),

  // ---- RAG 对话与会话线程
  ragQuery: (payload: {
    query: string;
    space_ids: string[];
    top_k?: number;
    tenant_id?: string;
    async_mode?: boolean;
  }) =>
    apiRequest<{ id?: string; task_id?: string }>(getBaseUrl(), getPath("/v1/apps/rag/query"), {
      method: "POST",
      body: payload,
      token: getToken(),
    }),
  createThread: (payload: { title: string; selected_space_ids?: string[] }) =>
    apiRequest<RagThread>(getBaseUrl(), getPath("/v1/apps/rag/threads"), {
      method: "POST",
      body: payload,
      token: getToken(),
    }),
  listThreads: () =>
    apiRequest<{ threads: RagThread[] }>(getBaseUrl(), getPath("/v1/apps/rag/threads"), {
      token: getToken(),
    }),
  listThreadMessages: (threadId: string) =>
    apiRequest<{ thread_id: string; messages: RagMessage[] }>(
      getBaseUrl(),
      getPath(`/v1/apps/rag/threads/${encodeURIComponent(threadId)}/messages`),
      { token: getToken() },
    ),

  // ---- Deep Research
  researchTask: (payload: {
    topic: string;
    max_subquestions?: number;
    snapshot_space_id?: string | null;
    fetch_pages?: boolean;
    async_mode?: boolean;
  }) =>
    apiRequest<{ id?: string; task_id?: string }>(getBaseUrl(), getPath("/v1/apps/research/tasks"), {
      method: "POST",
      body: payload,
      token: getToken(),
    }),
  reportUrl: (taskId: string) =>
    buildUrl(getBaseUrl(), getPath(`/v1/apps/research/tasks/${encodeURIComponent(taskId)}/report`)),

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
    apiRequest<{ id?: string; task_id?: string }>(getBaseUrl(), getPath("/v1/apps/coding/tasks"), {
      method: "POST",
      body: payload,
      token: getToken(),
    }),
  listPatches: (taskId: string) =>
    apiRequest<{ patches: DiffPatch[] }>(
      getBaseUrl(),
      getPath(`/v1/apps/coding/tasks/${encodeURIComponent(taskId)}/patches`),
      { token: getToken() },
    ),
  reviewTask: (taskId: string, action: "approve" | "reject", comment?: string) =>
    apiRequest<{ status: string; review_status: string }>(
      getBaseUrl(),
      getPath(`/v1/apps/coding/${encodeURIComponent(taskId)}/review`),
      { method: "POST", body: { action, comment }, token: getToken() },
    ),
  getFileContent: (taskId: string, filePath: string) =>
    apiRequest<{ path: string; content: string }>(
      getBaseUrl(),
      getPath(`/v1/apps/coding/tasks/${encodeURIComponent(taskId)}/files/${encodeURIComponent(filePath)}`),
      { token: getToken() },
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

  const sseUrl = buildUrl(getBaseUrl(), getPath(`/v1/tasks/${encodeURIComponent(taskId)}/events`));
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
import { createModuleApi } from "@/shared/api/createModuleApi";
import { errorMessage as sharedErrorMessage } from "@/shared/api/client";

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
    baseUrl: (target: "l0" | "l1") => useEndpointsStore().endpoints[target] || "",
    errorMessage: sharedErrorMessage,
  };
}
