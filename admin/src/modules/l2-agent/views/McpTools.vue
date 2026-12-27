<script setup lang="ts">
import { computed, onMounted, reactive, ref } from "vue";
import { apiRequest, errorMessage } from "@/shared/api/client";
import PBadge from "@/shared/primer/PBadge.vue";
import PButton from "@/shared/primer/PButton.vue";
import PCard from "@/shared/primer/PCard.vue";
import PModal from "@/shared/primer/PModal.vue";
import PTable, { type TableColumn } from "@/shared/primer/PTable.vue";
import { useCredentialsStore, useEndpointsStore } from "@/host/stores/env";

const endpoints = useEndpointsStore();
const credentials = useCredentialsStore();
const api = (path: string, opts: Record<string, any> = {}) =>
  apiRequest(endpoints.endpoints.l2, path, { token: credentials.credentials.l2, ...opts });

const data = ref<{ servers: any[]; tools: any[]; unavailable_servers: string[] }>({
  servers: [],
  tools: [],
  unavailable_servers: [],
});
const loading = ref(false);
const error = ref("");
const expanded = reactive<Record<string, boolean>>({});
const probeOpen = ref(false);
const probeTarget = ref<any>(null);
const probeArgs = ref("{}");
const probeResult = ref<any>(null);
const probing = ref(false);

const columns: TableColumn[] = [
  { key: "canonical_name", label: "工具全限定名", width: "200px", mono: true },
  { key: "model_name", label: "模型侧名称", width: "210px", mono: true },
  { key: "server", label: "Server", width: "110px" },
  { key: "description", label: "描述" },
  { key: "actions", label: "操作", width: "170px" },
];

const connectedCount = computed(() => data.value.servers.filter((s) => s.connected).length);

async function load() {
  loading.value = true;
  error.value = "";
  try {
    data.value = await api("/admin/mcp/tools");
  } catch (err) {
    error.value = errorMessage(err);
  } finally {
    loading.value = false;
  }
}

function openProbe(tool: any) {
  probeTarget.value = tool;
  probeArgs.value = "{}";
  probeResult.value = null;
  probeOpen.value = true;
}

async function runProbe() {
  if (!probeTarget.value) return;
  let args: Record<string, unknown> = {};
  try {
    const parsed = JSON.parse(probeArgs.value || "{}");
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("必须是 JSON 对象");
    args = parsed;
  } catch (err) {
    probeResult.value = { error: `arguments 不是合法 JSON 对象：${(err as Error).message}` };
    return;
  }
  probing.value = true;
  probeResult.value = null;
  try {
    const tool = probeTarget.value;
    probeResult.value = await api(
      `/admin/mcp/tools/${encodeURIComponent(tool.server)}/${encodeURIComponent(tool.tool)}/probe`,
      { method: "POST", body: { arguments: args } },
    );
  } catch (err) {
    probeResult.value = { error: errorMessage(err) };
  } finally {
    probing.value = false;
  }
}

function pretty(value: any) {
  try {
    return JSON.stringify(value, null, 2);
  } catch {
    return String(value);
  }
}

onMounted(() => void load());
</script>

<template>
  <div class="space-y-4">
    <div class="flex flex-wrap items-start justify-between gap-2">
      <div>
        <h3 class="gh-title">MCP 工具注册表</h3>
        <p class="gh-subtitle mt-0.5">
          GET /admin/mcp/tools · 展示当前加载的全部 MCP 工具与 JSON Schema，支持单工具连通性即时探测
        </p>
      </div>
      <PButton size="sm" :loading="loading" @click="load()">刷新</PButton>
    </div>
    <div v-if="error" class="gh-error-box">{{ error }}</div>

    <PCard title="MCP Servers 健康探活" :subtitle="`${connectedCount} / ${data.servers.length} 已连接`">
      <div v-if="!data.servers.length" class="gh-empty">暂无 MCP Server 配置（见 L2 agent.toml 的 mcp_servers）</div>
      <div v-else class="grid gap-2 md:grid-cols-3">
        <div v-for="s in data.servers" :key="s.name" class="rounded-md border p-3" style="border-color: var(--border)">
          <div class="flex items-center justify-between gap-2">
            <span class="gh-mono text-xs font-semibold">{{ s.name }}</span>
            <PBadge :tone="s.connected ? 'success' : s.unavailable ? 'danger' : 'neutral'">
              {{ s.connected ? "connected" : s.unavailable ? "unavailable" : "not_started" }}
            </PBadge>
          </div>
          <div class="gh-mono mt-1 text-[11px] gh-muted">
            transport={{ s.transport }} · enabled={{ s.enabled }} · sandbox={{ s.sandbox }}
          </div>
        </div>
      </div>
    </PCard>

    <PCard title="工具定义与 JSON Schema" :subtitle="`共 ${data.tools.length} 个工具`">
      <PTable :columns="columns" :rows="data.tools" :row-key="'canonical_name'" empty-text="暂无已注册 MCP 工具">
        <template #cell-actions="{ row }">
          <div class="flex gap-1">
            <PButton size="sm" @click="expanded[row.canonical_name] = !expanded[row.canonical_name]">
              {{ expanded[row.canonical_name] ? "收起 Schema" : "查看 Schema" }}
            </PButton>
            <PButton size="sm" variant="accent" @click="openProbe(row)">探测</PButton>
          </div>
        </template>
        <template #cell-description="{ row }">
          <span class="line-clamp-1" :title="row.description">{{ row.description || "—" }}</span>
        </template>
      </PTable>
      <div v-for="tool in data.tools.filter((t) => expanded[t.canonical_name])" :key="`schema-${tool.canonical_name}`" class="mt-2">
        <div class="gh-label">{{ tool.canonical_name }} · JSON Schema</div>
        <pre class="gh-code max-h-64">{{ pretty(tool.parameters) }}</pre>
      </div>
    </PCard>

    <PModal v-model="probeOpen" :title="`单工具连通性探测 · ${probeTarget?.canonical_name || ''}`" width="680px">
      <div class="space-y-3">
        <div class="gh-subtitle">POST /admin/mcp/tools/{{ probeTarget?.server }}/{{ probeTarget?.tool }}/probe</div>
        <div>
          <div class="gh-label">arguments（JSON 对象）</div>
          <textarea v-model="probeArgs" class="gh-textarea" rows="5" />
        </div>
        <PButton variant="accent" size="sm" :loading="probing" @click="runProbe()">发送探测</PButton>
        <div v-if="probeResult?.error" class="gh-error-box">{{ probeResult.error }}</div>
        <div v-else-if="probeResult" class="space-y-2">
          <div class="flex items-center gap-2">
            <PBadge :tone="probeResult.is_error ? 'danger' : 'success'">{{ probeResult.is_error ? "is_error" : "ok" }}</PBadge>
            <span class="gh-mono text-[11px] gh-muted">{{ pretty(probeResult.arguments) }}</span>
          </div>
          <pre class="gh-code max-h-64">{{ probeResult.result }}</pre>
        </div>
      </div>
      <template #footer>
        <PButton @click="probeOpen = false">关闭</PButton>
      </template>
    </PModal>
  </div>
</template>
