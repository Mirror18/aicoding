<script setup lang="ts">
import { computed, ref } from "vue";
import { useRouter } from "vue-router";
import { RouteNames } from "../router/routes.config";
import POcticon from "@/shared/primer/POcticon.vue";
import PBadge from "@/shared/primer/PBadge.vue";
import { useEndpointsStore, LAYER_LABELS } from "../stores/env";
import { MODULE_MANIFESTS, type ModuleCategory } from "../router/manifest";
import { hasAnyRole } from "@/shared/auth";

const router = useRouter();
const endpoints = useEndpointsStore();
const searchQuery = ref("");
const activeFilter = ref<"all" | ModuleCategory>("all");

const filteredList = computed(() => {
  return MODULE_MANIFESTS.filter((item) => {
    if (!hasAnyRole(item.roles)) return false;
    if (activeFilter.value !== "all" && item.category !== activeFilter.value) {
      return false;
    }
    if (!searchQuery.value.trim()) return true;
    const q = searchQuery.value.toLowerCase();
    return (
      item.title.toLowerCase().includes(q) ||
      item.subtitle.toLowerCase().includes(q) ||
      item.path.toLowerCase().includes(q)
    );
  });
});

const workspaceItems = computed(() => filteredList.value.filter((i) => i.category === "workspace"));
const consoleItems = computed(() => filteredList.value.filter((i) => i.category === "console"));
const observabilityItems = computed(() => filteredList.value.filter((i) => i.category === "observability"));

function go(item: (typeof MODULE_MANIFESTS)[0]) {
  router.push(item.path);
}
</script>

