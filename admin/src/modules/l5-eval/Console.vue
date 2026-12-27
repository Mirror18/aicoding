<script setup lang="ts">
import { computed } from "vue";
import { useRoute, useRouter } from "vue-router";
import PBadge from "@/shared/primer/PBadge.vue";
import { useEndpointsStore } from "@/shared/stores/env";

const route = useRoute();
const router = useRouter();
const endpoints = useEndpointsStore();
const base = computed(() => (route.path.startsWith("/l5") ? "/l5" : ""));
const tabs = [
  { key: "", label: "评测雷达大盘" },
  { key: "baseline", label: "基线 Diff 对比" },
];
const active = computed(() => (route.path.replace(base.value, "").replace(/^\//, "").startsWith("baseline") ? "baseline" : ""));
function go(key: string) {
  router.push(`${base.value}/${key}`.replace(/\/+$/, "") || "/");
}
</script>

<template>
  <div class="space-y-4">
    <div class="flex flex-wrap items-center justify-between gap-2">
      <div>
        <h2 class="gh-title">L5 评测飞轮看板</h2>
        <p class="gh-subtitle mt-0.5">
          直连 <span class="gh-mono">{{ endpoints.endpoints.l5 }}</span> · 轻量 HTTP 报表服务（eval serve）拉取最新评分雷达图与 Baseline Diff
        </p>
      </div>
      <PBadge tone="info">:8500</PBadge>
    </div>
    <div class="flex flex-wrap gap-1 border-b pb-2" style="border-color: var(--border)">
      <button v-for="tab in tabs" :key="tab.key" class="gh-nav-tab" :class="{ active: tab.key === active }" @click="go(tab.key)">
        {{ tab.label }}
      </button>
    </div>
    <router-view />
  </div>
</template>
