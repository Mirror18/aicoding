<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, watch } from "vue";
import {
  activeCitation,
  closeDrawer,
  openCitation,
  shiftCitation,
  workspaceStore,
} from "../store";

const citations = computed(() => workspaceStore.drawer.citations);
const active = computed(() => activeCitation.value);
const evidence = computed(() => active.value?.evidence || null);

const sourceLabel: Record<string, string> = {
  web_url: "网页抓取快照",
  code_file: "代码仓库源码",
  doc_chunk: "知识库切片",
};

function lineLabel(lineStart?: number | null, lineEnd?: number | null) {
  if (!lineStart) return "";
  return lineEnd && lineEnd !== lineStart ? `L${lineStart}-L${lineEnd}` : `L${lineStart}`;
}

function onKeydown(event: KeyboardEvent) {
  if (!workspaceStore.drawer.open) return;
  if (event.key === "Escape") closeDrawer();
  else if (event.key === "ArrowLeft") shiftCitation(-1);
  else if (event.key === "ArrowRight") shiftCitation(1);
}

watch(
  () => workspaceStore.drawer.open,
  (open) => {
    document.body.style.overflow = open ? "hidden" : "";
  },
);

onMounted(() => window.addEventListener("keydown", onKeydown));
onBeforeUnmount(() => {
  window.removeEventListener("keydown", onKeydown);
  document.body.style.overflow = "";
});
</script>

<template>
  <div>
    <!-- 遮罩 -->
    <div
      v-if="workspaceStore.drawer.open"
      class="fixed inset-0 z-40 bg-black/50 backdrop-blur-xs transition-opacity"
      @click="closeDrawer"
    />

    <!-- 侧边抽屉面板 -->
    <aside
      role="dialog"
      aria-modal="true"
      aria-label="证据溯源抽屉"
      class="fixed right-0 top-0 z-50 flex h-full w-full max-w-xl transform flex-col overflow-y-auto border-l shadow-2xl transition-transform duration-200 ease-out"
      :class="workspaceStore.drawer.open ? 'translate-x-0' : 'translate-x-full'"
      :style="{ background: 'var(--panel)', borderColor: 'var(--border)' }"
    >
      <header
        class="sticky top-0 z-10 flex items-center justify-between border-b px-5 py-3"
        :style="{ background: 'var(--panel)', borderColor: 'var(--border)' }"
      >
        <div>
          <h3 class="text-sm font-semibold" :style="{ color: 'var(--text)' }">证据真实来源溯源</h3>
          <p class="text-xs" :style="{ color: 'var(--muted)' }">
            共 {{ citations.length }} 条证据快照 · 原文不可篡改 · ←/→ 切换 · Esc 退出
          </p>
        </div>
        <button type="button" class="gh-btn gh-btn-ghost gh-btn-sm" @click="closeDrawer">
          ✕ 关闭
        </button>
      </header>

      <!-- 证据标号横条 -->
      <div
        class="flex flex-wrap items-center gap-1.5 border-b px-5 py-2.5"
        :style="{ borderColor: 'var(--border)', background: 'var(--panel2)' }"
      >
        <button
          v-for="c in citations"
          :key="c.citation_index"
          type="button"
          class="inline-flex items-center rounded-md px-2.5 py-1 text-xs font-semibold transition cursor-pointer"
          :class="[
            c.citation_index === workspaceStore.drawer.activeIndex
              ? 'bg-blue-600 text-white ring-1 ring-blue-400'
              : c.is_verified
                ? 'bg-slate-700/50 text-slate-200 hover:bg-slate-600/50'
                : 'bg-amber-500/20 text-amber-300 border border-amber-500/40',
          ]"
          @click="openCitation(c.citation_index)"
        >
          [{{ c.citation_index }}]
          <span v-if="!c.is_verified" class="ml-1 text-[10px] text-amber-400">未验证</span>
        </button>
        <span v-if="citations.length === 0" class="text-xs" :style="{ color: 'var(--muted)' }">
          当前任务未产生结构化引用
        </span>
      </div>

      <!-- 激活证据正文详情 -->
      <div v-if="active && evidence" class="space-y-4 p-5 text-xs">
        <div class="flex flex-wrap items-center gap-2">
          <span class="rounded bg-blue-500/20 px-2 py-0.5 font-bold text-blue-400 border border-blue-500/40">
            [{{ active.citation_index }}]
          </span>
          <span class="rounded px-2 py-0.5 font-medium" :style="{ background: 'var(--panel2)', color: 'var(--muted)' }">
            {{ sourceLabel[evidence.source_type] || evidence.source_type }}
          </span>
          <span
            class="rounded px-2 py-0.5 font-semibold"
            :class="active.is_verified ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30' : 'bg-amber-500/15 text-amber-400 border border-amber-500/30'"
          >
            {{ active.is_verified ? "已通过反幻觉校验" : "待人工复核" }}
          </span>
          <span class="font-mono" :style="{ color: 'var(--muted)' }">
            置信度: {{ (evidence.confidence ?? 1).toFixed(2) }}
          </span>
        </div>

        <div>
          <div class="font-semibold text-sm" :style="{ color: 'var(--text)' }">
            {{ evidence.title || evidence.uri }}
          </div>
          <a
            v-if="evidence.uri.startsWith('http')"
            :href="evidence.uri"
            target="_blank"
            rel="noreferrer"
            class="mt-0.5 block truncate font-mono text-blue-400 hover:underline"
          >
            {{ evidence.uri }}
          </a>
          <span v-else class="mt-0.5 block truncate font-mono" :style="{ color: 'var(--muted)' }">
            {{ evidence.uri }} {{ lineLabel(evidence.line_start, evidence.line_end) }}
          </span>
        </div>

        <div v-if="active.claim_text" class="rounded-md border p-3" :style="{ background: 'var(--panel2)', borderColor: 'var(--border)' }">
          <div class="mb-1 font-semibold text-[11px]" :style="{ color: 'var(--muted)' }">报告中的主张陈述 (Claim):</div>
          <div class="italic" :style="{ color: 'var(--text)' }">"{{ active.claim_text }}"</div>
        </div>

        <div>
          <div class="mb-1.5 font-semibold text-[11px]" :style="{ color: 'var(--muted)' }">
            证据切片原文快照 (Raw Snippet):
          </div>
          <pre
            class="max-h-96 overflow-auto whitespace-pre-wrap rounded-md border p-3 font-mono text-xs leading-relaxed"
            :style="{ background: 'var(--bg)', borderColor: 'var(--border)', color: 'var(--text)' }"
          >{{ evidence.snippet }}</pre>
        </div>

        <div class="flex flex-wrap gap-2 text-[11px]" :style="{ color: 'var(--muted)' }">
          <span v-if="evidence.space_id">空间: {{ evidence.space_id }}</span>
          <span v-if="evidence.chunk_id">切片 ID: {{ evidence.chunk_id }}</span>
        </div>
      </div>

      <div v-else class="p-8 text-center text-xs" :style="{ color: 'var(--muted)' }">
        请在顶部点击具体证据编号查看原文详情
      </div>
    </aside>
  </div>
</template>
