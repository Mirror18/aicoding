/** L3 展现组件：触发工作流运行弹窗（结构化可视入参表单 + JSON 双向同步）。 */
<script setup lang="ts">
import PModal from "@/shared/primer/PModal.vue";
import PButton from "@/shared/primer/PButton.vue";
import PFormField from "@/shared/primer/PFormField.vue";

defineProps<{
  modelValue: boolean;
  workflows: any[];
  workflowId: string;
  starting: boolean;
  inputMode: "form" | "json";
  paramItems: Array<{ id: string; key: string; type: "string" | "number" | "boolean" | "json"; value: string }>;
  rawInputsJson: string;
  jsonError: string;
}>();

const emit = defineEmits<{
  (e: "update:modelValue", val: boolean): void;
  (e: "update:workflowId", val: string): void;
  (e: "update:inputMode", val: "form" | "json"): void;
  (e: "addParam"): void;
  (e: "removeParam", index: number): void;
  (e: "sync"): void;
  (e: "jsonInput", text: string): void;
  (e: "preset", type: "rag" | "coding" | "research"): void;
  (e: "submit"): void;
}>();

function onJsonInput(e: Event) {
  emit("jsonInput", (e.target as HTMLTextAreaElement).value);
}
</script>

<template>
  <PModal :model-value="modelValue" title="🚀 触发工作流运行 (Start Workflow Run)" width="680px" @update:model-value="emit('update:modelValue', $event)">
    <div class="space-y-4">
      <PFormField label="目标工作流定义" hint="选择已在 L3 注册的工作流 DSL">
        <select
          :value="workflowId"
          class="gh-select"
          @change="emit('update:workflowId', ($event.target as HTMLSelectElement).value)"
        >
          <option value="">— 选择工作流 —</option>
          <option v-for="w in workflows" :key="w.workflow_id" :value="w.workflow_id">
            {{ w.name }}（{{ w.workflow_id }}）
          </option>
        </select>
      </PFormField>

      <div class="rounded-lg border p-3" :style="{ borderColor: 'var(--border)', background: 'var(--panel2)' }">
        <div class="flex items-center justify-between mb-3 border-b pb-2" :style="{ borderColor: 'var(--border-soft)' }">
          <div>
            <div class="text-xs font-bold text-[var(--text)]">工作流启动入参设置</div>
            <div class="text-[11px] text-[var(--muted)]">可视化字段输入，自动转换为后端执行入参</div>
          </div>
          <div class="flex rounded-md border p-0.5 text-[11px]" :style="{ borderColor: 'var(--border)', background: 'var(--panel)' }">
            <button
              type="button"
              class="rounded px-2.5 py-1 font-medium transition cursor-pointer"
              :class="inputMode === 'form' ? 'bg-blue-600 text-white shadow-sm' : 'text-[var(--muted)]'"
              @click="emit('update:inputMode', 'form')"
            >
              📋 可视化表单
            </button>
            <button
              type="button"
              class="rounded px-2.5 py-1 font-medium transition cursor-pointer"
              :class="inputMode === 'json' ? 'bg-blue-600 text-white shadow-sm' : 'text-[var(--muted)]'"
              @click="emit('update:inputMode', 'json')"
            >
              ⌨️ JSON 视图
            </button>
          </div>
        </div>

        <div v-if="inputMode === 'form'" class="space-y-2.5">
          <div class="flex flex-wrap items-center gap-1.5 text-xs">
            <span class="text-[11px] text-[var(--muted)]">快捷填入常用入参：</span>
            <button type="button" class="gh-btn gh-btn-sm !py-0.5 !px-2" @click="emit('preset', 'rag')">+ RAG 检索问答</button>
            <button type="button" class="gh-btn gh-btn-sm !py-0.5 !px-2" @click="emit('preset', 'coding')">+ 代码审查修补</button>
            <button type="button" class="gh-btn gh-btn-sm !py-0.5 !px-2" @click="emit('preset', 'research')">+ 深度研报探索</button>
          </div>

          <div class="space-y-2 max-h-64 overflow-y-auto pr-1">
            <div
              v-for="(item, idx) in paramItems"
              :key="item.id"
              class="flex items-center gap-2 rounded border p-2"
              :style="{ borderColor: 'var(--border-soft)', background: 'var(--panel)' }"
            >
              <div class="w-36 shrink-0">
                <input v-model="item.key" class="gh-input !py-1 text-xs gh-mono" placeholder="参数名 (key)" @input="emit('sync')" />
              </div>
              <div class="w-24 shrink-0">
                <select v-model="item.type" class="gh-select !py-1 text-xs" @change="emit('sync')">
                  <option value="string">字符串</option>
                  <option value="number">数字</option>
                  <option value="boolean">布尔</option>
                  <option value="json">JSON对象</option>
                </select>
              </div>
              <div class="flex-1 min-w-0">
                <select v-if="item.type === 'boolean'" v-model="item.value" class="gh-select !py-1 text-xs" @change="emit('sync')">
                  <option value="true">true (真)</option>
                  <option value="false">false (假)</option>
                </select>
                <input
                  v-else
                  v-model="item.value"
                  :type="item.type === 'number' ? 'number' : 'text'"
                  class="gh-input !py-1 text-xs"
                  :placeholder="item.type === 'json' ? '例如: { &quot;k&quot;: &quot;v&quot; }' : '请输入参数值'"
                  @input="emit('sync')"
                />
              </div>
              <button type="button" class="gh-btn gh-btn-danger gh-btn-sm !py-1 !px-2 shrink-0" title="删除该参数" @click="emit('removeParam', idx)">✕</button>
            </div>

            <div v-if="!paramItems.length" class="p-4 text-center text-xs text-[var(--muted)] border border-dashed rounded">
              当前暂无入参，点击下方按键新增参数字段，或点击快捷预设。
            </div>
          </div>

          <button type="button" class="gh-btn gh-btn-sm w-full justify-center !py-1.5" @click="emit('addParam')">
            + 新增一个入参字段
          </button>
        </div>

        <div v-else class="space-y-1.5">
          <textarea :value="rawInputsJson" class="gh-textarea gh-mono text-xs w-full" rows="8" placeholder="{ ... }" @input="onJsonInput" />
          <div v-if="jsonError" class="text-[11px] text-red-400">语法解析错误: {{ jsonError }}</div>
          <div v-else class="text-[10px] text-emerald-400">✓ JSON 格式正确，已与可视化动态表单双向同步</div>
        </div>
      </div>
    </div>

    <template #footer>
      <PButton @click="emit('update:modelValue', false)">取消</PButton>
      <PButton variant="accent" :loading="starting" @click="emit('submit')">确认开始执行</PButton>
    </template>
  </PModal>
</template>
