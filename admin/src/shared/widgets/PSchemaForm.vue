<script setup lang="ts">
import { computed, ref, watch } from "vue";
import PFormField from "@/shared/primer/PFormField.vue";
import PToggle from "@/shared/primer/PToggle.vue";
import PTagInput from "./PTagInput.vue";
import PKeyValueEditor, { type KeyValueEntry } from "./PKeyValueEditor.vue";
import POcticon from "@/shared/primer/POcticon.vue";

const props = withDefaults(
  defineProps<{
    schema?: Record<string, any> | null;
    modelValue: Record<string, any>;
    readonly?: boolean;
    fallbackToKv?: boolean;
  }>(),
  {
    schema: null,
    readonly: false,
    fallbackToKv: true,
  },
);

const emit = defineEmits<{
  (e: "update:modelValue", val: Record<string, any>): void;
}>();

// 内部维护表单值副本
const localValues = ref<Record<string, any>>({ ...props.modelValue });

// 专家模式：是否直接编辑 Raw JSON
const expertMode = ref(false);
const rawJson = ref(JSON.stringify(props.modelValue, null, 2));
const jsonParseError = ref("");

// 无 Schema 时的降级 KV 项
const fallbackEntries = ref<KeyValueEntry[]>([]);

function initFallbackFromModel() {
  const entries: KeyValueEntry[] = [];
  for (const [k, v] of Object.entries(props.modelValue || {})) {
    entries.push({
      id: `kv_${Math.random().toString(36).slice(2, 8)}`,
      key: k,
      value: typeof v === "object" ? JSON.stringify(v) : String(v),
    });
  }
  fallbackEntries.value = entries;
}

watch(
  () => props.modelValue,
  (newVal) => {
    localValues.value = { ...newVal };
    if (!expertMode.value) {
      rawJson.value = JSON.stringify(newVal, null, 2);
    }
  },
  { deep: true },
);

// 解析 properties
const properties = computed(() => {
  const s = props.schema;
  if (!s || typeof s !== "object") return null;
  const propsObj = s.properties || (s.parameters && s.parameters.properties);
  if (!propsObj || typeof propsObj !== "object" || Object.keys(propsObj).length === 0) {
    return null;
  }
  return propsObj as Record<string, any>;
});

const requiredSet = computed(() => {
  const s = props.schema;
  if (!s || typeof s !== "object") return new Set<string>();
  const req = s.required || (s.parameters && s.parameters.required) || [];
  return new Set<string>(Array.isArray(req) ? req : []);
});

function updateField(key: string, value: any) {
  localValues.value[key] = value;
  emitChange();
}

function emitChange() {
  emit("update:modelValue", { ...localValues.value });
  rawJson.value = JSON.stringify(localValues.value, null, 2);
}

function handleFallbackEntriesChange(entries: KeyValueEntry[]) {
  fallbackEntries.value = entries;
  const result: Record<string, any> = {};
  for (const item of entries) {
    const k = item.key.trim();
    if (!k) continue;
    let v: any = item.value;
    // 尝试转成数字/布尔
    if (v === "true") v = true;
    else if (v === "false") v = false;
    else if (/^-?\d+(\.\d+)?$/.test(v)) v = Number(v);
    result[k] = v;
  }
  localValues.value = result;
  emit("update:modelValue", result);
}

function toggleExpertMode() {
  if (!expertMode.value) {
    rawJson.value = JSON.stringify(localValues.value, null, 2);
    jsonParseError.value = "";
    expertMode.value = true;
  } else {
    try {
      const parsed = JSON.parse(rawJson.value || "{}");
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        throw new Error("必须是 JSON 对象");
      }
      localValues.value = parsed;
      emit("update:modelValue", parsed);
      expertMode.value = false;
      jsonParseError.value = "";
    } catch (err) {
      jsonParseError.value = `无法切回图形界面：${(err as Error).message}`;
    }
  }
}

function onRawJsonInput(e: Event) {
  const text = (e.target as HTMLTextAreaElement).value;
  rawJson.value = text;
  try {
    const parsed = JSON.parse(text || "{}");
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      jsonParseError.value = "";
      localValues.value = parsed;
      emit("update:modelValue", parsed);
    }
  } catch (err) {
    jsonParseError.value = (err as Error).message;
  }
}

// 初始化
if (!properties.value && props.fallbackToKv) {
  initFallbackFromModel();
}
</script>

