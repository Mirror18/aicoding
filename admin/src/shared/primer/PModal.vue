<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, toRef } from "vue";
import { useFocusTrap } from "@/shared/hooks/useFocusTrap";

const props = withDefaults(
  defineProps<{
    modelValue: boolean;
    title: string;
    width?: string;
  }>(),
  { width: "720px" },
);
const emit = defineEmits<{ (e: "update:modelValue", v: boolean): void }>();

let seq = 0;
const titleId = `p-modal-title-${++seq}-${Math.random().toString(36).slice(2, 7)}`;
const dialogRef = ref<HTMLElement | null>(null);

function close() {
  emit("update:modelValue", false);
}

function onKeydown(event: KeyboardEvent) {
  if (event.key === "Escape" && props.modelValue) close();
}

useFocusTrap(dialogRef, () => props.modelValue);

onMounted(() => window.addEventListener("keydown", onKeydown));
onBeforeUnmount(() => window.removeEventListener("keydown", onKeydown));
</script>

<template>
  <Teleport to="body">
    <div
      v-if="modelValue"
      class="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto p-6"
      style="background: rgba(1, 4, 9, 0.6)"
      @click.self="close"
    >
      <div
        ref="dialogRef"
        class="gh-card w-full max-w-3xl"
        :style="{ maxWidth: width }"
        role="dialog"
        aria-modal="true"
        :aria-labelledby="titleId"
        tabindex="-1"
        @click.stop
      >
        <header class="mb-3 flex items-center justify-between gap-3 border-b pb-2" style="border-color: var(--border)">
          <h3 :id="titleId" class="gh-title">{{ title }}</h3>
          <button
            type="button"
            class="gh-btn gh-btn-ghost gh-btn-sm"
            aria-label="关闭对话框"
            @click="close"
          >
            关闭 ✕
          </button>
        </header>
        <slot />
        <footer v-if="$slots.footer" class="mt-4 flex justify-end gap-2 border-t pt-3" style="border-color: var(--border)">
          <slot name="footer" />
        </footer>
      </div>
    </div>
  </Teleport>
</template>
