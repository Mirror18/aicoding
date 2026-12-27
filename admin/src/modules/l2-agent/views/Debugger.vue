<script setup lang="ts">
import { computed, onBeforeUnmount, reactive, ref } from "vue";
import { useRoute, useRouter } from "vue-router";
import { apiRequest, errorMessage } from "@/shared/api/client";
import PButton from "@/shared/primer/PButton.vue";
import PCard from "@/shared/primer/PCard.vue";
import PFormField from "@/shared/primer/PFormField.vue";
import PToggle from "@/shared/primer/PToggle.vue";
import POcticon from "@/shared/primer/POcticon.vue";
import { PTagInput } from "@/shared/widgets";
import RunInspector from "../components/RunInspector.vue";
import { useCredentialsStore, useEndpointsStore } from "@/shared/stores/env";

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
  tools_allow: ["*"] as string[],
  tools_deny: [] as string[],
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

  if (form.tools_allow.length > 0) body.tools_allow = form.tools_allow;
  if (form.tools_deny.length > 0) body.tools_deny = form.tools_deny;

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
    <!-- 顶栏导航 -->
    <div class="flex flex-wrap items-start justify-between gap-2">
      <div>
        <h3 class="gh-title">Agent 独立调试工作台 (Workbench)</h3>
        <p class="gh-subtitle mt-0.5">
          左侧独立配置控制面板，右侧实时流式检视 Agent Loop 思考与工具调用链
        </p>
      </div>
      <PButton size="sm" @click="openRuns()">查看全部运行历史 →</PButton>
    </div>

    <!-- 双栏工作台核心布局 -->
    <div class="grid gap-4 lg:grid-cols-[380px_minmax(0,1fr)] items-start">
      <!-- 左栏：控制与参数面板 (固定宽度) -->
      <PCard title="调试任务配置" subtitle="POST /v1/runs">
        <div class="space-y-3">
          <PFormField label="任务目标 (Task Prompt)">
            <textarea
              v-model="form.task"
              class="gh-textarea"
              rows="4"
              placeholder="输入需要 Agent 自主决策完成的目标指令..."
            />
          </PFormField>

          <div class="grid gap-2 grid-cols-2">
            <PFormField label="目标模型 (model)">
              <input v-model="form.model" class="gh-input gh-mono" placeholder="qwen3-0.6b" />
            </PFormField>
            <PFormField label="最大思考轮数">
              <input v-model.number="form.max_turns" type="number" min="1" max="30" class="gh-input" />
            </PFormField>
          </div>

          <!-- 工具白名单 (标签胶囊输入) -->
          <PFormField label="工具白名单 (tools_allow)" hint="留空或 * 代表开放所有工具">
            <PTagInput
              v-model="form.tools_allow"
              :suggestions="['*', 'calc.*', 'fs.read', 'fetch_url']"
              placeholder="输入如 server.* 后按回车"
            />
          </PFormField>

          <!-- 工具黑名单 -->
          <PFormField label="工具黑名单 (tools_deny)" hint="黑名单优先级高于白名单">
            <PTagInput
              v-model="form.tools_deny"
              :suggestions="['danger.*', 'shell.exec']"
              placeholder="输入如 danger.* 后按回车"
            />
          </PFormField>

          <div class="pt-1">
            <PToggle v-model="form.async_mode" label="启用后台异步执行 (async_mode)" />
          </div>

          <div class="pt-2 border-t flex items-center justify-between" :style="{ borderColor: 'var(--border)' }">
            <PButton variant="accent" :loading="running" class="flex-1" @click="submit()">
              发起 Agent 运行 (Run)
            </PButton>
            <span v-if="running" class="gh-mono text-xs text-blue-400 pl-2">
              执行中 {{ elapsedMs }}ms
            </span>
          </div>

          <div v-if="error" class="gh-error-box">{{ error }}</div>
        </div>
      </PCard>

      <!-- 右栏：执行时间轴与诊断台 -->
      <div>
        <RunInspector
          v-if="detail"
          :detail="detail"
          :loading="running"
          @refresh="refreshRun"
          @cancel="cancelRun"
        />

        <!-- 空态占位 -->
        <PCard v-else title="执行监视中心" subtitle="等待发起 Run">
          <div class="flex flex-col items-center justify-center py-16 text-center">
            <div class="flex h-12 w-12 items-center justify-center rounded-full bg-slate-800 text-slate-400 mb-3">
              <POcticon name="play" :size="24" />
            </div>
            <div class="text-sm font-semibold">尚未启动调试实例</div>
            <p class="mt-1 max-w-sm text-xs" :style="{ color: 'var(--muted)' }">
              在左侧面板配置任务 Prompt 与工具权限，点击「发起 Agent 运行」后，右侧将实时渲染多轮 CoT 时间轴与工具调用树。
            </p>
          </div>
        </PCard>
      </div>
    </div>
  </div>
</template>
