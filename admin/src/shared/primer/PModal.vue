<script setup lang="ts">
defineProps<{
  modelValue: boolean;
  title: string;
  width?: string;
}>();
const emit = defineEmits<{ (e: "update:modelValue", v: boolean): void }>();
</script>

<template>
  <Teleport to="body">
    <div v-if="modelValue" class="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto p-6" style="background: rgba(1, 4, 9, 0.6)">
      <div
        class="gh-card w-full max-w-3xl"
        :style="{ maxWidth: width || '720px' }"
        @click.stop
      >
        <header class="mb-3 flex items-center justify-between gap-3 border-b pb-2" style="border-color: var(--border)">
          <h3 class="gh-title">{{ title }}</h3>
          <button class="gh-btn gh-btn-ghost gh-btn-sm" @click="emit('update:modelValue', false)">关闭 ✕</button>
        </header>
        <slot />
        <footer v-if="$slots.footer" class="mt-4 flex justify-end gap-2 border-t pt-3" style="border-color: var(--border)">
          <slot name="footer" />
        </footer>
      </div>
    </div>
  </Teleport>
</template>
