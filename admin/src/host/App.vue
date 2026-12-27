<script setup lang="ts">
import { computed, onMounted } from "vue";
import { useRoute, useRouter } from "vue-router";
import { LAYER_LABELS, useEndpointsStore } from "./stores/env";
import { useUiStore } from "./stores/ui";
import POcticon from "@/shared/primer/POcticon.vue";

const route = useRoute();
const router = useRouter();
const ui = useUiStore();
const endpoints = useEndpointsStore();

const layers = ["l0", "l1", "l2", "l3", "l4", "l5"];

const hostNav = [
  { path: "/", label: "微服务拓扑", icon: "layers" },
  { path: "/traces", label: "全链路 Trace", icon: "activity" },
  { path: "/ops", label: "全局运维", icon: "terminal" },
  { path: "/settings", label: "端点与凭据", icon: "gear" },
];

function isActive(prefix: string) {
  if (prefix === "/") return route.path === "/";
  return route.path === prefix || route.path.startsWith(`${prefix}/`);
}

const currentTitle = computed(() => {
  if (route.path.startsWith("/traces")) return "全链路 Trace 观测中心";
  if (route.path.startsWith("/ops")) return "全局统一运维控制台";
  if (route.path.startsWith("/settings")) return "端点与凭据配置";
  const layer = route.path.split("/")[1];
  if (LAYER_LABELS[layer]) return LAYER_LABELS[layer];
  return "全景微服务拓扑";
});

onMounted(() => ui.applyTheme());
</script>

<template>
  <div class="flex min-h-screen">
    <aside
      class="flex shrink-0 flex-col border-r transition-all"
      :style="{
        width: ui.state.sidebarCollapsed ? '52px' : '214px',
        borderColor: 'var(--border)',
        background: 'var(--panel)',
      }"
    >
      <div class="flex h-12 items-center gap-2 border-b px-3" style="border-color: var(--border)">
        <POcticon name="zap" :size="18" />
        <span v-if="!ui.state.sidebarCollapsed" class="truncate text-sm font-semibold">
          aicoding console
        </span>
      </div>

      <nav class="flex-1 overflow-y-auto p-2">
        <div v-if="!ui.state.sidebarCollapsed" class="px-2 pb-1 pt-2 text-[10px] font-semibold uppercase tracking-wider" style="color: var(--muted)">
          总控台
        </div>
        <button
          v-for="item in hostNav"
          :key="item.path"
          class="mb-0.5 flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-xs"
          :class="isActive(item.path) ? 'font-semibold' : ''"
          :style="{
            background: isActive(item.path) ? 'var(--panel2)' : 'transparent',
            color: isActive(item.path) ? 'var(--text)' : 'var(--muted)',
          }"
          :title="item.label"
          @click="router.push(item.path)"
        >
          <POcticon :name="item.icon" :size="14" />
          <span v-if="!ui.state.sidebarCollapsed" class="truncate">{{ item.label }}</span>
        </button>

        <div v-if="!ui.state.sidebarCollapsed" class="px-2 pb-1 pt-4 text-[10px] font-semibold uppercase tracking-wider" style="color: var(--muted)">
          层级控制台
        </div>
        <button
          v-for="layer in layers"
          :key="layer"
          class="mb-0.5 flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-xs"
          :style="{
            background: isActive(`/${layer}`) ? 'var(--panel2)' : 'transparent',
            color: isActive(`/${layer}`) ? 'var(--text)' : 'var(--muted)',
          }"
          :title="`${LAYER_LABELS[layer]} (${endpoints.endpoints[layer]})`"
          @click="router.push(`/${layer}`)"
        >
          <span
            class="inline-block h-1.5 w-1.5 shrink-0 rounded-full"
            :style="{ background: isActive(`/${layer}`) ? 'var(--accent)' : 'var(--border)' }"
          />
          <span v-if="!ui.state.sidebarCollapsed" class="truncate">{{ LAYER_LABELS[layer] }}</span>
          <span v-else class="text-[10px] uppercase">{{ layer }}</span>
        </button>
      </nav>

      <div class="border-t p-2" style="border-color: var(--border)">
        <button class="gh-btn gh-btn-ghost w-full justify-start" @click="ui.toggleSidebar()">
          <POcticon name="branch" :size="13" />
          <span v-if="!ui.state.sidebarCollapsed">折叠侧栏</span>
        </button>
      </div>
    </aside>

    <div class="flex min-w-0 flex-1 flex-col">
      <header
        class="flex h-12 items-center justify-between border-b px-5"
        style="border-color: var(--border); background: var(--panel)"
      >
        <div class="flex min-w-0 items-center gap-2 text-sm">
          <span style="color: var(--muted)">aicoding /</span>
          <span class="truncate font-semibold">{{ currentTitle }}</span>
        </div>
        <div class="flex items-center gap-2">
          <span class="gh-badge hidden md:inline-flex">GitHub Primer · 全功能控制面</span>
          <button class="gh-btn gh-btn-ghost gh-btn-sm" @click="ui.toggleTheme()">
            {{ ui.state.theme === "dark" ? "☾ 暗色" : "☀ 亮色" }}
          </button>
        </div>
      </header>
      <main class="min-w-0 flex-1 p-5">
        <router-view />
      </main>
    </div>
  </div>
</template>
