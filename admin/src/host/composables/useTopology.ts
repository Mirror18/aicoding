/** 全局拓扑用例层（UseCase）：并发探活、抽屉日志/错误链路与轮询。 */
import { computed, onBeforeUnmount, onMounted, ref } from "vue";
import { useRouter } from "vue-router";
import { usePlatformApi, errorMessage } from "../api/platform.api";
import { gatewayBase, loadAuth } from "@/shared/auth";

export interface ProbeState {
  up: boolean;
  latency_ms: number | null;
  checked: boolean;
  error?: string;
}

export const FLOW_ORDER = ["l4", "l3", "l2", "l1", "l0"];
export const ALL_LAYERS = ["l0", "l1", "l2", "l3", "l4", "l5"];

export function useTopology() {
  const platform = usePlatformApi();
  const router = useRouter();
  const standalone = !!import.meta.env.VITE_STANDALONE_LAYER;

  const probes = ref<Record<string, ProbeState>>({});
  const selected = ref<string | null>(null);
  const drawerLoading = ref(false);
  const drawerError = ref("");
  const drawerLogs = ref<string[]>([]);
  const drawerErrors = ref<any[]>([]);
  const polling = ref(true);
  let timer: number | undefined;

  const onlineCount = computed(() => ALL_LAYERS.filter((k) => probes.value[k]?.up).length);

  async function probeOne(key: string) {
    const base = standalone ? platform.endpoint(key) : gatewayBase();
    const url = standalone
      ? `${base.replace(/\/+$/, "")}/healthz`
      : `${gatewayBase().replace(/\/+$/, "")}/api/${key}/healthz`;
    const started = performance.now();
    const controller = new AbortController();
    const to = window.setTimeout(() => controller.abort(), 2500);
    try {
      const resp = await platform.probe(url, {
        signal: controller.signal,
        headers: standalone ? {} : { Authorization: `Bearer ${loadAuth()?.access_token || ""}` },
      });
      const latency = Math.round((performance.now() - started) * 10) / 10;
      probes.value = {
        ...probes.value,
        [key]: { up: resp.ok, latency_ms: latency, checked: true, error: resp.ok ? undefined : `HTTP ${resp.status}` },
      };
    } catch (err) {
      probes.value = {
        ...probes.value,
        [key]: {
          up: false, latency_ms: null, checked: true,
          error: (err as Error)?.name === "AbortError" ? "timeout" : (err as Error)?.message,
        },
      };
    } finally {
      window.clearTimeout(to);
    }
  }

  async function probeAll() { await Promise.all(ALL_LAYERS.map((k) => probeOne(k))); }

  function portOf(key: string) {
    try { return new URL(platform.endpoint(key)).port || "—"; } catch { return "—"; }
  }

  async function openDrawer(layer: string) {
    selected.value = layer;
    drawerError.value = "";
    drawerLogs.value = [];
    drawerErrors.value = [];
    drawerLoading.value = true;
    void probeOne(layer);
    try {
      const logs = await platform.request<{ lines: string[] }>(
        standalone ? `/ops/logs/${layer}` : `/api/ops/logs/${layer}`,
        { query: { lines: 40 } },
      );
      drawerLogs.value = logs.lines || [];
    } catch (err) {
      drawerError.value = `日志读取失败：${errorMessage(err)}`;
    }
    try {
      const traces = await platform.request<{ items: any[] }>(
        standalone ? "/admin/traces" : "/api/l1/admin/traces",
        { token: standalone ? "" : loadAuth()?.access_token, query: { status: "error", limit: 5 } },
      );
      drawerErrors.value = traces.items || [];
    } catch {
      drawerErrors.value = [];
    } finally {
      drawerLoading.value = false;
    }
  }

  function jumpToConsole(layer: string) {
    selected.value = null;
    router.push(`/${layer}`);
  }

  onMounted(() => {
    void probeAll();
    timer = window.setInterval(() => { if (polling.value) void probeAll(); }, 5000);
  });
  onBeforeUnmount(() => window.clearInterval(timer));

  return {
    probes, selected, drawerLoading, drawerError, drawerLogs, drawerErrors, polling,
    onlineCount, flowOrder: FLOW_ORDER, allLayers: ALL_LAYERS,
    probeOne, probeAll, portOf, openDrawer, jumpToConsole,
  };
}
