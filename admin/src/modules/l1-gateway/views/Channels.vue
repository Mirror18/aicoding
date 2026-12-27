<script setup lang="ts">
import { computed, onMounted, reactive, ref } from "vue";
import { apiRequest, errorMessage } from "@/shared/api/client";
import PBadge from "@/shared/primer/PBadge.vue";
import PButton from "@/shared/primer/PButton.vue";
import PCard from "@/shared/primer/PCard.vue";
import PFormField from "@/shared/primer/PFormField.vue";
import PTable, { type TableColumn } from "@/shared/primer/PTable.vue";
import PToggle from "@/shared/primer/PToggle.vue";
import { PDrawer, PKeyValueEditor, PTagInput } from "@/shared/widgets";
import { useCredentialsStore, useEndpointsStore } from "@/host/stores/env";
import type { BackendChannelDto, BackendPresetDto, ChannelFormViewModel } from "../domain/channel.types";
import {
  channelFormToPayload,
  createDefaultChannelForm,
  dtoToChannelForm,
  presetToChannelForm,
  validateChannelForm,
} from "../domain/channel.adapter";

const endpoints = useEndpointsStore();
const credentials = useCredentialsStore();
const api = (path: string, opts: Record<string, any> = {}) =>
  apiRequest(endpoints.endpoints.l1, path, { token: credentials.credentials.l1, ...opts });

const backends = ref<BackendChannelDto[]>([]);
const presets = ref<BackendPresetDto[]>([]);
const loading = ref(false);
const error = ref("");
const notice = ref("");
const pings = reactive<Record<string, any>>({});
const pinging = reactive<Record<string, boolean>>({});

const drawerOpen = ref(false);
const editingName = ref<string | null>(null);
const saving = ref(false);
const formError = ref("");
const presetId = ref("");

const form = reactive<ChannelFormViewModel>(createDefaultChannelForm());

const columns: TableColumn[] = [
  { key: "name", label: "渠道名称", width: "130px", mono: true },
  { key: "type", label: "类型", width: "110px" },
  { key: "enabled", label: "启用", width: "72px" },
  { key: "priority", label: "优先级", width: "70px", align: "right" },
  { key: "weight", label: "权重", width: "58px", align: "right" },
  { key: "base_url", label: "Base URL", mono: true },
  { key: "models", label: "模型 / 映射" },
  { key: "health", label: "状态", width: "92px" },
  { key: "actions", label: "操作", width: "220px" },
];

const stats = computed(() => {
  const total = backends.value.length;
  const enabled = backends.value.filter((b) => b.enabled).length;
  const cooling = backends.value.filter((b) => b.cooling_down).length;
  const l0 = backends.value.filter((b) => b.type === "l0").length;
  return { total, enabled, cooling, l0 };
});

const drawerTitle = computed(() => (editingName.value ? `编辑渠道 · ${editingName.value}` : "动态接入新上游渠道"));
const drawerSubtitle = computed(() =>
  editingName.value ? "实时调整上游供应商连接参数、模型别名与权重分配" : "通过图形化配置快速挂载外部模型渠道或本地自研 L0 引擎",
);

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

function openCreate() {
  editingName.value = null;
  presetId.value = "";
  formError.value = "";
  Object.assign(form, createDefaultChannelForm());
  drawerOpen.value = true;
}

function applyPreset() {
  const preset = presets.value.find((p) => p.preset_id === presetId.value);
  if (!preset) return;
  Object.assign(form, presetToChannelForm(preset));
}

function openEdit(row: BackendChannelDto | Record<string, any>) {
  const channel = row as BackendChannelDto;
  editingName.value = channel.name;
  presetId.value = "";
  formError.value = "";
  Object.assign(form, dtoToChannelForm(channel));
  drawerOpen.value = true;
}

async function submitForm() {
  formError.value = "";
  const isEditing = Boolean(editingName.value);
  const validation = validateChannelForm(form, isEditing);
  if (!validation.valid) {
    formError.value = validation.errorSummary || "表单校验未通过，请检查高亮字段";
    return;
  }

  const payload = channelFormToPayload(form);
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
    drawerOpen.value = false;
    await load();
  } catch (err) {
    formError.value = errorMessage(err);
  } finally {
    saving.value = false;
  }
}

