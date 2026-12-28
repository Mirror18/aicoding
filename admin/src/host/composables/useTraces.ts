/** 全链路 Trace 用例层（UseCase）：过滤、Span 树加载、轮询与上下文跳转。 */
import { onBeforeUnmount, onMounted, ref } from "vue";
import { useRouter } from "vue-router";
import { usePlatformApi, errorMessage } from "../api/platform.api";
import { useClientPagination } from "@/shared/hooks/usePagination";
import type { SpanNode } from "@/shared/components/TraceWaterfall.vue";
import { useUiStore } from "../stores/ui";
import { RouteNames } from "../router/routes.config";
import { getAccessToken } from "@/shared/auth";

export interface TraceFilters {
  trace_id: string;
  layer: string;
  status: string;
  kind: string;
  limit: number;
}

export function useTraces() {
  const platform = usePlatformApi();
  const router = useRouter();
  const credentials = { credentials: { l1: platform.credential("l1") } };
  const ui = useUiStore();
  const standalone = !!import.meta.env.VITE_STANDALONE_LAYER;
  const tracePath = (suffix: string) => (standalone ? `/admin/traces${suffix}` : `/api/traces${suffix}`);
  const traceToken = async () => (standalone ? credentials.credentials.l1 : await getAccessToken());

  const filters = ref<TraceFilters>({ trace_id: "", layer: "", status: "", kind: "", limit: 50 });
  const loading = ref(false);
  const error = ref("");
  const events = ref<any[]>([]);
  const { page, pageSize, total, pagedList } = useClientPagination(events, 15);
  const hasMore = ref(false);
  const offset = ref(0);
  const treeLoading = ref(false);
  const treeError = ref("");
  const selectedTraceId = ref("");
  const tree = ref<SpanNode[]>([]);
  const summary = ref<any>(null);
  const selectedErrorNode = ref<SpanNode | null>(null);

  function buildQuery() {
    const query: Record<string, string | number> = { limit: filters.value.limit };
    if (filters.value.layer) query.layer = filters.value.layer.toLowerCase();
    return query;
  }
  function matchesFilters(row: any): boolean {
    const f = filters.value;
    if (f.trace_id && !String(row.trace_id || "").includes(f.trace_id)) return false;
    if (f.status && String(row.status || "").toLowerCase() !== f.status) return false;
    if (f.kind && String(row.kind || "").toLowerCase() !== f.kind) return false;
    return true;
  }

  async function loadEvents(resetOffset = true) {
    if (resetOffset) offset.value = 0;
    loading.value = true;
    error.value = "";
    try {
      const data = await platform.request<{ items: any[]; has_more: boolean; returned: number }>(
        tracePath(""), { token: await traceToken(), query: buildQuery() },
      );
      const incoming = (data.items || []).filter(matchesFilters);
      events.value = resetOffset ? incoming : [...events.value, ...incoming];
      hasMore.value = !!data.has_more && incoming.length >= filters.value.limit;
    } catch (err) {
      error.value = errorMessage(err);
    } finally {
      loading.value = false;
    }
  }

  async function loadMore() {
    offset.value += filters.value.limit;
    await loadEvents(false);
  }

  async function loadTree(traceId: string) {
    selectedTraceId.value = traceId;
    selectedErrorNode.value = null;
    treeLoading.value = true;
    treeError.value = "";
    try {
      const data = await platform.request<{ tree: SpanNode[]; summary: any }>(
        tracePath(`/${encodeURIComponent(traceId)}/tree`), { token: await traceToken() },
      );
      tree.value = data.tree || [];
      summary.value = data.summary || null;
      const flatten = (nodes: SpanNode[]): SpanNode[] => nodes.flatMap((n) => [n, ...flatten(n.children || [])]);
      selectedErrorNode.value = flatten(tree.value).find((n) => n.status && !["ok", "success", "completed"].includes(n.status)) || null;
    } catch (err) {
      treeError.value = errorMessage(err);
      tree.value = [];
      summary.value = null;
    } finally {
      treeLoading.value = false;
    }
  }

  function resetFilters() {
    filters.value = { trace_id: "", layer: "", status: "", kind: "", limit: 50 };
    void loadEvents();
  }

  function fillPlayground(node: SpanNode) {
    ui.setTraceDraft({
      traceId: selectedTraceId.value, spanId: node.span_id, layer: node.layer, kind: node.kind,
      name: node.name, model: node.model || "", error: node.error || "", attrs: node.attrs || {}, ts: node.ts || "",
    });
    router.push({ name: RouteNames.WORKSPACE_PLAYGROUND });
  }

  function gotoConsoleOf(node: SpanNode) {
    const layer = (node.layer || "L0").toLowerCase();
    const routeMap: Record<string, string> = {
      l0: RouteNames.CONSOLE_L0, l1: RouteNames.CONSOLE_L1, l2: RouteNames.CONSOLE_L2,
      l3: RouteNames.CONSOLE_L3, l4: RouteNames.CONSOLE_L4, l5: RouteNames.CONSOLE_L5,
    };
    if (routeMap[layer]) router.push({ name: routeMap[layer] });
  }

  function rowClass(row: any) { return row.trace_id === selectedTraceId.value ? "selected" : ""; }

  let timer: number | undefined;
  onMounted(() => {
    void loadEvents();
    timer = window.setInterval(() => { if (!document.hidden && !selectedTraceId.value) void loadEvents(); }, 10000);
  });
  onBeforeUnmount(() => window.clearInterval(timer));

  return {
    filters, loading, error, events, page, pageSize, total, pagedList, hasMore,
    treeLoading, treeError, selectedTraceId, tree, summary, selectedErrorNode,
    loadEvents, loadMore, loadTree, resetFilters, fillPlayground, gotoConsoleOf, rowClass,
  };
}
