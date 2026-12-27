/** Workspace API 层（基础设施与适配器层）：统一 SSE 流式推理与任务 API 门面。 */
import { createModuleApi } from "@/shared/api/createModuleApi";
import { errorMessage, type SSEHandlers } from "@/shared/api/client";
import { useCredentialsStore, useEndpointsStore } from "@/shared/stores/env";

export function useWorkspaceApi() {
  const endpoints = useEndpointsStore();
  const credentials = useCredentialsStore();

  function targetClient(target: "l0" | "l1") {
    return createModuleApi(target);
  }

  return {
    listModels: (target: "l0" | "l1") => targetClient(target).get("/v1/models"),
    streamChat: (
      target: "l0" | "l1",
      body: unknown,
      handlers: SSEHandlers,
      signal?: AbortSignal,
    ) =>
      targetClient(target).client.sse("/v1/chat/completions", body, handlers, { signal }),
    baseUrl: (target: "l0" | "l1") => endpoints.endpoints[target],
    token: (target: "l0" | "l1") => credentials.credentials[target] || undefined,
    errorMessage,
  };
}
