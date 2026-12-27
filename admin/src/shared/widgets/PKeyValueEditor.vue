<script setup lang="ts">
import { computed } from "vue";
import PButton from "@/shared/primer/PButton.vue";
import POcticon from "@/shared/primer/POcticon.vue";

export interface KeyValueEntry {
  id: string;
  key: string;
  value: string;
  error?: string;
}

const props = withDefaults(
  defineProps<{
    modelValue: KeyValueEntry[];
    keyPlaceholder?: string;
    valuePlaceholder?: string;
    keyLabel?: string;
    valueLabel?: string;
    addText?: string;
    emptyText?: string;
    readonly?: boolean;
    checkDuplicate?: boolean;
  }>(),
  {
    keyPlaceholder: "对外暴露名称 (如 gpt-4o)",
    valuePlaceholder: "上游真实模型 (如 qwen-max)",
    keyLabel: "键名 (Key / 对外别名)",
    valueLabel: "键值 (Value / 上游实体)",
    addText: "添加映射项",
    emptyText: "暂无自定义映射项，将使用默认同名转发",
    readonly: false,
    checkDuplicate: true,
  },
);

const emit = defineEmits<{
  (e: "update:modelValue", value: KeyValueEntry[]): void;
}>();

const duplicateKeys = computed(() => {
  if (!props.checkDuplicate) return new Set<string>();
  const counts = new Map<string, number>();
  for (const item of props.modelValue) {
    const k = item.key.trim();
    if (k) counts.set(k, (counts.get(k) || 0) + 1);
  }
  const duplicates = new Set<string>();
  for (const [k, count] of counts.entries()) {
    if (count > 1) duplicates.add(k);
  }
  return duplicates;
});

function updateKey(index: number, newKey: string) {
  const next = props.modelValue.map((item, idx) => {
    if (idx !== index) return item;
    return { ...item, key: newKey };
  });
  emit("update:modelValue", next);
}

function updateValue(index: number, newValue: string) {
  const next = props.modelValue.map((item, idx) => {
    if (idx !== index) return item;
    return { ...item, value: newValue };
  });
  emit("update:modelValue", next);
}

function addRow() {
  const next = [
    ...props.modelValue,
    {
      id: `kv_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      key: "",
      value: "",
    },
  ];
  emit("update:modelValue", next);
}

function removeRow(index: number) {
  const next = props.modelValue.filter((_, idx) => idx !== index);
  emit("update:modelValue", next);
}

function clearAll() {
  emit("update:modelValue", []);
}
</script>

<template>
  <div class="space-y-2">
    <!-- 表头 -->
    <div
      v-if="modelValue.length > 0"
      class="grid grid-cols-[1fr_24px_1fr_40px] items-center gap-2 px-1 text-[11px] font-medium"
      :style="{ color: 'var(--muted)' }"
    >
      <div>{{ keyLabel }}</div>
      <div class="text-center">→</div>
      <div>{{ valueLabel }}</div>
      <div class="text-center">操作</div>
    </div>

    <!-- 列表项 -->
    <div v-if="modelValue.length === 0" class="rounded border border-dashed py-4 text-center text-xs" :style="{ borderColor: 'var(--border)', color: 'var(--muted)' }">
      {{ emptyText }}
    </div>

    <div v-else class="space-y-1.5 max-h-[280px] overflow-y-auto pr-1">
      <div
        v-for="(item, idx) in modelValue"
        :key="item.id"
        class="grid grid-cols-[1fr_24px_1fr_40px] items-center gap-2"
      >
        <!-- Key -->
        <div>
          <input
            :value="item.key"
            type="text"
            class="gh-input gh-mono text-xs w-full"
            :class="{ 'border-red-500! ring-1! ring-red-500!': duplicateKeys.has(item.key.trim()) }"
            :placeholder="keyPlaceholder"
            :disabled="readonly"
            @input="updateKey(idx, ($event.target as HTMLInputElement).value)"
          />
          <div v-if="duplicateKeys.has(item.key.trim())" class="mt-0.5 text-[10px] text-red-500">
            键名重复
          </div>
        </div>

        <!-- 箭头 -->
        <div class="text-center text-xs" :style="{ color: 'var(--muted)' }">→</div>

        <!-- Value -->
        <div>
          <input
            :value="item.value"
            type="text"
            class="gh-input gh-mono text-xs w-full"
            :placeholder="valuePlaceholder"
            :disabled="readonly"
            @input="updateValue(idx, ($event.target as HTMLInputElement).value)"
          />
        </div>

        <!-- 删除按钮 -->
        <div class="flex justify-center">
          <button
            type="button"
            class="gh-btn gh-btn-ghost text-red-400 hover:text-red-300 p-1 rounded"
            title="删除此映射"
            :disabled="readonly"
            @click="removeRow(idx)"
          >
            <POcticon name="trash" :size="14" />
          </button>
        </div>
      </div>
    </div>

    <!-- 底部添加栏 -->
    <div v-if="!readonly" class="flex items-center justify-between pt-1">
      <PButton size="sm" variant="default" @click="addRow">
        <span class="mr-1">+</span> {{ addText }}
      </PButton>
      <button
        v-if="modelValue.length > 0"
        type="button"
        class="text-xs hover:underline"
        :style="{ color: 'var(--muted)' }"
        @click="clearAll"
      >
        清空全部
      </button>
    </div>
  </div>
</template>
