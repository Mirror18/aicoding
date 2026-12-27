<script setup lang="ts">
import { computed, onMounted } from "vue";
import { useRoute, useRouter } from "vue-router";
import { LAYER_LABELS, useEndpointsStore } from "./stores/env";
import { useUiStore } from "./stores/ui";
import POcticon from "@/shared/primer/POcticon.vue";
import EvidenceDrawer from "@/modules/workspace/components/EvidenceDrawer.vue";
import Toast from "@/modules/workspace/components/Toast.vue";

const route = useRoute();
const router = useRouter();
const ui = useUiStore();
const endpoints = useEndpointsStore();

const workspaceNav = [
  { path: "/workspace/rag", label: "多空间 RAG 问答", icon: "comment-discussion", badge: "对话" },
  { path: "/workspace/research", label: "Deep Research 研究室", icon: "search", badge: "深度" },
  { path: "/workspace/coding", label: "Coding Agent 编程台", icon: "code", badge: "审批" },
  { path: "/workspace/playground", label: "模型调试游乐场", icon: "play", badge: "直连" },
];

const layers = ["l4", "l3", "l2", "l1", "l0", "l5"];

const hostNav = [
  { path: "/", label: "全景微服务拓扑", icon: "layers" },
  { path: "/traces", label: "全链路分布式 Trace", icon: "activity" },
  { path: "/ops", label: "全局运维与健康巡检", icon: "terminal" },
  { path: "/settings", label: "服务端口与凭据配置", icon: "gear" },
];

function isActive(prefix: string) {
  if (prefix === "/") return route.path === "/";
  return route.path === prefix || route.path.startsWith(`${prefix}/`);
}

const currentBreadcrumb = computed(() => {
  if (route.path.startsWith("/workspace/rag")) return { section: "AI 业务工作台", title: "多空间 RAG 智能问答" };
  if (route.path.startsWith("/workspace/research")) return { section: "AI 业务工作台", title: "Deep Research 深度研究室" };
  if (route.path.startsWith("/workspace/coding")) return { section: "AI 业务工作台", title: "Coding Agent 智能编程工作台" };
  if (route.path.startsWith("/workspace/playground")) return { section: "AI 业务工作台", title: "统一模型调试游乐场" };
  if (route.path.startsWith("/traces")) return { section: "全局观测与运维", title: "全链路分布式 Trace 中心" };
  if (route.path.startsWith("/ops")) return { section: "全局观测与运维", title: "全局微服务运维控制台" };
  if (route.path.startsWith("/settings")) return { section: "系统配置", title: "微服务端点与凭据配置" };

  const seg = route.path.split("/")[1];
  if (LAYER_LABELS[seg]) {
    return { section: "系统管控中心", title: LAYER_LABELS[seg] };
  }
  return { section: "总控面板", title: "全景微服务拓扑" };
});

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
        <div class="flex items-center gap-2.5 overflow-hidden cursor-pointer" @click="router.push('/workspace/rag')">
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
        <!-- 分组 1：AI 业务工作台（前台使用端） -->
        <div>
          <div
            v-if="!ui.state.sidebarCollapsed"
            class="px-2.5 pb-1.5 text-[11px] font-bold uppercase tracking-wider text-blue-400 flex items-center justify-between"
          >
            <span>🚀 AI 业务工作台</span>
            <span class="text-[9px] rounded px-1 py-0.2 bg-blue-500/10 border border-blue-500/20">前台使用</span>
          </div>

          <div class="space-y-0.5">
            <button
              v-for="item in workspaceNav"
              :key="item.path"
              class="flex w-full items-center justify-between rounded-md px-2.5 py-2 text-xs transition cursor-pointer"
              :style="{
                background: isActive(item.path) ? 'var(--panel2)' : 'transparent',
                color: isActive(item.path) ? 'var(--text)' : 'var(--muted)',
                fontWeight: isActive(item.path) ? '600' : 'normal',
                border: isActive(item.path) ? '1px solid var(--border)' : '1px solid transparent',
              }"
              :title="item.label"
              @click="router.push(item.path)"
            >
              <div class="flex items-center gap-2.5 min-w-0">
                <POcticon :name="item.icon" :size="14" :style="{ color: isActive(item.path) ? 'var(--accent)' : 'inherit' }" />
                <span v-if="!ui.state.sidebarCollapsed" class="truncate">{{ item.label }}</span>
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

        <!-- 分组 2：系统管控中心（后台管理端） -->
        <div>
          <div
            v-if="!ui.state.sidebarCollapsed"
            class="px-2.5 pb-1.5 text-[11px] font-bold uppercase tracking-wider flex items-center justify-between"
            :style="{ color: 'var(--muted)' }"
          >
            <span>🛠️ 系统管控中心</span>
            <span class="text-[9px] rounded px-1 py-0.2" :style="{ background: 'var(--panel2)' }">后台治理</span>
          </div>

          <div class="space-y-0.5">
            <button
              v-for="layer in layers"
              :key="layer"
              class="flex w-full items-center justify-between rounded-md px-2.5 py-1.5 text-xs transition cursor-pointer"
              :style="{
                background: isActive(`/${layer}`) ? 'var(--panel2)' : 'transparent',
                color: isActive(`/${layer}`) ? 'var(--text)' : 'var(--muted)',
                fontWeight: isActive(`/${layer}`) ? '600' : 'normal',
              }"
              :title="`${LAYER_LABELS[layer]} (${endpoints.endpoints[layer]})`"
              @click="router.push(`/${layer}`)"
            >
              <div class="flex items-center gap-2 min-w-0">
                <span
                  class="inline-block h-1.5 w-1.5 shrink-0 rounded-full"
                  :style="{ background: isActive(`/${layer}`) ? 'var(--accent)' : 'var(--border)' }"
                />
                <span v-if="!ui.state.sidebarCollapsed" class="truncate">{{ LAYER_LABELS[layer] }}</span>
                <span v-else class="font-mono text-[10px] uppercase">{{ layer }}</span>
              </div>
              <span v-if="!ui.state.sidebarCollapsed" class="font-mono text-[10px] opacity-60">
                :{{ endpoints.endpoints[layer]?.split(':').pop() }}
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
              v-for="item in hostNav"
              :key="item.path"
              class="flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-xs transition cursor-pointer"
              :style="{
                background: isActive(item.path) ? 'var(--panel2)' : 'transparent',
                color: isActive(item.path) ? 'var(--text)' : 'var(--muted)',
                fontWeight: isActive(item.path) ? '600' : 'normal',
              }"
              :title="item.label"
              @click="router.push(item.path)"
            >
              <POcticon :name="item.icon" :size="14" />
              <span v-if="!ui.state.sidebarCollapsed" class="truncate">{{ item.label }}</span>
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
        <!-- 面包屑导航 -->
        <div class="flex min-w-0 items-center gap-2 text-xs">
          <span :style="{ color: 'var(--muted)' }">{{ currentBreadcrumb.section }}</span>
          <span :style="{ color: 'var(--muted)' }">/</span>
          <span class="truncate font-semibold text-sm" :style="{ color: 'var(--text)' }">
            {{ currentBreadcrumb.title }}
          </span>
        </div>

        <!-- 顶部操作区 -->
        <div class="flex items-center gap-3">
          <button
            type="button"
            class="gh-btn gh-btn-ghost gh-btn-sm"
            :title="ui.state.theme === 'dark' ? '切换为明亮模式' : '切换为暗黑模式'"
            @click="ui.toggleTheme()"
          >
            {{ ui.state.theme === "dark" ? "☾ 暗黑模式" : "☀ 明亮模式" }}
          </button>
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
