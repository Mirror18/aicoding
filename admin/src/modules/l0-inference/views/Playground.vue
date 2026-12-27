<script setup lang="ts">
import { useL0Playground } from "../composables/useL0";
import PBadge from "@/shared/primer/PBadge.vue";
import PButton from "@/shared/primer/PButton.vue";
import PCard from "@/shared/primer/PCard.vue";
import PFormField from "@/shared/primer/PFormField.vue";
import PToggle from "@/shared/primer/PToggle.vue";

const {
  models, model, form, streaming, error, reasoning, content, toolCalls,
  finishReason, usage, clientTtftMs, clientTotalMs, rawEvents, traceDraft,
  saveDraft, applyTraceContext, clearTraceContext, send, abort,
} = useL0Playground();

function prettyJson(raw: string) {
  try {
    return JSON.stringify(JSON.parse(raw), null, 2);
  } catch {
    return raw;
  }
}
</script>

<template>
  <div class="space-y-4">
    <div v-if="traceDraft" class="gh-warn-box flex flex-wrap items-center justify-between gap-2">
      <span>已从 Trace 载入错误上下文：<code class="gh-mono">{{ traceDraft.traceId }}</code> · {{ traceDraft.layer }} · {{ traceDraft.name }} · {{ traceDraft.error || "(无 error)" }}</span>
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
          <PFormField label="System Prompt（可选）"><textarea v-model="form.system" class="gh-textarea" rows="2" @change="saveDraft()" /></PFormField>
          <PFormField label="User Prompt"><textarea v-model="form.prompt" class="gh-textarea" rows="5" @change="saveDraft()" /></PFormField>
          <div class="grid grid-cols-2 gap-2">
            <PFormField label="temperature"><input v-model.number="form.temperature" type="number" step="0.05" min="0" class="gh-input" @change="saveDraft()" /></PFormField>
            <PFormField label="top_p"><input v-model.number="form.topP" type="number" step="0.05" min="0" max="1" class="gh-input" @change="saveDraft()" /></PFormField>
          </div>
          <PFormField label="max_tokens"><input v-model.number="form.maxTokens" type="number" min="1" class="gh-input" @change="saveDraft()" /></PFormField>
          <div class="flex items-center justify-between"><PToggle v-model="form.enableThinking" label="启用深度思考 (&lt;think&gt;)" /></div>
          <div class="flex gap-2">
            <PButton variant="accent" :loading="streaming" class="flex-1" @click="send()">发送（SSE 流式）</PButton>
            <PButton v-if="streaming" variant="danger" @click="abort()">中止</PButton>
          </div>
        </div>
      </PCard>

      <div class="space-y-3">
        <div v-if="error" class="gh-error-box">{{ error }}</div>
        <div class="flex flex-wrap gap-2">
          <PBadge :tone="streaming ? 'info' : finishReason === 'stop' ? 'success' : 'neutral'">{{ streaming ? "streaming…" : finishReason || "idle" }}</PBadge>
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
