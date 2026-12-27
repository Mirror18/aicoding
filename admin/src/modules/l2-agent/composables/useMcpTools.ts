import { computed, ref } from "vue";
import { apiRequest, errorMessage } from "@/shared/api/client";
import { useCredentialsStore, useEndpointsStore } from "@/shared/stores/env";

export interface McpServerDto {
  name: string;
  transport: string;
  connected: boolean;
  unavailable?: boolean;
  enabled?: boolean;
  sandbox?: boolean;
}

export interface McpToolDto {
  canonical_name: string;
  server: string;
  tool: string;
  description?: string;
  parameters?: Record<string, any>;
}

export function useMcpTools() {
  const endpoints = useEndpointsStore();
  const credentials = useCredentialsStore();
  const api = (path: string, opts: Record<string, any> = {}) =>
    apiRequest(endpoints.endpoints.l2, path, { token: credentials.credentials.l2, ...opts });

  const servers = ref<McpServerDto[]>([]);
  const tools = ref<McpToolDto[]>([]);
  const loading = ref(false);
  const error = ref("");

  const connectedCount = computed(() => servers.value.filter((s) => s.connected).length);

  async function loadTools() {
    loading.value = true;
    error.value = "";
    try {
      const resp = await api("/admin/mcp/tools");
      servers.value = resp.servers || [];
      tools.value = resp.tools || [];
    } catch (err) {
      error.value = errorMessage(err);
    } finally {
      loading.value = false;
    }
  }

  async function probeTool(server: string, tool: string, args: Record<string, any>) {
    return await api(
      `/admin/mcp/tools/${encodeURIComponent(server)}/${encodeURIComponent(tool)}/probe`,
      { method: "POST", body: { arguments: args } },
    );
  }

  return {
    servers,
    tools,
    loading,
    error,
    connectedCount,
    loadTools,
    probeTool,
  };
}
