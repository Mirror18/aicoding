<script setup lang="ts">
import { computed, onMounted } from "vue";
import { useRoute, useRouter } from "vue-router";
import { LAYER_LABELS, useEndpointsStore } from "./stores/env";
import { useUiStore, THEME_CONFIG } from "./stores/ui";
import POcticon from "@/shared/primer/POcticon.vue";
import EvidenceDrawer from "@/modules/workspace/components/EvidenceDrawer.vue";
import Toast from "@/modules/workspace/components/Toast.vue";
import UserDropdown from "./components/UserDropdown.vue";
import { RouteNames } from "./router/routes.config";
import {
  MODULE_MANIFESTS,
  getManifestByRoute,
  getCategoryNav,
} from "./router/manifest";

const route = useRoute();
const router = useRouter();
const ui = useUiStore();
const endpoints = useEndpointsStore();

const workspaceNav = computed(() => getCategoryNav("workspace"));
const consoleNav = computed(() => getCategoryNav("console"));
const observabilityNav = computed(() => getCategoryNav("observability"));

function isActive(path: string) {
  if (path === "/") return route.path === "/";
  return route.path === path || route.path.startsWith(`${path}/`);
}

// 动态侦测当前处于前台工作区还是后台管控区
const isWorkspaceActive = computed(() => route.path.startsWith("/workspace"));
const isConsoleActive = computed(() =>
  route.path.startsWith("/l") ||
  route.path.startsWith("/traces") ||
  route.path.startsWith("/ops") ||
  route.path === "/" ||
  route.path === "/settings"
);

// 动态生成面包屑，零硬编码
const currentBreadcrumb = computed(() => getManifestByRoute(route));

function switchMode(mode: "workspace" | "console") {
  if (mode === "workspace") {
    router.push({ name: RouteNames.WORKSPACE_RAG });
  } else {
    router.push({ name: RouteNames.CONSOLE_L1 });
  }
}

onMounted(() => ui.applyTheme());
</script>

