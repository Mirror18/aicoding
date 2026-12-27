<script setup lang="ts">
import { onMounted, reactive, ref } from "vue";
import { apiRequest, errorMessage } from "@/shared/api/client";
import PBadge from "@/shared/primer/PBadge.vue";
import PButton from "@/shared/primer/PButton.vue";
import PCard from "@/shared/primer/PCard.vue";
import PFormField from "@/shared/primer/PFormField.vue";
import PModal from "@/shared/primer/PModal.vue";
import PTable, { type TableColumn } from "@/shared/primer/PTable.vue";
import PPagination from "@/shared/primer/PPagination.vue";
import { useClientPagination } from "@/shared/hooks/usePagination";
import { useCredentialsStore, useEndpointsStore } from "@/shared/stores/env";

const endpoints = useEndpointsStore();
const credentials = useCredentialsStore();
const api = (path: string, opts: Record<string, any> = {}) =>
  apiRequest(endpoints.endpoints.l4, path, { token: credentials.credentials.l4, ...opts });

const spaces = ref<any[]>([]);
const { page, pageSize, total, pagedList } = useClientPagination(spaces, 10);
const loading = ref(false);
const error = ref("");
const notice = ref("");
const reindexResult = ref<any>(null);
const reindexing = reactive<Record<string, boolean>>({});

const createOpen = ref(false);
const creating = ref(false);
const createForm = reactive({
  name: "",
  space_type: "document",
  description: "",
  tenant_id: "default",
  is_public: true,
  chunk_size: 800,
  chunk_overlap: 100,
});

const uploadOpen = ref(false);
const uploading = ref(false);
const uploadTarget = ref<any>(null);
const uploadForm = reactive({ uri: "", title: "", content: "", kind: "document" });

const mountOpen = ref(false);
const mounting = ref(false);
const mountTarget = ref<any>(null);
const mountForm = reactive({ directory: "", max_files: 200, extensions: "" });

const columns: TableColumn[] = [
  { key: "name", label: "空间名称", width: "160px" },
  { key: "space_type", label: "类型", width: "104px" },
  { key: "description", label: "描述" },
  { key: "stats", label: "资产 / 切片 / 证据", width: "160px", align: "right" },
  { key: "created_at", label: "创建时间", width: "150px", mono: true },
  { key: "actions", label: "操作", width: "330px" },
];

function showNotice(msg: string) {
  notice.value = msg;
  window.setTimeout(() => {
    if (notice.value === msg) notice.value = "";
  }, 5000);
}

async function load() {
  loading.value = true;
  error.value = "";
  try {
    const data = await api("/v1/spaces");
    spaces.value = data.spaces || [];
  } catch (err) {
    error.value = errorMessage(err);
  } finally {
    loading.value = false;
  }
}

async function createSpace() {
  creating.value = true;
  error.value = "";
  try {
    const config: Record<string, unknown> = {
      chunk_size: Number(createForm.chunk_size),
      chunk_overlap: Number(createForm.chunk_overlap),
    };
    const resp = await api("/v1/spaces", {
      method: "POST",
      body: {
        name: createForm.name,
        space_type: createForm.space_type,
        description: createForm.description || undefined,
        tenant_id: createForm.tenant_id,
        is_public: createForm.is_public,
        config,
      },
    });
    createOpen.value = false;
    createForm.name = "";
    createForm.description = "";
    showNotice(`已创建空间 ${resp.id}（${resp.name}）`);
    await load();
  } catch (err) {
    error.value = errorMessage(err);
  } finally {
    creating.value = false;
  }
}

async function removeSpace(row: any) {
  if (!window.confirm(`确认删除空间 ${row.name}（${row.id}）？级联删除其资产/切片/证据。`)) return;
  try {
    await api(`/v1/spaces/${encodeURIComponent(row.id)}`, { method: "DELETE" });
    showNotice(`空间 ${row.id} 已删除`);
    await load();
  } catch (err) {
    error.value = errorMessage(err);
  }
}

function openUpload(row: any) {
  uploadTarget.value = row;
  Object.assign(uploadForm, { uri: "", title: "", content: "", kind: "document" });
  uploadOpen.value = true;
}

