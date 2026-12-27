<script setup lang="ts">
import { computed, onMounted, reactive, ref } from "vue";
import { apiRequest, errorMessage, streamSSE } from "@/shared/api/client";
import PBadge from "@/shared/primer/PBadge.vue";
import PButton from "@/shared/primer/PButton.vue";
import PCard from "@/shared/primer/PCard.vue";
import PFormField from "@/shared/primer/PFormField.vue";
import PToggle from "@/shared/primer/PToggle.vue";
import { useCredentialsStore, useEndpointsStore } from "@/shared/stores/env";
import { useUiStore } from "@/shared/stores/ui";

const endpoints = useEndpointsStore();
const credentials = useCredentialsStore();
const ui = useUiStore();

const models = ref<string[]>([]);
const model = ref("qwen3-0.6b");
const form = reactive({ ...ui.state.playgroundDraft });

const streaming = ref(false);
const error = ref("");
const reasoning = ref("");
const content = ref("");
const toolCalls = ref<any[]>([]);
const finishReason = ref("");
const usage = ref<{ prompt_tokens: number; completion_tokens: number; total_tokens: number } | null>(null);
const clientTtftMs = ref<number | null>(null);
const clientTotalMs = ref<number | null>(null);
const rawEvents = ref(0);
let controller: AbortController | null = null;
let reqStart = 0;
let firstTokenLogged = false;

const traceDraft = computed(() => ui.state.traceDraft);

function saveDraft() {
  ui.savePlaygroundDraft({ ...form });
}

async function loadModels() {
  try {
    const data = await apiRequest<{ data: any[] }>(endpoints.endpoints.l0, "/v1/models", {
      token: credentials.credentials.l0 || undefined,
    });
    models.value = (data.data || []).map((m) => m.id);
    if (models.value.length && !models.value.includes(model.value)) model.value = models.value[0];
  } catch (err) {
    error.value = `加载模型列表失败：${errorMessage(err)}`;
  }
}

function applyTraceContext() {
  const d = ui.state.traceDraft;
  if (!d) return;
  if (d.model) model.value = d.model;
  form.prompt = `请复现并分析这次调用的错误上下文：\n- layer=${d.layer} kind=${d.kind} name=${d.name}\n- trace_id=${d.traceId} span_id=${d.spanId}\n- error=${d.error || "(无 error 文本)"}\n\n请给出可能原因与下一步排查建议。`;
  form.system = `你正在复现 Trace 错误：${JSON.stringify({ attrs: d.attrs, ts: d.ts })}`;
  saveDraft();
}

function clearTraceContext() {
  ui.setTraceDraft(null);
}

async function send() {
  if (streaming.value) return;
  saveDraft();
  streaming.value = true;
  error.value = "";
  reasoning.value = "";
  content.value = "";
  toolCalls.value = [];
  finishReason.value = "";
  usage.value = null;
  clientTtftMs.value = null;
  clientTotalMs.value = null;
  rawEvents.value = 0;
  firstTokenLogged = false;
  reqStart = performance.now();
  controller = new AbortController();

  const messages: any[] = [];
  if (form.system.trim()) messages.push({ role: "system", content: form.system });
  messages.push({ role: "user", content: form.prompt });

  const payload = {
    model: model.value,
    messages,
    temperature: form.temperature,
    top_p: form.topP,
    max_tokens: form.maxTokens,
    stream: true,
    stream_options: { include_usage: true },
    chat_template_kwargs: { enable_thinking: form.enableThinking },
  };

  try {
    await streamSSE(
      endpoints.endpoints.l0,
      "/v1/chat/completions",
      payload,
      {
        onEvent: (ev: any) => {
          rawEvents.value += 1;
          if (ev.usage) {
            usage.value = {
              prompt_tokens: ev.usage.prompt_tokens ?? 0,
              completion_tokens: ev.usage.completion_tokens ?? 0,
              total_tokens: ev.usage.total_tokens ?? 0,
            };
          }
          const choice = ev.choices?.[0];
          if (!choice) return;
          if (choice.finish_reason) finishReason.value = choice.finish_reason;
          const delta = choice.delta || {};
          if (delta.reasoning_content) {
            if (!firstTokenLogged) {
              firstTokenLogged = true;
              clientTtftMs.value = Math.round(performance.now() - reqStart);
            }
            reasoning.value += delta.reasoning_content;
          }
          if (delta.content) {
            if (!firstTokenLogged) {
              firstTokenLogged = true;
              clientTtftMs.value = Math.round(performance.now() - reqStart);
            }
            content.value += delta.content;
          }
          if (Array.isArray(delta.tool_calls)) {
            for (const tc of delta.tool_calls) {
              const idx = tc.index ?? toolCalls.value.length;
              if (!toolCalls.value[idx]) toolCalls.value[idx] = { index: idx, id: "", name: "", arguments: "" };
              const slot = toolCalls.value[idx];
              if (tc.id) slot.id = tc.id;
              if (tc.function?.name) slot.name += tc.function.name;
              if (tc.function?.arguments) slot.arguments += tc.function.arguments;
            }
          }
        },
      },
      { token: credentials.credentials.l0 || undefined, signal: controller.signal },
    );
    clientTotalMs.value = Math.round(performance.now() - reqStart);
  } catch (err) {
    error.value = errorMessage(err);
  } finally {
    streaming.value = false;
    controller = null;
  }
}

