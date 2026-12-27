<script setup lang="ts">
import { computed, onMounted, reactive, ref } from "vue";
import { apiRequest, errorMessage } from "@/shared/api/client";
import PBadge from "@/shared/primer/PBadge.vue";
import PButton from "@/shared/primer/PButton.vue";
import PCard from "@/shared/primer/PCard.vue";
import PFormField from "@/shared/primer/PFormField.vue";
import PModal from "@/shared/primer/PModal.vue";
import PTable, { type TableColumn } from "@/shared/primer/PTable.vue";
import PToggle from "@/shared/primer/PToggle.vue";
import { useCredentialsStore, useEndpointsStore } from "@/host/stores/env";

const endpoints = useEndpointsStore();
const credentials = useCredentialsStore();
const api = (path: string, opts: Record<string, any> = {}) =>
  apiRequest(endpoints.endpoints.l1, path, { token: credentials.credentials.l1, ...opts });

const backends = ref<any[]>([]);
const presets = ref<any[]>([]);
const loading = ref(false);
const error = ref("");
const notice = ref("");
const pings = reactive<Record<string, any>>({});
const pinging = reactive<Record<string, boolean>>({});

const modalOpen = ref(false);
const editingName = ref<string | null>(null);
const saving = ref(false);
const formError = ref("");
const presetId = ref("");
const form = reactive({
  name: "",
  type: "openai_compat",
  base_url: "",
  api_key: "",
  api_key_env: "",
  models: "",
  model_map: "{ }",
  priority: 30,
  weight: 1,
  timeout_s: 60,
  price_input_per_1m_usd: 0,
  price_output_per_1m_usd: 0,
  enabled: true,
});

const columns: TableColumn[] = [
  { key: "name", label: "渠道名称", width: "130px", mono: true },
  { key: "type", label: "类型", width: "104px" },
  { key: "enabled", label: "启用", width: "72px" },
  { key: "priority", label: "优先级", width: "70px", align: "right" },
  { key: "weight", label: "权重", width: "58px", align: "right" },
  { key: "base_url", label: "Base URL", mono: true },
  { key: "models", label: "模型 / 映射" },
  { key: "health", label: "冷却", width: "92px" },
  { key: "actions", label: "操作", width: "220px" },
];

const modalTitle = computed(() => (editingName.value ? `编辑渠道 · ${editingName.value}` : "动态添加渠道"));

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
    const [b, p] = await Promise.all([api("/admin/backends"), api("/admin/backend-presets")]);
    backends.value = b.backends || [];
    presets.value = p.presets || [];
  } catch (err) {
    error.value = errorMessage(err);
  } finally {
    loading.value = false;
  }
}

function resetForm() {
  Object.assign(form, {
    name: "",
    type: "openai_compat",
    base_url: "",
    api_key: "",
    api_key_env: "",
    models: "*",
    model_map: "{}",
    priority: 30,
    weight: 1,
    timeout_s: 60,
    price_input_per_1m_usd: 0,
    price_output_per_1m_usd: 0,
    enabled: true,
  });
  presetId.value = "";
  formError.value = "";
}

function openCreate() {
  editingName.value = null;
  resetForm();
  modalOpen.value = true;
}

function applyPreset() {
  const preset = presets.value.find((p) => p.preset_id === presetId.value);
  if (!preset) return;
  Object.assign(form, {
    name: preset.name,
    type: preset.type,
    base_url: preset.base_url,
    api_key: "",
    api_key_env: preset.api_key_env || "",
    models: (preset.models || []).join(", "),
    model_map: JSON.stringify(preset.model_map || {}, null, 2),
    priority: preset.priority ?? 30,
    weight: preset.weight ?? 1,
    timeout_s: preset.timeout_s ?? 60,
    price_input_per_1m_usd: preset.price_input_per_1m_usd ?? 0,
    price_output_per_1m_usd: preset.price_output_per_1m_usd ?? 0,
    enabled: preset.enabled ?? false,
  });
}

function openEdit(row: any) {
  editingName.value = row.name;
  presetId.value = "";
  formError.value = "";
  Object.assign(form, {
    name: row.name,
    type: row.type,
    base_url: row.base_url,
    api_key: "",
    api_key_env: row.api_key_env || "",
    models: (row.models || []).join(", "),
    model_map: JSON.stringify(row.model_map || {}, null, 2),
    priority: row.priority,
    weight: row.weight ?? 1,
    timeout_s: row.timeout_s,
    price_input_per_1m_usd: row.price_input_per_1m_usd,
    price_output_per_1m_usd: row.price_output_per_1m_usd,
    enabled: row.enabled,
  });
  modalOpen.value = true;
}

