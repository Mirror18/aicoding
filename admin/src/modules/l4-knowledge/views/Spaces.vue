<script setup lang="ts">
import { useKnowledgeSpaces } from "../composables/useKnowledge";
import { formatL4Time, spaceTypeTone } from "../domain/knowledge.entity";
import PBadge from "@/shared/primer/PBadge.vue";
import PButton from "@/shared/primer/PButton.vue";
import PCard from "@/shared/primer/PCard.vue";
import PFormField from "@/shared/primer/PFormField.vue";
import PModal from "@/shared/primer/PModal.vue";
import PTable, { type TableColumn } from "@/shared/primer/PTable.vue";
import PPagination from "@/shared/primer/PPagination.vue";
import { useClientPagination } from "@/shared/hooks/usePagination";

const {
  spaces, loading, error, notice, reindexResult, reindexing,
  createOpen, creating, createForm, uploadOpen, uploading, uploadTarget, uploadForm,
  mountOpen, mounting, mountTarget, mountForm,
  load, createSpace, removeSpace, openUpload, uploadDocument, openMount, mountDirectory, reindex,
} = useKnowledgeSpaces();
const submitUpload = uploadDocument;
const submitMount = mountDirectory;
const { page, pageSize, total, pagedList } = useClientPagination(spaces, 10);

const columns: TableColumn[] = [
  { key: "name", label: "空间名称", width: "160px" },
  { key: "space_type", label: "类型", width: "104px" },
  { key: "description", label: "描述" },
  { key: "stats", label: "资产 / 切片 / 证据", width: "160px", align: "right" },
  { key: "created_at", label: "创建时间", width: "150px", mono: true },
  { key: "actions", label: "操作", width: "330px" },
];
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
          <PBadge :tone="spaceTypeTone(row.space_type)">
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
          <span class="gh-mono text-[11px]">{{ formatL4Time(row.created_at) }}</span>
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