async function submitUpload() {
  if (!uploadTarget.value) return;
  uploading.value = true;
  error.value = "";
  try {
    const resp = await api(`/v1/spaces/${encodeURIComponent(uploadTarget.value.id)}/documents`, {
      method: "POST",
      body: {
        uri: uploadForm.uri,
        title: uploadForm.title || undefined,
        content: uploadForm.content,
        kind: uploadForm.kind,
      },
    });
    uploadOpen.value = false;
    showNotice(`文档已入库：artifact=${resp.artifact_id} chunks=${resp.chunk_count}${resp.skipped ? "（内容未变化跳过）" : ""}`);
    await load();
  } catch (err) {
    error.value = errorMessage(err);
  } finally {
    uploading.value = false;
  }
}

function openMount(row: any) {
  mountTarget.value = row;
  Object.assign(mountForm, { directory: "", max_files: 200, extensions: "" });
  mountOpen.value = true;
}

async function submitMount() {
  if (!mountTarget.value) return;
  mounting.value = true;
  error.value = "";
  try {
    const exts = mountForm.extensions
      .split(/[\n,]/)
      .map((s) => s.trim())
      .filter(Boolean);
    const body: Record<string, any> = {
      directory: mountForm.directory,
      max_files: Number(mountForm.max_files),
    };
    if (exts.length) body.extensions = exts;
    const resp = await api(`/v1/spaces/${encodeURIComponent(mountTarget.value.id)}/mount-directory`, {
      method: "POST",
      body,
      timeoutMs: 120000,
    });
    mountOpen.value = false;
    showNotice(`目录挂载完成：导入 ${resp.count} 个文件，跳过 ${resp.skipped?.length ?? 0} 个`);
    await load();
  } catch (err) {
    error.value = errorMessage(err);
  } finally {
    mounting.value = false;
  }
}

async function reindex(row: any) {
  reindexing[row.id] = true;
  error.value = "";
  reindexResult.value = null;
  try {
    const cfg = row.config || {};
    const body: Record<string, any> = {};
    if (cfg.chunk_size) body.chunk_size = cfg.chunk_size;
    if (cfg.chunk_overlap !== undefined) body.chunk_overlap = cfg.chunk_overlap;
    const resp = await api(`/v1/spaces/${encodeURIComponent(row.id)}/reindex`, {
      method: "POST",
      body,
      timeoutMs: 180000,
    });
    reindexResult.value = resp;
    showNotice(`空间 ${row.id} 重新切块完成：${resp.artifacts} 个文档 → ${resp.chunks} 个切片（移除旧切片 ${resp.removed_chunks}）`);
    await load();
  } catch (err) {
    error.value = errorMessage(err);
  } finally {
    reindexing[row.id] = false;
  }
}

onMounted(() => void load());
</script>