async function submitForm() {
  formError.value = "";
  let modelMap: Record<string, string> = {};
  try {
    const parsed = JSON.parse(form.model_map || "{}");
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("必须是 JSON 对象");
    modelMap = parsed;
  } catch (err) {
    formError.value = `model_map 不是合法 JSON 对象：${(err as Error).message}`;
    return;
  }
  const models = form.models
    .split(/[\n,]/)
    .map((m) => m.trim())
    .filter(Boolean);
  const payload: Record<string, any> = {
    name: form.name.trim(),
    type: form.type,
    base_url: form.base_url.trim(),
    api_key_env: form.api_key_env.trim(),
    models,
    model_map: modelMap,
    priority: Number(form.priority),
    weight: Number(form.weight),
    timeout_s: Number(form.timeout_s),
    price_input_per_1m_usd: Number(form.price_input_per_1m_usd),
    price_output_per_1m_usd: Number(form.price_output_per_1m_usd),
    enabled: form.enabled,
  };
  if (form.api_key.trim()) payload.api_key = form.api_key.trim();

  saving.value = true;
  try {
    if (editingName.value) {
      const { name: _name, ...patch } = payload;
      await api(`/admin/backends/${encodeURIComponent(editingName.value)}`, { method: "PATCH", body: patch });
      showNotice(`渠道 ${editingName.value} 已更新并热重载路由池`);
    } else {
      await api("/admin/backends", { method: "POST", body: payload });
      showNotice(`渠道 ${payload.name} 已新增并热重载路由池`);
    }
    modalOpen.value = false;
    await load();
  } catch (err) {
    formError.value = errorMessage(err);
  } finally {
    saving.value = false;
  }
}

async function toggleEnabled(row: any) {
  try {
    await api(`/admin/backends/${encodeURIComponent(row.name)}`, {
      method: "PATCH",
      body: { enabled: !row.enabled },
    });
    await load();
  } catch (err) {
    error.value = errorMessage(err);
  }
}

async function ping(row: any) {
  pinging[row.name] = true;
  try {
    pings[row.name] = await api(`/admin/backends/${encodeURIComponent(row.name)}/test`, { method: "POST" });
  } catch (err) {
    pings[row.name] = { ok: false, error: errorMessage(err), latency_ms: null, models: [] };
  } finally {
    pinging[row.name] = false;
  }
}

