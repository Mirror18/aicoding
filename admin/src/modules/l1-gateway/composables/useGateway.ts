/** L1 用例层：API Key 资产管理、用量成本报表与路由策略。 */
import { computed, onMounted, reactive, ref } from "vue";
import { l1Api } from "../api/l1.api";
import { computeKeyStats } from "../domain/key.entity";

export function useApiKeys() {
  const keys = ref<any[]>([]);
  const loading = ref(false);
  const error = ref("");
  const notice = ref("");
  const issuing = ref(false);
  const issueOpen = ref(false);
  const issuedKey = ref<any | null>(null);
  const issueError = ref("");
  const form = reactive({
    tenant: "local",
    name: "admin-console",
    rpm_limit: 60,
    tpm_limit: 0,
    daily_token_quota: 1000000,
    daily_cost_budget_usd: 0,
  });

  const stats = computed(() => computeKeyStats(keys.value));

  function showNotice(msg: string) {
    notice.value = msg;
    window.setTimeout(() => {
      if (notice.value === msg) notice.value = "";
    }, 4000);
  }

  async function load() {
    loading.value = true;
    error.value = "";
    try {
      const data = await l1Api.listKeys();
      keys.value = data.keys || [];
    } catch (err) {
      error.value = l1Api.errorMessage(err);
    } finally {
      loading.value = false;
    }
  }

  async function issue() {
    issuing.value = true;
    issueError.value = "";
    try {
      issuedKey.value = await l1Api.issueKey({ ...form });
      issueOpen.value = false;
      await load();
    } catch (err) {
      issueError.value = l1Api.errorMessage(err);
    } finally {
      issuing.value = false;
    }
  }

  async function toggleStatus(row: any) {
    try {
      const next = row.status === "active" ? "disabled" : "active";
      await l1Api.toggleKey(row.id, next);
      showNotice(`Key ${row.prefix} 已${next === "active" ? "启用" : "禁用"}`);
      await load();
    } catch (err) {
      error.value = l1Api.errorMessage(err);
    }
  }

  async function revoke(row: any) {
    if (!window.confirm(`确认吊销 Key ${row.prefix}？吊销不可恢复。`)) return;
    try {
      await l1Api.revokeKey(row.id);
      showNotice(`Key ${row.prefix} 已吊销`);
      await load();
    } catch (err) {
      error.value = l1Api.errorMessage(err);
    }
  }

  function copy(text: string) {
    void navigator.clipboard?.writeText(text);
    showNotice("已复制到剪贴板");
  }

  onMounted(() => void load());

  return { keys, loading, error, notice, issuing, issueOpen, issuedKey, issueError, form, stats, load, issue, toggleStatus, revoke, copy };
}

export function useGatewayUsage() {
  const rows = ref<any[]>([]);
  const summary = ref<any>(null);
  const loading = ref(false);
  const error = ref("");
  const filters = reactive({ group_by: "day", days: 7, key_prefix: "", model: "" });

  async function load() {
    loading.value = true;
    error.value = "";
    try {
      const data = await l1Api.getUsage({
        group_by: filters.group_by,
        days: filters.days,
        key_prefix: filters.key_prefix || undefined,
        model: filters.model || undefined,
      });
      rows.value = data.rows || data.items || [];
      summary.value = data.summary || null;
    } catch (err) {
      error.value = l1Api.errorMessage(err);
    }
  }

  onMounted(() => void load());
  return { rows, summary, loading, error, filters, load };
}

export function useGatewayOverview() {
  const stats = ref<any>({});
  const routing = ref<any>(null);
  const routingForm = reactive({ strategy: "priority", fallback_enabled: true });
  const loading = ref(false);
  const error = ref("");

  async function load() {
    loading.value = true;
    error.value = "";
    try {
      const [b, k, u, r] = await Promise.all([
        l1Api.getBackends(),
        l1Api.listKeys(),
        l1Api.getUsage({ group_by: "day" }),
        l1Api.getRouting(),
      ]);
      stats.value = {
        backends: (b.backends || []).length,
        enabled: (b.backends || []).filter((x: any) => x.enabled).length,
        keys: (k.keys || []).length,
        usage: u.summary || {},
      };
      routing.value = r;
      if (r?.strategy) routingForm.strategy = r.strategy;
      routingForm.fallback_enabled = r?.fallback_enabled ?? true;
    } catch (err) {
      error.value = l1Api.errorMessage(err);
    } finally {
      loading.value = false;
    }
  }

  async function saveRouting() {
    loading.value = true;
    error.value = "";
    try {
      routing.value = await l1Api.updateRouting({ ...routingForm });
    } catch (err) {
      error.value = l1Api.errorMessage(err);
    } finally {
      loading.value = false;
    }
  }

  onMounted(() => void load());
  return { stats, routing, routingForm, loading, error, load, saveRouting };
}
