<script setup lang="ts">
import { computed, onMounted } from "vue";
import { useRoute, useRouter } from "vue-router";
import { LAYER_LABELS, useEndpointsStore } from "./stores/env";
import { useUiStore } from "./stores/ui";
import POcticon from "@/shared/primer/POcticon.vue";
import AppErrorBoundary from "@/shared/components/AppErrorBoundary.vue";
import EvidenceDrawer from "@/modules/workspace/components/EvidenceDrawer.vue";
import Toast from "@/modules/workspace/components/Toast.vue";
import UserDropdown from "./components/UserDropdown.vue";
import { RouteNames } from "./router/routes.config";
import {
  MODULE_MANIFESTS,
  getManifestByRoute,
  getCategoryNav,
} from "./router/manifest";
import { hasAnyRole } from "@/shared/auth";

const route = useRoute();
const router = useRouter();
const ui = useUiStore();
const endpoints = useEndpointsStore();

// 判定当前所处的大区域：功能区 (Workspace) vs 后台区 (Console)
const currentArea = computed<"workspace" | "console" | "directory">(() => {
  if (route.path === "/directory") return "directory";
  if (route.path.startsWith("/workspace")) return "workspace";
  return "console";
});

// 纯解耦导航集：功能区仅包含工作台，后台区仅包含管控与运维（按 RBAC 角色过滤）
const workspaceNav = computed(() => getCategoryNav("workspace").filter((i) => hasAnyRole(i.roles)));
const consoleLayersNav = computed(() => getCategoryNav("console").filter((i) => hasAnyRole(i.roles)));
const observabilityNav = computed(() =>
  getCategoryNav("observability").filter((i) => i.path !== "/directory" && hasAnyRole(i.roles)),
);

function isActive(path: string) {
  if (path === "/") return route.path === "/";
  return route.path === path || route.path.startsWith(`${path}/`);
}

// 动态面包屑解析，零写死 if-else
const currentBreadcrumb = computed(() => getManifestByRoute(route));

// 区域快速切换方法
function jumpToOppositeArea() {
  if (currentArea.value === "workspace") {
    router.push({ name: RouteNames.CONSOLE_L1 });
  } else {
    router.push({ name: RouteNames.WORKSPACE_RAG });
  }
}

function jumpToDirectory() {
  router.push({ name: RouteNames.SERVICE_DIRECTORY });
}

onMounted(() => ui.applyTheme());
</script>