async function remove(row: any) {
  if (!window.confirm(`确认移除渠道 ${row.name}？删除后历史 usage 记录保留，但该渠道不再参与路由。`)) return;
  try {
    await api(`/admin/backends/${encodeURIComponent(row.name)}`, { method: "DELETE" });
    showNotice(`渠道 ${row.name} 已删除`);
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
        <h3 class="gh-title">上游渠道管理中心</h3>
        <p class="gh-subtitle mt-0.5">
          图形化录入 OpenAI 兼容 / Anthropic / Gemini / DeepSeek / 本地 L0 渠道，支持模型重写映射、优先级与权重；写入 PostgreSQL 后立即热重载
        </p>
      </div>
      <div class="flex gap-2">
        <PButton size="sm" :loading="loading" @click="load()">刷新</PButton>
        <PButton variant="accent" size="sm" @click="openCreate()">+ 添加渠道</PButton>
      </div>
    </div>
    <div v-if="error" class="gh-error-box">{{ error }}</div>
    <div v-if="notice" class="gh-success-box">{{ notice }}</div>

    <PCard title="渠道列表" :subtitle="`共 ${backends.length} 个渠道 · GET/POST/PATCH/DELETE /admin/backends`">
      <PTable :columns="columns" :rows="backends" row-key="name" empty-text="暂无渠道，点击右上角添加">
        <template #cell-type="{ row }">
          <PBadge :tone="row.type === 'anthropic' ? 'purple' : row.type === 'l0' ? 'info' : 'neutral'">{{ row.type }}</PBadge>
        </template>
        <template #cell-enabled="{ row }">
          <PToggle :model-value="row.enabled" @update:model-value="toggleEnabled(row)" />
        </template>
        <template #cell-models="{ row }">
          <div class="gh-mono text-[11px]">{{ (row.models || []).join(", ") }}</div>
          <div v-if="Object.keys(row.model_map || {}).length" class="gh-mono mt-0.5 text-[10px]" style="color: var(--muted)">
            map: {{ Object.entries(row.model_map).map(([k, v]) => `${k}→${v}`).join(", ") }}
          </div>
          <div class="mt-0.5 text-[10px]" style="color: var(--muted)">
            key: {{ row.has_api_key ? "已配置" : "未配置" }}{{ row.api_key_env ? ` (env ${row.api_key_env})` : "" }}
          </div>
        </template>
        <template #cell-health="{ row }">
          <PBadge v-if="row.cooldown_remaining_s > 0" tone="warning">{{ row.cooldown_remaining_s }}s</PBadge>
          <PBadge v-else tone="success">healthy</PBadge>
        </template>
        <template #cell-actions="{ row }">
          <div class="flex flex-wrap items-center gap-1">
            <PButton size="sm" :loading="pinging[row.name]" @click="ping(row)">Ping</PButton>
            <PButton size="sm" @click="openEdit(row)">编辑</PButton>
            <PButton size="sm" variant="danger" @click="remove(row)">删除</PButton>
          </div>
          <div v-if="pings[row.name]" class="gh-mono mt-1 text-[10px]" :style="{ color: pings[row.name].ok ? 'var(--success)' : 'var(--danger)' }">
            {{ pings[row.name].ok
              ? `✓ ${pings[row.name].latency_ms}ms · ${(pings[row.name].models || []).join(",") || "no models"}`
              : `✗ ${pings[row.name].error}` }}
          </div>
        </template>
      </PTable>
    </PCard>

    <PModal v-model="modalOpen" :title="modalTitle" width="860px">
      <div class="space-y-3">
        <div v-if="!editingName" class="grid gap-3 md:grid-cols-2">
          <PFormField label="从内置模板填充" hint="预设自包含主流模型与本地 L0 引擎配置">
            <select v-model="presetId" class="gh-select" @change="applyPreset()">
              <option value="">— 选择模板 —</option>
              <option v-for="p in presets" :key="p.preset_id" :value="p.preset_id">
                {{ p.label }}（{{ p.preset_id }}）
              </option>
            </select>
          </PFormField>
          <div v-if="presetId" class="gh-subtitle self-end">
            {{ presets.find((p) => p.preset_id === presetId)?.notes }}
          </div>
        </div>
        <div class="grid gap-3 md:grid-cols-3">
          <PFormField label="渠道名称（唯一）">
            <input v-model="form.name" class="gh-input gh-mono" :disabled="Boolean(editingName)" />
          </PFormField>
          <PFormField label="供应商/协议类型">
            <select v-model="form.type" class="gh-select">
              <option v-for="t in ['openai', 'openai_compat', 'anthropic', 'gemini', 'deepseek', 'l0']" :key="t" :value="t">{{ t }}</option>
            </select>
          </PFormField>
          <PFormField label="Base URL">
            <input v-model="form.base_url" class="gh-input gh-mono" placeholder="https://api.example.com/v1" />
          </PFormField>
        </div>
        <div class="grid gap-3 md:grid-cols-2">
          <PFormField label="API Key" :hint="editingName ? '留空表示保留原 Key' : '明文只写入 DB，管理面不回显'">
            <input v-model="form.api_key" type="password" class="gh-input gh-mono" placeholder="sk-..." />
          </PFormField>
          <PFormField label="API Key 环境变量名（推荐）" hint="优先级高于显式 api_key">
            <input v-model="form.api_key_env" class="gh-input gh-mono" placeholder="OPENAI_API_KEY" />
          </PFormField>
        </div>
        <PFormField label="模型列表（逗号或换行分隔，支持 * 通配）">
          <input v-model="form.models" class="gh-input gh-mono" placeholder="gpt-4o-mini, gpt-4o" />
        </PFormField>
        <PFormField label="Model Mapping（JSON：对外模型名 → 上游模型名）">
          <textarea v-model="form.model_map" class="gh-textarea" rows="3" />
        </PFormField>
        <div class="grid gap-3 md:grid-cols-4">
          <PFormField label="优先级 priority（小值优先）">
            <input v-model.number="form.priority" type="number" min="0" class="gh-input" />
          </PFormField>
          <PFormField label="权重 weight（同优先级轮转）">
            <input v-model.number="form.weight" type="number" min="1" class="gh-input" />
          </PFormField>
          <PFormField label="超时 timeout_s">
            <input v-model.number="form.timeout_s" type="number" min="1" class="gh-input" />
          </PFormField>
          <div class="flex items-end pb-2">
            <PToggle v-model="form.enabled" label="启用渠道" />
          </div>
        </div>
        <div class="grid gap-3 md:grid-cols-2">
          <PFormField label="输入单价 USD / 1M token">
            <input v-model.number="form.price_input_per_1m_usd" type="number" step="0.01" min="0" class="gh-input" />
          </PFormField>
          <PFormField label="输出单价 USD / 1M token">
            <input v-model.number="form.price_output_per_1m_usd" type="number" step="0.01" min="0" class="gh-input" />
          </PFormField>
        </div>
        <div v-if="formError" class="gh-error-box">{{ formError }}</div>
      </div>
      <template #footer>
        <PButton @click="modalOpen = false">取消</PButton>
        <PButton variant="accent" :loading="saving" @click="submitForm()">
          {{ editingName ? "保存并热重载" : "创建渠道" }}
        </PButton>
      </template>
    </PModal>
  </div>
</template>
