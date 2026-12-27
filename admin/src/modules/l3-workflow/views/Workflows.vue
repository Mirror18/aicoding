<script setup lang="ts">
import { onMounted } from "vue";
import PButton from "@/shared/primer/PButton.vue";
import PCard from "@/shared/primer/PCard.vue";
import PFormField from "@/shared/primer/PFormField.vue";
import PModal from "@/shared/primer/PModal.vue";
import PTable, { type TableColumn } from "@/shared/primer/PTable.vue";
import { useWorkflows } from "../composables/useWorkflows";

const { workflows, loading, error, notice, createOpen, creating, detail, detailOpen, form, load, viewDetail, createWorkflow } = useWorkflows();
const columns: TableColumn[] = [
  { key: "workflow_id", label: "Workflow ID", width: "200px", mono: true },
  { key: "name", label: "名称" },
  { key: "version", label: "版本", width: "80px" },
  { key: "created_at", label: "创建时间", width: "160px", mono: true },
  { key: "actions", label: "操作", width: "150px" },
];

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
        <template #cell-workflow_id="{ row }"><span class="gh-mono">{{ row.workflow_id }}</span></template>
        <template #cell-created_at="{ row }"><span class="gh-mono text-[11px]">{{ String(row.created_at || "").replace("T", " ").replace("Z", "") }}</span></template>
        <template #cell-actions="{ row }">
          <div class="flex gap-1">
            <PButton size="sm" @click="viewDetail(row)">详情</PButton>
          </div>
        </template>
      </PTable>
    </PCard>

    <PModal v-model="detailOpen" title="工作流 DSL 定义详情" width="720px">
      <pre class="gh-code max-h-96">{{ JSON.stringify(detail, null, 2) }}</pre>
    </PModal>

    <PModal v-model="createOpen" title="注册新工作流" width="680px">
      <div class="space-y-3">
        <PFormField label="Workflow ID（可选，留空自动生成）">
          <input v-model="form.id" class="gh-input gh-mono" placeholder="例如: my_demo_flow" />
        </PFormField>
        <PFormField label="工作流 YAML / JSON DSL">
          <textarea v-model="form.yaml" class="gh-textarea gh-mono" rows="14" />
        </PFormField>
      </div>
      <template #footer>
        <PButton @click="createOpen = false">取消</PButton>
        <PButton variant="accent" :loading="creating" @click="createWorkflow()">注册工作流</PButton>
      </template>
    </PModal>
  </div>
</template>