<template>
  <!-- 登录/注册页：全屏独立布局，不套 host 侧栏壳 -->
  <div v-if="route.path === '/login' || route.path === '/register'" class="h-screen w-screen">
    <router-view />
  </div>
  <div
    v-else
    class="flex h-screen max-h-screen w-screen max-w-full overflow-hidden font-sans select-none"
    :style="{ background: 'var(--bg)', color: 'var(--text)' }"
  >
    <a href="#main-content" class="gh-skip-link">跳到主内容</a>
    <!-- 分区分立的主侧边栏（功能区与后台区分开展示，绝不全堆叠） -->
    <aside
      class="flex h-full shrink-0 flex-col border-r transition-all duration-200 z-20 overflow-hidden"
      :style="{
        width: ui.state.sidebarCollapsed ? '56px' : '246px',
        borderColor: 'var(--border)',
        background: 'var(--panel)',
      }"
    >
      <!-- 品牌栏与当前区域标识 -->
      <div
        class="flex h-13 items-center justify-between border-b px-3.5 shrink-0"
        :style="{ borderColor: 'var(--border)' }"
      >
        <div
          class="flex items-center gap-2.5 overflow-hidden cursor-pointer"
          :title="currentArea === 'workspace' ? '当前：AI 业务工作台' : '当前：系统管控中心'"
          @click="jumpToDirectory"
        >
          <div
            class="flex h-7 w-7 items-center justify-center rounded-md text-white shadow-sm shrink-0"
            :class="currentArea === 'workspace' ? 'bg-blue-600' : 'bg-amber-600'"
          >
            <POcticon :name="currentArea === 'workspace' ? 'zap' : 'tools'" :size="16" />
          </div>
          <div v-if="!ui.state.sidebarCollapsed" class="min-w-0">
            <div class="truncate text-xs font-bold tracking-tight">
              {{ currentArea === "workspace" ? "AI 业务工作台" : "系统管控中心" }}
            </div>
            <div class="truncate text-micro" :style="{ color: 'var(--muted)' }">
              {{ currentArea === "workspace" ? "前台智能创作端" : "L0-L5 微服务治理端" }}
            </div>
          </div>
        </div>
      </div>

      <!-- 侧边栏导航滚动区（按当前区域严格隔离展示） -->
      <nav class="flex-1 overflow-y-auto p-2.5 space-y-4 min-w-0" aria-label="主导航">
        <!-- 模式 A：若处于「功能区 / AI 业务工作台」，仅展示工作台专属模块 -->
        <div v-if="currentArea === 'workspace'">
          <div
            v-if="!ui.state.sidebarCollapsed"
            class="px-2 pb-1.5 text-meta font-bold uppercase tracking-wider text-blue-400 flex items-center justify-between"
          >
            <span>🚀 业务应用</span>
            <span class="text-nano rounded px-1 py-0.2 bg-blue-500/10 border border-blue-500/20">功能区</span>
          </div>

          <div class="space-y-1">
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
              :aria-current="isActive(item.path) ? 'page' : undefined"
              @click="router.push(item.path)"
            >
              <div class="flex items-center gap-2 min-w-0 flex-1 overflow-hidden">
                <POcticon :name="item.icon" :size="14" class="shrink-0" :style="{ color: isActive(item.path) ? 'var(--accent)' : 'inherit' }" />
                <span v-if="!ui.state.sidebarCollapsed" class="truncate min-w-0">{{ item.title }}</span>
              </div>
              <span
                v-if="!ui.state.sidebarCollapsed && item.badge"
                class="text-micro rounded px-1.5 py-0.5 shrink-0 whitespace-nowrap leading-none font-medium ml-1.5"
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

        <!-- 模式 B：若处于「后台区 / 系统管控治理中心」，仅展示微服务管控与运维 -->
        <div v-else-if="currentArea === 'console'" class="space-y-4">
          <!-- 微服务分层管控群 -->
          <div>
            <div
              v-if="!ui.state.sidebarCollapsed"
              class="px-2 pb-1.5 text-meta font-bold uppercase tracking-wider text-amber-400 flex items-center justify-between"
            >
              <span>🛠️ 微服务治理</span>
              <span class="text-nano rounded px-1 py-0.2 bg-amber-500/10 border border-amber-500/20">后台区</span>
            </div>

            <div class="space-y-0.5">
              <button
                v-for="item in consoleLayersNav"
                :key="item.id"
                class="flex w-full items-center justify-between rounded-md px-2.5 py-1.5 text-xs transition cursor-pointer"
                :style="{
                  background: isActive(item.path) ? 'var(--panel2)' : 'transparent',
                  color: isActive(item.path) ? 'var(--text)' : 'var(--muted)',
                  fontWeight: isActive(item.path) ? '600' : 'normal',
                }"
                :title="item.title"
                :aria-current="isActive(item.path) ? 'page' : undefined"
                @click="router.push(item.path)"
              >
                <div class="flex items-center gap-2 min-w-0">
                  <span
                    class="inline-block h-1.5 w-1.5 shrink-0 rounded-full"
                    :style="{ background: isActive(item.path) ? 'var(--warning)' : 'var(--border)' }"
                  />
                  <span v-if="!ui.state.sidebarCollapsed" class="truncate">{{ item.title }}</span>
                  <span v-else class="font-mono text-micro uppercase">{{ item.id }}</span>
                </div>
                <span v-if="!ui.state.sidebarCollapsed && item.endpointKey" class="font-mono text-micro opacity-60">
                  :{{ endpoints.endpoints[item.endpointKey]?.split(':').pop() }}
                </span>
              </button>
            </div>
          </div>

          <!-- 全局运维与观测 -->
          <div>
            <div
              v-if="!ui.state.sidebarCollapsed"
              class="px-2 pb-1 text-meta font-bold uppercase tracking-wider text-muted"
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
                :aria-current="isActive(item.path) ? 'page' : undefined"
                @click="router.push(item.path)"
              >
                <POcticon :name="item.icon" :size="14" />
                <span v-if="!ui.state.sidebarCollapsed" class="truncate">{{ item.title }}</span>
              </button>
            </div>
          </div>
        </div>

        <!-- 模式 C：处于目录总表 (/directory) 时，展示快捷锚点 -->
        <div v-else class="space-y-2 text-xs">
          <div v-if="!ui.state.sidebarCollapsed" class="px-2 text-meta font-bold text-emerald-400">
            🧭 全局功能目录导航
          </div>
          <button
            class="flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-xs text-blue-400 bg-blue-500/10 hover:bg-blue-500/20"
            @click="router.push({ name: RouteNames.WORKSPACE_RAG })"
          >
            <POcticon name="zap" :size="14" />
            <span v-if="!ui.state.sidebarCollapsed">进入业务工作台</span>
          </button>
          <button
            class="flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-xs text-amber-400 bg-amber-500/10 hover:bg-amber-500/20"
            @click="router.push({ name: RouteNames.CONSOLE_L1 })"
          >
            <POcticon name="tools" :size="14" />
            <span v-if="!ui.state.sidebarCollapsed">进入系统管控中心</span>
          </button>
        </div>
      </nav>

      <!-- 侧边栏底脚操作区：【核心跳转按键】（跨区跳转与跳转到单独的列表上分开两个区） -->
      <div class="border-t p-2.5 space-y-1.5 shrink-0" :style="{ borderColor: 'var(--border)' }">
        <!-- 跳转到单独的服务总目录列表按键 -->
        <button
          type="button"
          class="flex w-full items-center gap-2 rounded-md border px-2.5 py-1.5 text-xs font-medium transition cursor-pointer"
          :style="{
            borderColor: 'var(--border)',
            background: route.path === '/directory' ? 'var(--panel2)' : 'transparent',
            color: route.path === '/directory' ? 'var(--accent)' : 'var(--text)',
          }"
          title="跳转到单独的服务与功能目录列表"
          @click="jumpToDirectory"
        >
          <POcticon name="apps" :size="13" class="text-emerald-400 shrink-0" />
          <span v-if="!ui.state.sidebarCollapsed" class="truncate font-semibold">
            全部功能目录列表
          </span>
        </button>

        <!-- 切换另一大区域的跳转按键（用于功能区和后台区彻底分开） -->
        <button
          type="button"
          class="flex w-full items-center gap-2 rounded-md border px-2.5 py-1.5 text-xs font-medium transition cursor-pointer"
          :style="{
            borderColor: 'var(--border)',
            background: 'var(--panel2)',
            color: currentArea === 'workspace' ? 'var(--warning)' : 'var(--accent)',
          }"
          :title="currentArea === 'workspace' ? '切换至后台系统管控治理中心' : '切换至前台 AI 业务工作台'"
          @click="jumpToOppositeArea"
        >
          <POcticon :name="currentArea === 'workspace' ? 'tools' : 'zap'" :size="13" class="shrink-0" />
          <span v-if="!ui.state.sidebarCollapsed" class="truncate">
            {{ currentArea === "workspace" ? "切至管控中心 →" : "切至工作台 →" }}
          </span>
        </button>

        <!-- 侧栏收缩按键 -->
        <button
          type="button"
          class="gh-btn gh-btn-ghost w-full justify-start text-xs !py-1"
          :aria-label="ui.state.sidebarCollapsed ? '展开侧栏' : '折叠侧栏'"
          @click="ui.toggleSidebar()"
        >
          <POcticon name="sidebar-collapse" :size="13" />
          <span v-if="!ui.state.sidebarCollapsed">
            {{ ui.state.sidebarCollapsed ? "展开侧栏" : "折叠侧栏" }}
          </span>
        </button>
      </div>
    </aside>

    <!-- 右侧主体内容容器（顶层 z 上下文保证弹窗绝不被遮挡） -->
    <div class="flex min-w-0 flex-1 flex-col h-full max-h-screen relative overflow-visible">
      <!-- 统一极简顶栏（z-50 + overflow-visible 确保下拉菜单绝对在最顶层且绝不被裁剪） -->
      <header
        class="relative z-50 overflow-visible flex h-13 shrink-0 items-center justify-between border-b px-5"
        :style="{ borderColor: 'var(--border)', background: 'var(--panel)' }"
      >
        <!-- 左侧：面包屑导航（纯净极简，根据路由自动派生） -->
        <div class="flex min-w-0 items-center gap-2 text-xs">
          <span class="shrink-0" :style="{ color: 'var(--muted)' }">{{ currentBreadcrumb.section }}</span>
          <span class="shrink-0" :style="{ color: 'var(--muted)' }">/</span>
          <span class="truncate font-semibold text-sm" :style="{ color: 'var(--text)' }">
            {{ currentBreadcrumb.title }}
          </span>
        </div>

        <!-- 右侧：独立操作区（独立毛玻璃开关按键 + 亮暗主题按键 + 用户下拉菜单） -->
        <div class="flex items-center gap-2.5 shrink-0">
          <!-- 独立开启/关闭毛玻璃特效的开关按键（满足用户明确指出的“多一个开启毛玻璃的按钮”） -->
          <button
            type="button"
            class="flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-medium transition cursor-pointer select-none"
            :style="{
              borderColor: ui.state.glass ? 'rgba(56, 189, 248, 0.4)' : 'var(--border)',
              background: ui.state.glass ? 'rgba(56, 189, 248, 0.12)' : 'transparent',
              color: ui.state.glass ? 'var(--accent-sky)' : 'var(--muted)',
            }"
            :title="ui.state.glass ? '点击关闭毛玻璃半透明特效' : '点击开启毛玻璃半透明特效'"
            @click="ui.toggleGlass()"
          >
            <POcticon name="sparkles" :size="13" />
            <span>毛玻璃: {{ ui.state.glass ? "开" : "关" }}</span>
          </button>

          <!-- 亮色与暗色模式切换按键 -->
          <button
            type="button"
            class="flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-medium transition cursor-pointer select-none"
            :style="{ borderColor: 'var(--border)', background: 'transparent', color: 'var(--text)' }"
            :title="ui.state.theme === 'dark' ? '切换为明亮模式' : '切换为暗黑模式'"
            @click="ui.toggleTheme()"
          >
            <POcticon :name="ui.state.theme === 'dark' ? 'moon' : 'sun'" :size="13" />
            <span>{{ ui.state.theme === "dark" ? "暗黑" : "明亮" }}</span>
          </button>

          <!-- 用户头像与完整下拉列表（内容丰富，绝不空白，支持跳转与登录切换） -->
          <UserDropdown />
        </div>
      </header>

      <!-- 路由页面主体容器（内部滚动，低层级 z-0，防止遮挡顶栏弹窗） -->
      <main
        id="main-content"
        tabindex="-1"
        class="min-w-0 flex-1 p-5 overflow-y-auto overflow-x-hidden max-w-full relative z-0"
      >
        <AppErrorBoundary>
          <router-view />
        </AppErrorBoundary>
      </main>
    </div>

    <!-- 全局证据溯源抽屉（任意页面唤起） -->
    <EvidenceDrawer />

    <!-- 全局通知 Toast 浮层 -->
    <Toast />
  </div>
</template>
