<script setup lang="ts">
const props = defineProps<{ modelValue: boolean; disabled?: boolean; label?: string }>();
const emit = defineEmits<{ (e: "update:modelValue", v: boolean): void }>();
</script>

<template>
  <button
    type="button"
    class="inline-flex items-center gap-2 text-xs disabled:opacity-50"
    :disabled="disabled"
    :aria-pressed="props.modelValue"
    @click="emit('update:modelValue', !props.modelValue)"
  >
    <span
      class="relative inline-block h-4 w-8 rounded-full border transition"
      :style="{
        background: props.modelValue ? 'var(--success)' : 'var(--panel2)',
        borderColor: props.modelValue ? 'var(--success)' : 'var(--border)',
      }"
    >
      <span
        class="absolute top-0.5 h-2.5 w-2.5 rounded-full bg-white transition"
        :style="{ left: props.modelValue ? '16px' : '3px' }"
      />
    </span>
    <span v-if="label" style="color: var(--text)">{{ label }}</span>
  </button>
</template>
