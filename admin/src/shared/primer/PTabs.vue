<script setup lang="ts">
export interface TabItem {
  key: string;
  label: string;
  badge?: string | number;
}
defineProps<{ items: TabItem[]; modelValue: string }>();
const emit = defineEmits<{ (e: "update:modelValue", v: string): void }>();
</script>

<template>
  <div class="flex flex-wrap items-center gap-1 border-b pb-2" style="border-color: var(--border)">
    <button
      v-for="item in items"
      :key="item.key"
      class="gh-nav-tab"
      :class="{ active: item.key === modelValue }"
      @click="emit('update:modelValue', item.key)"
    >
      {{ item.label }}
      <span v-if="item.badge !== undefined" class="ml-1 gh-badge">{{ item.badge }}</span>
    </button>
  </div>
</template>
