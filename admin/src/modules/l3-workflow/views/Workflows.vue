<script setup lang="ts">
import { onMounted, reactive, ref } from "vue";
import { useRoute, useRouter } from "vue-router";
import { apiRequest, errorMessage } from "@/shared/api/client";
import PButton from "@/shared/primer/PButton.vue";
import PCard from "@/shared/primer/PCard.vue";
import PFormField from "@/shared/primer/PFormField.vue";
import PModal from "@/shared/primer/PModal.vue";
import PTable, { type TableColumn } from "@/shared/primer/PTable.vue";
import { useCredentialsStore, useEndpointsStore } from "@/shared/stores/env";

const endpoints = useEndpointsStore();
const credentials = useCredentialsStore();
const route = useRoute();
const router = useRouter();
const base = route.path.startsWith("/l3") ? "/l3" : "";
const api = (path: string, opts: Record<string, any> = {}) =>
  apiRequest(endpoints.endpoints.l3, path, { token: credentials.credentials.l3, ...opts });

const workflows = ref<any[]>([]);
const loading = ref(false);
const error = ref("");
const notice = ref("");
const detail = ref<any>(null);
const detailOpen = ref(false);
const createOpen = ref(false);
const creating = ref(false);
const form = reactive({
  id: "",
  yaml: `name: demo_flow
version: "1"
description: 示例工作流
steps:
  - id: echo_step
    type: tool
    name: 回显
    params:
      tool: echo
      args:
        message: "{{ inputs.message }}"
`,
});

const columns: TableColumn[] = [
  { key: "workflow_id", label: "Workflow ID", width: "200px", mono: true },
  { key: "name", label: "名称" },
  { key: "version", label: "版本", width: "80px" },
  { key: "created_at", label: "创建时间", width: "160px", mono: true },
  { key: "actions", label: "操作", width: "150px" },
];

async function load() {
  loading.value = true;
  error.value = "";
  try {
    const data = await api("/v1/workflows");
    workflows.value = data.workflows || [];
  } catch (err) {
    error.value = errorMessage(err);
  } finally {
    loading.value = false;
  }
}

async function viewDetail(row: any) {
  try {
    detail.value = await api(`/v1/workflows/${encodeURIComponent(row.workflow_id)}`);
    detailOpen.value = true;
  } catch (err) {
    error.value = errorMessage(err);
  }
}

async function createWorkflow() {
  creating.value = true;
  error.value = "";
  try {
    const body: Record<string, any> = { yaml: form.yaml };
    if (form.id.trim()) body.id = form.id.trim();
    const resp = await api("/v1/workflows", { method: "POST", body });
    createOpen.value = false;
    notice.value = `已注册工作流 ${resp.workflow_id}（${resp.name} v${resp.version}）`;
    await load();
  } catch (err) {
    error.value = errorMessage(err);
  } finally {
    creating.value = false;
  }
}

function goRuns(row: any) {
  router.push(`${base}/`.replace(/\/+$/, "") || "/");
}

onMounted(() => void load());
</script>

<template>
  <div class="space-y-4">
    <div class="flex flex-wrap items-start justify-between gap-2">
      <div>
        <h3 class="gh-title">工作流定义</h3>
        <p class="gh-subtitle mt-0.5">POST/GET /v1/workflows · 注册 YAML/JSON DSL，支持 llm/agent/tool/approval/condition/parallel 步骤</p>
      </div>
      <div class="flex gap-2">
        <PButton size="sm" :loading="loading" @click="load()">刷新</PButton>
        <PButton variant="accent" size="sm" @click="createOpen = true">+ 注册工作流</PButton>
      </div>
    </div>
    <div v-if="error" class="gh-error-box">{{ error }}</div>
    <div v-if="notice" class="gh-success-box">{{ notice }}</div>

    <PCard title="工作流列表" :subtitle="`共 ${workflows.length} 个`">
      <PTable :columns="columns" :rows="workflows" row-key="workflow_id" empty-text="暂无工作流定义">
        <template #cell-workflow_id="{ row }">
          <span class="gh-mono">{{ row.workflow_id }}</span>
        </template>
        <template #cell-created_at="{ row }">
          <span class="gh-mono text-[11px]">{{ String(row.created_at || "").replace("T", " ").replace("Z", "") }}</span>
        </template>
        <template #cell-actions="{ row }">
          <div class="flex gap-1">
            <PButton size="sm" @click="viewDetail(row)">查看 DSL</PButton>
            <PButton size="sm" @click="goRuns(row)">去运行</PButton>
          </div>
        </template>
      </PTable>
    </PCard>

    <PModal v-model="createOpen" title="注册工作流定义（YAML / JSON）" width="820px">
      <div class="space-y-3">
        <PFormField label="自定义 workflow_id（可选，留空自动生成）">
          <input v-model="form.id" class="gh-input gh-mono" placeholder="wf_xxx" />
        </PFormField>
        <PFormField label="Workflow DSL（YAML 或 JSON 文本）">
          <textarea v-model="form.yaml" class="gh-textarea" rows="18" />
        </PFormField>
        <div v-if="error" class="gh-error-box">{{ error }}</div>
      </div>
      <template #footer>
        <PButton @click="createOpen = false">取消</PButton>
        <PButton variant="accent" :loading="creating" @click="createWorkflow()">注册</PButton>
      </template>
    </PModal>

    <PModal v-model="detailOpen" :title="`工作流 DSL · ${detail?.workflow_id || ''}`" width="820px">
      <div v-if="detail" class="space-y-3">
        <div class="flex flex-wrap gap-2">
          <span class="gh-badge">{{ detail.name }}</span>
          <span class="gh-badge">v{{ detail.version }}</span>
        </div>
        <pre class="gh-code max-h-[420px]">{{ JSON.stringify(detail.spec, null, 2) }}</pre>
      </div>
      <template #footer>
        <PButton @click="detailOpen = false">关闭</PButton>
      </template>
    </PModal>
  </div>
</template>
