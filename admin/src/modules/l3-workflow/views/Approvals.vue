<script setup lang="ts">
import { computed, onMounted } from "vue";
import PBadge from "@/shared/primer/PBadge.vue";
import PButton from "@/shared/primer/PButton.vue";
import PCard from "@/shared/primer/PCard.vue";
import PFormField from "@/shared/primer/PFormField.vue";
import { useApprovals } from "../composables/useWorkflows";

const { inbox, loading, error, notice, selectedKey, comment, approver, deciding, load, decide } = useApprovals();
const selected = computed(() => inbox.value.find((i: any) => `${i.runId}::${i.approval.step_id}` === selectedKey.value) || null);
const stepOutputs = computed(() => {
  const out: Record<string, any> = {};
  for (const s of selected.value?.steps || []) out[s.step_id] = s;
  return out;
});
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
        <h3 class="gh-title">人工审批中心（HITL Approvals Inbox）</h3>
        <p class="gh-subtitle mt-0.5">汇集全部 SUSPENDED 运行的待决审批 · GitHub PR 风格决议面板：Approve / Reject + 批注意见</p>
      </div>
      <PButton size="sm" :loading="loading" @click="load()">刷新待办</PButton>
    </div>
    <div v-if="error" class="gh-error-box">{{ error }}</div>
    <div v-if="notice" class="gh-success-box">{{ notice }}</div>

    <div class="grid gap-4 lg:grid-cols-[360px_minmax(0,1fr)]">
      <PCard title="待审批清单" :subtitle="`${inbox.length} 项待办`">
        <div v-if="!inbox.length" class="gh-empty">
          <div>审批收件箱为空</div>
          <div class="text-[11px]">当工作流运行到 approval 步骤并挂起时，会出现在这里。</div>
        </div>
        <div class="space-y-2">
          <button
            v-for="item in inbox"
            :key="`${item.runId}::${item.approval.step_id}`"
            class="w-full rounded-md border p-3 text-left transition"
            :style="{
              borderColor: selectedKey === `${item.runId}::${item.approval.step_id}` ? 'var(--accent)' : 'var(--border)',
              background: selectedKey === `${item.runId}::${item.approval.step_id}` ? 'var(--panel2)' : 'var(--bg)',
            }"
            @click="selectedKey = `${item.runId}::${item.approval.step_id}`"
          >
            <div class="flex items-center justify-between gap-2 text-xs">
              <span class="font-semibold">{{ item.approval.title || item.approval.step_id }}</span>
              <PBadge tone="warning">waiting</PBadge>
            </div>
            <div class="gh-mono mt-1 text-[11px] gh-muted">{{ item.workflowId }} · {{ item.runId }}</div>
            <div class="gh-mono mt-0.5 text-[11px] gh-muted">step={{ item.approval.step_id }} · 提交于 {{ String(item.approval.created_at || "").replace("T", " ").replace("Z", "") }}</div>
            <div v-if="item.approval.prompt" class="mt-1 line-clamp-2 text-[11px]">{{ item.approval.prompt }}</div>
          </button>
        </div>
      </PCard>

      <PCard
        v-if="selected"
        :title="`审批决议 · ${selected.approval.title || selected.approval.step_id}`"
        :subtitle="`run=${selected.runId} · workflow=${selected.workflowId}`"
      >
        <div class="space-y-3">
          <div class="rounded-md border p-3" style="border-color: var(--border); background: var(--bg)">
            <div class="gh-label">审批提示（Prompt）</div>
            <div class="gh-pre-wrap text-xs">{{ selected.approval.prompt || "（无 prompt）" }}</div>
            <div class="gh-label mt-3">上下文变量（Payload）</div>
            <pre class="gh-code max-h-52">{{ pretty(selected.approval.payload || {}) }}</pre>
          </div>

          <div>
            <div class="gh-label">前置步骤输出</div>
            <pre class="gh-code max-h-52">{{ pretty(Object.values(stepOutputs).map((s: any) => ({ step_id: s.step_id, status: s.status, output: s.output_json ?? s.output, error: s.error }))) }}</pre>
          </div>

          <div class="grid gap-3 md:grid-cols-[180px_minmax(0,1fr)]">
            <PFormField label="审批人 approver"><input v-model="approver" class="gh-input" /></PFormField>
            <PFormField label="批注意见 comment"><textarea v-model="comment" class="gh-textarea" rows="2" placeholder="填写批准或拒绝原因…" /></PFormField>
          </div>
          <div class="flex justify-end gap-2">
            <PButton variant="danger" :loading="deciding" @click="decide('reject')">拒绝 Reject</PButton>
            <PButton variant="accent" :loading="deciding" @click="decide('approve')">批准 Approve</PButton>
          </div>
        </div>
      </PCard>
    </div>
  </div>
</template>
