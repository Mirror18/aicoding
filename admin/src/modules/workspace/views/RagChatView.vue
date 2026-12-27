<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import CostMetrics from "../components/CostMetrics.vue";
import StepTimeline from "../components/StepTimeline.vue";
import TaskResultCard from "../components/TaskResultCard.vue";
import {
  cancelCurrentTask,
  notify,
  refreshSpaces,
  startTask,
  workspaceStore,
} from "../store";
import { workspaceApi } from "../api";
import type { RagMessage, RagThread } from "../types";

const query = ref("");
const selectedSpaceIds = ref<string[]>([]);
const topK = ref(5);

const threads = ref<RagThread[]>([]);
const activeThreadId = ref<string | null>(null);
const threadMessages = ref<RagMessage[]>([]);
const loadingMessages = ref(false);

const session = () => workspaceStore.sessions.rag;
const spaces = computed(() => workspaceStore.spaces);

function toggleSpace(id: string) {
  if (selectedSpaceIds.value.includes(id)) {
    selectedSpaceIds.value = selectedSpaceIds.value.filter((s) => s !== id);
  } else {
    selectedSpaceIds.value = [...selectedSpaceIds.value, id];
  }
}

async function loadThreads() {
  try {
    const data = await workspaceApi.listThreads();
    threads.value = data.threads || [];
    if (!activeThreadId.value && threads.value.length > 0) {
      void selectThread(threads.value[0].id);
    }
  } catch {
    /* 忽略线程拉取失败 */
  }
}

async function selectThread(id: string) {
  activeThreadId.value = id;
  loadingMessages.value = true;
  try {
    const data = await workspaceApi.listThreadMessages(id);
    threadMessages.value = data.messages || [];
  } catch (err) {
    notify(`拉取会话消息失败: ${err}`, "warning");
  } finally {
    loadingMessages.value = false;
  }
}

async function createNewThread() {
  try {
    const thread = await workspaceApi.createThread({
      title: "新 RAG 对话",
      selected_space_ids: selectedSpaceIds.value,
    });
    threads.value.unshift(thread);
    activeThreadId.value = thread.id;
    threadMessages.value = [];
    notify("已创建新对话", "success");
  } catch (err) {
    notify(`创建对话失败: ${err}`, "error");
  }
}

async function ask() {
  if (!query.value.trim()) {
    notify("请输入问题", "warning");
    return;
  }
  const q = query.value.trim();
  await startTask("rag", () =>
    workspaceApi.ragQuery({
      query: q,
      space_ids: selectedSpaceIds.value,
      top_k: topK.value,
      async_mode: true,
    }),
  );
  query.value = "";
}

onMounted(() => {
  if (workspaceStore.spaces.length === 0) void refreshSpaces();
  void loadThreads();
});
</script>

