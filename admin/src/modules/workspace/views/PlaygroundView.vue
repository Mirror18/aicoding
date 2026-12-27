<script setup lang="ts">
import { computed, onMounted, reactive, ref } from "vue";
import { apiRequest, errorMessage, streamSSE } from "@/shared/api/client";
import { useCredentialsStore, useEndpointsStore } from "@/shared/stores/env";
import PBadge from "@/shared/primer/PBadge.vue";

const endpoints = useEndpointsStore();
const credentials = useCredentialsStore();

const targetEndpoint = ref<"l0" | "l1">("l1");
const baseUrl = computed(() =>
  targetEndpoint.value === "l0" ? endpoints.endpoints.l0 : endpoints.endpoints.l1,
);
const currentToken = computed(() =>
  targetEndpoint.value === "l0" ? credentials.credentials.l0 : credentials.credentials.l1,
);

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

interface ChatItem {
  id: string;
  role: "user" | "assistant";
  content: string;
  thinking?: string;
  showThinking?: boolean;
  ttftMs?: number;
  totalMs?: number;
  tokens?: number;
}

const history = ref<ChatItem[]>([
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

async function loadModels() {
  loadingModels.value = true;
  try {
    const data = await apiRequest<{ data: { id: string }[] }>(baseUrl.value, "/v1/models", {
      token: currentToken.value,
    });
    models.value = (data.data || []).map((m) => m.id);
    if (!selectedModel.value && models.value.length > 0) {
      selectedModel.value = models.value[0];
    }
  } catch (err) {
    models.value = ["qwen3-0.6b"];
    if (!selectedModel.value) selectedModel.value = "qwen3-0.6b";
  } finally {
    loadingModels.value = false;
  }
}

function handleEndpointChange() {
  void loadModels();
}

function clearHistory() {
  history.value = [];
}

async function sendMessage() {
  const text = inputPrompt.value.trim();
  if (!text || generating.value) return;

  const userMsg: ChatItem = {
    id: `user-${Date.now()}`,
    role: "user",
    content: text,
  };
  history.value.push(userMsg);
  inputPrompt.value = "";

  const assistantMsg: ChatItem = reactive({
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

  const messagesPayload: Array<{ role: string; content: string }> = [];
  if (params.system_prompt.trim()) {
    messagesPayload.push({ role: "system", content: params.system_prompt.trim() });
  }
  for (const item of history.value) {
    if (item.id === assistantMsg.id) continue;
    messagesPayload.push({ role: item.role, content: item.content });
  }

  const reqBody: Record<string, any> = {
    model: selectedModel.value || "qwen3-0.6b",
    messages: messagesPayload,
    temperature: Number(params.temperature),
    top_p: Number(params.top_p),
    max_tokens: Number(params.max_tokens),
    stream: true,
    enable_thinking: params.enable_thinking,
  };
  if (params.top_k > 0) reqBody.top_k = Number(params.top_k);

  let rawStream = "";

  try {
    await streamSSE(
      baseUrl.value,
      "/v1/chat/completions",
      reqBody,
      {
        onEvent: (chunk) => {
          if (!firstTokenT) {
            firstTokenT = performance.now();
            assistantMsg.ttftMs = Math.round(firstTokenT - startT);
          }
          const delta = chunk?.choices?.[0]?.delta;
          if (!delta) return;

          // 思考链内容 (reasoning_content 或 delta.thinking)
          const reason = delta.reasoning_content || delta.thinking || "";
          if (reason) {
            assistantMsg.thinking = (assistantMsg.thinking || "") + reason;
          }

          // 正文内容
          const content = delta.content || "";
          if (content) {
            rawStream += content;
            // 兼容可能内嵌在 content 中的 <think> 标签
            if (rawStream.includes("<think>")) {
              const parts = rawStream.split("</think>");
              if (parts.length > 1) {
                assistantMsg.thinking = parts[0].replace("<think>", "").trim();
                assistantMsg.content = parts.slice(1).join("").trimStart();
              } else {
                assistantMsg.thinking = rawStream.replace("<think>", "").trim();
              }
            } else {
              assistantMsg.content = rawStream;
            }
          }

          assistantMsg.tokens = (assistantMsg.tokens || 0) + 1;
        },
        onDone: () => {
          assistantMsg.totalMs = Math.round(performance.now() - startT);
          generating.value = false;
        },
      },
      {
        token: currentToken.value,
        signal: abortController.signal,
      },
    );
  } catch (err) {
    streamError.value = errorMessage(err);
  } finally {
    assistantMsg.totalMs = Math.round(performance.now() - startT);
    generating.value = false;
    abortController = null;
  }
}

function stopGeneration() {
  if (abortController) {
    abortController.abort();
    abortController = null;
  }
  generating.value = false;
}

onMounted(() => {
  void loadModels();
});
</script>

<template>
  <div class="space-y-4">
    <div class="grid gap-4 lg:grid-cols-4">
      <!-- 左侧：参数调优面板 (占1列) -->
      <aside class="gh-card space-y-4 lg:col-span-1">
        <div class="border-b pb-2.5" :style="{ borderColor: 'var(--border)' }">
          <h4 class="text-sm font-semibold" :style="{ color: 'var(--text)' }">游乐场推理配置</h4>
          <p class="text-[11px] mt-0.5" :style="{ color: 'var(--muted)' }">
            直连 L0 引擎或 L1 网关进行模型参数调试
          </p>
        </div>

        <div class="space-y-3 text-xs">
          <!-- 目标端点切换 -->
          <div>
            <label class="block mb-1 font-semibold" :style="{ color: 'var(--muted)' }">接入目标端点</label>
            <div class="flex rounded-md p-0.5" :style="{ background: 'var(--panel2)' }">
              <button
                type="button"
                class="flex-1 rounded py-1 font-medium text-xs transition cursor-pointer"
                :class="targetEndpoint === 'l1' ? 'bg-blue-600 text-white font-bold' : ''"
                @click="targetEndpoint = 'l1'; handleEndpointChange()"
              >
                L1 网关 (:8100)
              </button>
              <button
                type="button"
                class="flex-1 rounded py-1 font-medium text-xs transition cursor-pointer"
                :class="targetEndpoint === 'l0' ? 'bg-blue-600 text-white font-bold' : ''"
                @click="targetEndpoint = 'l0'; handleEndpointChange()"
              >
                L0 引擎 (:8000)
              </button>
            </div>
          </div>

          <!-- 模型下拉 -->
          <div>
            <div class="mb-1 flex items-center justify-between font-semibold" :style="{ color: 'var(--muted)' }">
              <span>选择目标模型</span>
              <button type="button" class="text-blue-400 hover:underline" :disabled="loadingModels" @click="loadModels">
                {{ loadingModels ? "加载中..." : "刷新" }}
              </button>
            </div>
            <select v-model="selectedModel" class="gh-select w-full font-mono text-xs">
              <option v-for="m in models" :key="m" :value="m">{{ m }}</option>
            </select>
          </div>

          <!-- System Prompt -->
          <div>
            <label class="block mb-1 font-semibold" :style="{ color: 'var(--muted)' }">系统提示词 (System Prompt)</label>
            <textarea
              v-model="params.system_prompt"
              rows="3"
              class="gh-input w-full font-mono text-[11px]"
              placeholder="设定模型人设或回答规则..."
            />
          </div>

          <!-- 思考链开关 -->
          <div class="flex items-center justify-between border-t pt-2" :style="{ borderColor: 'var(--border)' }">
            <span class="font-semibold" :style="{ color: 'var(--text)' }">启用思考链 (Thinking)</span>
            <input v-model="params.enable_thinking" type="checkbox" />
          </div>

          <!-- Temperature -->
          <div>
            <div class="flex items-center justify-between mb-1" :style="{ color: 'var(--muted)' }">
              <span>采样温度 (Temperature)</span>
              <span class="font-mono font-bold" :style="{ color: 'var(--text)' }">{{ params.temperature }}</span>
            </div>
            <input
              v-model.number="params.temperature"
              type="range"
              min="0"
              max="2"
              step="0.05"
              class="w-full"
            />
          </div>

          <!-- Top-P -->
          <div>
            <div class="flex items-center justify-between mb-1" :style="{ color: 'var(--muted)' }">
              <span>核采样 (Top-P)</span>
              <span class="font-mono font-bold" :style="{ color: 'var(--text)' }">{{ params.top_p }}</span>
            </div>
            <input
              v-model.number="params.top_p"
              type="range"
              min="0"
              max="1"
              step="0.05"
              class="w-full"
            />
          </div>

          <!-- Max Tokens -->
          <div>
            <div class="flex items-center justify-between mb-1" :style="{ color: 'var(--muted)' }">
              <span>最大补全 Tokens</span>
              <span class="font-mono font-bold" :style="{ color: 'var(--text)' }">{{ params.max_tokens }}</span>
            </div>
            <input
              v-model.number="params.max_tokens"
              type="number"
              min="64"
              max="8192"
              step="128"
              class="gh-input w-full font-mono"
            />
          </div>

          <div class="border-t pt-3" :style="{ borderColor: 'var(--border)' }">
            <button
              type="button"
              class="gh-btn gh-btn-ghost w-full justify-center"
              @click="clearHistory"
            >
              清空会话历史
            </button>
          </div>
        </div>
      </aside>

      <!-- 右侧：多轮流式对话气泡区 (占3列) -->
      <section class="gh-card flex flex-col justify-between lg:col-span-3 min-h-[620px]">
        <!-- 头部 -->
        <div class="flex items-center justify-between border-b pb-2.5" :style="{ borderColor: 'var(--border)' }">
          <div class="flex items-center gap-2 text-xs">
            <span class="font-semibold" :style="{ color: 'var(--text)' }">交互对话窗口</span>
            <span class="rounded px-2 py-0.5 font-mono text-[11px]" :style="{ background: 'var(--panel2)', color: 'var(--muted)' }">
              {{ baseUrl }} · {{ selectedModel }}
            </span>
          </div>
          <PBadge tone="info">流式打字模式</PBadge>
        </div>

        <!-- 消息气泡滚动区 -->
        <div class="flex-1 overflow-y-auto space-y-3.5 py-4 pr-1">
          <div
            v-for="item in history"
            :key="item.id"
            class="rounded-lg p-3 text-xs leading-relaxed transition"
            :style="{
              background: item.role === 'user' ? 'var(--panel2)' : 'var(--bg)',
              border: '1px solid var(--border)',
            }"
          >
            <!-- 气泡头部 -->
            <div class="mb-1.5 flex items-center justify-between font-semibold text-[11px]" :style="{ color: 'var(--muted)' }">
              <span>{{ item.role === 'user' ? '👤 提问者' : '🤖 AI 助理' }}</span>
              <div v-if="item.role === 'assistant' && (item.ttftMs || item.tokens)" class="flex items-center gap-2 font-mono text-[10px]">
                <span v-if="item.ttftMs">TTFT: {{ item.ttftMs }}ms</span>
                <span v-if="item.totalMs">耗时: {{ item.totalMs }}ms</span>
                <span v-if="item.tokens" class="text-blue-400 font-bold">生成: {{ item.tokens }} tok</span>
              </div>
            </div>

            <!-- 独立思考链折叠框 -->
            <div
              v-if="item.thinking"
              class="mb-2.5 rounded-md border p-2.5 text-[11px]"
              :style="{ background: 'var(--panel)', borderColor: 'var(--border)' }"
            >
              <button
                type="button"
                class="flex w-full items-center justify-between font-semibold text-amber-400/90 hover:text-amber-300"
                @click="item.showThinking = !item.showThinking"
              >
                <span>💭 思考过程 (Thinking Process)</span>
                <span class="text-[10px]">{{ item.showThinking ? '收起 ▲' : '展开 ▼' }}</span>
              </button>
              <div
                v-show="item.showThinking"
                class="mt-2 whitespace-pre-wrap font-mono text-[11px] leading-normal"
                :style="{ color: 'var(--muted)' }"
              >
                {{ item.thinking }}
              </div>
            </div>

            <!-- 回答正文 -->
            <div class="whitespace-pre-wrap font-sans text-xs leading-relaxed" :style="{ color: 'var(--text)' }">
              {{ item.content }}
              <span v-if="generating && item.id === history[history.length - 1]?.id" class="inline-block h-3 w-1 animate-pulse bg-blue-500 ml-0.5" />
            </div>
          </div>

          <div v-if="streamError" class="rounded-md border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-300">
            生成中断或请求失败: {{ streamError }}
          </div>
        </div>

        <!-- 底部输入框 -->
        <div class="border-t pt-3" :style="{ borderColor: 'var(--border)' }">
          <div class="flex gap-2">
            <textarea
              v-model="inputPrompt"
              rows="2"
              class="gh-input flex-1 font-mono text-xs"
              placeholder="输入你的提示词，按 Ctrl+Enter 换行，Enter 直接发送..."
              :disabled="generating"
              @keydown.enter.exact.prevent="sendMessage"
            />
            <div class="flex flex-col gap-1.5">
              <button
                v-if="!generating"
                type="button"
                class="gh-btn gh-btn-primary h-full px-5"
                @click="sendMessage"
              >
                发送
              </button>
              <button
                v-else
                type="button"
                class="gh-btn gh-btn-danger h-full px-4"
                @click="stopGeneration"
              >
                停止
              </button>
            </div>
          </div>
        </div>
      </section>
    </div>
  </div>
</template>
