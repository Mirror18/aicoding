<script setup lang="ts">
import { onMounted, ref } from "vue";
import { apiRequest, errorMessage } from "@/shared/api/client";
import PButton from "@/shared/primer/PButton.vue";
import PCard from "@/shared/primer/PCard.vue";
import PFormField from "@/shared/primer/PFormField.vue";
import PTable, { type TableColumn } from "@/shared/primer/PTable.vue";
import { gatewayBase, getAccessToken } from "@/shared/auth";

interface ObjectRow {
  bucket: string;
  object_key: string;
  tenant_id: string;
  content_type: string;
  size_bytes: number;
  s3_url: string;
  created_at: string;
}

const items = ref<ObjectRow[]>([]);
const loading = ref(false);
const error = ref("");
const actionError = ref("");
const tenant = ref("default");
const uploadPath = ref("");
const fileInput = ref<HTMLInputElement | null>(null);
const uploading = ref(false);
const copiedKey = ref("");

const columns: TableColumn[] = [
  { key: "object_key", label: "对象 Key", mono: true },
  { key: "content_type", label: "类型", width: "140px", mono: true },
  { key: "size_bytes", label: "大小", width: "100px", align: "right", mono: true },
  { key: "created_at", label: "上传时间", width: "170px", mono: true },
  { key: "actions", label: "操作", width: "190px" },
];

async function auth(): Promise<string> {
  return getAccessToken();
}

function fmtSize(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(2)} MB`;
}

async function load() {
  loading.value = true;
  error.value = "";
  try {
    const data = await apiRequest<{ items: ObjectRow[] }>(gatewayBase(), "/api/storage/objects", {
      token: await auth(),
      query: { tenant: tenant.value || "default" },
    });
    items.value = data.items || [];
  } catch (err) {
    error.value = errorMessage(err);
  } finally {
    loading.value = false;
  }
}

async function upload(file: File) {
  uploading.value = true;
  actionError.value = "";
  try {
    const form = new FormData();
    form.append("file", file);
    form.append("tenant", tenant.value || "default");
    if (uploadPath.value) form.append("path", uploadPath.value);
    const resp = await fetch(`${gatewayBase()}/api/storage/objects`, {
      method: "POST",
      headers: { Authorization: `Bearer ${auth()}` },
      body: form,
    });
    if (!resp.ok) throw new Error(`上传失败: HTTP ${resp.status} ${await resp.text()}`);
    await load();
  } catch (err) {
    actionError.value = errorMessage(err);
  } finally {
    uploading.value = false;
    if (fileInput.value) fileInput.value.value = "";
  }
}

function onFileChange(e: Event) {
  const files = (e.target as HTMLInputElement).files;
  if (files && files[0]) void upload(files[0]);
}

function onDrop(e: DragEvent) {
  e.preventDefault();
  const file = e.dataTransfer?.files?.[0];
  if (file) void upload(file);
}

async function download(row: ObjectRow) {
  actionError.value = "";
  try {
    const resp = await fetch(
      `${gatewayBase()}/api/storage/objects/${row.bucket}/${row.object_key}`,
      { headers: { Authorization: `Bearer ${auth()}` } },
    );
    if (!resp.ok) throw new Error(`下载失败: HTTP ${resp.status}`);
    const blob = await resp.blob();
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = row.object_key.split("-").slice(1).join("-") || row.object_key;
    a.click();
    URL.revokeObjectURL(a.href);
  } catch (err) {
    actionError.value = errorMessage(err);
  }
}

async function presign(row: ObjectRow) {
  actionError.value = "";
  try {
    const data = await apiRequest<{ url?: string; presigned?: string }>(gatewayBase(), "/api/storage/presign", {
      token: await auth(),
      query: { key: row.object_key, method: "GET" },
    });
    const url = data.url || data.presigned || "";
    await navigator.clipboard.writeText(url);
    copiedKey.value = row.object_key;
    window.setTimeout(() => (copiedKey.value = ""), 2000);
  } catch (err) {
    actionError.value = errorMessage(err);
  }
}

async function remove(row: ObjectRow) {
  if (!window.confirm(`确认删除对象 ${row.object_key}？`)) return;
  actionError.value = "";
  try {
    await apiRequest(gatewayBase(), `/api/storage/objects/${row.bucket}/${row.object_key}`, {
      method: "DELETE",
      token: await auth(),
    });
    await load();
  } catch (err) {
    actionError.value = errorMessage(err);
  }
}

onMounted(load);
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
          @dragover.prevent
          @drop="onDrop"
          @click="fileInput?.click()"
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
            <PButton size="xs" variant="ghost" @click="download(row as any)">下载</PButton>
            <PButton size="xs" variant="ghost" @click="presign(row as any)">
              {{ copiedKey === (row as any).object_key ? "已复制 ✓" : "预签名" }}
            </PButton>
            <PButton size="xs" variant="ghost" class="text-red-400" @click="remove(row as any)">删除</PButton>
          </div>
        </template>
      </PTable>
    </PCard>
  </div>
</template>
