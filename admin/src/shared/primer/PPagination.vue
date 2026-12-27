<script setup lang="ts">
import { computed } from "vue";
import POcticon from "./POcticon.vue";

interface Props {
  page: number;
  pageSize: number;
  total: number;
  pageSizes?: number[];
  dense?: boolean;
}

const props = withDefaults(defineProps<Props>(), {
  pageSizes: () => [10, 20, 50, 100],
  dense: true,
});

const emit = defineEmits<{
  (e: "update:page", page: number): void;
  (e: "update:pageSize", size: number): void;
  (e: "change", payload: { page: number; pageSize: number }): void;
}>();

const totalPages = computed(() => Math.max(1, Math.ceil(props.total / props.pageSize)));
const fromIndex = computed(() => (props.total === 0 ? 0 : (props.page - 1) * props.pageSize + 1));
const toIndex = computed(() => Math.min(props.page * props.pageSize, props.total));

function setPage(p: number) {
  const target = Math.max(1, Math.min(p, totalPages.value));
  if (target !== props.page) {
    emit("update:page", target);
    emit("change", { page: target, pageSize: props.pageSize });
  }
}

function onPageSizeChange(e: Event) {
  const size = Number((e.target as HTMLSelectElement).value);
  emit("update:pageSize", size);
  emit("update:page", 1);
  emit("change", { page: 1, pageSize: size });
}
</script>

<template>
  <div
    class="flex flex-wrap items-center justify-between gap-3 px-3 py-2 text-xs select-none border-t"
    :style="{ borderColor: 'var(--border-soft)', color: 'var(--muted)' }"
  >
    <!-- 左侧条目统计与单页条数 -->
    <div class="flex items-center gap-2 font-tabular">
      <span>
        显示
        <strong :style="{ color: 'var(--text)' }">{{ fromIndex }}-{{ toIndex }}</strong>
        / 共
        <strong :style="{ color: 'var(--text)' }">{{ total }}</strong>
        条
      </span>
      <select
        :value="pageSize"
        class="gh-select !w-auto !py-0.5 !px-1.5 text-[11px]"
        @change="onPageSizeChange"
      >
        <option v-for="size in pageSizes" :key="size" :value="size">{{ size }} 条/页</option>
      </select>
    </div>

    <!-- 右侧翻页控制 -->
    <div class="flex items-center gap-1 font-tabular">
      <button
        type="button"
        class="gh-btn gh-btn-sm"
        :disabled="page <= 1"
        title="上一页"
        @click="setPage(page - 1)"
      >
        <POcticon name="chevron-left" :size="12" />
        <span>上一页</span>
      </button>

      <span class="px-2 font-semibold" :style="{ color: 'var(--text)' }">
        {{ page }} / {{ totalPages }}
      </span>

      <button
        type="button"
        class="gh-btn gh-btn-sm"
        :disabled="page >= totalPages"
        title="下一页"
        @click="setPage(page + 1)"
      >
        <span>下一页</span>
        <POcticon name="chevron-right" :size="12" />
      </button>
    </div>
  </div>
</template>
