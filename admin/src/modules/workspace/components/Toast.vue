<script setup lang="ts">
import { computed } from "vue";
import { workspaceStore } from "../store";

const toast = computed(() => workspaceStore.toast);
</script>

<template>
  <transition
    enter-active-class="transform ease-out duration-200 transition"
    enter-from-class="translate-y-2 opacity-0 sm:translate-y-0 sm:translate-x-2"
    enter-to-class="translate-y-0 opacity-100 sm:translate-x-0"
    leave-active-class="transition ease-in duration-100"
    leave-from-class="opacity-100"
    leave-to-class="opacity-0"
  >
    <div
      v-if="toast"
      role="status"
      class="fixed bottom-6 left-1/2 z-50 -translate-x-1/2 rounded-md border px-4 py-2.5 text-xs font-semibold shadow-xl backdrop-blur-md"
      :class="[
        toast.tone === 'success' && 'bg-emerald-950/90 border-emerald-500/50 text-emerald-200',
        toast.tone === 'error' && 'bg-rose-950/90 border-rose-500/50 text-rose-200',
        toast.tone === 'warning' && 'bg-amber-950/90 border-amber-500/50 text-amber-200',
        toast.tone === 'info' && 'bg-slate-900/90 border-slate-700 text-slate-100',
      ]"
    >
      {{ toast.message }}
    </div>
  </transition>
</template>
