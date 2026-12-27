<script setup lang="ts">
import { useRoute, useRouter } from "vue-router";
import PButton from "@/shared/primer/PButton.vue";
import PCard from "@/shared/primer/PCard.vue";
import PFormField from "@/shared/primer/PFormField.vue";
import PToggle from "@/shared/primer/PToggle.vue";
import POcticon from "@/shared/primer/POcticon.vue";
import { PTagInput } from "@/shared/widgets";
import RunInspector from "../components/RunInspector.vue";
import { useL2Debugger } from "../composables/useL2Runs";
import { RouteNames } from "@/shared/router/routes.config";

const route = useRoute();
const router = useRouter();
const { form, running, error, detail, elapsedMs, submit, cancelRun } = useL2Debugger();

function openRuns() {
  router.push({ name: RouteNames.CONSOLE_L2, query: { tab: "runs" } });
}
</script>

<template>
  <div class="space-y-4">
    <div class="flex flex-wrap items-start justify-between gap-2">
      <div>
        <h3 class="gh-title">Agent 独立调试工作台 (Workbench)</h3>
        <p class="gh-subtitle mt-0.5">左侧独立配置控制面板，右侧实时流式检视 Agent Loop 思考与工具调用链</p>
      </div>
      <PButton size="sm" @click="openRuns()">查看全部运行历史 →</PButton>
    </div>

    <div class="grid gap-4 lg:grid-cols-[380px_minmax(0,1fr)] items-start">
      <PCard title="调试任务配置" subtitle="POST /v1/runs">
        <div class="space-y-3">
          <PFormField label="任务目标 (Task Prompt)">
            <textarea v-model="form.task" class="gh-textarea" rows="4" placeholder="输入需要 Agent 自主决策完成的目标指令..." />
          </PFormField>
          <div class="grid gap-2 grid-cols-2">
            <PFormField label="目标模型 (model)">
              <input v-model="form.model" class="gh-input gh-mono" placeholder="qwen3-0.6b" />
            </PFormField>
            <PFormField label="最大思考轮数">
              <input v-model.number="form.max_turns" type="number" min="1" max="30" class="gh-input" />
            </PFormField>
          </div>
          <PFormField label="工具白名单 (tools_allow)" hint="留空或 * 代表开放所有工具">
            <PTagInput v-model="form.tools_allow" :suggestions="['*', 'calc.*', 'fs.read', 'fetch_url']" placeholder="输入如 server.* 后按回车" />
          </PFormField>
          <PFormField label="工具黑名单 (tools_deny)" hint="黑名单优先级高于白名单">
            <PTagInput v-model="form.tools_deny" :suggestions="['danger.*', 'shell.exec']" placeholder="输入如 danger.* 后按回车" />
          </PFormField>
          <div class="pt-1"><PToggle v-model="form.async_mode" label="启用后台异步执行 (async_mode)" /></div>
          <div class="pt-2 border-t flex items-center justify-between" :style="{ borderColor: 'var(--border)' }">
            <PButton variant="accent" :loading="running" class="flex-1" @click="submit()">发起 Agent 运行 (Run)</PButton>
            <span v-if="running" class="gh-mono text-xs text-blue-400 pl-2">执行中 {{ elapsedMs }}ms</span>
          </div>
          <div v-if="error" class="gh-error-box">{{ error }}</div>
        </div>
      </PCard>

      <div>
        <RunInspector v-if="detail" :detail="detail" :loading="running" @cancel="cancelRun" />
        <PCard v-else title="执行监视中心" subtitle="等待发起 Run">
          <div class="flex flex-col items-center justify-center py-16 text-center">
            <div class="flex h-12 w-12 items-center justify-center rounded-full bg-slate-800 text-slate-400 mb-3">
              <POcticon name="play" :size="24" />
            </div>
            <div class="text-sm font-semibold">尚未启动调试实例</div>
            <p class="mt-1 max-w-sm text-xs" :style="{ color: 'var(--muted)' }">
              在左侧面板配置任务 Prompt 与工具权限，点击「发起 Agent 运行」后，右侧将实时渲染多轮 CoT 时间轴与工具调用树。
            </p>
          </div>
        </PCard>
      </div>
    </div>
  </div>
</template>