async function toggleEnabled(row: BackendChannelDto | Record<string, any>) {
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

async function ping(row: BackendChannelDto | Record<string, any>) {
  pinging[row.name] = true;
  try {
    pings[row.name] = await api(`/admin/backends/${encodeURIComponent(row.name)}/test`, { method: "POST" });
  } catch (err) {
    pings[row.name] = { ok: false, error: errorMessage(err), latency_ms: null, models: [] };
  } finally {
    pinging[row.name] = false;
  }
}

async function remove(row: BackendChannelDto | Record<string, any>) {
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
    <!-- 顶栏标题与快捷操作 -->
    <div class="flex flex-wrap items-start justify-between gap-2">
      <div>
        <h3 class="gh-title">动态渠道池管理 (Channels & Backends)</h3>
        <p class="gh-subtitle mt-0.5">
          动态挂载与负载均衡 · 支持多供应商主备故障转移、优先级权重与模型对外别名映射 · 热重载生效
        </p>
      </div>
      <div class="flex items-center gap-2">
        <PButton size="sm" :loading="loading" @click="load()">刷新列表</PButton>
        <PButton size="sm" variant="accent" @click="openCreate()">+ 添加新渠道</PButton>
      </div>
    </div>

    <!-- 提示框与错误横幅 -->
    <div v-if="notice" class="rounded-md border p-3 text-xs" :style="{ borderColor: 'var(--success)', background: 'var(--success-bg)', color: 'var(--success)' }">
      {{ notice }}
    </div>
    <div v-if="error" class="gh-error-box">{{ error }}</div>

    <!-- 顶部 KPI 指标卡片 (Master 概览) -->
    <div class="grid grid-cols-2 gap-3 sm:grid-cols-4">
      <div class="rounded-lg border p-3" :style="{ borderColor: 'var(--border)', background: 'var(--panel)' }">
        <div class="text-[11px] font-medium" :style="{ color: 'var(--muted)' }">总配置渠道</div>
        <div class="mt-1 text-xl font-bold tracking-tight">{{ stats.total }}</div>
      </div>
      <div class="rounded-lg border p-3" :style="{ borderColor: 'var(--border)', background: 'var(--panel)' }">
        <div class="text-[11px] font-medium" :style="{ color: 'var(--muted)' }">活跃在线</div>
        <div class="mt-1 text-xl font-bold tracking-tight text-emerald-400">{{ stats.enabled }}</div>
      </div>
      <div class="rounded-lg border p-3" :style="{ borderColor: 'var(--border)', background: 'var(--panel)' }">
        <div class="text-[11px] font-medium" :style="{ color: 'var(--muted)' }">本地自研 L0 引擎</div>
        <div class="mt-1 text-xl font-bold tracking-tight text-purple-400">{{ stats.l0 }}</div>
      </div>
      <div class="rounded-lg border p-3" :style="{ borderColor: 'var(--border)', background: 'var(--panel)' }">
        <div class="text-[11px] font-medium" :style="{ color: 'var(--muted)' }">故障熔断冷却中</div>
        <div class="mt-1 text-xl font-bold tracking-tight" :class="stats.cooling > 0 ? 'text-red-400' : 'text-slate-400'">
          {{ stats.cooling }}
        </div>
      </div>
    </div>

    <!-- 渠道主表格 -->
    <PCard title="已就绪上游渠道" :subtitle="`共 ${backends.length} 个配置渠道`">
      <PTable :columns="columns" :rows="backends" :row-key="'name'" empty-text="当前网关未配置任何动态上游渠道">
        <template #cell-type="{ row }">
          <PBadge :tone="row.type === 'l0' ? 'purple' : 'neutral'">{{ row.type }}</PBadge>
        </template>

        <template #cell-enabled="{ row }">
          <PToggle :model-value="row.enabled" @update:model-value="toggleEnabled(row)" />
        </template>

        <template #cell-models="{ row }">
          <div class="max-w-md space-y-1 py-1">
            <!-- 开放模型 tags 预览 -->
            <div class="flex flex-wrap gap-1">
              <span
                v-for="m in (row.models || []).slice(0, 5)"
                :key="m"
                class="rounded px-1.5 py-0.2 text-[10px] gh-mono border"
                :style="{ borderColor: 'var(--border)', background: 'var(--panel2)' }"
              >
                {{ m }}
              </span>
              <span v-if="(row.models || []).length > 5" class="text-[10px]" :style="{ color: 'var(--muted)' }">
                +{{ row.models.length - 5 }} 更多
              </span>
            </div>
            <!-- 别名映射数量预览 -->
            <div v-if="row.model_map && Object.keys(row.model_map).length" class="text-[11px]" :style="{ color: 'var(--muted)' }">
              含 {{ Object.keys(row.model_map).length }} 个别名重定向映射
            </div>
          </div>
        </template>

        <template #cell-health="{ row }">
          <PBadge v-if="row.cooling_down" tone="danger">熔断冷却中</PBadge>
          <PBadge v-else tone="success">可用</PBadge>
        </template>

        <template #cell-actions="{ row }">
          <div class="flex items-center gap-1.5">
            <PButton size="xs" :loading="pinging[row.name]" @click="ping(row)">探活</PButton>
            <PButton size="xs" @click="openEdit(row)">配置</PButton>
            <PButton size="xs" variant="danger" @click="remove(row)">删除</PButton>
          </div>
          <!-- 探活即时结果 -->
          <div v-if="pings[row.name]" class="gh-mono mt-1 text-[10px]" :style="{ color: pings[row.name].ok ? 'var(--success)' : 'var(--danger)' }">
            {{ pings[row.name].ok
              ? `✓ ${pings[row.name].latency_ms}ms · ${(pings[row.name].models || []).join(",") || "在线"}`
              : `✗ ${pings[row.name].error}` }}
          </div>
        </template>
      </PTable>
    </PCard>

    <!-- 右侧配置抽屉 (取代原来的居中 Modal，保留列表对照上下文) -->
    <PDrawer v-model="drawerOpen" :title="drawerTitle" :subtitle="drawerSubtitle" width="720px">
      <div class="space-y-4">
        <!-- 模板快捷填充 -->
        <div v-if="!editingName" class="rounded-md border p-3" :style="{ borderColor: 'var(--border-soft)', background: 'var(--panel2)' }">
          <PFormField label="从预置模板填充配置" hint="一键装配主流云厂商模型或本地 L0 推理引擎的最佳实践参数">
            <select v-model="presetId" class="gh-select" @change="applyPreset()">
              <option value="">— 选择内置模板快速开始 —</option>
              <option v-for="p in presets" :key="p.preset_id" :value="p.preset_id">
                {{ p.label }} ({{ p.preset_id }})
              </option>
            </select>
          </PFormField>
          <div v-if="presetId" class="mt-1 text-xs" :style="{ color: 'var(--muted)' }">
            {{ presets.find((p) => p.preset_id === presetId)?.notes }}
          </div>
        </div>

        <!-- 基础三要素 -->
        <div class="grid gap-3 md:grid-cols-3">
          <PFormField label="渠道唯一名称" hint="作为路由标签与日志排查标识">
            <input v-model="form.name" class="gh-input gh-mono" placeholder="如 openai-prod-01" :disabled="Boolean(editingName)" />
          </PFormField>
          <PFormField label="供应商 / 协议类型">
            <select v-model="form.type" class="gh-select">
              <option v-for="t in ['openai', 'openai_compat', 'anthropic', 'gemini', 'deepseek', 'l0']" :key="t" :value="t">{{ t }}</option>
            </select>
          </PFormField>
          <PFormField label="Base URL 端点地址">
            <input v-model="form.base_url" class="gh-input gh-mono" placeholder="https://api.openai.com/v1" />
          </PFormField>
        </div>

        <!-- 凭据配置 -->
        <div class="grid gap-3 md:grid-cols-2">
          <PFormField label="API Key 环境变量名 (推荐)" hint="优先读取网关宿主机环境变量">
            <input v-model="form.api_key_env" class="gh-input gh-mono" placeholder="如 OPENAI_API_KEY" />
          </PFormField>
          <PFormField label="API Key 明文凭据" :hint="editingName ? '留空表示沿用现有 Key' : '写入数据库密文存储，不泄露至前端'">
            <input v-model="form.api_key" type="password" class="gh-input gh-mono" placeholder="sk-..." />
          </PFormField>
        </div>

        <!-- 可用模型列表 (结构化标签胶囊部件) -->
        <PFormField label="开放模型列表 (Models)" hint="支持 * 通配所有模型，按回车或逗号分隔多项">
          <PTagInput v-model="form.models" />
        </PFormField>

        <!-- 模型别名映射 (结构化可视化键值表格，无 JSON 语法报错之忧) -->
        <PFormField
          label="对外模型别名映射 (Model Mapping)"
          hint="当客户端请求【左侧对外名称】时，网关自动重定向为【右侧上游真实模型名】"
        >
          <PKeyValueEditor
            v-model="form.modelMapEntries"
            key-label="客户端请求的模型名 (Alias)"
            value-label="转发至上游真实模型名 (Target)"
            key-placeholder="如 gpt-4o"
            value-placeholder="如 qwen-max"
            add-text="新增一条模型映射规则"
            empty-text="当前无自定义重映射规则，客户端请求的模型名将直通上游"
          />
        </PFormField>

        <!-- 调度与权重策略 -->
        <div class="grid gap-3 md:grid-cols-4">
          <PFormField label="优先级 priority (数值越小越优先)">
            <input v-model.number="form.priority" type="number" min="0" class="gh-input" />
          </PFormField>
          <PFormField label="负载均衡权重 weight">
            <input v-model.number="form.weight" type="number" min="1" class="gh-input" />
          </PFormField>
          <PFormField label="超时断开 timeout (秒)">
            <input v-model.number="form.timeout_s" type="number" min="1" class="gh-input" />
          </PFormField>
          <div class="flex items-end pb-2">
            <PToggle v-model="form.enabled" label="启用此渠道" />
          </div>
        </div>

        <!-- 计费费率预估 -->
        <div class="grid gap-3 md:grid-cols-2">
          <PFormField label="输入计费单价 (USD / 1M Tokens)">
            <input v-model.number="form.price_input_per_1m_usd" type="number" step="0.01" min="0" class="gh-input" />
          </PFormField>
          <PFormField label="输出计费单价 (USD / 1M Tokens)">
            <input v-model.number="form.price_output_per_1m_usd" type="number" step="0.01" min="0" class="gh-input" />
          </PFormField>
        </div>

        <!-- 错误提示 -->
        <div v-if="formError" class="gh-error-box">{{ formError }}</div>
      </div>

      <template #footer>
        <PButton @click="drawerOpen = false">取消</PButton>
        <PButton variant="accent" :loading="saving" @click="submitForm()">
          {{ editingName ? "保存修改并热重载" : "立即接入并启用渠道" }}
        </PButton>
      </template>
    </PDrawer>
  </div>
</template>
