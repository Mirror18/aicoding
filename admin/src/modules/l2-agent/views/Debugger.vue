<script setup lang="ts">
import { computed, onBeforeUnmount, reactive, ref } from "vue";
import { useRoute, useRouter } from "vue-router";
import { apiRequest, errorMessage } from "@/shared/api/client";
import PButton from "@/shared/primer/PButton.vue";
import PCard from "@/shared/primer/PCard.vue";
import PFormField from "@/shared/primer/PFormField.vue";
import PToggle from "@/shared/primer/PToggle.vue";
import RunInspector from "../components/RunInspector.vue";
import { useCredentialsStore, useEndpointsStore } from "@/host/stores/env";

const endpoints = useEndpointsStore();
const credentials = useCredentialsStore();
const route = useRoute();
const router = useRouter();
const base = computed(() => (route.path.startsWith("/l2") ? "/l2" : ""));
const api = (path: string, opts: Record<string, any> = {}) =>
  apiRequest(endpoints.endpoints.l2, path, { token: credentials.credentials.l2, ...opts });

const form = reactive({
  task: "请调用 multiply 工具计算 12 * 7，然后只回答结果数字。",
  model: "qwen3-0.6b",
  tools_allow: "",
  tools_deny: "",
  max_turns: 4,
  async_mode: false,
});

const running = ref(false);
const error = ref("");
const detail = ref<any>(null);
const pollTimer = ref<number | null>(null);
const startedAt = ref<number | null>(null);
const elapsedMs = ref(0);
let tickTimer: number | undefined;

function splitRules(raw: string): string[] | null {
  const parts = raw
    .split(/[\n,]/)
    .map((s) => s.trim())
    .filter(Boolean);
  return parts.length ? parts : null;
}

function stopPolling() {
  if (pollTimer.value) window.clearTimeout(pollTimer.value);
  pollTimer.value = null;
  if (tickTimer) window.clearInterval(tickTimer);
  tickTimer = undefined;
}

async function fetchRun(runId: string) {
  const data = await api(`/v1/runs/${encodeURIComponent(runId)}`);
  detail.value = data;
  return data;
}

async function pollRun(runId: string) {
  try {
    const data = await fetchRun(runId);
    if (data.status === "running") {
      pollTimer.value = window.setTimeout(() => void pollRun(runId), 1500);
    } else {
      stopPolling();
    }
  } catch (err) {
    error.value = errorMessage(err);
    stopPolling();
  }
}

async function submit() {
  if (running.value) return;
  error.value = "";
  detail.value = null;
  stopPolling();
  running.value = true;
  startedAt.value = performance.now();
  elapsedMs.value = 0;
  tickTimer = window.setInterval(() => {
    if (startedAt.value) elapsedMs.value = Math.round(performance.now() - startedAt.value);
  }, 200);
  const body: Record<string, any> = {
    task: form.task,
    model: form.model || undefined,
    max_turns: Number(form.max_turns) || undefined,
    async_mode: form.async_mode,
  };
  const allow = splitRules(form.tools_allow);
  const deny = splitRules(form.tools_deny);
  if (allow) body.tools_allow = allow;
  if (deny) body.tools_deny = deny;
  try {
    const resp = await api("/v1/runs", { method: "POST", body, timeoutMs: 300000 });
    if (form.async_mode) {
      detail.value = { ...resp, tool_calls: [], turns_detail: [] };
      running.value = false;
      await pollRun(resp.run_id);
    } else {
      detail.value = resp;
      if (resp.run_id) {
        try {
          detail.value = await fetchRun(resp.run_id);
        } catch {
          /* 同步返回体已足够展示 */
        }
      }
      running.value = false;
    }
  } catch (err) {
    error.value = errorMessage(err);
    running.value = false;
  } finally {
    stopPolling();
    if (tickTimer) window.clearInterval(tickTimer);
    tickTimer = undefined;
  }
}

async function refreshRun(runId: string) {
  try {
    await fetchRun(runId);
  } catch (err) {
    error.value = errorMessage(err);
  }
}

async function cancelRun(runId: string) {
  try {
    detail.value = await api(`/v1/runs/${encodeURIComponent(runId)}/cancel`, { method: "POST" });
    stopPolling();
  } catch (err) {
    error.value = errorMessage(err);
  }
}

function openRuns() {
  router.push(`${base.value}/runs`.replace(/\/+$/, ""));
}

onBeforeUnmount(stopPolling);
</script>

<template>
  <div class="space-y-4">
    <PCard title="任务调试发起台" subtitle="POST /v1/runs · 支持自定义 Prompt、模型、工具白名单/黑名单与最大轮数">
      <div class="space-y-3">
        <PFormField label="任务 Prompt">
          <textarea v-model="form.task" class="gh-textarea" rows="3" />
        </PFormField>
        <div class="grid gap-3 md:grid-cols-3">
          <PFormField label="模型 model">
            <input v-model="form.model" class="gh-input gh-mono" placeholder="qwen3-0.6b" />
          </PFormField>
          <PFormField label="最大轮数 max_turns">
            <input v-model.number="form.max_turns" type="number" min="1" class="gh-input" />
          </PFormField>
          <div class="flex items-end pb-2">
            <PToggle v-model="form.async_mode" label="async_mode（后台执行，可 Cancel）" />
          </div>
        </div>
        <div class="grid gap-3 md:grid-cols-2">
          <PFormField label="tools_allow（逗号/换行分隔，留空用默认）" hint="规则：* / server.* / server.tool">
            <input v-model="form.tools_allow" class="gh-input gh-mono" placeholder="calc.*, fs.read" />
          </PFormField>
          <PFormField label="tools_deny（deny 优先）">
            <input v-model="form.tools_deny" class="gh-input gh-mono" placeholder="danger.*" />
          </PFormField>
        </div>
        <div class="flex flex-wrap items-center gap-2">
          <PButton variant="accent" :loading="running" @click="submit()">发起 Run</PButton>
          <PButton size="sm" @click="openRuns()">查看全部运行记录 →</PButton>
          <span v-if="running" class="gh-mono gh-muted">running… {{ elapsedMs }}ms</span>
        </div>
        <div v-if="error" class="gh-error-box">{{ error }}</div>
      </div>
    </PCard>

    <RunInspector
      v-if="detail"
      :detail="detail"
      :loading="running"
      @refresh="refreshRun"
      @cancel="cancelRun"
    />
  </div>
</template>
