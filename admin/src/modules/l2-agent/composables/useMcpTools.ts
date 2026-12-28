import { computed, ref } from "vue";
import { l2Api, type McpServerDto, type McpToolDto } from "../api/l2.api";
export type { McpServerDto, McpToolDto };
export function useMcpTools() {
  const api = (path: string, opts: Record<string, any> = {}) => l2Api.raw(path, opts);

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
      error.value = l2Api.errorMessage(err);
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