<template>
  <div class="flex min-h-screen font-sans" :style="{ background: 'var(--bg)', color: 'var(--text)' }">
    <!-- 现代化主侧边栏 -->
    <aside
      class="flex shrink-0 flex-col border-r transition-all duration-200 select-none z-20"
      :style="{
        width: ui.state.sidebarCollapsed ? '56px' : '236px',
        borderColor: 'var(--border)',
        background: 'var(--panel)',
      }"
    >
      <!-- 品牌 Logo 栏 -->
      <div
        class="flex h-13 items-center justify-between border-b px-3.5"
        :style="{ borderColor: 'var(--border)' }"
      >
        <div class="flex items-center gap-2.5 overflow-hidden cursor-pointer" @click="router.push({ name: RouteNames.SERVICE_DIRECTORY })">
          <div class="flex h-7 w-7 items-center justify-center rounded-md bg-blue-600 text-white shadow-sm shrink-0">
            <POcticon name="zap" :size="16" />
          </div>
          <div v-if="!ui.state.sidebarCollapsed" class="min-w-0">
            <div class="truncate text-xs font-bold tracking-tight">aicoding studio</div>
            <div class="truncate text-[10px]" :style="{ color: 'var(--muted)' }">全栈 AI 工作台与管理台</div>
          </div>
        </div>
      </div>

      <!-- 导航滚动区 -->
      <nav class="flex-1 overflow-y-auto p-2.5 space-y-4">
        <!-- 分组 1：AI 业务工作台（前台功能区） -->
        <div>
          <div
            v-if="!ui.state.sidebarCollapsed"
            class="px-2.5 pb-1.5 text-[11px] font-bold uppercase tracking-wider text-blue-400 flex items-center justify-between"
          >
            <span>🚀 AI 业务工作台</span>
            <span class="text-[9px] rounded px-1 py-0.2 bg-blue-500/10 border border-blue-500/20">功能区</span>
          </div>

          <div class="space-y-0.5">
            <button
              v-for="item in workspaceNav"
              :key="item.id"
              class="flex w-full items-center justify-between rounded-md px-2.5 py-2 text-xs transition cursor-pointer"
              :style="{
                background: isActive(item.path) ? 'var(--panel2)' : 'transparent',
                color: isActive(item.path) ? 'var(--text)' : 'var(--muted)',
                fontWeight: isActive(item.path) ? '600' : 'normal',
                border: isActive(item.path) ? '1px solid var(--border)' : '1px solid transparent',
              }"
              :title="item.title"
              @click="router.push(item.path)"
            >
              <div class="flex items-center gap-2.5 min-w-0">
                <POcticon :name="item.icon" :size="14" :style="{ color: isActive(item.path) ? 'var(--accent)' : 'inherit' }" />
                <span v-if="!ui.state.sidebarCollapsed" class="truncate">{{ item.title }}</span>
              </div>
              <span
                v-if="!ui.state.sidebarCollapsed && item.badge"
                class="text-[10px] rounded px-1 py-0.2"
                :style="{
                  background: isActive(item.path) ? 'rgba(47, 129, 247, 0.2)' : 'transparent',
                  color: isActive(item.path) ? 'var(--accent)' : 'var(--muted)',
                }"
              >
                {{ item.badge }}
              </span>
            </button>
          </div>
        </div>

        <!-- 分组 2：系统管控中心（后台治理区） -->
        <div>
          <div
            v-if="!ui.state.sidebarCollapsed"
            class="px-2.5 pb-1.5 text-[11px] font-bold uppercase tracking-wider flex items-center justify-between"
            :style="{ color: 'var(--muted)' }"
          >
            <span>🛠️ 系统管控中心</span>
            <span class="text-[9px] rounded px-1 py-0.2" :style="{ background: 'var(--panel2)' }">后台区</span>
          </div>

          <div class="space-y-0.5">
            <button
              v-for="item in consoleNav"
              :key="item.id"
              class="flex w-full items-center justify-between rounded-md px-2.5 py-1.5 text-xs transition cursor-pointer"
              :style="{
                background: isActive(item.path) ? 'var(--panel2)' : 'transparent',
                color: isActive(item.path) ? 'var(--text)' : 'var(--muted)',
                fontWeight: isActive(item.path) ? '600' : 'normal',
              }"
              :title="item.title"
              @click="router.push(item.path)"
            >
              <div class="flex items-center gap-2 min-w-0">
                <span
                  class="inline-block h-1.5 w-1.5 shrink-0 rounded-full"
                  :style="{ background: isActive(item.path) ? 'var(--accent)' : 'var(--border)' }"
                />
                <span v-if="!ui.state.sidebarCollapsed" class="truncate">{{ item.title }}</span>
                <span v-else class="font-mono text-[10px] uppercase">{{ item.id }}</span>
              </div>
              <span v-if="!ui.state.sidebarCollapsed && item.endpointKey" class="font-mono text-[10px] opacity-60">
                :{{ endpoints.endpoints[item.endpointKey]?.split(':').pop() }}
              </span>
            </button>
          </div>
        </div>

        <!-- 分组 3：全局运维与观测 -->
        <div>
          <div
            v-if="!ui.state.sidebarCollapsed"
            class="px-2.5 pb-1.5 text-[11px] font-bold uppercase tracking-wider"
            :style="{ color: 'var(--muted)' }"
          >
            🌐 观测与运维
          </div>

          <div class="space-y-0.5">
            <button
              v-for="item in observabilityNav"
              :key="item.id"
              class="flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-xs transition cursor-pointer"
              :style="{
                background: isActive(item.path) ? 'var(--panel2)' : 'transparent',
                color: isActive(item.path) ? 'var(--text)' : 'var(--muted)',
                fontWeight: isActive(item.path) ? '600' : 'normal',
              }"
              :title="item.title"
              @click="router.push(item.path)"
            >
              <POcticon :name="item.icon" :size="14" />
              <span v-if="!ui.state.sidebarCollapsed" class="truncate">{{ item.title }}</span>
            </button>
          </div>
        </div>
      </nav>

      <!-- 侧栏底脚折叠按钮 -->
      <div class="border-t p-2.5" :style="{ borderColor: 'var(--border)' }">
        <button
          type="button"
          class="gh-btn gh-btn-ghost w-full justify-start text-xs"
          @click="ui.toggleSidebar()"
        >
          <POcticon name="sidebar-collapse" :size="13" />
          <span v-if="!ui.state.sidebarCollapsed">
            {{ ui.state.sidebarCollapsed ? "展开侧栏" : "折叠侧栏" }}
          </span>
        </button>
      </div>
    </aside>

    <!-- 右侧主体内容容器 -->
    <div class="flex min-w-0 flex-1 flex-col">
      <!-- 统一顶栏 -->
      <header
        class="flex h-13 shrink-0 items-center justify-between border-b px-5"
        :style="{ borderColor: 'var(--border)', background: 'var(--panel)' }"
      >
        <!-- 左侧：面包屑导航 + 双轨区域快速切换 -->
        <div class="flex min-w-0 items-center gap-3 text-xs">
          <!-- 面包屑 -->
          <div class="flex min-w-0 items-center gap-2">
            <span :style="{ color: 'var(--muted)' }">{{ currentBreadcrumb.section }}</span>
            <span :style="{ color: 'var(--muted)' }">/</span>
            <span class="truncate font-semibold text-sm" :style="{ color: 'var(--text)' }">
              {{ currentBreadcrumb.title }}
            </span>
          </div>

          <!-- 分割线 -->
          <div class="h-4 w-px bg-[var(--border)] hidden md:block" />

          <!-- 功能区与后台区双轨切换按钮胶囊 -->
          <div class="hidden sm:flex items-center rounded-md border p-0.5 text-xs" :style="{ borderColor: 'var(--border)', background: 'var(--panel2)' }">
            <button
              type="button"
              class="rounded px-2.5 py-1 font-medium transition cursor-pointer"
              :class="isWorkspaceActive ? 'bg-[var(--panel)] text-blue-400 shadow-sm' : 'text-[var(--muted)] hover:text-[var(--text)]'"
              @click="switchMode('workspace')"
            >
              🚀 业务工作台
            </button>
            <button
              type="button"
              class="rounded px-2.5 py-1 font-medium transition cursor-pointer"
              :class="isConsoleActive && !isWorkspaceActive ? 'bg-[var(--panel)] text-amber-400 shadow-sm' : 'text-[var(--muted)] hover:text-[var(--text)]'"
              @click="switchMode('console')"
            >
              🛠️ 管控中心
            </button>
            <button
              type="button"
              class="rounded px-2 py-1 font-medium transition cursor-pointer text-[var(--muted)] hover:text-[var(--text)] border-l border-[var(--border)]"
              title="查看所有功能与服务清单"
              @click="router.push({ name: RouteNames.SERVICE_DIRECTORY })"
            >
              🧭 目录
            </button>
          </div>
        </div>

        <!-- 顶部操作区（主题切换与用户下拉列表） -->
        <div class="flex items-center gap-2.5">
          <!-- 三模主题切换：暗黑 ☾ / 明亮 ☀ / 毛玻璃 ✦ -->
          <button
            type="button"
            class="gh-btn gh-btn-ghost gh-btn-sm text-xs"
            :title="`当前：${THEME_CONFIG[ui.state.theme].label}，点击循环切换`"
            @click="ui.toggleTheme()"
          >
            <span>{{ THEME_CONFIG[ui.state.theme].icon }}</span>
            <span class="hidden md:inline">{{ THEME_CONFIG[ui.state.theme].label }}</span>
          </button>

          <!-- 用户头像与下拉菜单（预留后续统一登录接入） -->
          <UserDropdown />
        </div>
      </header>

      <!-- 路由内容页面渲染区 -->
      <main class="min-w-0 flex-1 p-5 overflow-y-auto">
        <router-view />
      </main>
    </div>

    <!-- 全局证据溯源抽屉（任意页面唤起） -->
    <EvidenceDrawer />

    <!-- 全局通知 Toast 浮层 -->
    <Toast />
  </div>
</template>