function abort() {
  controller?.abort();
}

function prettyJson(raw: string) {
  try {
    return JSON.stringify(JSON.parse(raw), null, 2);
  } catch {
    return raw;
  }
}

onMounted(() => {
  void loadModels();
  if (ui.state.traceDraft) {
    applyTraceContext();
  }
});
</script>

<template>
  <div class="space-y-4">
    <div v-if="traceDraft" class="gh-warn-box flex flex-wrap items-center justify-between gap-2">
      <span>
        已从 Trace 载入错误上下文：<code class="gh-mono">{{ traceDraft.traceId }}</code> ·
        {{ traceDraft.layer }} · {{ traceDraft.name }} · {{ traceDraft.error || "(无 error)" }}
      </span>
      <div class="flex gap-2">
        <PButton size="sm" @click="applyTraceContext()">重新填入</PButton>
        <PButton size="sm" @click="clearTraceContext()">清除上下文</PButton>
      </div>
    </div>

    <div class="grid gap-4 lg:grid-cols-[340px_minmax(0,1fr)]">
      <PCard title="请求参数" subtitle="草稿自动保存到 UI State Store">
        <div class="space-y-3">
          <PFormField label="模型">
            <select v-model="model" class="gh-select">
              <option v-for="m in models" :key="m" :value="m">{{ m }}</option>
              <option v-if="!models.length" value="qwen3-0.6b">qwen3-0.6b</option>
            </select>
          </PFormField>
          <PFormField label="System Prompt（可选）">
            <textarea v-model="form.system" class="gh-textarea" rows="2" @change="saveDraft()" />
          </PFormField>
          <PFormField label="User Prompt">
            <textarea v-model="form.prompt" class="gh-textarea" rows="5" @change="saveDraft()" />
          </PFormField>
          <div class="grid grid-cols-2 gap-2">
            <PFormField label="temperature">
              <input v-model.number="form.temperature" type="number" step="0.05" min="0" class="gh-input" @change="saveDraft()" />
            </PFormField>
            <PFormField label="top_p">
              <input v-model.number="form.topP" type="number" step="0.05" min="0" max="1" class="gh-input" @change="saveDraft()" />
            </PFormField>
          </div>
          <PFormField label="max_tokens">
            <input v-model.number="form.maxTokens" type="number" min="1" class="gh-input" @change="saveDraft()" />
          </PFormField>
          <div class="flex items-center justify-between">
            <PToggle v-model="form.enableThinking" label="启用深度思考 (&lt;think&gt;)" />
          </div>
          <div class="flex gap-2">
            <PButton variant="accent" :loading="streaming" class="flex-1" @click="send()">发送（SSE 流式）</PButton>
            <PButton v-if="streaming" variant="danger" @click="abort()">中止</PButton>
          </div>
        </div>
      </PCard>

      <div class="space-y-3">
        <div v-if="error" class="gh-error-box">{{ error }}</div>
        <div class="flex flex-wrap gap-2">
          <PBadge :tone="streaming ? 'info' : finishReason === 'stop' ? 'success' : 'neutral'">
            {{ streaming ? "streaming…" : finishReason || "idle" }}
          </PBadge>
          <PBadge v-if="clientTtftMs != null">首字延迟 {{ clientTtftMs }} ms</PBadge>
          <PBadge v-if="clientTotalMs != null">总耗时 {{ clientTotalMs }} ms</PBadge>
          <PBadge v-if="usage">tokens {{ usage.prompt_tokens }} → {{ usage.completion_tokens }}（总 {{ usage.total_tokens }}）</PBadge>
          <PBadge>SSE events {{ rawEvents }}</PBadge>
        </div>

        <PCard v-if="reasoning || form.enableThinking" title="深度思考过程 (<think>)">
          <details :open="streaming && !content" class="text-xs">
            <summary class="cursor-pointer gh-muted">展开 / 折叠 reasoning_content（{{ reasoning.length }} 字符）</summary>
            <pre class="gh-code mt-2 max-h-72">{{ reasoning || "（模型尚未输出思考内容）" }}</pre>
          </details>
        </PCard>

        <PCard title="助手回复（流式）">
          <pre v-if="content" class="gh-code min-h-[120px]">{{ content }}<span v-if="streaming">▍</span></pre>
          <div v-else class="gh-empty">{{ streaming ? "等待首 token…" : "点击「发送」向 L0 发起流式对话" }}</div>
        </PCard>

        <PCard title="工具调用解析器 (tool_calls)">
          <div v-if="!toolCalls.filter(Boolean).length" class="text-xs gh-muted">本次响应未捕获到原生 tool_calls。</div>
          <div v-for="(tc, idx) in toolCalls.filter(Boolean)" :key="idx" class="mb-2 rounded-md border p-2" style="border-color: var(--border)">
            <div class="flex items-center gap-2 text-xs">
              <PBadge tone="purple">tool_call #{{ tc.index }}</PBadge>
              <span class="gh-mono font-semibold">{{ tc.name || "(name 分片接收中)" }}</span>
              <span class="gh-mono gh-muted">{{ tc.id }}</span>
            </div>
            <pre class="gh-code mt-2 max-h-52">{{ prettyJson(tc.arguments || "{}") }}</pre>
          </div>
        </PCard>
      </div>
    </div>
  </div>
</template>
