<script setup lang="ts">
import { computed, onMounted, reactive, ref } from "vue";
import { apiRequest, errorMessage } from "@/shared/api/client";
import PBadge from "@/shared/primer/PBadge.vue";
import PButton from "@/shared/primer/PButton.vue";
import PCard from "@/shared/primer/PCard.vue";
import PFormField from "@/shared/primer/PFormField.vue";
import PToggle from "@/shared/primer/PToggle.vue";
import { useCredentialsStore, useEndpointsStore } from "@/shared/stores/env";

const endpoints = useEndpointsStore();
const credentials = useCredentialsStore();
const api = (path: string, opts: Record<string, any> = {}) =>
  apiRequest(endpoints.endpoints.l4, path, { token: credentials.credentials.l4, ...opts });

const spaces = ref<any[]>([]);
const selectedSpaceIds = ref<string[]>([]);
const query = ref("退款多久到账");
const topK = ref(5);
const loading = ref(false);
const error = ref("");
const hits = ref<any[]>([]);

const qaQuery = ref("");
const qaLoading = ref(false);
const qaError = ref("");
const qaResult = ref<any>(null);

const qaMode = ref(false);

function toggleSpace(id: string) {
  if (selectedSpaceIds.value.includes(id)) {
    selectedSpaceIds.value = selectedSpaceIds.value.filter((s) => s !== id);
  } else {
    selectedSpaceIds.value = [...selectedSpaceIds.value, id];
  }
}

async function loadSpaces() {
  try {
    const data = await api("/v1/spaces");
    spaces.value = data.spaces || [];
    if (!selectedSpaceIds.value.length && spaces.value.length) {
      selectedSpaceIds.value = [spaces.value[0].id];
    }
  } catch (err) {
    error.value = errorMessage(err);
  }
}

function highlight(content: string, q: string): { text: string; hit: boolean }[] {
  const terms = Array.from(
    new Set(
      q
        .split(/[\s,，。；;!?！？、/|()（）[\]{}"']+/)
        .map((t) => t.trim())
        .filter((t) => t.length > 0),
    ),
  ).sort((a, b) => b.length - a.length);
  if (!terms.length) return [{ text: content, hit: false }];
  const escaped = terms.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const re = new RegExp(`(${escaped.join("|")})`, "gi");
  const out: { text: string; hit: boolean }[] = [];
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(content)) !== null) {
    if (m.index > last) out.push({ text: content.slice(last, m.index), hit: false });
    out.push({ text: m[0], hit: true });
    last = m.index + m[0].length;
    if (m[0].length === 0) re.lastIndex += 1;
  }
  if (last < content.length) out.push({ text: content.slice(last), hit: false });
  return out;
}

function scoreTone(score: number) {
  if (score >= 0.7) return "success";
  if (score >= 0.4) return "info";
  return "neutral";
}

async function search() {
  if (!query.value.trim()) {
    error.value = "请输入检索查询";
    return;
  }
  loading.value = true;
  error.value = "";
  try {
    const body: Record<string, any> = { query: query.value, top_k: Number(topK.value) };
    if (selectedSpaceIds.value.length) body.space_ids = selectedSpaceIds.value;
    const data = await api("/v1/spaces/search", { method: "POST", body });
    hits.value = data.hits || [];
  } catch (err) {
    error.value = errorMessage(err);
    hits.value = [];
  } finally {
    loading.value = false;
  }
}

async function runQa() {
  if (!qaQuery.value.trim()) {
    qaError.value = "请输入问题";
    return;
  }
  qaLoading.value = true;
  qaError.value = "";
  qaResult.value = null;
  try {
    const body: Record<string, any> = {
      query: qaQuery.value,
      space_ids: selectedSpaceIds.value,
      top_k: Number(topK.value),
    };
    qaResult.value = await api("/v1/apps/rag/query", {
      method: "POST",
      body,
      timeoutMs: 300000,
    });
  } catch (err) {
    qaError.value = errorMessage(err);
  } finally {
    qaLoading.value = false;
  }
}

function renderAnswer(result: any): string {
  const ans = result?.answer;
  if (ans === null || ans === undefined) return "";
  if (typeof ans === "string") return ans;
  try {
    return JSON.stringify(ans, null, 2);
  } catch {
    return String(ans);
  }
}

const selectedSummary = computed(() =>
  selectedSpaceIds.value.length ? `${selectedSpaceIds.value.length} 个空间` : "全部空间",
);

onMounted(() => void loadSpaces());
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
