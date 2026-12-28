/** 审计日志用例层（UseCase）：查询过滤、游标分页与导出，View 仅消费状态与动作。 */
import { onMounted, ref } from "vue";
import { usePlatformApi } from "../api/platform.api";

export interface AuditRow {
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

export interface AuditFilters {
  actor: string;
  action: string;
  result: string;
  tenant: string;
  from: string;
  to: string;
  limit: number;
}

export function useAuditLogs() {
  const platform = usePlatformApi();
  const items = ref<AuditRow[]>([]);
  const total = ref(0);
  const loading = ref(false);
  const error = ref("");
  const filters = ref<AuditFilters>({ actor: "", action: "", result: "", tenant: "", from: "", to: "", limit: 100 });
  const cursor = ref<number | null>(null);
  const cursorStack = ref<(number | null)[]>([]);
  const hasMore = ref(false);

  function buildQuery(append: Record<string, string | number | null> = {}): string {
    const params = new URLSearchParams();
    params.set("limit", String(filters.value.limit));
    for (const key of ["actor", "action", "result", "tenant", "from", "to"] as const) {
      if (filters.value[key]) params.set(key, filters.value[key]);
    }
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
      const resp = await platform.authGet(`/api/audit/logs?${buildQuery(nextCursor !== null ? { cursor: nextCursor } : {})}`);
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

  function search() { cursorStack.value = [null]; void load(null); }
  function nextPage() { if (!hasMore.value) return; cursorStack.value.push(cursor.value); void load(cursor.value); }
  function prevPage() {
    if (cursorStack.value.length <= 1) return;
    cursorStack.value.pop();
    void load(cursorStack.value[cursorStack.value.length - 1]);
  }
  function reset() {
    filters.value = { actor: "", action: "", result: "", tenant: "", from: "", to: "", limit: 100 };
    search();
  }
  function exportLogs() {
    const url = platform.exportUrl(`/api/audit/export?${buildQuery({ limit: 50000 })}`);
    const a = document.createElement("a");
    a.href = url;
    a.download = `audit-logs-${new Date().toISOString().slice(0, 10)}.jsonl`;
    a.click();
  }

  onMounted(() => load(null));
  return { items, total, loading, error, filters, cursorStack, hasMore, search, nextPage, prevPage, reset, exportLogs };
}
