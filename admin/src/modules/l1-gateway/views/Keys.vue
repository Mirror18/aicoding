<script setup lang="ts">
import { onMounted, reactive, ref } from "vue";
import { apiRequest, errorMessage } from "@/shared/api/client";
import PBadge from "@/shared/primer/PBadge.vue";
import PButton from "@/shared/primer/PButton.vue";
import PCard from "@/shared/primer/PCard.vue";
import PFormField from "@/shared/primer/PFormField.vue";
import PModal from "@/shared/primer/PModal.vue";
import PTable, { type TableColumn } from "@/shared/primer/PTable.vue";
import { useCredentialsStore, useEndpointsStore } from "@/host/stores/env";

const endpoints = useEndpointsStore();
const credentials = useCredentialsStore();
const api = (path: string, opts: Record<string, any> = {}) =>
  apiRequest(endpoints.endpoints.l1, path, { token: credentials.credentials.l1, ...opts });

const keys = ref<any[]>([]);
const loading = ref(false);
const error = ref("");
const notice = ref("");
const issuing = ref(false);
const issueOpen = ref(false);
const issuedKey = ref<any | null>(null);
const issueError = ref("");
const form = reactive({
  tenant: "local",
  name: "admin-console",
  rpm_limit: 60,
  tpm_limit: 0,
  daily_token_quota: 1000000,
  daily_cost_budget_usd: 0,
});

const columns: TableColumn[] = [
  { key: "prefix", label: "前缀", width: "128px", mono: true },
  { key: "tenant", label: "租户", width: "100px" },
  { key: "name", label: "名称" },
  { key: "status", label: "状态", width: "88px" },
  { key: "rpm_limit", label: "RPM", width: "64px", align: "right" },
  { key: "tpm_limit", label: "TPM", width: "70px", align: "right" },
  { key: "daily_token_quota", label: "日 Token 配额", width: "110px", align: "right" },
  { key: "daily_cost_budget_usd", label: "日成本预算", width: "100px", align: "right" },
  { key: "created_at", label: "创建时间", width: "150px", mono: true },
  { key: "actions", label: "操作", width: "210px" },
];

function showNotice(msg: string) {
  notice.value = msg;
  window.setTimeout(() => {
    if (notice.value === msg) notice.value = "";
  }, 4000);
}

async function load() {
  loading.value = true;
  error.value = "";
  try {
    const data = await api("/admin/keys");
    keys.value = data.keys || [];
  } catch (err) {
    error.value = errorMessage(err);
  } finally {
    loading.value = false;
  }
}

async function issue() {
  issuing.value = true;
  issueError.value = "";
  try {
    issuedKey.value = await api("/admin/keys", { method: "POST", body: { ...form } });
    issueOpen.value = false;
    await load();
  } catch (err) {
    issueError.value = errorMessage(err);
  } finally {
    issuing.value = false;
  }
}

async function toggleStatus(row: any) {
  try {
    const next = row.status === "active" ? "disabled" : "active";
    await api(`/admin/keys/${encodeURIComponent(row.id)}`, { method: "PATCH", body: { status: next } });
    showNotice(`Key ${row.prefix} 已${next === "active" ? "启用" : "禁用"}`);
    await load();
  } catch (err) {
    error.value = errorMessage(err);
  }
}

async function revoke(row: any) {
  if (!window.confirm(`确认吊销 Key ${row.prefix}？吊销不可恢复。`)) return;
  try {
    await api(`/admin/keys/${encodeURIComponent(row.id)}`, { method: "DELETE" });
    showNotice(`Key ${row.prefix} 已吊销`);
    await load();
  } catch (err) {
    error.value = errorMessage(err);
  }
}

function copy(text: string) {
  void navigator.clipboard?.writeText(text);
  showNotice("已复制到剪贴板");
}

onMounted(() => void load());
</script>

