<script setup lang="ts">
import { computed } from "vue";
import { useRoute, useRouter } from "vue-router";
import PBadge from "@/shared/primer/PBadge.vue";
import { useEndpointsStore } from "@/shared/stores/env";

const route = useRoute();
const router = useRouter();
const endpoints = useEndpointsStore();
const base = computed(() => (route.path.startsWith("/l2") ? "/l2" : ""));
const tabs = [
  { key: "", label: "任务调试发起台" },
  { key: "runs", label: "Run Inspector / 记录" },
  { key: "mcp", label: "MCP 工具注册表" },
];
const active = computed(() => {
  const rest = route.path.replace(base.value, "").replace(/^\//, "");
  if (rest.startsWith("runs")) return "runs";
  if (rest.startsWith("mcp")) return "mcp";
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
        <h2 class="gh-title">L2 Agent 运行时控制台</h2>
        <p class="gh-subtitle mt-0.5">
          直连 <span class="gh-mono">{{ endpoints.endpoints.l2 }}</span> · Run 发起 / 多轮思考与工具执行树 / MCP 工具探活 / 任务强中止
        </p>
      </div>
      <PBadge tone="success">:8200</PBadge>
    </div>
    <div class="flex flex-wrap gap-1 border-b pb-2" style="border-color: var(--border)">
      <button v-for="tab in tabs" :key="tab.key" class="gh-nav-tab" :class="{ active: tab.key === active }" @click="go(tab.key)">
        {{ tab.label }}
      </button>
    </div>
    <router-view />
  </div>
</template>
