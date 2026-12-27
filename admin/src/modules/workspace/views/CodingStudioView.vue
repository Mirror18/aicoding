<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import CostMetrics from "../components/CostMetrics.vue";
import DiffViewer from "../components/DiffViewer.vue";
import StepTimeline from "../components/StepTimeline.vue";
import TaskResultCard from "../components/TaskResultCard.vue";
import {
  cancelCurrentTask,
  notify,
  refreshSpaces,
  reviewPatch,
  startTask,
  workspaceStore,
} from "../store";
import { workspaceApi } from "../api";

const instruction = ref("");
const filesText = ref("");
const workdir = ref("");
const selectedSpaceIds = ref<string[]>([]);
const requireApproval = ref(true);

const session = () => workspaceStore.sessions.coding;
const spaces = computed(() => workspaceStore.spaces);

function toggleSpace(id: string) {
  if (selectedSpaceIds.value.includes(id)) {
    selectedSpaceIds.value = selectedSpaceIds.value.filter((s) => s !== id);
  } else {
    selectedSpaceIds.value = [...selectedSpaceIds.value, id];
  }
}

async function submit() {
  if (!instruction.value.trim()) {
    notify("请输入代码修改诉求", "warning");
    return;
  }
  await startTask("coding", () =>
    workspaceApi.codingTask({
      instruction: instruction.value.trim(),
      space_ids: selectedSpaceIds.value,
      files: filesText.value
        .split(/[\n,]/)
        .map((s) => s.trim())
        .filter(Boolean),
      workdir: workdir.value.trim() || undefined,
      require_approval: requireApproval.value,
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
      <!-- 主代码编程控制台 (占2列) -->
      <section class="gh-card lg:col-span-2 space-y-4">
        <div class="border-b pb-3" :style="{ borderColor: 'var(--border)' }">
          <h3 class="text-base font-semibold" :style="{ color: 'var(--text)' }">Coding Agent 智能编程与代码审查工作台</h3>
          <p class="text-xs mt-0.5" :style="{ color: 'var(--muted)' }">
            自然语言指令输入 → 语义代码搜索定位目标文件 → LLM 生成 Unified Diff 补丁 → 沙箱执行自动化测试（失败自动多轮自愈）→ 触发人工审核合入
          </p>
        </div>

        <!-- 代码知识空间选择 -->
        <div>
          <div class="mb-1.5 flex items-center justify-between text-xs font-semibold" :style="{ color: 'var(--muted)' }">
            <span>关联代码仓库知识库</span>
            <span class="text-[11px] opacity-80">勾选用于源码上下文检索的代码空间</span>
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
            </label>

            <span v-if="spaces.length === 0" class="text-xs" :style="{ color: 'var(--muted)' }">
              暂无空间，可在「L4 知识与应用层」创建并挂载本地代码仓库目录。
            </span>
          </div>
        </div>

        <!-- 需求描述多行框 -->
        <div>
          <label class="block mb-1 text-xs font-semibold" :style="{ color: 'var(--muted)' }">
            代码修改诉求 / Bug 修复要求 (Instruction)
          </label>
          <textarea
            v-model="instruction"
            rows="3"
            class="gh-input w-full font-mono text-xs leading-relaxed"
            placeholder="例如：修复 app/discount.py 中的折扣率计算方向问题：将原先的 price * (1 + rate) 调整为正确的 price * (1 - rate)，并补充边界断言。"
            :disabled="session().loading"
          />
        </div>

        <!-- 可选参数 -->
        <div class="grid gap-3 sm:grid-cols-2 text-xs">
          <div>
            <label class="block mb-1 font-semibold" :style="{ color: 'var(--muted)' }">指定相关文件（可选，逗号或换行分隔）</label>
            <input
              v-model="filesText"
              type="text"
              class="gh-input w-full font-mono"
              placeholder="例如：app/discount.py, tests/test_discount.py"
              :disabled="session().loading"
            />
          </div>

          <div>
            <label class="block mb-1 font-semibold" :style="{ color: 'var(--muted)' }">沙箱执行工作目录（可选）</label>
            <input
              v-model="workdir"
              type="text"
              class="gh-input w-full font-mono"
              placeholder="例如：/home/mirror/projects/dev/aicoding"
              :disabled="session().loading"
            />
          </div>
        </div>

        <!-- 检索命中关键文件展示 -->
        <div v-if="session().files.length" class="space-y-1">
          <div class="text-xs font-semibold" :style="{ color: 'var(--muted)' }">
            代码上下文自动检索命中的文件列表（{{ session().files.length }} 个）:
          </div>
          <div class="flex flex-wrap gap-1.5">
            <span
              v-for="file in session().files"
              :key="file"
              class="rounded px-2 py-0.5 font-mono text-xs"
              :style="{ background: 'var(--panel2)', border: '1px solid var(--border)', color: 'var(--text)' }"
            >
              📄 {{ file }}
            </span>
          </div>
        </div>

        <!-- 人工审批开关与提交操作条 -->
        <div class="flex flex-wrap items-center justify-between gap-3 border-t pt-3" :style="{ borderColor: 'var(--border)' }">
          <label class="flex items-center gap-2 text-xs cursor-pointer select-none" :style="{ color: 'var(--text)' }">
            <input v-model="requireApproval" type="checkbox" />
            <span>生成代码补丁后强制触发人工审核合并（HITL 人工介入）</span>
          </label>

          <button
            type="button"
            class="gh-btn gh-btn-primary"
            :disabled="session().loading"
            @click="submit"
          >
            {{ session().loading ? "智能编码推进中..." : "生成修复补丁" }}
          </button>
        </div>

        <!-- 代码差异比对高亮与人工审批流 -->
        <DiffViewer
          :patches="session().patches"
          :busy="session().reviewBusy"
          @review="({ taskId, action, comment }) => reviewPatch(taskId, action, comment)"
        />

        <!-- 任务输出结果 -->
        <TaskResultCard
          :session="session()"
          title="代码任务执行分析总结"
          @cancel="cancelCurrentTask('coding')"
        />
      </section>

      <!-- 侧边时间线与机制说明 -->
      <aside class="space-y-4">
        <StepTimeline :steps="session().steps" :loading="session().loading" />

        <div class="gh-card text-xs space-y-2">
          <h4 class="font-semibold text-sm" :style="{ color: 'var(--text)' }">🛡️ 沙箱测试与自动反馈自愈机制</h4>
          <p :style="{ color: 'var(--muted)' }">
            系统具备工业级智能编程闭环：
          </p>
          <ul class="list-disc space-y-1.5 pl-4 text-[11px]" :style="{ color: 'var(--muted)' }">
            <li>每次生成补丁后，自动在独立沙箱执行单元测试（pytest/npm test）。</li>
            <li>若测试出现 failure 或 traceback，报错栈将自动反馈给 Agent 进入反思与自我修正循环（最大自愈重试轮次 3 轮）。</li>
            <li>审批流保障合规安全：只有经人工审查并点击「批准合并」后，补丁才标记为正式采纳。</li>
          </ul>
        </div>
      </aside>
    </div>
  </div>
</template>
