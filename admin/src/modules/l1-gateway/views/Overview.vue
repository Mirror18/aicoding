<script setup lang="ts">
import { computed, onMounted, reactive, ref } from "vue";
import { useRoute, useRouter } from "vue-router";
import { apiRequest, errorMessage } from "@/shared/api/client";
import PBadge from "@/shared/primer/PBadge.vue";
import PButton from "@/shared/primer/PButton.vue";
import PCard from "@/shared/primer/PCard.vue";
import PFormField from "@/shared/primer/PFormField.vue";
import PTable, { type TableColumn } from "@/shared/primer/PTable.vue";
import { useCredentialsStore, useEndpointsStore } from "@/shared/stores/env";

const endpoints = useEndpointsStore();
const credentials = useCredentialsStore();
const route = useRoute();
const router = useRouter();
const base = computed(() => (route.path.startsWith("/l1") ? "/l1" : ""));
const api = (path: string, opts: Record<string, any> = {}) =>
  apiRequest(endpoints.endpoints.l1, path, { token: credentials.credentials.l1, ...opts });

const backends = ref<any[]>([]);
const keys = ref<any[]>([]);
const usageSummary = ref<any>(null);
const routing = ref<any>(null);
const error = ref("");
const loading = ref(false);
const savingRouting = ref(false);
const routingForm = reactive({ allowed_fails: 3, fail_window_s: 60, cooldown_s: 60, max_attempts: 2 });

const enabledCount = computed(() => backends.value.filter((b) => b.enabled).length);
const activeKeys = computed(() => keys.value.filter((k) => k.status === "active").length);

const backendColumns: TableColumn[] = [
  { key: "name", label: "渠道", mono: true },
  { key: "type", label: "类型", width: "96px" },
  { key: "priority", label: "优先级", width: "72px", align: "right" },
  { key: "weight", label: "权重", width: "60px", align: "right" },
  { key: "base_url", label: "Base URL", mono: true },
  { key: "models", label: "模型" },
  { key: "enabled", label: "状态", width: "80px" },
  { key: "cool", label: "健康", width: "86px" },
];

async function refresh() {
  loading.value = true;
  error.value = "";
  try {
    const [bs, ks, us, rt] = await Promise.all([
      api("/admin/backends"),
      api("/admin/keys"),
      api("/admin/usage", { query: { group_by: "day" } }),
      api("/admin/routing"),
    ]);
    backends.value = bs.backends || [];
    keys.value = ks.keys || [];
    usageSummary.value = us.summary || null;
    routing.value = rt;
    Object.assign(routingForm, {
      allowed_fails: rt.allowed_fails,
      fail_window_s: rt.fail_window_s,
      cooldown_s: rt.cooldown_s,
      max_attempts: rt.max_attempts,
    });
  } catch (err) {
    error.value = errorMessage(err);
  } finally {
    loading.value = false;
  }
}

async function saveRouting() {
  savingRouting.value = true;
  error.value = "";
  try {
    routing.value = await api("/admin/routing", { method: "PATCH", body: { ...routingForm } });
  } catch (err) {
    error.value = errorMessage(err);
  } finally {
    savingRouting.value = false;
  }
}

function goto(key: string) {
  router.push(`${base.value}/${key}`.replace(/\/+$/, "") || "/");
}

onMounted(() => void refresh());
</script>

<template>
  <div class="space-y-4">
    <div class="flex justify-end">
      <PButton size="sm" :loading="loading" @click="refresh()">刷新概览</PButton>
    </div>
    <div v-if="error" class="gh-error-box">{{ error }}</div>

    <div class="grid gap-3 md:grid-cols-4">
      <PCard>
        <div class="gh-subtitle">启用渠道 / 全部渠道</div>
        <div class="mt-1 text-2xl font-semibold">{{ enabledCount }} / {{ backends.length }}</div>
        <PButton size="sm" class="mt-2" @click="goto('channels')">管理渠道 →</PButton>
      </PCard>
      <PCard>
        <div class="gh-subtitle">活跃 API Keys</div>
        <div class="mt-1 text-2xl font-semibold">{{ activeKeys }} / {{ keys.length }}</div>
        <PButton size="sm" class="mt-2" @click="goto('keys')">签发与吊销 →</PButton>
      </PCard>
      <PCard>
        <div class="gh-subtitle">累计请求 / 错误</div>
        <div class="mt-1 text-2xl font-semibold">{{ usageSummary?.requests ?? 0 }} <span class="text-sm gh-muted">/ {{ usageSummary?.errors ?? 0 }}</span></div>
        <PButton size="sm" class="mt-2" @click="goto('usage')">查看账本 →</PButton>
      </PCard>
      <PCard>
        <div class="gh-subtitle">累计 Token / 成本</div>
        <div class="mt-1 text-2xl font-semibold">{{ usageSummary?.total_tokens ?? 0 }}</div>
        <div class="gh-mono mt-1 text-[11px] gh-muted">$ {{ Number(usageSummary?.cost_usd ?? 0).toFixed(6) }}</div>
      </PCard>
    </div>

    <div class="grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
      <PCard title="渠道路由顺序" subtitle="按 priority 升序（小值优先），同优先级按 weight 加权轮转；冷却中的渠道自动排后并在恢复后回到原位">
        <PTable :columns="backendColumns" :rows="backends" row-key="name" empty-text="暂无渠道">
          <template #cell-models="{ row }">
            <span class="gh-mono text-[11px]">{{ (row.models || []).join(", ") }}</span>
          </template>
          <template #cell-enabled="{ row }">
            <PBadge :tone="row.enabled ? 'success' : 'neutral'">{{ row.enabled ? "enabled" : "disabled" }}</PBadge>
          </template>
          <template #cell-cool="{ row }">
            <PBadge v-if="row.cooldown_remaining_s > 0" tone="warning">冷却 {{ row.cooldown_remaining_s }}s</PBadge>
            <PBadge v-else tone="success">healthy</PBadge>
          </template>
        </PTable>
      </PCard>

      <PCard title="故障转移策略" subtitle="PATCH /admin/routing 运行期生效">
        <div class="space-y-3">
          <PFormField label="max_attempts（最多尝试候选数）">
            <input v-model.number="routingForm.max_attempts" type="number" min="1" class="gh-input" />
          </PFormField>
          <PFormField label="allowed_fails（窗口内失败次数阈值）">
            <input v-model.number="routingForm.allowed_fails" type="number" min="1" class="gh-input" />
          </PFormField>
          <PFormField label="fail_window_s（失败统计窗口秒）">
            <input v-model.number="routingForm.fail_window_s" type="number" min="1" class="gh-input" />
          </PFormField>
          <PFormField label="cooldown_s（冷却秒数）">
            <input v-model.number="routingForm.cooldown_s" type="number" min="1" class="gh-input" />
          </PFormField>
          <PButton variant="accent" size="sm" :loading="savingRouting" @click="saveRouting()">保存策略</PButton>
          <dl class="gh-kv pt-2">
            <dt>健康渠道</dt>
            <dd class="gh-mono">{{ (routing?.healthy_backends || []).join(", ") || "—" }}</dd>
            <dt>冷却中</dt>
            <dd class="gh-mono" style="color: var(--warning)">{{ (routing?.cooling_backends || []).join(", ") || "—" }}</dd>
          </dl>
        </div>
      </PCard>
    </div>
  </div>
</template>