<template>
  <div class="space-y-4">
    <div class="flex flex-wrap items-start justify-between gap-2">
      <div>
        <h3 class="gh-title">知识空间资产中心</h3>
        <p class="gh-subtitle mt-0.5">
          创建/删除知识空间、导入文档、一键挂载本地代码目录、手动触发空间重新切块与向量重构（POST /v1/spaces/{id}/reindex）
        </p>
      </div>
      <div class="flex gap-2">
        <PButton size="sm" :loading="loading" @click="load()">刷新</PButton>
        <PButton variant="accent" size="sm" @click="createOpen = true">+ 创建知识空间</PButton>
      </div>
    </div>
    <div v-if="error" class="gh-error-box">{{ error }}</div>
    <div v-if="notice" class="gh-success-box">{{ notice }}</div>
    <div v-if="reindexResult" class="gh-code max-h-52">{{ JSON.stringify(reindexResult, null, 2) }}</div>

    <PCard title="空间列表" :subtitle="`共 ${spaces.length} 个空间 · GET /v1/spaces`">
      <PTable :columns="columns" :rows="pagedList" row-key="id" empty-text="暂无知识空间">
        <template #cell-space_type="{ row }">
          <PBadge :tone="row.space_type === 'code_repo' ? 'purple' : row.space_type === 'web_snapshot' ? 'info' : 'neutral'">
            {{ row.space_type }}
          </PBadge>
        </template>
        <template #cell-description="{ row }">
          <span class="line-clamp-1" :title="row.description">{{ row.description || "—" }}</span>
          <div class="gh-mono text-[10px] gh-muted">{{ row.id }}</div>
        </template>
        <template #cell-stats="{ row }">
          <span class="gh-mono">
            {{ row.stats?.artifacts ?? 0 }} / {{ row.stats?.chunks ?? 0 }} / {{ row.stats?.evidences ?? 0 }}
          </span>
        </template>
        <template #cell-created_at="{ row }">
          <span class="gh-mono text-[11px]">{{ String(row.created_at || "").replace("T", " ").slice(0, 19) }}</span>
        </template>
        <template #cell-actions="{ row }">
          <div class="flex flex-wrap gap-1">
            <PButton size="sm" @click="openUpload(row)">上传文档</PButton>
            <PButton size="sm" @click="openMount(row)">挂载目录</PButton>
            <PButton variant="accent" size="sm" :loading="reindexing[row.id]" @click="reindex(row)">Reindex</PButton>
            <PButton variant="danger" size="sm" @click="removeSpace(row)">删除</PButton>
          </div>
        </template>
      </PTable>
      <PPagination
        v-if="total > 0"
        v-model:page="page"
        v-model:pageSize="pageSize"
        :total="total"
        :page-sizes="[5, 10, 20, 50]"
      />
    </PCard>

    <PModal v-model="createOpen" title="创建知识空间" width="560px">
      <div class="space-y-3">
        <PFormField label="名称 name">
          <input v-model="createForm.name" class="gh-input" />
        </PFormField>
        <div class="grid gap-3 md:grid-cols-2">
          <PFormField label="类型 space_type">
            <select v-model="createForm.space_type" class="gh-select">
              <option value="document">document</option>
              <option value="code_repo">code_repo</option>
              <option value="web_snapshot">web_snapshot</option>
            </select>
          </PFormField>
          <PFormField label="tenant_id">
            <input v-model="createForm.tenant_id" class="gh-input" />
          </PFormField>
        </div>
        <PFormField label="描述 description（用于语义路由）">
          <input v-model="createForm.description" class="gh-input" />
        </PFormField>
        <div class="grid gap-3 md:grid-cols-2">
          <PFormField label="chunk_size">
            <input v-model.number="createForm.chunk_size" type="number" min="1" class="gh-input" />
          </PFormField>
          <PFormField label="chunk_overlap">
            <input v-model.number="createForm.chunk_overlap" type="number" min="0" class="gh-input" />
          </PFormField>
        </div>
        <label class="flex items-center gap-2 text-xs"><input v-model="createForm.is_public" type="checkbox" /> 公开空间</label>
      </div>
      <template #footer>
        <PButton @click="createOpen = false">取消</PButton>
        <PButton variant="accent" :loading="creating" @click="createSpace()">创建</PButton>
      </template>
    </PModal>

    <PModal v-model="uploadOpen" :title="`上传文档 · ${uploadTarget?.name || ''}`" width="720px">
      <div class="space-y-3">
        <div class="grid gap-3 md:grid-cols-2">
          <PFormField label="URI / 文件名">
            <input v-model="uploadForm.uri" class="gh-input gh-mono" placeholder="docs/refund.md" />
          </PFormField>
          <PFormField label="标题 title（可选）">
            <input v-model="uploadForm.title" class="gh-input" />
          </PFormField>
        </div>
        <PFormField label="kind">
          <select v-model="uploadForm.kind" class="gh-select">
            <option value="document">document</option>
            <option value="web">web</option>
            <option value="code">code</option>
          </select>
        </PFormField>
        <PFormField label="正文 content（切片 + 向量化入库）">
          <textarea v-model="uploadForm.content" class="gh-textarea" rows="10" />
        </PFormField>
      </div>
      <template #footer>
        <PButton @click="uploadOpen = false">取消</PButton>
        <PButton variant="accent" :loading="uploading" @click="submitUpload()">导入并切片</PButton>
      </template>
    </PModal>

    <PModal v-model="mountOpen" :title="`挂载本地代码目录 · ${mountTarget?.name || ''}`" width="600px">
      <div class="space-y-3">
        <PFormField label="本地目录路径 directory（绝对或相对）">
          <input v-model="mountForm.directory" class="gh-input gh-mono" placeholder="/path/to/repo" />
        </PFormField>
        <div class="grid gap-3 md:grid-cols-2">
          <PFormField label="max_files">
            <input v-model.number="mountForm.max_files" type="number" min="1" class="gh-input" />
          </PFormField>
          <PFormField label="扩展名过滤（逗号分隔，可留空）">
            <input v-model="mountForm.extensions" class="gh-input gh-mono" placeholder=".py, .md" />
          </PFormField>
        </div>
      </div>
      <template #footer>
        <PButton @click="mountOpen = false">取消</PButton>
        <PButton variant="accent" :loading="mounting" @click="submitMount()">挂载并入库</PButton>
      </template>
    </PModal>
  </div>
</template>
