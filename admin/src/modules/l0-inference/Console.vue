<script setup lang="ts">
import { computed } from "vue";
import { useRoute, useRouter } from "vue-router";
import PBadge from "@/shared/primer/PBadge.vue";
import { useEndpointsStore } from "@/shared/stores/env";
import { RouteNames } from "@/shared/router/routes.config";

const route = useRoute();
const router = useRouter();
const endpoints = useEndpointsStore();

const base = computed(() => (route.path.startsWith("/l0") ? "/l0" : ""));
const tabs = [
  { key: "", label: "模型资产与性能监视" },
  { key: "playground", label: "交互式流式测速台" },
];

function go(key: string) {
  const target = `${base.value}/${key}`.replace(/\/+$/, "") || "/";
  router.push(target);
}

const active = computed(() => {
  const rest = route.path.replace(base.value, "").replace(/^\//, "");
  return rest.startsWith("playground") ? "playground" : "";
});
</script>

<template>
  <div class="space-y-4">
    <div class="flex flex-wrap items-center justify-between gap-2">
      <div>
        <h2 class="gh-title">L0 推理引擎控制台</h2>
        <p class="gh-subtitle mt-0.5">
          直连 <span class="gh-mono">{{ endpoints.endpoints.l0 }}</span> · 自研分页 KV Cache + Continuous Batching 推理引擎
        </p>
      </div>
      <div class="flex items-center gap-2">
        <button
          type="button"
          class="gh-btn gh-btn-sm text-blue-400 border-blue-500/30 bg-blue-500/10 hover:bg-blue-500/20"
          @click="router.push({ name: RouteNames.WORKSPACE_PLAYGROUND })"
        >
          🎮 前往全功能「模型游乐场」
        </button>
        <PBadge tone="info">:8000</PBadge>
      </div>
    </div>
    <div class="flex flex-wrap gap-1 border-b pb-2" style="border-color: var(--border)">
      <button
        v-for="tab in tabs"
        :key="tab.key"
        class="gh-nav-tab"
        :class="{ active: tab.key === active }"
        @click="go(tab.key)"
      >
        {{ tab.label }}
      </button>
    </div>
    <router-view />
  </div>
</template>
