<script setup lang="ts">
import { onMounted, onUnmounted, ref, watch } from "vue";
import POcticon from "@/shared/primer/POcticon.vue";
import { useFocusTrap } from "@/shared/hooks/useFocusTrap";

const props = withDefaults(
  defineProps<{
    modelValue: boolean;
    title: string;
    subtitle?: string;
    width?: string;
    closeOnOverlay?: boolean;
  }>(),
  {
    width: "680px",
    subtitle: "",
    closeOnOverlay: true,
  },
);

const emit = defineEmits<{
  (e: "update:modelValue", value: boolean): void;
  (e: "close"): void;
}>();

function close() {
  emit("update:modelValue", false);
  emit("close");
}

function handleOverlayClick() {
  if (props.closeOnOverlay) {
    close();
  }
}

let seq = 0;
const titleId = `p-drawer-title-${++seq}-${Math.random().toString(36).slice(2, 7)}`;
const panelRef = ref<HTMLElement | null>(null);
useFocusTrap(panelRef, () => props.modelValue);

function handleKeydown(e: KeyboardEvent) {
  if (e.key === "Escape" && props.modelValue) {
    close();
  }
}

watch(
  () => props.modelValue,
  (val) => {
    if (val) {
      document.body.style.overflow = "hidden";
    } else {
      document.body.style.overflow = "";
    }
  },
);

onMounted(() => {
  window.addEventListener("keydown", handleKeydown);
});

onUnmounted(() => {
  window.removeEventListener("keydown", handleKeydown);
  document.body.style.overflow = "";
});
</script>

<template>
  <Teleport to="body">
    <!-- 遮罩与过渡 -->
    <Transition name="drawer-fade">
      <div
        v-if="modelValue"
        class="fixed inset-0 z-50 flex justify-end"
        style="background: rgba(1, 4, 9, 0.65); backdrop-filter: blur(2px);"
        @click="handleOverlayClick"
      >
        <!-- 抽屉本体 -->
        <div
          ref="panelRef"
          class="relative flex h-full w-full flex-col border-l shadow-2xl transition-transform"
          :style="{
            maxWidth: width,
            background: 'var(--panel)',
            borderColor: 'var(--border)',
            color: 'var(--text)',
          }"
          role="dialog"
          aria-modal="true"
          :aria-labelledby="titleId"
          tabindex="-1"
          @click.stop
        >
          <!-- 头部 -->
          <header
            class="flex items-start justify-between border-b px-5 py-4 shrink-0"
            :style="{ borderColor: 'var(--border)' }"
          >
            <div>
              <h3 :id="titleId" class="text-base font-semibold tracking-tight">{{ title }}</h3>
              <p v-if="subtitle" class="mt-0.5 text-xs" :style="{ color: 'var(--muted)' }">
                {{ subtitle }}
              </p>
            </div>
            <button
              type="button"
              class="gh-btn gh-btn-ghost -mr-1 -mt-1 p-1.5 text-xs rounded-md"
              title="关闭 (Esc)"
              aria-label="关闭抽屉"
              @click="close"
            >
              <POcticon name="x" :size="16" />
            </button>
          </header>

          <!-- 滚动主体区 -->
          <main class="flex-1 overflow-y-auto px-5 py-4 space-y-4">
            <slot />
          </main>

          <!-- 底部操作栏 -->
          <footer
            v-if="$slots.footer"
            class="flex items-center justify-end gap-2.5 border-t px-5 py-3.5 shrink-0"
            :style="{ borderColor: 'var(--border)', background: 'var(--bg)' }"
          >
            <slot name="footer" />
          </footer>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.drawer-fade-enter-active,
.drawer-fade-leave-active {
  transition: opacity 0.2s ease;
}
.drawer-fade-enter-from,
.drawer-fade-leave-to {
  opacity: 0;
}

.drawer-fade-enter-active > div,
.drawer-fade-leave-active > div {
  transition: transform 0.25s cubic-bezier(0.16, 1, 0.3, 1);
}
.drawer-fade-enter-from > div {
  transform: translateX(100%);
}
.drawer-fade-leave-to > div {
  transform: translateX(100%);
}
</style>
