/** Workspace 用例层：直连模型游乐场双端点流式对话状态编排。 */
import { computed, onMounted, reactive, ref } from "vue";
import { useWorkspaceApi } from "../api/workspace.api";
import {
  applyContentDelta,
  buildChatMessages,
  type ChatMessageEntity,
} from "../domain/playground.entity";

export function usePlayground() {
  const api = useWorkspaceApi();
  const targetEndpoint = ref<"l0" | "l1">("l1");
  const models = ref<string[]>([]);
  const selectedModel = ref("");
  const loadingModels = ref(false);

  const params = reactive({
    temperature: 0.7,
    top_p: 0.9,
    top_k: 0,
    max_tokens: 2048,
    enable_thinking: true,
    system_prompt: "You are a helpful and precise coding and reasoning AI assistant.",
  });

  const history = ref<ChatMessageEntity[]>([
    {
      id: "init",
      role: "assistant",
      content: "你好！我是当前系统的推理引擎直连游乐场。你可以随时向我提问、调试参数或验证思考链能力。",
    },
  ]);
  const inputPrompt = ref("");
  const generating = ref(false);
  const streamError = ref("");
  let abortController: AbortController | null = null;

  const endpointLabel = computed(() =>
    targetEndpoint.value === "l1" ? "L1 网关 (:8100)" : "L0 引擎 (:8000)",
  );

  const loadModels = async () => {
    loadingModels.value = true;
    try {
      const data = await api.listModels(targetEndpoint.value);
      models.value = (data.data || []).map((m: any) => m.id);
      if (!selectedModel.value && models.value.length > 0) selectedModel.value = models.value[0];
    } catch {
      // 网关 401 / 下游离线时回退默认模型并给出可见提示，避免高频轮询刷屏
      models.value = ["qwen3-0.6b"];
      if (!selectedModel.value) selectedModel.value = "qwen3-0.6b";
      streamError.value = "模型列表加载失败，已回退默认模型；请检查登录态或目标端点连通性。";
    } finally {
      loadingModels.value = false;
    }
  };

  function handleEndpointChange() {
    void loadModels();
  }

  function clearHistory() {
    history.value = [];
  }

  async function sendMessage() {
    const text = inputPrompt.value.trim();
    if (!text || generating.value) return;

    history.value.push({ id: `user-${Date.now()}`, role: "user", content: text });
    inputPrompt.value = "";

    const assistantMsg: ChatMessageEntity = reactive({
      id: `asst-${Date.now()}`,
      role: "assistant",
      content: "",
      thinking: "",
      showThinking: true,
      ttftMs: 0,
      totalMs: 0,
      tokens: 0,
    });
    history.value.push(assistantMsg);

    generating.value = true;
    streamError.value = "";
    abortController = new AbortController();
    const startT = performance.now();
    let firstTokenT: number | null = null;
    let rawStream = "";

    const reqBody: Record<string, any> = {
      model: selectedModel.value || "qwen3-0.6b",
      messages: buildChatMessages(history.value, assistantMsg.id, params.system_prompt),
      temperature: Number(params.temperature),
      top_p: Number(params.top_p),
      max_tokens: Number(params.max_tokens),
      stream: true,
      enable_thinking: params.enable_thinking,
    };
    if (params.top_k > 0) reqBody.top_k = Number(params.top_k);

    try {
      await api.streamChat(
        targetEndpoint.value,
        reqBody,
        {
          onEvent: (chunk) => {
            if (!firstTokenT) {
              firstTokenT = performance.now();
              assistantMsg.ttftMs = Math.round(firstTokenT - startT);
            }
            const delta = chunk?.choices?.[0]?.delta;
            if (!delta) return;
            const reason = delta.reasoning_content || delta.thinking || "";
            if (reason) assistantMsg.thinking = (assistantMsg.thinking || "") + reason;
            const content = delta.content || "";
            if (content) {
              rawStream += content;
              applyContentDelta(assistantMsg, rawStream, content);
            }
            assistantMsg.tokens = (assistantMsg.tokens || 0) + 1;
          },
          onDone: () => {
            assistantMsg.totalMs = Math.round(performance.now() - startT);
            generating.value = false;
          },
        },
        abortController.signal,
      );
    } catch (err) {
      streamError.value = api.errorMessage(err);
    } finally {
      assistantMsg.totalMs = Math.round(performance.now() - startT);
      generating.value = false;
      abortController = null;
    }
  }

  function stopGeneration() {
    abortController?.abort();
    abortController = null;
    generating.value = false;
  }

  onMounted(() => void loadModels());

  return {
    api, targetEndpoint, endpointLabel, models, selectedModel, loadingModels, params,
    history, inputPrompt, generating, streamError,
    loadModels, handleEndpointChange, clearHistory, sendMessage, stopGeneration,
  };
}
