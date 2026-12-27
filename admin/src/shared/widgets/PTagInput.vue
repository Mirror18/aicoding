<script setup lang="ts">
import { ref } from "vue";
import POcticon from "@/shared/primer/POcticon.vue";

const props = withDefaults(
  defineProps<{
    modelValue: string[];
    placeholder?: string;
    suggestions?: string[];
    readonly?: boolean;
    allowWildcard?: boolean;
  }>(),
  {
    placeholder: "输入模型名后按回车，或直接粘贴逗号分隔列表",
    suggestions: () => ["*", "gpt-4o", "gpt-4o-mini", "qwen3-0.6b", "claude-3-5-sonnet"],
    readonly: false,
    allowWildcard: true,
  },
);

const emit = defineEmits<{
  (e: "update:modelValue", value: string[]): void;
}>();

const inputVal = ref("");

function addTag(raw: string) {
  const clean = raw.trim();
  if (!clean) return;
  // 检查是否包含逗号或换行
  const pieces = clean.split(/[\n,]/).map((p) => p.trim()).filter(Boolean);
  const nextSet = new Set(props.modelValue);
  for (const p of pieces) {
    nextSet.add(p);
  }
  emit("update:modelValue", Array.from(nextSet));
  inputVal.value = "";
}

function handleKeydown(e: KeyboardEvent) {
  if (e.key === "Enter" || e.key === ",") {
    e.preventDefault();
    addTag(inputVal.value);
  } else if (e.key === "Backspace" && !inputVal.value && props.modelValue.length > 0) {
    removeTag(props.modelValue.length - 1);
  }
}

function handlePaste(e: ClipboardEvent) {
  e.preventDefault();
  const text = e.clipboardData?.getData("text") || "";
  addTag(text);
}

function removeTag(index: number) {
  const next = props.modelValue.filter((_, idx) => idx !== index);
  emit("update:modelValue", next);
}

function pickSuggestion(tag: string) {
  addTag(tag);
}

function clearAll() {
  emit("update:modelValue", []);
}
</script>

<template>
  <div class="space-y-2">
    <!-- Tag 容器与输入框 -->
    <div
      class="flex flex-wrap items-center gap-1.5 rounded-md border p-1.5 min-h-[42px] transition-colors"
      :style="{
        borderColor: 'var(--border)',
        background: 'var(--bg)',
      }"
    >
      <!-- 已选标签 -->
      <span
        v-for="(tag, idx) in modelValue"
        :key="tag"
        class="inline-flex items-center gap-1 rounded px-2 py-0.5 text-xs font-mono font-medium"
        :style="{
          background: tag === '*' ? 'var(--warning-bg)' : 'var(--panel2)',
          color: tag === '*' ? 'var(--warning)' : 'var(--text)',
          border: '1px solid var(--border)',
        }"
      >
        <span>{{ tag }}</span>
        <button
          v-if="!readonly"
          type="button"
          class="hover:opacity-100 opacity-60 transition-opacity ml-0.5 text-xs"
          @click="removeTag(idx)"
        >
          ✕
        </button>
      </span>

      <!-- 输入框 -->
      <input
        v-if="!readonly"
        v-model="inputVal"
        type="text"
        class="flex-1 min-w-[140px] border-0 bg-transparent px-1 py-0.5 text-xs gh-mono focus:outline-none"
        :placeholder="modelValue.length === 0 ? placeholder : '继续添加...'"
        @keydown="handleKeydown"
        @paste="handlePaste"
        @blur="addTag(inputVal)"
      />
    </div>

    <!-- 建议栏与快捷操作 -->
    <div v-if="!readonly" class="flex flex-wrap items-center justify-between gap-2 text-[11px]">
      <div class="flex flex-wrap items-center gap-1.5" :style="{ color: 'var(--muted)' }">
        <span>快捷预选:</span>
        <button
          v-for="s in suggestions"
          :key="s"
          type="button"
          class="rounded px-1.5 py-0.5 gh-mono text-[10px] transition-colors hover:bg-slate-700/40"
          :style="{
            border: '1px solid var(--border-soft)',
            color: modelValue.includes(s) ? 'var(--accent)' : 'var(--muted)',
          }"
          @click="pickSuggestion(s)"
        >
          + {{ s }}
        </button>
      </div>

      <button
        v-if="modelValue.length > 0"
        type="button"
        class="hover:underline"
        :style="{ color: 'var(--muted)' }"
        @click="clearAll"
      >
        清空全部 ({{ modelValue.length }})
      </button>
    </div>
  </div>
</template>
