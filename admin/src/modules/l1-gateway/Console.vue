<script setup lang="ts">
import { computed } from "vue";
import { useRoute, useRouter } from "vue-router";
import PBadge from "@/shared/primer/PBadge.vue";
import { useEndpointsStore } from "@/shared/stores/env";

const route = useRoute();
const router = useRouter();
const endpoints = useEndpointsStore();

const base = computed(() => (route.path.startsWith("/l1") ? "/l1" : ""));
const tabs = [
  { key: "", label: "概览与路由策略" },
  { key: "channels", label: "上游渠道管理" },
  { key: "keys", label: "API Key 资产" },
  { key: "usage", label: "用量与成本账本" },
];
const active = computed(() => {
  const rest = route.path.replace(base.value, "").replace(/^\//, "");
  if (rest.startsWith("channels")) return "channels";
  if (rest.startsWith("keys")) return "keys";
  if (rest.startsWith("usage")) return "usage";
  return "";
});
function go(key: string) {
  router.push(`${base.value}/${key}`.replace(/\/+$/, "") || "/");
}
</script>

<template>
  <div class="space-y-4">
    <div class="flex flex-wrap items-center justify-between gap-2">
      <div>
        <h2 class="gh-title">L1 模型网关控制台</h2>
        <p class="gh-subtitle mt-0.5">
          直连 <span class="gh-mono">{{ endpoints.endpoints.l1 }}</span> · 生产级解耦动态渠道网关（路由/权重/热重载/限流）
        </p>
      </div>
      <PBadge tone="purple">:8100</PBadge>
    </div>
    <div class="flex flex-wrap gap-1 border-b pb-2" style="border-color: var(--border)">
      <button v-for="tab in tabs" :key="tab.key" class="gh-nav-tab" :class="{ active: tab.key === active }" @click="go(tab.key)">
        {{ tab.label }}
      </button>
    </div>
    <router-view />
  </div>
</template>
