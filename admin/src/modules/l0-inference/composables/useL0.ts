/** L0 用例层：引擎指标轮询与流式推理测速。 */
import { computed, onBeforeUnmount, onMounted, reactive, ref } from "vue";
import { l0Api } from "../api/l0.api";
import { pushSample, toL0Metrics } from "../domain/metrics.entity";
import { useUiStore } from "@/shared/stores/ui";

export function useL0Overview() {
  const ui = useUiStore();
  const models = ref<any[]>([]);
  const metrics = ref<any>(null);
  const error = ref("");
  const loading = ref(false);
  const autoRefresh = ref(true);
  const kvHistory = ref<number[]>([]);
  const ttftHistory = ref<number[]>([]);
  const tpsHistory = ref<number[]>([]);
  const queueHistory = ref<number[]>([]);
  let timer: number | undefined;

  const kvPercent = computed(() => toL0Metrics(metrics.value).kv_utilization_pct);

  async function refresh() {
    loading.value = true;
    error.value = "";
    try {
      const [m, met] = await Promise.all([l0Api.listModels(), l0Api.getMetrics()]);
      models.value = m.data || [];
      metrics.value = met;
      const e = toL0Metrics(met);
      pushSample(kvHistory.value, e.kv_utilization_pct);
      pushSample(ttftHistory.value, e.avg_ttft_ms);
      pushSample(tpsHistory.value, e.tokens_per_s);
      pushSample(queueHistory.value,
        e.scheduler_running !== null && e.scheduler_waiting !== null
          ? e.scheduler_running + e.scheduler_waiting
          : null,
      );
    } catch (err) {
      error.value = l0Api.errorMessage(err);
    } finally {
      loading.value = false;
    }
  }

  onMounted(() => {
    void refresh();
    timer = window.setInterval(() => {
      if (autoRefresh.value && !document.hidden) void refresh();
    }, 2000);
  });
  onBeforeUnmount(() => window.clearInterval(timer));

  return { ui, models, metrics, error, loading, autoRefresh, kvHistory, ttftHistory, tpsHistory, queueHistory, kvPercent, refresh };
}

export function useL0Playground() {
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
  const traceDraft = computed(() => ui.state.traceDraft);
  let controller: AbortController | null = null;
  let reqStart = 0;
  let firstTokenLogged = false;

  function saveDraft() {
    ui.savePlaygroundDraft({ ...form });
  }

  async function loadModels() {
    try {
      const data = await l0Api.listModels();
      models.value = (data.data || []).map((m: any) => m.id);
      if (models.value.length && !models.value.includes(model.value)) model.value = models.value[0];
    } catch (err) {
      error.value = `加载模型列表失败：${l0Api.errorMessage(err)}`;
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
      await l0Api.streamChat("/v1/chat/completions", payload, {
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
      }, { signal: controller.signal });
      clientTotalMs.value = Math.round(performance.now() - reqStart);
    } catch (err) {
      error.value = l0Api.errorMessage(err);
    } finally {
      streaming.value = false;
      controller = null;
    }
  }

  function abort() {
    controller?.abort();
  }

  onMounted(() => {
    void loadModels();
    if (ui.state.traceDraft) applyTraceContext();
  });

  return {
    ui, models, model, form, streaming, error, reasoning, content, toolCalls,
    finishReason, usage, clientTtftMs, clientTotalMs, rawEvents, traceDraft,
    saveDraft, loadModels, applyTraceContext, clearTraceContext, send, abort,
  };
}
