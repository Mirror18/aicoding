<script setup lang="ts">
import PButton from "@/shared/primer/PButton.vue";
import PCard from "@/shared/primer/PCard.vue";
import PFormField from "@/shared/primer/PFormField.vue";
import PTable, { type TableColumn } from "@/shared/primer/PTable.vue";
import { fmtSize, useObjectStorage, type ObjectRow } from "../composables/useObjectStorage";

const {
  items, loading, error, actionError, tenant, uploadPath, fileInput, uploading, copiedKey,
  load, onFileChange, onDrop, download, presign, remove,
} = useObjectStorage();

const columns: TableColumn[] = [
  { key: "object_key", label: "对象 Key", mono: true },
  { key: "content_type", label: "类型", width: "140px", mono: true },
  { key: "size_bytes", label: "大小", width: "100px", align: "right", mono: true },
  { key: "created_at", label: "上传时间", width: "170px", mono: true },
  { key: "actions", label: "操作", width: "190px" },
];
</script>

<template>
  <div class="space-y-4">
    <div>
      <h2 class="gh-title">对象存储浏览器</h2>
      <p class="gh-subtitle mt-0.5">
        storage-service（SeaweedFS S3 封装，本地目录兜底）：文件本体存对象存储，PG storage schema 仅存元数据。按租户隔离展示。
      </p>
    </div>

    <PCard title="上传对象" subtitle="拖拽或点击选择文件；可选逻辑前缀（路径）与租户">
      <div class="grid gap-3 md:grid-cols-3 md:items-end">
        <PFormField label="租户">
          <input v-model="tenant" class="gh-input gh-mono" @change="load()" />
        </PFormField>
        <PFormField label="前缀（可选）">
          <input v-model="uploadPath" class="gh-input gh-mono" placeholder="如 workspace/reports" />
        </PFormField>
        <div
          class="flex h-[38px] cursor-pointer items-center justify-center rounded-md border border-dashed text-xs transition"
          style="border-color: var(--border); color: var(--muted)"
          @dragover.prevent @drop="onDrop" @click="fileInput?.click()"
        >
          {{ uploading ? "上传中…" : "拖拽文件到此处，或点击选择" }}
        </div>
        <input ref="fileInput" type="file" class="hidden" @change="onFileChange" />
      </div>
    </PCard>

    <PCard title="对象列表" :subtitle="`租户 ${tenant} · 共 ${items.length} 个对象`">
      <template #actions>
        <PButton size="sm" variant="ghost" @click="load()" :disabled="loading">刷新</PButton>
      </template>
      <p v-if="error" class="gh-error-box">{{ error }}</p>
      <p v-if="actionError" class="gh-error-box">{{ actionError }}</p>
      <PTable :columns="columns" :rows="items" empty-text="该租户暂无对象">
        <template #cell-size_bytes="{ value }">{{ fmtSize(value) }}</template>
        <template #cell-actions="{ row }">
          <div class="flex items-center gap-1">
            <PButton size="xs" variant="ghost" @click="download(row as ObjectRow)">下载</PButton>
            <PButton size="xs" variant="ghost" @click="presign(row as ObjectRow)">
              {{ copiedKey === (row as ObjectRow).object_key ? "已复制 ✓" : "预签名" }}
            </PButton>
            <PButton size="xs" variant="ghost" class="text-red-400" @click="remove(row as ObjectRow)">删除</PButton>
          </div>
        </template>
      </PTable>
    </PCard>
  </div>
</template>
