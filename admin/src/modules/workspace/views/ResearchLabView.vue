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

const topic = ref("");
const maxSubquestions = ref(4);
const snapshotSpaceId = ref("");

const session = () => workspaceStore.sessions.research;
const spaces = computed(() => workspaceStore.spaces);

const reportUrl = computed(() =>
  session().task?.status === "completed"
    ? workspaceApi.reportUrl(session().task!.id)
    : null,
);

async function research() {
  if (!topic.value.trim()) {
    notify("请输入研究主题", "warning");
    return;
  }
  await startTask("research", () =>
    workspaceApi.researchTask({
      topic: topic.value.trim(),
      max_subquestions: maxSubquestions.value,
      snapshot_space_id: snapshotSpaceId.value || null,
      async_mode: true,
    }),
  );
}

onMounted(() => {
  if (workspaceStore.spaces.length === 0) void refreshSpaces();
});
</script>

<template>
  <div class="space-y-4">
    <!-- 顶部成本与指标看板 -->
    <CostMetrics />

    <div class="grid gap-4 lg:grid-cols-3">
      <!-- 主研究控制区 (占2列) -->
      <section class="gh-card lg:col-span-2 space-y-4">
        <div class="border-b pb-3" :style="{ borderColor: 'var(--border)' }">
          <h3 class="text-base font-semibold" :style="{ color: 'var(--text)' }">Deep Research 深度研究智能体</h3>
          <p class="text-xs mt-0.5" :style="{ color: 'var(--muted)' }">
            复杂命题输入 → 递归子问题树分解 → 智能多源网页抓取与知识检索 → 交叉检验反幻觉 → 导出带结构化真实引用的长篇报告
          </p>
        </div>

        <!-- 主题输入框 -->
        <div class="flex gap-2">
          <input
            v-model="topic"
            type="text"
            class="gh-input flex-1"
            placeholder="输入复杂命题或前沿主题，例如：大模型推理引擎 KV Cache 显存优化技术演进分析"
            :disabled="session().loading"
            @keyup.enter="research"
          />
          <button
            type="button"
            class="gh-btn gh-btn-primary"
            :disabled="session().loading"
            @click="research"
          >
            {{ session().loading ? "深度研究推进中..." : "启动研究" }}
          </button>
        </div>

        <!-- 参数配置网格 -->
        <div class="grid gap-3 sm:grid-cols-2 text-xs">
          <div>
            <label class="block mb-1 font-semibold" :style="{ color: 'var(--muted)' }">子问题树分解上限 (Subquestions)</label>
            <input
              v-model.number="maxSubquestions"
              type="number"
              min="1"
              max="6"
              class="gh-input w-full font-mono"
            />
          </div>

          <div>
            <label class="block mb-1 font-semibold" :style="{ color: 'var(--muted)' }">网页抓取快照沉淀空间 (可选)</label>
            <select v-model="snapshotSpaceId" class="gh-select w-full">
              <option value="">不自动沉淀快照</option>
              <option v-for="space in spaces" :key="space.id" :value="space.id">
                {{ space.name }} ({{ space.space_type }})
              </option>
            </select>
          </div>
        </div>

        <!-- 递归子问题展开列表 -->
        <div v-if="session().subquestions.length" class="space-y-1.5">
          <div class="text-xs font-semibold" :style="{ color: 'var(--muted)' }">
            已动态分解出的子问题树（{{ session().subquestions.length }} 个分支）:
          </div>
          <div class="grid gap-1.5 sm:grid-cols-2">
            <div
              v-for="(q, idx) in session().subquestions"
              :key="idx"
              class="flex items-start gap-2 rounded-md border p-2 text-xs"
              :style="{ background: 'var(--panel2)', borderColor: 'var(--border)' }"
            >
              <span class="font-mono text-blue-400 font-bold shrink-0">Q{{ idx + 1 }}</span>
              <span :style="{ color: 'var(--text)' }">{{ q }}</span>
            </div>
          </div>
        </div>

        <!-- 研究报告与输出卡片 -->
        <TaskResultCard
          :session="session()"
          :report-url="reportUrl"
          title="深度研究成果长报告"
          @cancel="cancelCurrentTask('research')"
        />
      </section>

      <!-- 侧边进度与抓取说明 -->
      <aside class="space-y-4">
        <StepTimeline :steps="session().steps" :loading="session().loading" />

        <div class="gh-card text-xs space-y-2">
          <h4 class="font-semibold text-sm" :style="{ color: 'var(--text)' }">🌐 自动化检索来源机制</h4>
          <p :style="{ color: 'var(--muted)' }">
            系统采用「混合自适应抓取」模式：
          </p>
          <ul class="list-disc space-y-1 pl-4 text-[11px]" :style="{ color: 'var(--muted)' }">
            <li>优先通过内置搜索探针联网检索，实时下载解析网页正文并清洗。</li>
            <li>在网络隔离或无外网环境下，平滑回退至本地 <code>web_snapshot</code> 空间匹配历史缓存。</li>
            <li>若配置了沉淀空间，采集的所有高价值页面将自动分块存储为持久化知识资产。</li>
          </ul>
        </div>
      </aside>
    </div>
  </div>
</template>
