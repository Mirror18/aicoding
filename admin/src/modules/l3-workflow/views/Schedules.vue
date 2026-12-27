<script setup lang="ts">
import { computed, onMounted } from "vue";
import PBadge from "@/shared/primer/PBadge.vue";
import PButton from "@/shared/primer/PButton.vue";
import PCard from "@/shared/primer/PCard.vue";
import PFormField from "@/shared/primer/PFormField.vue";
import PModal from "@/shared/primer/PModal.vue";
import PTable, { type TableColumn } from "@/shared/primer/PTable.vue";
import { PSchemaForm } from "@/shared/widgets";
import { useSchedules } from "../composables/useWorkflows";

const { schedules, workflows, loading, error, notice, createOpen, creating, form, load, createSchedule, action } = useSchedules();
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

    <PCard title="定时任务列表">
      <PTable :columns="columns" :rows="schedules" row-key="schedule_id" empty-text="暂无定时调度">
        <template #cell-is_active="{ row }">
          <PBadge :tone="row.is_active ? 'success' : 'neutral'">{{ row.is_active ? "active" : "paused" }}</PBadge>
        </template>
        <template #cell-actions="{ row }">
          <div class="flex gap-1">
            <PButton v-if="!row.is_active" size="sm" @click="action(row, 'activate')">激活</PButton>
            <PButton v-else size="sm" @click="action(row, 'pause')">暂停</PButton>
            <PButton size="sm" variant="accent" @click="action(row, 'fire')">立即触发</PButton>
          </div>
        </template>
      </PTable>
    </PCard>

    <PModal v-model="createOpen" title="创建 Cron 定时调度" width="620px">
      <div class="space-y-3">
        <PFormField label="目标工作流">
          <select v-model="form.workflow_id" class="gh-select">
            <option value="">— 选择工作流 —</option>
            <option v-for="w in workflows" :key="w.workflow_id" :value="w.workflow_id">{{ w.name }}（{{ w.workflow_id }}）</option>
          </select>
        </PFormField>
        <PFormField label="Cron 表达式" hint="例如: */5 * * * *">
          <input v-model="form.cron_expr" class="gh-input gh-mono" />
        </PFormField>
        <div>
          <div class="gh-label mb-1.5">调度触发入参</div>
          <PSchemaForm :schema="selectedWorkflow?.inputs_schema" v-model="form.inputs" />
        </div>
      </div>
      <template #footer>
        <PButton @click="createOpen = false">取消</PButton>
        <PButton variant="accent" :loading="creating" @click="createSchedule()">创建调度</PButton>
      </template>
    </PModal>
  </div>
</template>
