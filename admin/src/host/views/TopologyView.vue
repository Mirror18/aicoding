<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from "vue";
import { useRouter } from "vue-router";
import { apiRequest, errorMessage } from "@/shared/api/client";
import PBadge from "@/shared/primer/PBadge.vue";
import PButton from "@/shared/primer/PButton.vue";
import PCard from "@/shared/primer/PCard.vue";
import POcticon from "@/shared/primer/POcticon.vue";
import { LAYER_LABELS, useCredentialsStore, useEndpointsStore } from "../stores/env";
import { gatewayBase, loadAuth } from "@/shared/auth";

const router = useRouter();
const endpoints = useEndpointsStore();
const credentials = useCredentialsStore();

interface ProbeState {
  up: boolean;
  latency_ms: number | null;
  checked: boolean;
  error?: string;
}

const probes = ref<Record<string, ProbeState>>({});
const selected = ref<string | null>(null);
const drawerLoading = ref(false);
const drawerError = ref("");
const drawerLogs = ref<string[]>([]);
const drawerErrors = ref<any[]>([]);
const polling = ref(true);
let timer: number | undefined;

const flowOrder = ["l4", "l3", "l2", "l1", "l0"];
const allLayers = ["l0", "l1", "l2", "l3", "l4", "l5"];

const onlineCount = computed(
  () => allLayers.filter((k) => probes.value[k]?.up).length,
);

async function probeOne(key: string) {
  // 微服务模式：经网关 /api/{key}/healthz（注入登录 token）；standalone 直连层
  const standalone = !!import.meta.env.VITE_STANDALONE_LAYER;
  const base = standalone ? endpoints.endpoints[key] : gatewayBase();
  const url = standalone
    ? `${base.replace(/\/+$/, "")}/healthz`
    : `${gatewayBase().replace(/\/+$/, "")}/api/${key}/healthz`;
  const started = performance.now();
  const controller = new AbortController();
  const to = window.setTimeout(() => controller.abort(), 2500);
  try {
    const resp = await fetch(url, {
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
        up: false,
        latency_ms: null,
        checked: true,
        error: (err as Error)?.name === "AbortError" ? "timeout" : (err as Error)?.message,
      },
    };
  } finally {
    window.clearTimeout(to);
  }
}

async function probeAll() {
  await Promise.all(allLayers.map((k) => probeOne(k)));
}

function portOf(key: string) {
  try {
    return new URL(endpoints.endpoints[key]).port || "—";
  } catch {
    return "—";
  }
}

