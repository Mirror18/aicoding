<script setup lang="ts">
import { computed } from "vue";
import { useRoute, useRouter } from "vue-router";
import PBadge from "@/shared/primer/PBadge.vue";
import { useEndpointsStore } from "@/shared/stores/env";

const route = useRoute();
const router = useRouter();
const endpoints = useEndpointsStore();
const base = computed(() => (route.path.startsWith("/l3") ? "/l3" : ""));
const tabs = [
  { key: "", label: "运行与 DAG 画布" },
  { key: "workflows", label: "工作流定义" },
  { key: "approvals", label: "人工审批中心 (HITL)" },
  { key: "schedules", label: "定时调度管理" },
];
const active = computed(() => {
  const rest = route.path.replace(base.value, "").replace(/^\//, "");
  if (rest.startsWith("workflows")) return "workflows";
  if (rest.startsWith("approvals")) return "approvals";
  if (rest.startsWith("schedules")) return "schedules";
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
        <h2 class="gh-title">L3 工作流编排后台</h2>
        <p class="gh-subtitle mt-0.5">
          直连 <span class="gh-mono">{{ endpoints.endpoints.l3 }}</span> · DAG 可视化 / 人工审批 Inbox / 断点续跑 / Cron 调度
        </p>
      </div>
      <PBadge tone="warning">:8300</PBadge>
    </div>
    <div class="flex flex-wrap gap-1 border-b pb-2" style="border-color: var(--border)">
      <button v-for="tab in tabs" :key="tab.key" class="gh-nav-tab" :class="{ active: tab.key === active }" @click="go(tab.key)">
        {{ tab.label }}
      </button>
    </div>
    <router-view />
  </div>
</template>
