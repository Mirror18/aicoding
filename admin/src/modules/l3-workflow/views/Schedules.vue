<script setup lang="ts">
import { computed, onMounted, reactive, ref } from "vue";
import { apiRequest, errorMessage } from "@/shared/api/client";
import PBadge from "@/shared/primer/PBadge.vue";
import PButton from "@/shared/primer/PButton.vue";
import PCard from "@/shared/primer/PCard.vue";
import PFormField from "@/shared/primer/PFormField.vue";
import PModal from "@/shared/primer/PModal.vue";
import PTable, { type TableColumn } from "@/shared/primer/PTable.vue";
import { PSchemaForm } from "@/shared/widgets";
import { useCredentialsStore, useEndpointsStore } from "@/shared/stores/env";

const endpoints = useEndpointsStore();
const credentials = useCredentialsStore();
const api = (path: string, opts: Record<string, any> = {}) =>
  apiRequest(endpoints.endpoints.l3, path, { token: credentials.credentials.l3, ...opts });

const schedules = ref<any[]>([]);
const workflows = ref<any[]>([]);
const loading = ref(false);
const error = ref("");
const notice = ref("");
const createOpen = ref(false);
const creating = ref(false);
const form = reactive<{
  workflow_id: string;
  cron_expr: string;
  inputs: Record<string, any>;
  is_active: boolean;
}>({
  workflow_id: "",
  cron_expr: "*/5 * * * *",
  inputs: {},
  is_active: true,
});

const selectedWorkflow = computed(() => workflows.value.find((w) => w.workflow_id === form.workflow_id));

const columns: TableColumn[] = [
  { key: "schedule_id", label: "Schedule ID", width: "180px", mono: true },
  { key: "workflow_id", label: "工作流", width: "180px", mono: true },
  { key: "cron_expr", label: "Cron 表达式", width: "140px", mono: true },
  { key: "is_active", label: "状态", width: "90px" },
  { key: "last_run_at", label: "上次触发", width: "160px", mono: true },
  { key: "next_run_at", label: "下次触发", width: "160px", mono: true },
  { key: "actions", label: "操作", width: "220px" },
];

async function load() {
  loading.value = true;
  error.value = "";
  try {
    const [s, w] = await Promise.all([api("/v1/schedules"), api("/v1/workflows")]);
    schedules.value = s.schedules || [];
    workflows.value = w.workflows || [];
    if (!form.workflow_id && workflows.value.length) form.workflow_id = workflows.value[0].workflow_id;
  } catch (err) {
    error.value = errorMessage(err);
  } finally {
    loading.value = false;
  }
}

async function createSchedule() {
  creating.value = true;
  error.value = "";
  try {
    const resp = await api("/v1/schedules", {
      method: "POST",
      body: {
        workflow_id: form.workflow_id,
        cron_expr: form.cron_expr,
        inputs: form.inputs,
        is_active: form.is_active,
      },
    });
    createOpen.value = false;
    notice.value = `已创建定时调度 ${resp.schedule_id}（${resp.cron_expr}）`;
    await load();
  } catch (err) {
    error.value = errorMessage(err);
  } finally {
    creating.value = false;
  }
}

async function action(row: any, act: "activate" | "pause" | "fire") {
  error.value = "";
  try {
    const resp = await api(`/v1/schedules/${encodeURIComponent(row.schedule_id)}/${act}`, {
      method: "POST",
      timeoutMs: 120000,
    });
    notice.value =
      act === "fire"
        ? `已手动触发 ${row.schedule_id}：${JSON.stringify(resp).slice(0, 200)}`
        : `调度 ${row.schedule_id} 已${act === "activate" ? "激活" : "暂停"}`;
    await load();
  } catch (err) {
    error.value = errorMessage(err);
  }
}

onMounted(() => void load());
</script>

<template>
  <div class="space-y-4">
    <div class="flex flex-wrap items-start justify-between gap-2">
      <div>
        <h3 class="gh-title">定时调度管理（Cron Schedules）</h3>
        <p class="gh-subtitle mt-0.5">POST/GET /v1/schedules · 创建 Cron 任务、暂停、激活与手动立即触发（Fire）</p>
      </div>
      <div class="flex gap-2">
        <PButton size="sm" :loading="loading" @click="load()">刷新</PButton>
        <PButton variant="accent" size="sm" @click="createOpen = true">+ 创建调度</PButton>
      </div>
    </div>
    <div v-if="error" class="gh-error-box">{{ error }}</div>
    <div v-if="notice" class="gh-success-box">{{ notice }}</div>

    <PCard title="调度列表" :subtitle="`共 ${schedules.length} 个调度`">
      <PTable :columns="columns" :rows="schedules" row-key="schedule_id" empty-text="暂无定时调度">
        <template #cell-is_active="{ row }">
          <PBadge :tone="row.is_active ? 'success' : 'neutral'">{{ row.is_active ? "active" : "paused" }}</PBadge>
        </template>
        <template #cell-last_run_at="{ row }">
          <span class="gh-mono text-[11px]">{{ row.last_run_at || "—" }}</span>
        </template>
        <template #cell-next_run_at="{ row }">
          <span class="gh-mono text-[11px]">{{ row.next_run_at || "—" }}</span>
        </template>
        <template #cell-actions="{ row }">
          <div class="flex flex-wrap gap-1">
            <PButton v-if="!row.is_active" size="sm" @click="action(row, 'activate')">激活</PButton>
            <PButton v-else size="sm" @click="action(row, 'pause')">暂停</PButton>
            <PButton variant="accent" size="sm" @click="action(row, 'fire')">立即触发</PButton>
          </div>
        </template>
      </PTable>
    </PCard>

    <PModal v-model="createOpen" title="创建定时调度" width="560px">
      <div class="space-y-3">
        <PFormField label="工作流 workflow_id">
          <select v-model="form.workflow_id" class="gh-select">
            <option value="">— 选择工作流 —</option>
            <option v-for="w in workflows" :key="w.workflow_id" :value="w.workflow_id">{{ w.name }}（{{ w.workflow_id }}）</option>
          </select>
        </PFormField>
        <PFormField label="Cron 表达式" hint="5 字段标准 Cron：分 时 日 月 周，如 */5 * * * *">
          <input v-model="form.cron_expr" class="gh-input gh-mono" />
        </PFormField>
        <div>
          <div class="gh-label mb-1.5">触发默认入参 (Schedule Inputs)</div>
          <PSchemaForm
            :schema="selectedWorkflow?.inputs_schema"
            v-model="form.inputs"
          />
        </div>
        <label class="flex items-center gap-2 text-xs">
          <input v-model="form.is_active" type="checkbox" /> 创建后立即激活
        </label>
      </div>
      <template #footer>
        <PButton @click="createOpen = false">取消</PButton>
        <PButton variant="accent" :loading="creating" @click="createSchedule()">创建调度</PButton>
      </template>
    </PModal>
  </div>
</template>
