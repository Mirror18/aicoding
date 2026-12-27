<script setup lang="ts">
import { computed, onMounted, reactive, ref } from "vue";
import { apiRequest, errorMessage } from "@/shared/api/client";
import PBadge from "@/shared/primer/PBadge.vue";
import PButton from "@/shared/primer/PButton.vue";
import PCard from "@/shared/primer/PCard.vue";
import PTable, { type TableColumn } from "@/shared/primer/PTable.vue";
import { PDrawer, PSchemaForm } from "@/shared/widgets";
import { useCredentialsStore, useEndpointsStore } from "@/host/stores/env";

const endpoints = useEndpointsStore();
const credentials = useCredentialsStore();
const api = (path: string, opts: Record<string, any> = {}) =>
  apiRequest(endpoints.endpoints.l2, path, { token: credentials.credentials.l2, ...opts });

const data = ref<{ servers: any[]; tools: any[] }>({ servers: [], tools: [] });
const loading = ref(false);
const error = ref("");
const expanded = reactive<Record<string, boolean>>({});

const probeOpen = ref(false);
const probeTarget = ref<any>(null);
const probeArgs = ref<Record<string, any>>({});
const probing = ref(false);
const probeResult = ref<any>(null);

const columns: TableColumn[] = [
  { key: "canonical_name", label: "标准标识 (canonical_name)", mono: true, width: "240px" },
  { key: "server", label: "归属 Server", mono: true, width: "130px" },
  { key: "tool", label: "工具函数名", mono: true, width: "160px" },
  { key: "description", label: "功能描述与用途" },
  { key: "actions", label: "操作", width: "160px" },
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
  // 提取默认值
  const initialArgs: Record<string, any> = {};
  const propsObj = tool.parameters?.properties || {};
  for (const [k, v] of Object.entries(propsObj) as [string, any][]) {
    if (v.default !== undefined) {
      initialArgs[k] = v.default;
    }
  }
  probeArgs.value = initialArgs;
  probeResult.value = null;
  probeOpen.value = true;
}

async function runProbe() {
  if (!probeTarget.value) return;
  probing.value = true;
  probeResult.value = null;
  try {
    const tool = probeTarget.value;
    probeResult.value = await api(
      `/admin/mcp/tools/${encodeURIComponent(tool.server)}/${encodeURIComponent(tool.tool)}/probe`,
      { method: "POST", body: { arguments: probeArgs.value } },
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
        <h3 class="gh-title">MCP 工具注册表与连通性中心</h3>
        <p class="gh-subtitle mt-0.5">
          实时加载 L2 Agent 的全部 MCP Servers 和外挂工具 · 支持基于 Schema 自动生成探测入参表单
        </p>
      </div>
      <PButton size="sm" :loading="loading" @click="load()">刷新数据</PButton>
    </div>
    <div v-if="error" class="gh-error-box">{{ error }}</div>

    <PCard title="MCP Servers 健康探活状态" :subtitle="`${connectedCount} / ${data.servers.length} 服务在线`">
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

    <PCard title="工具定义与参数 Schema" :subtitle="`共发现 ${data.tools.length} 个已注册工具`">
      <PTable :columns="columns" :rows="data.tools" :row-key="'canonical_name'" empty-text="暂无已注册 MCP 工具">
        <template #cell-actions="{ row }">
          <div class="flex items-center gap-1.5">
            <PButton size="xs" @click="expanded[row.canonical_name] = !expanded[row.canonical_name]">
              {{ expanded[row.canonical_name] ? "收起 Schema" : "查看 Schema" }}
            </PButton>
            <PButton size="xs" variant="accent" @click="openProbe(row)">探测调试</PButton>
          </div>
        </template>
        <template #cell-description="{ row }">
          <span class="line-clamp-1" :title="row.description">{{ row.description || "—" }}</span>
        </template>
      </PTable>

      <div v-for="tool in data.tools.filter((t) => expanded[t.canonical_name])" :key="`schema-${tool.canonical_name}`" class="mt-3 rounded border p-3" :style="{ borderColor: 'var(--border)', background: 'var(--bg)' }">
        <div class="flex items-center justify-between mb-2">
          <span class="gh-mono text-xs font-semibold text-blue-400">{{ tool.canonical_name }}</span>
          <span class="text-[11px]" :style="{ color: 'var(--muted)' }">JSON Schema 原型</span>
        </div>
        <pre class="gh-code max-h-64 text-xs overflow-auto">{{ pretty(tool.parameters) }}</pre>
      </div>
    </PCard>

    <!-- 侧边探测抽屉 (带 Schema 动态表单) -->
    <PDrawer
      v-model="probeOpen"
      :title="`单工具连通性探测 · ${probeTarget?.canonical_name || ''}`"
      :subtitle="`端点: POST /admin/mcp/tools/${probeTarget?.server}/${probeTarget?.tool}/probe`"
      width="640px"
    >
      <div class="space-y-4">
        <div v-if="probeTarget?.description" class="rounded-md border p-2.5 text-xs" :style="{ borderColor: 'var(--border)', background: 'var(--panel2)' }">
          <span class="font-medium">功能说明：</span>{{ probeTarget.description }}
        </div>

        <!-- 动态 Schema 驱动入参表单 -->
        <div>
          <div class="gh-label mb-1.5">调用入参表单 (Arguments Form)</div>
          <PSchemaForm
            :schema="probeTarget?.parameters"
            v-model="probeArgs"
          />
        </div>

        <!-- 探测操作按钮 -->
        <div class="pt-1">
          <PButton variant="accent" size="sm" :loading="probing" @click="runProbe()">
            发起工具探测调用
          </PButton>
        </div>

        <!-- 探测结果展示区 -->
        <div v-if="probeResult?.error" class="gh-error-box">{{ probeResult.error }}</div>
        <div v-else-if="probeResult" class="space-y-2 rounded-md border p-3" :style="{ borderColor: 'var(--border)', background: 'var(--bg)' }">
          <div class="flex items-center justify-between">
            <div class="flex items-center gap-2">
              <span class="text-xs font-semibold">探测响应结果:</span>
              <PBadge :tone="probeResult.is_error ? 'danger' : 'success'">
                {{ probeResult.is_error ? "执行异常 (is_error)" : "成功 (OK)" }}
              </PBadge>
            </div>
            <span class="text-[10px]" :style="{ color: 'var(--muted)' }">
              耗时 / 状态已捕获
            </span>
          </div>

          <pre class="gh-code max-h-96 text-xs overflow-auto rounded p-2" :style="{ background: 'var(--panel)' }">{{ pretty(probeResult.result || probeResult) }}</pre>
        </div>
      </div>

      <template #footer>
        <PButton @click="probeOpen = false">关闭抽屉</PButton>
      </template>
    </PDrawer>
  </div>
</template>