<template>
  <div class="space-y-4">
    <div class="flex flex-wrap items-start justify-between gap-2">
      <div>
        <h3 class="gh-title">API Key 资产管理</h3>
        <p class="gh-subtitle mt-0.5">
          签发 Fine-grained Key：RPM / TPM / 日 Token 配额 / 日成本预算上限；支持启用、禁用与一键吊销（立即生效）
        </p>
      </div>
      <div class="flex gap-2">
        <PButton size="sm" :loading="loading" @click="load()">刷新</PButton>
        <PButton variant="accent" size="sm" @click="issueOpen = true">+ 签发 API Key</PButton>
      </div>
    </div>
    <div v-if="error" class="gh-error-box">{{ error }}</div>
    <div v-if="notice" class="gh-success-box">{{ notice }}</div>

    <div v-if="issuedKey" class="gh-warn-box">
      <div class="mb-1 font-semibold">新签发的 Key 明文只显示这一次，请立即复制保存：</div>
      <div class="flex flex-wrap items-center gap-2">
        <code class="gh-mono">{{ issuedKey.key }}</code>
        <PButton size="sm" @click="copy(issuedKey.key)">复制</PButton>
        <PButton size="sm" @click="issuedKey = null">我已保存</PButton>
      </div>
    </div>

    <PCard title="Key 列表" :subtitle="`共 ${keys.length} 个 Key · POST/GET/PATCH/DELETE /admin/keys`">
      <PTable :columns="columns" :rows="keys" row-key="id" empty-text="暂无 API Key">
        <template #cell-status="{ row }">
          <PBadge :tone="row.status === 'active' ? 'success' : row.status === 'disabled' ? 'warning' : 'danger'">
            {{ row.status }}
          </PBadge>
        </template>
        <template #cell-actions="{ row }">
          <div class="flex flex-wrap gap-1">
            <PButton v-if="row.status !== 'revoked'" size="sm" @click="toggleStatus(row)">
              {{ row.status === "active" ? "禁用" : "启用" }}
            </PButton>
            <PButton v-if="row.status !== 'revoked'" size="sm" variant="danger" @click="revoke(row)">吊销</PButton>
            <span v-else class="gh-muted text-[11px]">已吊销 · {{ (row.revoked_at || "").replace("T", " ").replace("Z", "") }}</span>
          </div>
        </template>
      </PTable>
    </PCard>

    <PModal v-model="issueOpen" title="签发 Fine-grained API Key" width="560px">
      <div class="space-y-3">
        <div class="grid gap-3 md:grid-cols-2">
          <PFormField label="租户 tenant">
            <input v-model="form.tenant" class="gh-input" />
          </PFormField>
          <PFormField label="名称 name">
            <input v-model="form.name" class="gh-input" />
          </PFormField>
        </div>
        <div class="grid gap-3 md:grid-cols-2">
          <PFormField label="RPM 请求/分钟" hint="<= 0 不限">
            <input v-model.number="form.rpm_limit" type="number" min="0" class="gh-input" />
          </PFormField>
          <PFormField label="TPM Token/分钟" hint="0 不限；按 usage 最近 60s 判定">
            <input v-model.number="form.tpm_limit" type="number" min="0" class="gh-input" />
          </PFormField>
          <PFormField label="每日 Token 配额">
            <input v-model.number="form.daily_token_quota" type="number" min="0" class="gh-input" />
          </PFormField>
          <PFormField label="每日成本预算 USD" hint="0 不限">
            <input v-model.number="form.daily_cost_budget_usd" type="number" min="0" step="0.01" class="gh-input" />
          </PFormField>
        </div>
        <div v-if="issueError" class="gh-error-box">{{ issueError }}</div>
      </div>
      <template #footer>
        <PButton @click="issueOpen = false">取消</PButton>
        <PButton variant="accent" :loading="issuing" @click="issue()">签发（明文仅展示一次）</PButton>
      </template>
    </PModal>
  </div>
</template>
