/** L1 用量明细用例：聚合报表与最近请求明细。 */
import { computed, onMounted, reactive, ref } from "vue";
import { l1Api } from "../api/l1.api";

export function useUsageDetails() {
  const filters = reactive({
    group_by: "day", since: "", until: "", model: "", backend: "", tenant: "", key_id: "",
  });
  const summary = ref<any>(null);
  const rows = ref<any[]>([]);
  const details = ref<any[]>([]);
  const loading = ref(false);
  const error = ref("");

  const maxTokens = computed(() => Math.max(1, ...rows.value.map((r) => Number(r.total_tokens || 0))));

  const query = () => ({
    group_by: filters.group_by,
    since: filters.since || undefined,
    until: filters.until || undefined,
    model: filters.model || undefined,
    backend: filters.backend || undefined,
    tenant: filters.tenant || undefined,
    key_id: filters.key_id || undefined,
  });

  async function load() {
    loading.value = true;
    error.value = "";
    try {
      const [usage, detailsResp] = await Promise.all([
        l1Api.getUsage(query()),
        l1Api.raw("/admin/usage", {
          query: {
            limit: 30,
            since: filters.since || undefined,
            until: filters.until || undefined,
            model: filters.model || undefined,
            backend: filters.backend || undefined,
            tenant: filters.tenant || undefined,
            key_id: filters.key_id || undefined,
          },
        }),
      ]);
      summary.value = usage.summary || null;
      rows.value = usage.rows || [];
      details.value = detailsResp.items || [];
    } catch (err) {
      error.value = l1Api.errorMessage(err);
    } finally {
      loading.value = false;
    }
  }

  onMounted(() => void load());
  return { filters, summary, rows, details, loading, error, maxTokens, load };
}