async function openDrawer(layer: string) {
  selected.value = layer;
  drawerError.value = "";
  drawerLogs.value = [];
  drawerErrors.value = [];
  drawerLoading.value = true;
  void probeOne(layer);
  try {
    const logs = await apiRequest<{ lines: string[] }>(
      endpoints.endpoints.ops,
      `/ops/logs/${layer}`,
      { query: { lines: 40 } },
    );
    drawerLogs.value = logs.lines || [];
  } catch (err) {
    drawerError.value = `日志读取失败：${errorMessage(err)}`;
  }
  try {
    const traces = await apiRequest<{ items: any[] }>(
      endpoints.endpoints.l1,
      "/admin/traces",
      { token: credentials.credentials.l1, query: { status: "error", limit: 5 } },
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
  timer = window.setInterval(() => {
    if (polling.value) void probeAll();
  }, 5000);
});
onBeforeUnmount(() => window.clearInterval(timer));
</script>

<template>
  <div class="space-y-4">
    <div class="flex flex-wrap items-center justify-between gap-2">
      <div>
        <h2 class="gh-title">全景微服务拓扑大盘</h2>
        <p class="gh-subtitle mt-0.5">
          并发探活 L0–L5 的 /healthz，点击节点打开快捷控制抽屉；{{ onlineCount }}/{{ allLayers.length }} 在线
        </p>
      </div>
      <div class="flex items-center gap-2">
        <button class="gh-btn gh-btn-sm" @click="polling = !polling">
          {{ polling ? "暂停轮询" : "恢复轮询" }}
        </button>
        <PButton size="sm" @click="probeAll()">
          <POcticon name="refresh" :size="12" /> 立即探活
        </PButton>
      </div>
    </div>

    <PCard title="实时调用链路" subtitle="Client → L4 应用与知识层 → L3 工作流 → L2 Agent → L1 网关 → L0 推理引擎；L5 评测飞轮环绕 L2/L3">
      <div class="overflow-x-auto py-2">
        <div class="flex min-w-max items-center gap-2">
          <div class="flex min-w-[120px] flex-col items-center rounded-md border px-3 py-3" style="border-color: var(--border); background: var(--bg)">
            <POcticon name="repo" :size="18" />
            <div class="mt-1 text-xs font-semibold">Client / Browser</div>
            <div class="gh-mono mt-0.5 text-[10px] gh-muted">admin :8080</div>
            <div class="mt-1 h-5 w-5 rounded-full" style="background: var(--accent)" />
          </div>
          <div class="gh-muted text-lg">→</div>
          <template v-for="(layer, idx) in flowOrder" :key="layer">
            <button
              class="flex min-w-[168px] cursor-pointer flex-col items-center rounded-md border px-3 py-3 transition hover:brightness-110"
              :style="{
                borderColor: probes[layer]?.up ? 'var(--success)' : (probes[layer]?.checked ? 'var(--danger)' : 'var(--border)'),
                background: selected === layer ? 'var(--panel2)' : 'var(--panel)',
              }"
              @click="openDrawer(layer)"
            >
              <div class="flex items-center gap-1.5 text-xs font-semibold">
                <span
                  class="inline-block h-2 w-2 rounded-full"
                  :style="{ background: probes[layer]?.up ? 'var(--success)' : (probes[layer]?.checked ? 'var(--danger)' : 'var(--muted)') }"
                />
                {{ LAYER_LABELS[layer] }}
              </div>
              <div class="gh-mono mt-1 text-[10px] gh-muted">:{{ portOf(layer) }} · {{ layer.toUpperCase() }}</div>
              <div class="mt-1.5 flex items-center gap-1">
                <PBadge :tone="probes[layer]?.up ? 'success' : (probes[layer]?.checked ? 'danger' : 'neutral')">
                  {{ probes[layer]?.up ? "online" : (probes[layer]?.checked ? "offline" : "probing") }}
                </PBadge>
                <span v-if="probes[layer]?.latency_ms != null" class="gh-mono text-[10px] gh-muted">
                  {{ probes[layer]?.latency_ms }}ms
                </span>
              </div>
            </button>
            <div v-if="idx < flowOrder.length - 1" class="gh-muted text-lg">→</div>
          </template>
        </div>
      </div>

      <div class="mt-3 flex flex-wrap items-center gap-2 border-t pt-3" style="border-color: var(--border)">
        <span class="text-xs gh-muted">评测飞轮：</span>
        <button
          class="flex items-center gap-2 rounded-md border px-3 py-1.5 text-xs"
          :style="{ borderColor: 'var(--border)', background: selected === 'l5' ? 'var(--panel2)' : 'var(--bg)' }"
          @click="openDrawer('l5')"
        >
          <span
            class="inline-block h-2 w-2 rounded-full"
            :style="{ background: probes.l5?.up ? 'var(--success)' : 'var(--danger)' }"
          />
          {{ LAYER_LABELS.l5 }} · :{{ portOf("l5") }}
          <span class="gh-mono gh-muted">{{ probes.l5?.latency_ms != null ? `${probes.l5.latency_ms}ms` : "" }}</span>
        </button>
        <span class="gh-subtitle">L5 通过 L2/L3 跑用例，读取统一 Trace 并生成报告/基线 Diff。</span>
      </div>
    </PCard>

    <div class="grid gap-4 md:grid-cols-3">
      <PCard title="服务端点数" subtitle="微服务本地持久化直连注册表">
        <div class="space-y-1.5 divide-y divide-[var(--border-soft)] text-xs">
          <div
            v-for="layer in allLayers"
            :key="layer"
            class="flex items-center justify-between gap-2 pt-1.5 first:pt-0"
          >
            <div class="flex items-center gap-1.5 min-w-0">
              <span class="rounded px-1.5 py-0.2 text-[10px] font-bold uppercase gh-mono bg-[var(--panel2)] border border-[var(--border)] shrink-0">
                {{ layer }}
              </span>
              <span class="truncate text-[var(--muted)]" :title="LAYER_LABELS[layer]">
                {{ LAYER_LABELS[layer] }}
              </span>
            </div>
            <div
              class="gh-mono text-[11px] truncate max-w-[150px] shrink-0 text-right font-tabular text-[var(--accent)]"
              :title="endpoints.endpoints[layer]"
            >
              {{ endpoints.endpoints[layer] }}
            </div>
          </div>
        </div>
        <div class="mt-3 pt-2 border-t border-[var(--border-soft)] flex items-center justify-between">
          <span class="text-[11px] text-[var(--muted)]">共 {{ allLayers.length }} 个端点已挂载</span>
          <button class="gh-btn gh-btn-sm" @click="router.push('/settings')">修改端点与凭据 →</button>
        </div>
      </PCard>
      <PCard title="快捷入口">
        <div class="flex flex-wrap gap-2">
          <button v-for="layer in allLayers" :key="layer" class="gh-btn gh-btn-sm" @click="router.push(`/${layer}`)">
            {{ layer.toUpperCase() }} 控制台
          </button>
          <button class="gh-btn gh-btn-sm" @click="router.push('/traces')">全链路 Trace</button>
          <button class="gh-btn gh-btn-sm" @click="router.push('/ops')">全局运维</button>
        </div>
      </PCard>
      <PCard title="探活说明">
        <p class="text-xs gh-muted">
          每 5 秒并发请求各层 <code class="gh-mono">/healthz</code>，超时 2.5 秒判离线。管理面凭据在
          「端点与凭据」中配置并持久化于浏览器 LocalStorage。
        </p>
      </PCard>
    </div>

    <Teleport to="body">
      <div v-if="selected" class="gh-drawer-backdrop" @click="selected = null" />
      <aside v-if="selected" class="gh-drawer">
        <header class="flex items-center justify-between border-b px-4 py-3" style="border-color: var(--border)">
          <div>
            <div class="text-sm font-semibold">{{ LAYER_LABELS[selected] }}</div>
            <div class="gh-mono text-[11px] gh-muted">{{ endpoints.endpoints[selected] }}</div>
          </div>
          <button class="gh-btn gh-btn-ghost gh-btn-sm" @click="selected = null">关闭 ✕</button>
        </header>
        <div class="flex-1 space-y-4 overflow-y-auto p-4">
          <div class="flex flex-wrap gap-2">
            <PButton variant="accent" size="sm" @click="jumpToConsole(selected)">进入该层控制台 →</PButton>
            <PButton size="sm" @click="openDrawer(selected)">刷新抽屉</PButton>
          </div>
          <PCard title="探活状态">
            <dl class="gh-kv">
              <dt>状态</dt>
              <dd>
                <PBadge :tone="probes[selected]?.up ? 'success' : 'danger'">
                  {{ probes[selected]?.up ? "online" : "offline" }}
                </PBadge>
              </dd>
              <dt>延迟</dt>
              <dd class="gh-mono">{{ probes[selected]?.latency_ms ?? "—" }} ms</dd>
              <dt>PID</dt>
              <dd class="gh-mono">{{ selected.toUpperCase() }}（详见 /ops）</dd>
              <dt>错误</dt>
              <dd class="gh-mono">{{ probes[selected]?.error || "—" }}</dd>
            </dl>
          </PCard>
          <PCard title="最近错误 Trace" :subtitle="selected === 'l1' ? '来自 L1 /admin/traces?status=error' : '需 L1 管理面可访问'">
            <div v-if="drawerLoading" class="text-xs gh-muted">加载中…</div>
            <div v-else-if="drawerError" class="gh-error-box">{{ drawerError }}</div>
            <div v-else-if="!drawerErrors.length" class="text-xs gh-muted">暂无错误链路或无法访问 L1 管理面。</div>
            <ul v-else class="space-y-1.5">
              <li v-for="ev in drawerErrors" :key="ev.span_id" class="rounded-md border p-2 text-[11px]" style="border-color: var(--border)">
                <div class="flex items-center justify-between gap-2">
                  <span class="gh-mono">{{ ev.layer }} · {{ ev.name }}</span>
                  <span class="gh-mono" style="color: var(--danger)">{{ ev.status }}</span>
                </div>
                <div class="gh-mono mt-1 gh-muted">{{ ev.trace_id }}</div>
                <div v-if="ev.error" class="mt-1" style="color: var(--danger)">{{ ev.error }}</div>
              </li>
            </ul>
          </PCard>
          <PCard title="实时日志尾部" :subtitle="`${selected}.log（最多 40 行）`">
            <pre v-if="drawerLogs.length" class="gh-code max-h-64">{{ drawerLogs.join("\n") }}</pre>
            <div v-else class="text-xs gh-muted">暂无日志或日志文件不存在。</div>
          </PCard>
          <PCard title="日志级别">
            <div class="gh-warn-box">
              各服务日志级别由启动参数/环境变量决定（uvicorn/Python logging），当前后端未暴露运行时修改端点；
              可在 <code>./scripts/up.sh</code> 启动前设置环境变量后重启对应服务。
            </div>
          </PCard>
        </div>
      </aside>
    </Teleport>
  </div>
</template>
