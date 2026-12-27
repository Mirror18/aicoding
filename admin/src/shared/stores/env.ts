/** 微模块自包含端点/凭据 store（独立启动时不依赖 host 层）。
 *
 * 与宿主 host/stores/env.ts 使用相同的 localStorage key 与 Pinia store id，
 * 因此在 Host Portal 与 standalone 模式下共享同一份用户配置。
 */
import { defineStore } from "pinia";
import { reactive } from "vue";

const ENDPOINTS_KEY = "aicoding.admin.endpoints.v1";
const CREDENTIALS_KEY = "aicoding.admin.credentials.v1";

export interface EndpointMap {
  l0: string;
  l1: string;
  l2: string;
  l3: string;
  l4: string;
  l5: string;
  ops: string;
  [key: string]: string;
}

export interface CredentialMap {
  l0: string;
  l1: string;
  l2: string;
  l3: string;
  l4: string;
  l5: string;
  [key: string]: string;
}

export const DEFAULT_ENDPOINTS: EndpointMap = {
  l0: "http://127.0.0.1:8000",
  l1: "http://127.0.0.1:8100",
  l2: "http://127.0.0.1:8200",
  l3: "http://127.0.0.1:8300",
  l4: "http://127.0.0.1:8400",
  l5: "http://127.0.0.1:8500",
  ops: "http://127.0.0.1:8090",
};

export const DEFAULT_CREDENTIALS: CredentialMap = {
  l0: "",
  l1: "",
  l2: "",
  l3: "",
  l4: "",
  l5: "",
};

export const LAYER_LABELS: Record<string, string> = {
  l0: "L0 推理引擎",
  l1: "L1 模型网关",
  l2: "L2 Agent 运行时",
  l3: "L3 工作流编排",
  l4: "L4 知识与应用层",
  l5: "L5 评测飞轮",
  ops: "运维代理",
};

function readStored<T extends Record<string, string>>(key: string, defaults: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return { ...defaults };
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === "object") return { ...defaults, ...parsed };
  } catch {
    /* ignore corrupted storage */
  }
  return { ...defaults };
}

function normalizeUrl(value: string): string {
  return value.trim().replace(/\/+$/, "");
}

export const useEndpointsStore = defineStore("endpoints", () => {
  const endpoints = reactive<EndpointMap>(
    readStored(ENDPOINTS_KEY, DEFAULT_ENDPOINTS) as EndpointMap,
  );

  function persist() {
    localStorage.setItem(ENDPOINTS_KEY, JSON.stringify(endpoints));
  }

  function setEndpoint(key: string, value: string) {
    endpoints[key] = normalizeUrl(value);
    persist();
  }

  function reset() {
    Object.assign(endpoints, DEFAULT_ENDPOINTS);
    persist();
  }

  return { endpoints, setEndpoint, reset };
});

export const useCredentialsStore = defineStore("credentials", () => {
  const credentials = reactive<CredentialMap>(
    readStored(CREDENTIALS_KEY, DEFAULT_CREDENTIALS) as CredentialMap,
  );

  function persist() {
    localStorage.setItem(CREDENTIALS_KEY, JSON.stringify(credentials));
  }

  function setCredential(key: string, value: string) {
    credentials[key] = value.trim();
    persist();
  }

  function reset() {
    Object.assign(credentials, DEFAULT_CREDENTIALS);
    persist();
  }

  return { credentials, setCredential, reset };
});
