<script setup lang="ts">
import { ref } from "vue";
import type { DiffPatch } from "../types";

const props = defineProps<{ patches: DiffPatch[]; busy?: boolean }>();
const emit = defineEmits<{
  (e: "review", payload: { taskId: string; action: "approve" | "reject"; comment: string }): void;
}>();

const comments = ref<Record<string, string>>({});
const expanded = ref<Record<string, boolean>>({});

type DiffRow = { line: string; type: "add" | "del" | "meta" | "norm" };

function parseDiffLines(diff: string): DiffRow[] {
  return (diff || "").split("\n").map((line) => {
    if (line.startsWith("+") && !line.startsWith("+++")) return { line, type: "add" };
    if (line.startsWith("-") && !line.startsWith("---")) return { line, type: "del" };
    if (line.startsWith("@@")) return { line, type: "meta" };
    return { line, type: "norm" };
  });
}

function stats(diff: string) {
  const rows = parseDiffLines(diff);
  return {
    added: rows.filter((r) => r.type === "add").length,
    removed: rows.filter((r) => r.type === "del").length,
    preview: rows.slice(0, 5),
  };
}
</script>

<template>
  <div class="gh-card mt-4">
    <div class="mb-3 flex items-center justify-between border-b pb-2" :style="{ borderColor: 'var(--border)' }">
      <div class="flex items-center gap-2">
        <h4 class="text-sm font-semibold" :style="{ color: 'var(--text)' }">生成的代码补丁与人工审批流</h4>
        <span class="rounded px-1.5 py-0.5 text-xs" :style="{ background: 'var(--panel2)', color: 'var(--muted)' }">
          {{ patches.length }} 个补丁变更
        </span>
      </div>
    </div>

    <div v-if="patches.length === 0" class="py-8 text-center text-xs" :style="{ color: 'var(--muted)' }">
      暂无生成的代码补丁。提交 Coding 任务后，系统将在此呈现代码差异对比与沙箱测试结果。
    </div>

    <div
      v-for="patch in patches"
      :key="patch.id"
      class="mb-3.5 overflow-hidden rounded-md border last:mb-0"
      :style="{ background: 'var(--panel2)', borderColor: 'var(--border)' }"
    >
      <div class="flex flex-wrap items-center justify-between gap-2 border-b px-3.5 py-2.5 text-xs" :style="{ borderColor: 'var(--border)' }">
        <div class="flex flex-wrap items-center gap-2">
          <span class="font-mono font-semibold" :style="{ color: 'var(--text)' }">{{ patch.file_path }}</span>
          <span class="font-mono text-[11px]">
            <span class="text-emerald-400 font-bold">+{{ stats(patch.unified_diff).added }}</span>
            <span class="text-rose-400 font-bold ml-1">-{{ stats(patch.unified_diff).removed }}</span>
          </span>

          <span
            class="rounded px-2 py-0.5 text-[10px] font-medium"
            :class="[
              patch.sandbox_status === 'passed' && 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30',
              patch.sandbox_status === 'failed' && 'bg-rose-500/15 text-rose-400 border border-rose-500/30',
              patch.sandbox_status === 'pending' && 'bg-amber-500/15 text-amber-400 border border-amber-500/30',
              patch.sandbox_status === 'skipped' && 'bg-slate-500/15 text-slate-400 border border-slate-500/20',
            ]"
          >
            沙箱: {{ patch.sandbox_status }}
          </span>

          <span
            class="rounded px-2 py-0.5 text-[10px] font-medium"
            :class="[
              patch.review_status === 'approved' && 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30',
              patch.review_status === 'rejected' && 'bg-rose-500/15 text-rose-400 border border-rose-500/30',
              patch.review_status === 'pending' && 'bg-amber-500/15 text-amber-400 border border-amber-500/30',
            ]"
          >
            审批: {{ patch.review_status }}
          </span>

          <span v-if="patch.retry_count > 0" class="text-[11px]" :style="{ color: 'var(--muted)' }">
            自动修复 {{ patch.retry_count }} 轮
          </span>
        </div>

        <button
          type="button"
          class="gh-btn gh-btn-ghost gh-btn-sm !py-0.5"
          @click="expanded[patch.id] = !expanded[patch.id]"
        >
          {{ expanded[patch.id] ? "折叠 Diff" : "展开完整 Diff" }}
        </button>
      </div>

      <!-- 差异代码高亮区域 -->
      <div
        class="overflow-x-auto p-3 font-mono text-xs leading-relaxed"
        :style="{ background: 'var(--bg)' }"
      >
        <template v-if="!expanded[patch.id]">
          <div
            v-for="(row, idx) in stats(patch.unified_diff).preview"
            :key="idx"
            :class="[
              row.type === 'add' && 'text-emerald-400 bg-emerald-500/10 px-1 rounded-sm',
              row.type === 'del' && 'text-rose-400 bg-rose-500/10 px-1 rounded-sm',
              row.type === 'meta' && 'text-sky-400 font-bold',
              row.type === 'norm' && 'text-slate-300 opacity-80',
            ]"
          >
            {{ row.line || " " }}
          </div>
        </template>
        <template v-else>
          <div
            v-for="(row, idx) in parseDiffLines(patch.unified_diff)"
            :key="idx"
            :class="[
              row.type === 'add' && 'text-emerald-400 bg-emerald-500/10 px-1 rounded-sm',
              row.type === 'del' && 'text-rose-400 bg-rose-500/10 px-1 rounded-sm',
              row.type === 'meta' && 'text-sky-400 font-bold',
              row.type === 'norm' && 'text-slate-300 opacity-80',
            ]"
          >
            {{ row.line || " " }}
          </div>
        </template>
      </div>

      <!-- 沙箱执行输出 -->
      <div v-if="patch.sandbox_output" class="border-t p-3 text-xs" :style="{ borderColor: 'var(--border)' }">
        <div class="mb-1 font-semibold text-[11px]" :style="{ color: 'var(--muted)' }">沙箱测试输出:</div>
        <pre
          class="max-h-36 overflow-auto rounded p-2 font-mono text-[11px] leading-normal"
          :style="{ background: 'var(--bg)', color: 'var(--text)' }"
        >{{ patch.sandbox_output }}</pre>
      </div>

      <!-- 人工审批介入栏 -->
      <div
        v-if="patch.review_status === 'pending'"
        class="flex flex-wrap items-center gap-2 border-t p-3 text-xs"
        :style="{ borderColor: 'var(--border)', background: 'var(--panel)' }"
      >
        <input
          v-model="comments[patch.id]"
          type="text"
          class="gh-input flex-1 min-w-[200px]"
          placeholder="审核批注（可选，例如：测试通过，确认合入主分支）"
        />
        <button
          type="button"
          class="gh-btn gh-btn-primary gh-btn-sm !bg-emerald-600 !border-emerald-500 hover:!bg-emerald-500"
          :disabled="busy"
          @click="emit('review', { taskId: patch.task_id, action: 'approve', comment: comments[patch.id] || '' })"
        >
          ✓ 批准合并
        </button>
        <button
          type="button"
          class="gh-btn gh-btn-danger gh-btn-sm"
          :disabled="busy"
          @click="emit('review', { taskId: patch.task_id, action: 'reject', comment: comments[patch.id] || '' })"
        >
          ✕ 拒绝补丁
        </button>
      </div>
    </div>
  </div>
</template>
