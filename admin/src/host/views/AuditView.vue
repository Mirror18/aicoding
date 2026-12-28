<script setup lang="ts">
import { onMounted, ref } from "vue";
import PBadge from "@/shared/primer/PBadge.vue";
import PButton from "@/shared/primer/PButton.vue";
import PCard from "@/shared/primer/PCard.vue";
import PFormField from "@/shared/primer/PFormField.vue";
import PTable, { type TableColumn } from "@/shared/primer/PTable.vue";
import { errorMessage } from "@/shared/api/client";
import { authFetch, gatewayBase } from "@/shared/auth";

interface AuditRow {
  id: number;
  ts: string;
  actor_id: string;
  actor_type: string;
  tenant_id: string;
  action: string;
  resource: string;
  result: string;
  trace_id: string | null;
  ip: string | null;
  detail?: Record<string, unknown>;
}

const items = ref<AuditRow[]>([]);
const total = ref(0);
const loading = ref(false);
const error = ref("");

const filters = ref({ actor: "", action: "", result: "", tenant: "", from: "", to: "", limit: 100 });
const cursor = ref<number | null>(null); // 当前页游标（上一页末条 id）
const cursorStack = ref<(number | null)[]>([]); // 游标历史栈，供上一页回退
const hasMore = ref(false);

const columns: TableColumn[] = [
  { key: "id", label: "ID", width: "70px", mono: true },
  { key: "ts", label: "时间", width: "170px", mono: true },
  { key: "actor_id", label: "操作者", width: "130px", mono: true },
  { key: "action", label: "动作", width: "150px" },
  { key: "resource", label: "资源", width: "180px", mono: true },
  { key: "result", label: "结果", width: "90px" },
  { key: "trace_id", label: "Trace ID", width: "150px", mono: true },
];

function buildQuery(append: Record<string, string | number | null> = {}): string {
  const params = new URLSearchParams();
  params.set("limit", String(filters.value.limit));
  if (filters.value.actor) params.set("actor", filters.value.actor);
  if (filters.value.action) params.set("action", filters.value.action);
  if (filters.value.result) params.set("result", filters.value.result);
  if (filters.value.tenant) params.set("tenant", filters.value.tenant);
  if (filters.value.from) params.set("from", filters.value.from);
  if (filters.value.to) params.set("to", filters.value.to);
  for (const [k, v] of Object.entries(append)) {
    if (v === null || v === "") continue;
    params.set(k, String(v));
  }
  return params.toString();
}

async function load(nextCursor: number | null = null) {
  loading.value = true;
  error.value = "";
  try {
    const qs = buildQuery(nextCursor !== null ? { cursor: nextCursor } : {});
    const resp = await authFetch(`/api/audit/logs?${qs}`);
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const data = await resp.json();
    items.value = data.items || [];
    hasMore.value = !!data.has_more;
    if (data.total >= 0) total.value = data.total;
    if (nextCursor === null) cursorStack.value = [null];
    cursor.value = data.next_cursor ?? null;
  } catch (e: any) {
    error.value = e?.message || "加载失败";
  } finally {
    loading.value = false;
  }
}

function search() {
  cursorStack.value = [null];
  void load(null);
}

function nextPage() {
  if (!hasMore.value) return;
  cursorStack.value.push(cursor.value);
  void load(cursor.value);
}

function prevPage() {
  if (cursorStack.value.length <= 1) return;
  cursorStack.value.pop();
  const prev = cursorStack.value[cursorStack.value.length - 1];
  void load(prev);
}

function exportLogs() {
  const url = `${gatewayBase()}/api/audit/export?${buildQuery({ limit: 50000 })}`;
  const a = document.createElement("a");
  a.href = url;
  a.download = `audit-logs-${new Date().toISOString().slice(0, 10)}.jsonl`;
  a.click();
}

function resultTone(result: string): "success" | "danger" | "neutral" {
  if (result === "success") return "success";
  if (result === "failure" || result === "error") return "danger";
  return "neutral";
}

onMounted(() => load(null));
</script>

<template>
  <div class="space-y-4">
    <div>
      <h2 class="gh-title">审计日志</h2>
      <p class="gh-subtitle mt-0.5">
        audit-service（append-only，PG audit 分区表）：登录、用户管理、平台操作审计流。支持多维过滤、时间范围、游标分页与 JSONL 导出。
      </p>
    </div>

    <PCard title="过滤条件">
      <div class="grid gap-3 md:grid-cols-4 md:items-end">
        <PFormField label="操作者">
          <input v-model="filters.actor" class="gh-input gh-mono" placeholder="actor_id" @keydown.enter="search()" />
        </PFormField>
        <PFormField label="动作">
          <input v-model="filters.action" class="gh-input gh-mono" placeholder="如 login / user.create" @keydown.enter="search()" />
        </PFormField>
        <PFormField label="结果">
          <select v-model="filters.result" class="gh-select" @change="search()">
            <option value="">全部</option>
            <option value="success">success</option>
            <option value="failure">failure</option>
          </select>
        </PFormField>
        <PFormField label="租户">
          <input v-model="filters.tenant" class="gh-input gh-mono" placeholder="default" @keydown.enter="search()" />
        </PFormField>
        <PFormField label="开始时间">
          <input v-model="filters.from" type="datetime-local" class="gh-input" @change="search()" />
        </PFormField>
        <PFormField label="结束时间">
          <input v-model="filters.to" type="datetime-local" class="gh-input" @change="search()" />
        </PFormField>
        <PFormField label="每页条数">
          <select v-model.number="filters.limit" class="gh-select" @change="search()">
            <option :value="50">50</option>
            <option :value="100">100</option>
            <option :value="500">500</option>
          </select>
        </PFormField>
        <div class="flex flex-wrap gap-2">
          <PButton size="sm" variant="primary" :disabled="loading" @click="search()">查询</PButton>
          <PButton size="sm" @click="filters = { actor: '', action: '', result: '', tenant: '', from: '', to: '', limit: 100 }; search()">重置</PButton>
          <PButton size="sm" variant="ghost" @click="exportLogs">导出 JSONL</PButton>
        </div>
      </div>
    </PCard>

    <PCard title="审计记录" :subtitle="`${total >= 0 ? `共 ${total} 条` : '游标翻页'} · 第 ${cursorStack.length} 页`">
      <template #actions>
        <div class="flex items-center gap-2">
          <PButton size="xs" variant="ghost" :disabled="cursorStack.length <= 1 || loading" @click="prevPage">上一页</PButton>
          <PButton size="xs" variant="ghost" :disabled="!hasMore || loading" @click="nextPage">下一页</PButton>
        </div>
      </template>
      <p v-if="error" class="gh-error-box">{{ error }}</p>
      <PTable :columns="columns" :rows="items" empty-text="暂无审计记录">
        <template #cell-result="{ row }">
          <PBadge :tone="resultTone(row.result)">{{ row.result }}</PBadge>
        </template>
        <template #cell-trace_id="{ value }">
          <span class="gh-mono text-[11px]">{{ value || "-" }}</span>
        </template>
      </PTable>
    </PCard>
  </div>
</template>
