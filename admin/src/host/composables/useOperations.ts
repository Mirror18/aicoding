/** 全局运维用例层（UseCase）：服务状态轮询、平台统计与冒烟流式输出。 */
import { onBeforeUnmount, onMounted, ref } from "vue";
import { usePlatformApi, errorMessage } from "../api/platform.api";
import { gatewayBase, getAccessToken } from "@/shared/auth";

export function outboxHealth(stats: any): { tone: "success" | "warning" | "danger"; label: string } {
  if (!stats?.outbox) return { tone: "warning", label: "未知" };
  const failed = Number(stats.outbox.failed || 0);
  const pending = Number(stats.outbox.pending || 0);
  if (failed > 0) return { tone: "danger", label: `异常（${failed} 条失败）` };
  if (pending > 100) return { tone: "danger", label: `积压 ${pending} 条` };
  if (pending > 0) return { tone: "warning", label: `处理中 ${pending} 条` };
  return { tone: "success", label: "健康" };
}

export function useOperations() {
  const platform = usePlatformApi();
  const endpoints = { endpoints: { ops: platform.endpoint("ops") } };
  const standalone = !!import.meta.env.VITE_STANDALONE_LAYER;
  const opsBase = standalone ? endpoints.endpoints.ops : gatewayBase();
  const opsPath = (suffix: string) => (standalone ? `/ops${suffix}` : `/api/ops${suffix}`);
  const token = async () => (standalone ? "" : await getAccessToken());

  const status = ref<any>(null);
  const loading = ref(false);
  const error = ref("");
  const expandedLogs = ref<string | null>(null);
  const platformStats = ref<any>(null);
  const platformStatsError = ref("");
  const smokeRunning = ref(false);
  const smokeOutput = ref("");
  const smokeError = ref("");
  const termRef = ref<HTMLElement | null>(null);

  function scrollTerm() {
    window.requestAnimationFrame(() => {
      if (termRef.value) termRef.value.scrollTop = termRef.value.scrollHeight;
    });
  }

  async function loadStatus() {
    loading.value = true;
    error.value = "";
    try {
      status.value = await platform.request(opsPath("/status"), { query: { logs: 12 }, token: await token() });
      void loadPlatformStats();
    } catch (err) {
      error.value = errorMessage(err);
    } finally {
      loading.value = false;
    }
  }

  async function loadPlatformStats() {
    platformStatsError.value = "";
    try {
      platformStats.value = await platform.request("/api/platform/stats", { token: await token() });
    } catch (err) {
      platformStatsError.value = errorMessage(err);
    }
  }

  async function runSmoke() {
    if (smokeRunning.value) return;
    smokeRunning.value = true;
    smokeError.value = "";
    smokeOutput.value = "▶ 启动 ./scripts/smoke.sh …\n";
    scrollTerm();
    try {
      await platform.text(
        `${opsBase.replace(/\/+$/, "")}${opsPath("/smoke")}`,
        (chunk) => { smokeOutput.value += chunk; scrollTerm(); },
        { method: "POST" },
      );
    } catch (err) {
      smokeError.value = errorMessage(err);
      smokeOutput.value += `\n[error] ${errorMessage(err)}\n`;
    } finally {
      smokeRunning.value = false;
      void loadStatus();
    }
  }

  let timer: number | undefined;
  onMounted(() => {
    void loadStatus();
    timer = window.setInterval(() => { if (!document.hidden) void loadStatus(); }, 8000);
  });
  onBeforeUnmount(() => window.clearInterval(timer));

  return {
    standalone, endpoints, status, loading, error, expandedLogs, platformStats, platformStatsError,
    smokeRunning, smokeOutput, smokeError, termRef, loadStatus, loadPlatformStats, runSmoke,
  };
}
