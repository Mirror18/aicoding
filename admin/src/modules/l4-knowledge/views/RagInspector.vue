<script setup lang="ts">
import { useRagInspector } from "../composables/useRagInspector";
import { highlightTerms, scoreTone, renderAnswer } from "../domain/rag.entity";
import PBadge from "@/shared/primer/PBadge.vue";
import PButton from "@/shared/primer/PButton.vue";
import PCard from "@/shared/primer/PCard.vue";
import PFormField from "@/shared/primer/PFormField.vue";
import PToggle from "@/shared/primer/PToggle.vue";

const {
  spaces, selectedSpaceIds, query, topK, loading, error, hits,
  qaQuery, qaLoading, qaError, qaResult, qaMode, selectedSummary,
  toggleSpace, search, runQa,
} = useRagInspector();
const highlight = highlightTerms;
</script>

<template>
  <div class="space-y-4">
    <PCard title="检索调试台（RAG Inspector）" subtitle="POST /v1/spaces/search · 查看向量检索召回的 Top-K 切块、相似度打分（融合 / Dense / BM25）与原文高亮">
      <div class="space-y-3">
        <div>
          <div class="gh-label">目标空间（不选则检索全部）· 当前：{{ selectedSummary }}</div>
          <div class="flex flex-wrap gap-1.5">
            <button
              v-for="s in spaces"
              :key="s.id"
              class="gh-btn gh-btn-sm"
              :class="selectedSpaceIds.includes(s.id) ? 'gh-btn-accent' : ''"
              @click="toggleSpace(s.id)"
            >
              {{ s.name }} <span class="gh-mono opacity-75">{{ s.stats?.chunks ?? 0 }} chunks</span>
            </button>
            <span v-if="!spaces.length" class="gh-subtitle">尚未创建知识空间</span>
          </div>
        </div>
        <div class="grid gap-3 md:grid-cols-[minmax(0,1fr)_120px_140px]">
          <PFormField label="检索查询 query">
            <input v-model="query" class="gh-input" placeholder="输入查询语句…" @keyup.enter="search()" />
          </PFormField>
          <PFormField label="Top-K">
            <input v-model.number="topK" type="number" min="1" max="50" class="gh-input" />
          </PFormField>
          <div class="flex items-end">
            <PButton variant="accent" :loading="loading" class="w-full" @click="search()">执行混合检索</PButton>
          </div>
        </div>
        <div v-if="error" class="gh-error-box">{{ error }}</div>
      </div>
    </PCard>

    <PCard v-if="hits.length" title="召回切片（Top-K）" :subtitle="`query=${query} · ${hits.length} hits`">
      <div class="space-y-2">
        <div
          v-for="(h, idx) in hits"
          :key="h.chunk_id || idx"
          class="rounded-md border p-3"
          style="border-color: var(--border); background: var(--bg)"
        >
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div class="flex min-w-0 flex-wrap items-center gap-1.5 text-xs">
              <PBadge tone="info">#{{ idx + 1 }}</PBadge>
              <PBadge :tone="scoreTone(Number(h.score))">score {{ Number(h.score).toFixed(4) }}</PBadge>
              <span class="gh-mono gh-muted">dense={{ Number(h.dense_score).toFixed(4) }}</span>
              <span class="gh-mono gh-muted">bm25={{ Number(h.bm25_score).toFixed(4) }}</span>
              <span class="gh-mono truncate" :title="h.uri">{{ h.uri }}</span>
              <span v-if="h.line_start" class="gh-mono gh-muted">L{{ h.line_start }}–{{ h.line_end }}</span>
            </div>
            <span class="gh-mono text-[10px] gh-muted">{{ h.chunk_id }} · space={{ h.space_id }}</span>
          </div>
          <pre class="gh-code mt-2 max-h-60"><template v-for="(seg, i) in highlight(h.content || '', query)" :key="i"><mark v-if="seg.hit" style="background: var(--warning-bg); color: var(--warning); border-radius: 2px">{{ seg.text }}</mark><template v-else>{{ seg.text }}</template></template></pre>
        </div>
      </div>
    </PCard>
    <PCard v-else title="召回切片">
      <div class="gh-empty">输入查询后点击「执行混合检索」，结果将在此展示</div>
    </PCard>

    <PCard title="跨空间 RAG 问答测试" subtitle="POST /v1/apps/rag/query · 同步执行并返回引用与用量">
      <template #actions>
        <PToggle v-model="qaMode" label="展开/收起" />
      </template>
      <div v-if="qaMode" class="space-y-3">
        <div class="grid gap-3 md:grid-cols-[minmax(0,1fr)_160px]">
          <PFormField label="问题 query">
            <input v-model="qaQuery" class="gh-input" placeholder="基于所选空间提问…" @keyup.enter="runQa()" />
          </PFormField>
          <div class="flex items-end">
            <PButton variant="accent" :loading="qaLoading" class="w-full" @click="runQa()">发起 RAG 问答</PButton>
          </div>
        </div>
        <div v-if="qaError" class="gh-error-box">{{ qaError }}</div>
        <div v-if="qaResult" class="space-y-2">
          <div class="flex flex-wrap gap-2">
            <PBadge :tone="qaResult.status === 'completed' ? 'success' : 'warning'">{{ qaResult.status }}</PBadge>
            <PBadge>{{ qaResult.task_id }}</PBadge>
            <PBadge v-if="qaResult.trace_id">trace={{ qaResult.trace_id }}</PBadge>
            <PBadge v-if="qaResult.usage">tokens={{ qaResult.usage.total_tokens }} · cost=${{ qaResult.usage.cost_usd }}</PBadge>
          </div>
          <div class="gh-label">回答</div>
          <pre class="gh-code max-h-72">{{ renderAnswer(qaResult) }}</pre>
          <div v-if="qaResult.citations?.length" class="gh-label">引用（{{ qaResult.citations.length }}）</div>
          <div v-for="(c, idx) in qaResult.citations || []" :key="idx" class="rounded-md border p-2 text-xs" style="border-color: var(--border)">
            <div class="flex flex-wrap items-center gap-2">
              <PBadge tone="info">#{{ idx + 1 }}</PBadge>
              <span class="gh-mono">{{ c.uri }}</span>
              <span class="gh-mono gh-muted">confidence={{ c.confidence }}</span>
            </div>
            <pre class="gh-code mt-1 max-h-40">{{ c.snippet || c.quote || JSON.stringify(c, null, 2) }}</pre>
          </div>
        </div>
      </div>
    </PCard>
  </div>
</template>