<template>
  <div class="space-y-3">
    <!-- 顶部状态与模式切换栏 -->
    <div class="flex items-center justify-between text-xs" :style="{ color: 'var(--muted)' }">
      <span v-if="properties">
        检测到 Schema（共 {{ Object.keys(properties).length }} 个入参字段）
      </span>
      <span v-else>
        未声明严格 Schema（已启用自由参数键值编辑器）
      </span>

      <button
        type="button"
        class="inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-medium transition-colors hover:bg-slate-700/30"
        :style="{ border: '1px solid var(--border)', color: expertMode ? 'var(--accent)' : 'var(--muted)' }"
        @click="toggleExpertMode"
      >
        <POcticon name="code" :size="12" />
        {{ expertMode ? "切回图形表单" : "高级 JSON 视图" }}
      </button>
    </div>

    <!-- 专家模式：代码编辑器视图 -->
    <div v-if="expertMode" class="space-y-1.5">
      <textarea
        :value="rawJson"
        class="gh-textarea gh-mono text-xs w-full"
        rows="8"
        placeholder="{ ... }"
        @input="onRawJsonInput"
      />
      <div v-if="jsonParseError" class="text-[11px] text-red-400">
        语法错误: {{ jsonParseError }}
      </div>
      <div v-else class="text-[10px]" :style="{ color: 'var(--muted)' }">
        ✓ 合法 JSON 对象，随时可在上方切换回图形表单
      </div>
    </div>

    <!-- 标准模式 A：基于 Schema 的图形表单 -->
    <div v-else-if="properties" class="space-y-3 rounded-md border p-3" :style="{ borderColor: 'var(--border)', background: 'var(--bg)' }">
      <div v-for="(spec, key) in properties" :key="key" class="space-y-1">
        <!-- 枚举下拉选择 -->
        <PFormField
          v-if="Array.isArray(spec.enum) && spec.enum.length > 0"
          :label="`${key}${requiredSet.has(String(key)) ? ' *' : ''}`"
          :hint="spec.description || ''"
        >
          <select
            :value="localValues[key] ?? spec.default ?? ''"
            class="gh-select"
            :disabled="readonly"
            @change="updateField(String(key), ($event.target as HTMLSelectElement).value)"
          >
            <option value="">— 选择 {{ key }} —</option>
            <option v-for="opt in spec.enum" :key="opt" :value="opt">{{ opt }}</option>
          </select>
        </PFormField>

        <!-- 布尔开关 -->
        <div v-else-if="spec.type === 'boolean'" class="flex items-center justify-between py-1">
          <div>
            <span class="text-xs font-medium">{{ key }}</span>
            <span v-if="requiredSet.has(String(key))" class="text-red-400 ml-0.5">*</span>
            <p v-if="spec.description" class="text-[11px]" :style="{ color: 'var(--muted)' }">
              {{ spec.description }}
            </p>
          </div>
          <PToggle
            :model-value="Boolean(localValues[key] ?? spec.default ?? false)"
            :disabled="readonly"
            @update:model-value="updateField(String(key), $event)"
          />
        </div>

        <!-- 数字输入框 -->
        <PFormField
          v-else-if="spec.type === 'integer' || spec.type === 'number'"
          :label="`${key}${requiredSet.has(String(key)) ? ' *' : ''}`"
          :hint="spec.description || ''"
        >
          <input
            :value="localValues[key] ?? spec.default ?? ''"
            type="number"
            class="gh-input gh-mono"
            :disabled="readonly"
            @input="updateField(String(key), ($event.target as HTMLInputElement).valueAsNumber)"
          />
        </PFormField>

        <!-- 数组输入框 (TagInput) -->
        <PFormField
          v-else-if="spec.type === 'array'"
          :label="`${key}${requiredSet.has(String(key)) ? ' *' : ''}`"
          :hint="spec.description || ''"
        >
          <PTagInput
            :model-value="Array.isArray(localValues[key]) ? localValues[key] : (spec.default || [])"
            :readonly="readonly"
            @update:model-value="updateField(String(key), $event)"
          />
        </PFormField>

        <!-- 普通文本 / 默认输入框 -->
        <PFormField
          v-else
          :label="`${key}${requiredSet.has(String(key)) ? ' *' : ''}`"
          :hint="spec.description || ''"
        >
          <input
            :value="localValues[key] ?? spec.default ?? ''"
            type="text"
            class="gh-input gh-mono"
            :placeholder="spec.default !== undefined ? `默认值: ${spec.default}` : ''"
            :disabled="readonly"
            @input="updateField(String(key), ($event.target as HTMLInputElement).value)"
          />
        </PFormField>
      </div>
    </div>

    <!-- 标准模式 B：无 Schema 时的 Key-Value 降级自由编辑器 -->
    <div v-else class="rounded-md border p-3" :style="{ borderColor: 'var(--border)', background: 'var(--bg)' }">
      <PKeyValueEditor
        :model-value="fallbackEntries"
        key-label="参数名 (Key)"
        value-label="参数值 (Value)"
        key-placeholder="参数名"
        value-placeholder="参数值"
        add-text="新增自定义参数项"
        empty-text="暂未输入入参，将默认传递空参数对象 {}"
        :readonly="readonly"
        @update:model-value="handleFallbackEntriesChange"
      />
    </div>
  </div>
</template>
