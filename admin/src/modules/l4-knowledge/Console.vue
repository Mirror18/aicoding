<script setup lang="ts">
import { computed } from "vue";
import { useRoute, useRouter } from "vue-router";
import PBadge from "@/shared/primer/PBadge.vue";
import { useEndpointsStore } from "@/shared/stores/env";
import { RouteNames } from "@/shared/router/routes.config";

const route = useRoute();
const router = useRouter();
const endpoints = useEndpointsStore();
const base = computed(() => (route.path.startsWith("/l4") ? "/l4" : ""));
const tabs = [
  { key: "", label: "知识空间资产中心" },
  { key: "rag", label: "切块与检索调试台 (RAG Inspector)" },
  { key: "tasks", label: "业务任务审计流" },
];
const active = computed(() => {
  const rest = route.path.replace(base.value, "").replace(/^\//, "");
  if (rest.startsWith("rag")) return "rag";
  if (rest.startsWith("tasks")) return "tasks";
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
        <h2 class="gh-title">L4 知识与应用层后台管控</h2>
        <p class="gh-subtitle mt-0.5">
          直连 <span class="gh-mono">{{ endpoints.endpoints.l4 }}</span> · 空间资产管理 / 本地目录挂载 / 重新切块索引 / RAG 检索调试 / 任务审计
        </p>
      </div>
      <div class="flex items-center gap-2">
        <button
          type="button"
          class="gh-btn gh-btn-sm text-blue-400 border-blue-500/30 bg-blue-500/10 hover:bg-blue-500/20"
          @click="router.push({ name: RouteNames.WORKSPACE_RAG })"
        >
          🚀 前往前台「AI 业务工作台」
        </button>
        <PBadge tone="warning">:8400</PBadge>
      </div>
    </div>
    <div class="flex flex-wrap gap-1 border-b pb-2" style="border-color: var(--border)">
      <button v-for="tab in tabs" :key="tab.key" class="gh-nav-tab" :class="{ active: tab.key === active }" @click="go(tab.key)">
        {{ tab.label }}
      </button>
    </div>
    <router-view />
  </div>
</template>