<template>
  <div class="space-y-4">
    <!-- 顶部状态与成本指标看板 -->
    <CostMetrics />

    <div class="grid gap-4 lg:grid-cols-3">
      <!-- 主交互工作区 (占2列) -->
      <section class="gh-card lg:col-span-2 space-y-4">
        <div class="flex flex-wrap items-center justify-between gap-2 border-b pb-3" :style="{ borderColor: 'var(--border)' }">
          <div>
            <h3 class="text-base font-semibold" :style="{ color: 'var(--text)' }">多知识空间 RAG 智能问答</h3>
            <p class="text-xs mt-0.5" :style="{ color: 'var(--muted)' }">
              勾选目标空间（未选则自动语义路由）· 混合检索（Dense 向量 + BM25 关键词）· 原文切片反幻觉引用校验
            </p>
          </div>
          <div class="flex items-center gap-2">
            <button
              type="button"
              class="gh-btn gh-btn-sm"
              @click="createNewThread"
            >
              + 新建多轮对话
            </button>
          </div>
        </div>

        <!-- 知识空间选择栏 -->
        <div>
          <div class="mb-1.5 flex items-center justify-between text-xs font-semibold" :style="{ color: 'var(--muted)' }">
            <span>关联知识空间 (已选 {{ selectedSpaceIds.length }}/{{ spaces.length }} 个)</span>
            <span class="text-[11px] opacity-80">未勾选时默认全局智能路由</span>
          </div>

          <div class="flex flex-wrap gap-2">
            <label
              v-for="space in spaces"
              :key="space.id"
              class="flex cursor-pointer items-center gap-2 rounded-md border px-2.5 py-1.5 text-xs transition"
              :style="{
                background: selectedSpaceIds.includes(space.id) ? 'var(--panel2)' : 'var(--bg)',
                borderColor: selectedSpaceIds.includes(space.id) ? 'var(--accent)' : 'var(--border)',
              }"
            >
              <input
                type="checkbox"
                :checked="selectedSpaceIds.includes(space.id)"
                @change="toggleSpace(space.id)"
              />
              <span class="font-medium" :style="{ color: 'var(--text)' }">{{ space.name }}</span>
              <span class="rounded px-1 text-[10px]" :style="{ background: 'var(--panel)', color: 'var(--muted)' }">
                {{ space.space_type }}
              </span>
              <span v-if="space.stats" class="font-mono text-[10px] opacity-75">
                {{ space.stats.chunks }} 切片
              </span>
            </label>

            <span v-if="spaces.length === 0" class="text-xs" :style="{ color: 'var(--muted)' }">
              暂无知识空间，可在后台「L4 知识与应用层」创建并上传文档。
            </span>
          </div>
        </div>

        <!-- 历史多轮对话展示（若存在） -->
        <div v-if="threadMessages.length > 0" class="space-y-3 rounded-md border p-3.5 max-h-64 overflow-y-auto" :style="{ background: 'var(--bg)', borderColor: 'var(--border)' }">
          <div class="text-[11px] font-semibold uppercase tracking-wider" :style="{ color: 'var(--muted)' }">
            会话历史消息记录
          </div>
          <div
            v-for="msg in threadMessages"
            :key="msg.id"
            class="rounded-md p-2.5 text-xs leading-relaxed"
            :style="{
              background: msg.role === 'user' ? 'var(--panel2)' : 'var(--panel)',
              borderLeft: msg.role === 'user' ? '3px solid var(--accent)' : '3px solid #3fb950',
            }"
          >
            <div class="mb-1 font-semibold flex items-center justify-between text-[11px]" :style="{ color: 'var(--muted)' }">
              <span>{{ msg.role === 'user' ? '👤 提问' : '🤖 回答' }}</span>
              <span class="font-mono text-[10px]">{{ msg.created_at.slice(11, 19) }}</span>
            </div>
            <div class="whitespace-pre-wrap" :style="{ color: 'var(--text)' }">{{ msg.content }}</div>
          </div>
        </div>

        <!-- 提问输入行 -->
        <div class="flex gap-2">
          <input
            v-model="query"
            type="text"
            class="gh-input flex-1"
            placeholder="输入您的问题，例如：退款多久到账？知识库中对 SLA 有哪些承诺？"
            :disabled="session().loading"
            @keyup.enter="ask"
          />
          <div class="flex items-center gap-1.5" title="检索返回的最大文档切片数 Top-K">
            <span class="text-xs" :style="{ color: 'var(--muted)' }">Top-K:</span>
            <input
              v-model.number="topK"
              type="number"
              min="1"
              max="20"
              class="gh-input w-16 text-center font-mono"
            />
          </div>
          <button
            type="button"
            class="gh-btn gh-btn-primary"
            :disabled="session().loading"
            @click="ask"
          >
            {{ session().loading ? "检索生成中..." : "提问" }}
          </button>
        </div>

        <!-- 任务结果渲染与流式输出 -->
        <TaskResultCard
          :session="session()"
          title="RAG 知识库检索回答"
          @cancel="cancelCurrentTask('rag')"
        />
      </section>

      <!-- 侧边步骤时间线与操作指引 -->
      <aside class="space-y-4">
        <StepTimeline :steps="session().steps" :loading="session().loading" />

        <div class="gh-card text-xs space-y-2">
          <h4 class="font-semibold text-sm" :style="{ color: 'var(--text)' }">💡 使用指南与原理解析</h4>
          <ol class="list-decimal space-y-1.5 pl-4" :style="{ color: 'var(--muted)' }">
            <li>在多选框勾选一个或多个知识库空间，进行跨空间联合召回。</li>
            <li>提交提问后，右上方实时推送任务步骤流与命中的切片置信度。</li>
            <li>回答中的蓝底标号 <span class="rounded px-1 text-blue-400 border border-blue-500/30 font-semibold">[1]</span> 可直接点击，右侧自动滑出原文快照抽屉，支持溯源校验。</li>
            <li>顶部实时呈现本次任务与累计消耗的 Prompt/Completion Tokens 与成本折算。</li>
          </ol>
        </div>
      </aside>
    </div>
  </div>
</template>
