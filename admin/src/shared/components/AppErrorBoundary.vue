<script setup lang="ts">
import { onErrorCaptured, ref, watch } from "vue";
import { useRoute } from "vue-router";
import PButton from "@/shared/primer/PButton.vue";

const route = useRoute();
const error = ref<Error | null>(null);

onErrorCaptured((err) => {
  error.value = err instanceof Error ? err : new Error(String(err));
  // 阻止继续冒泡到全局，避免整页白屏
  return false;
});

watch(
  () => route.fullPath,
  () => {
    error.value = null;
  },
);

function retry() {
  error.value = null;
}

function reload() {
  window.location.reload();
}
</script>

<template>
  <div v-if="error" role="alert" class="gh-card mx-auto mt-10 max-w-xl space-y-3">
    <div>
      <h2 class="text-base font-semibold text-ink">页面渲染出现异常</h2>
      <p class="mt-1 text-xs text-muted">
        当前视图捕获到未处理的运行时错误，其余功能不受影响。可重试或刷新页面恢复。
      </p>
    </div>
    <pre class="gh-code max-h-40">{{ error.message }}</pre>
    <div class="flex gap-2">
      <PButton variant="accent" size="sm" @click="retry()">重试渲染</PButton>
      <PButton size="sm" @click="reload()">刷新页面</PButton>
    </div>
  </div>
  <slot v-else />
</template>
