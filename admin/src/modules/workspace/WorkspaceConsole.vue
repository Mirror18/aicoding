<script setup lang="ts">
import { computed } from "vue";
import { useRoute, useRouter } from "vue-router";
import PBadge from "@/shared/primer/PBadge.vue";
import { RouteNames } from "@/shared/router/routes.config";

const workspaceRouteNames = {
  rag: RouteNames.WORKSPACE_RAG,
  research: RouteNames.WORKSPACE_RESEARCH,
  coding: RouteNames.WORKSPACE_CODING,
  playground: RouteNames.WORKSPACE_PLAYGROUND,
} as const;

const route = useRoute();
const router = useRouter();

const tabs = [
  { key: "rag", label: "💡 多空间 RAG 问答", desc: "多空间联合召回 · 混合检索 · 反幻觉引用" },
  { key: "research", label: "🔬 Deep Research 研究室", desc: "递归子问题树 · 联网深度抓取 · 结构化长报告" },
  { key: "coding", label: "💻 Coding Agent 编程台", desc: "代码定位 · Diff 差异比对 · 沙箱测试 · 人工审批" },
  { key: "playground", label: "🎮 模型调试游乐场", desc: "L0/L1 直连 · 多模型切换 · 思考链折叠 · 参数调优" },
];

const activeTab = computed(() => {
  const seg = route.path.split("/")[2] || "rag";
  return seg;
});

function go(key: string) {
  router.push({ name: workspaceRouteNames[key as keyof typeof workspaceRouteNames] });
}
</script>

<template>
  <div class="space-y-4">
    <!-- 工作台顶部横幅 -->
    <div class="flex flex-wrap items-center justify-between gap-3 border-b pb-3" :style="{ borderColor: 'var(--border)' }">
      <div>
        <div class="flex items-center gap-2">
          <h2 class="text-lg font-bold" :style="{ color: 'var(--text)' }">AI 业务工作台</h2>
          <PBadge tone="info">面向使用端</PBadge>
        </div>
        <p class="text-xs mt-0.5" :style="{ color: 'var(--muted)' }">
          聚合 RAG 知识检索问答、Deep Research 长文研究、Coding Agent 代码审查与统一模型游乐场
        </p>
      </div>
    </div>

    <!-- 二级场景导航标签 -->
    <div class="flex flex-wrap gap-1 border-b pb-2" :style="{ borderColor: 'var(--border)' }">
      <button
        v-for="tab in tabs"
        :key="tab.key"
        type="button"
        class="gh-nav-tab"
        :class="{ active: tab.key === activeTab }"
        @click="go(tab.key)"
      >
        {{ tab.label }}
      </button>
    </div>

    <!-- 子页面视图 -->
    <router-view />
  </div>
</template>
