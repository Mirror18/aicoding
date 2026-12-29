<script setup lang="ts">
export interface TableColumn {
  key: string;
  label: string;
  width?: string;
  align?: "left" | "right" | "center";
  mono?: boolean;
}

withDefaults(
  defineProps<{
    columns: TableColumn[];
    rows: Record<string, any>[];
    rowKey?: string;
    emptyText?: string;
    dense?: boolean;
    caption?: string;
    ariaLabel?: string;
    rowClass?: (row: Record<string, any>) => string;
  }>(),
  { rowKey: "", emptyText: "暂无数据", dense: true, caption: "", ariaLabel: "", rowClass: undefined },
);
</script>

<template>
  <div class="overflow-x-auto max-w-full rounded-md border" style="border-color: var(--border)">
    <table class="gh-table w-full max-w-full" :aria-label="ariaLabel || caption || undefined">
      <caption v-if="caption" class="sr-only">{{ caption }}</caption>
      <thead>
        <tr>
          <th
            v-for="col in columns"
            :key="col.key"
            scope="col"
            :style="{ width: col.width, textAlign: col.align || 'left' }"
            class="truncate"
          >
            {{ col.label }}
          </th>
        </tr>
      </thead>
      <tbody>
        <tr
          v-for="(row, idx) in rows"
          :key="rowKey ? row[rowKey] : idx"
          :class="rowClass ? rowClass(row) : ''"
        >
          <td
            v-for="col in columns"
            :key="col.key"
            :style="{ textAlign: col.align || 'left' }"
            :class="[col.mono ? 'gh-mono' : '', dense ? 'py-1.5' : 'py-2.5', 'break-words']"
          >
            <slot :name="`cell-${col.key}`" :row="row" :value="row[col.key]" :index="idx">
              {{ row[col.key] }}
            </slot>
          </td>
        </tr>
      </tbody>
    </table>
    <div
      v-if="!rows.length"
      role="status"
      class="px-4 py-6 text-center text-xs"
      style="color: var(--muted)"
    >
      {{ emptyText }}
    </div>
  </div>
</template>