<template>
  <div class="space-y-6 max-w-7xl mx-auto max-w-full min-w-0">
    <!-- 顶端介绍与搜索栏 -->
    <div class="flex flex-wrap items-center justify-between gap-4 border-b pb-5 max-w-full" :style="{ borderColor: 'var(--border)' }">
      <div class="min-w-0 max-w-full">
        <div class="flex items-center gap-2 flex-wrap">
          <h2 class="text-xl font-bold tracking-tight break-words">🧭 全局服务与功能导航目录</h2>
          <PBadge tone="info">解耦双轨架构</PBadge>
        </div>
        <p class="text-xs mt-1 break-words" :style="{ color: 'var(--muted)' }">
          前台业务工作台与后台治理中心矩阵一览，支持按业务类型筛选与一键直达
        </p>
      </div>

      <!-- 快捷搜索与过滤器 -->
      <div class="flex flex-wrap items-center gap-2">
        <div class="relative w-64">
          <input
            v-model="searchQuery"
            class="gh-input !pl-8"
            placeholder="快速查找功能、微服务或工具..."
          />
          <POcticon
            name="search"
            :size="14"
            class="absolute left-2.5 top-2.5 text-[var(--muted)]"
          />
        </div>

        <div class="flex rounded-md border p-0.5 text-xs" :style="{ borderColor: 'var(--border)', background: 'var(--panel2)' }">
          <button
            type="button"
            class="rounded px-2.5 py-1 font-medium transition"
            :class="activeFilter === 'all' ? 'bg-[var(--panel)] text-[var(--text)] shadow-sm' : 'text-[var(--muted)] hover:text-[var(--text)]'"
            @click="activeFilter = 'all'"
          >
            全部
          </button>
          <button
            type="button"
            class="rounded px-2.5 py-1 font-medium transition"
            :class="activeFilter === 'workspace' ? 'bg-[var(--panel)] text-blue-400 shadow-sm' : 'text-[var(--muted)] hover:text-[var(--text)]'"
            @click="activeFilter = 'workspace'"
          >
            🚀 业务工作台
          </button>
          <button
            type="button"
            class="rounded px-2.5 py-1 font-medium transition"
            :class="activeFilter === 'console' ? 'bg-[var(--panel)] text-amber-400 shadow-sm' : 'text-[var(--muted)] hover:text-[var(--text)]'"
            @click="activeFilter = 'console'"
          >
            🛠️ 管控治理中心
          </button>
          <button
            type="button"
            class="rounded px-2.5 py-1 font-medium transition"
            :class="activeFilter === 'observability' ? 'bg-[var(--panel)] text-emerald-400 shadow-sm' : 'text-[var(--muted)] hover:text-[var(--text)]'"
            @click="activeFilter = 'observability'"
          >
            🌐 观测与运维
          </button>
        </div>
      </div>
    </div>

    <!-- 分组 1：🚀 AI 业务工作台（前台使用端） -->
    <section v-if="workspaceItems.length" class="space-y-3">
      <div class="flex items-center justify-between">
        <div class="flex items-center gap-2">
          <span class="text-sm font-bold tracking-tight text-blue-400">🚀 AI 业务工作台 (Workspace)</span>
          <span class="text-xs text-[var(--muted)]">面向业务创作与智能协同的前台工作区</span>
        </div>
        <button
          type="button"
          class="gh-btn gh-btn-sm"
          @click="router.push({ name: RouteNames.WORKSPACE_RAG })"
        >
          直接进入工作台
        </button>
      </div>

      <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div
          v-for="item in workspaceItems"
          :key="item.id"
          class="gh-card flex flex-col justify-between transition hover:-translate-y-0.5 hover:shadow-md cursor-pointer group"
          @click="go(item)"
        >
          <div>
            <div class="flex items-center justify-between mb-2">
              <div class="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-500/10 text-blue-400 group-hover:bg-blue-500 group-hover:text-white transition">
                <POcticon :name="item.icon" :size="16" />
              </div>
              <PBadge v-if="item.badge" tone="info">{{ item.badge }}</PBadge>
            </div>
            <div class="text-sm font-semibold group-hover:text-blue-400 transition">{{ item.title }}</div>
            <p class="text-xs text-[var(--muted)] mt-1.5 leading-relaxed">{{ item.subtitle }}</p>
          </div>

          <div class="mt-4 pt-3 border-t border-[var(--border-soft)] flex items-center justify-between text-xs">
            <span class="gh-mono text-[11px] text-[var(--muted)]">{{ item.path }}</span>
            <span class="font-medium text-blue-400 group-hover:translate-x-0.5 transition inline-flex items-center gap-1">
              进入工作区 →
            </span>
          </div>
        </div>
      </div>
    </section>

    <!-- 分组 2：🛠️ 系统管控治理中心（后台管理端） -->
    <section v-if="consoleItems.length" class="space-y-3">
      <div class="flex items-center justify-between">
        <div class="flex items-center gap-2">
          <span class="text-sm font-bold tracking-tight text-amber-400">🛠️ 系统管控治理中心 (Admin Console)</span>
          <span class="text-xs text-[var(--muted)]">L0-L5 分层微服务治理、算力引擎与资产中心</span>
        </div>
        <button
          type="button"
          class="gh-btn gh-btn-sm"
          @click="router.push({ name: RouteNames.CONSOLE_L1 })"
        >
          进入网关管控
        </button>
      </div>

      <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
        <div
          v-for="item in consoleItems"
          :key="item.id"
          class="gh-card flex flex-col justify-between transition hover:-translate-y-0.5 hover:shadow-md cursor-pointer group"
          @click="go(item)"
        >
          <div>
            <div class="flex items-center justify-between mb-2">
              <div class="flex h-8 w-8 items-center justify-center rounded-lg bg-amber-500/10 text-amber-400 group-hover:bg-amber-500 group-hover:text-white transition">
                <POcticon :name="item.icon" :size="16" />
              </div>
              <span v-if="item.endpointKey" class="gh-mono text-[11px] rounded px-1.5 py-0.5 bg-[var(--panel2)] border border-[var(--border)]">
                :{{ endpoints.endpoints[item.endpointKey]?.split(':').pop() }}
              </span>
            </div>
            <div class="text-sm font-semibold group-hover:text-amber-400 transition">{{ item.title }}</div>
            <p class="text-xs text-[var(--muted)] mt-1.5 leading-relaxed">{{ item.subtitle }}</p>
          </div>

          <div class="mt-4 pt-3 border-t border-[var(--border-soft)] flex items-center justify-between text-xs">
            <span class="gh-mono text-[11px] text-[var(--muted)]">{{ item.path }}</span>
            <span class="font-medium text-amber-400 group-hover:translate-x-0.5 transition inline-flex items-center gap-1">
              管控详情 →
            </span>
          </div>
        </div>
      </div>
    </section>

    <!-- 分组 3：🌐 观测与运维总控 -->
    <section v-if="observabilityItems.length" class="space-y-3">
      <div class="flex items-center justify-between">
        <div class="flex items-center gap-2">
          <span class="text-sm font-bold tracking-tight text-emerald-400">🌐 全局观测与配置</span>
          <span class="text-xs text-[var(--muted)]">分布式全链路 Trace、拓扑探针与端点凭据设置</span>
        </div>
      </div>

      <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div
          v-for="item in observabilityItems"
          :key="item.id"
          class="gh-card flex flex-col justify-between transition hover:-translate-y-0.5 hover:shadow-md cursor-pointer group"
          @click="go(item)"
        >
          <div>
            <div class="flex items-center justify-between mb-2">
              <div class="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-500/10 text-emerald-400 group-hover:bg-emerald-500 group-hover:text-white transition">
                <POcticon :name="item.icon" :size="16" />
              </div>
            </div>
            <div class="text-sm font-semibold group-hover:text-emerald-400 transition">{{ item.title }}</div>
            <p class="text-xs text-[var(--muted)] mt-1.5 leading-relaxed">{{ item.subtitle }}</p>
          </div>

          <div class="mt-4 pt-3 border-t border-[var(--border-soft)] flex items-center justify-between text-xs">
            <span class="gh-mono text-[11px] text-[var(--muted)]">{{ item.path }}</span>
            <span class="font-medium text-emerald-400 group-hover:translate-x-0.5 transition inline-flex items-center gap-1">
              打开 →
            </span>
          </div>
        </div>
      </div>
    </section>
  </div>
</template>
