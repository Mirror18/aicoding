import { computed, reactive, ref } from "vue";
import { apiRequest, errorMessage } from "@/shared/api/client";
import { useCredentialsStore, useEndpointsStore } from "@/shared/stores/env";
import type {
  BackendChannelDto,
  BackendPresetDto,
  ChannelFormViewModel,
} from "../domain/channel.types";
import {
  channelFormToPayload,
  validateChannelForm,
} from "../domain/channel.adapter";

export interface PingResult {
  ok: boolean;
  error?: string;
  latency_ms?: number | null;
  models?: string[];
}

export function useChannelManagement() {
  const endpoints = useEndpointsStore();
  const credentials = useCredentialsStore();
  const api = (path: string, opts: Record<string, any> = {}) =>
    apiRequest(endpoints.endpoints.l1, path, { token: credentials.credentials.l1, ...opts });

  const backends = ref<BackendChannelDto[]>([]);
  const presets = ref<BackendPresetDto[]>([]);
  const loading = ref(false);
  const error = ref("");
  const notice = ref("");
  const pings = reactive<Record<string, PingResult>>({});
  const pinging = reactive<Record<string, boolean>>({});

  const stats = computed(() => {
    const total = backends.value.length;
    const enabled = backends.value.filter((b) => b.enabled).length;
    const cooling = backends.value.filter((b) => b.cooling_down).length;
    const l0 = backends.value.filter((b) => b.type === "l0").length;
    return { total, enabled, cooling, l0 };
  });

  function showNotice(msg: string) {
    notice.value = msg;
    window.setTimeout(() => {
      if (notice.value === msg) notice.value = "";
    }, 4000);
  }

  async function loadChannels() {
    loading.value = true;
    error.value = "";
    try {
      const [b, p] = await Promise.all([
        api("/admin/backends"),
        api("/admin/backend-presets"),
      ]);
      backends.value = b.backends || [];
      presets.value = p.presets || [];
    } catch (err) {
      error.value = errorMessage(err);
    } finally {
      loading.value = false;
    }
  }

  async function pingChannel(name: string) {
    pinging[name] = true;
    try {
      pings[name] = await api(`/admin/backends/${encodeURIComponent(name)}/test`, { method: "POST" });
    } catch (err) {
      pings[name] = { ok: false, error: errorMessage(err), latency_ms: null, models: [] };
    } finally {
      pinging[name] = false;
    }
  }

  async function toggleChannelEnabled(channel: BackendChannelDto) {
    try {
      await api(`/admin/backends/${encodeURIComponent(channel.name)}`, {
        method: "PATCH",
        body: { enabled: !channel.enabled },
      });
      await loadChannels();
    } catch (err) {
      error.value = errorMessage(err);
    }
  }

  async function removeChannel(name: string) {
    if (!window.confirm(`确认移除渠道 ${name}？删除后历史 usage 记录保留，但该渠道不再参与路由。`)) return;
    try {
      await api(`/admin/backends/${encodeURIComponent(name)}`, { method: "DELETE" });
      showNotice(`渠道 ${name} 已删除`);
      await loadChannels();
    } catch (err) {
      error.value = errorMessage(err);
    }
  }

  async function saveChannel(form: ChannelFormViewModel, editingName: string | null): Promise<{ ok: boolean; error?: string }> {
    const isEditing = Boolean(editingName);
    const validation = validateChannelForm(form, isEditing);
    if (!validation.valid) {
      return { ok: false, error: validation.errorSummary || "表单校验未通过，请检查高亮字段" };
    }

    const payload = channelFormToPayload(form);
    try {
      if (editingName) {
        const { name: _name, ...patch } = payload;
        await api(`/admin/backends/${encodeURIComponent(editingName)}`, { method: "PATCH", body: patch });
        showNotice(`渠道 ${editingName} 已更新并热重载路由池`);
      } else {
        await api("/admin/backends", { method: "POST", body: payload });
        showNotice(`渠道 ${payload.name} 已新增并热重载路由池`);
      }
      await loadChannels();
      return { ok: true };
    } catch (err) {
      return { ok: false, error: errorMessage(err) };
    }
  }

  return {
    backends,
    presets,
    loading,
    error,
    notice,
    pings,
    pinging,
    stats,
    showNotice,
    loadChannels,
    pingChannel,
    toggleChannelEnabled,
    removeChannel,
    saveChannel,
  };
}
