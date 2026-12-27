/** 微模块自包含 UI 草稿 store（独立启动时不依赖 host 层）。
 *
 * 与宿主 host/stores/ui.ts 使用相同的 localStorage key 与 Pinia store id。
 */
import { defineStore } from "pinia";
import { reactive } from "vue";

const UI_KEY = "aicoding.admin.ui.v1";

export type ThemeMode = "dark" | "light";

export interface PlaygroundDraft {
  prompt: string;
  system: string;
  temperature: number;
  topP: number;
  maxTokens: number;
  enableThinking: boolean;
}

export interface TraceDraft {
  traceId: string;
  spanId: string;
  layer: string;
  kind: string;
  name: string;
  model: string;
  error: string;
  attrs: Record<string, unknown>;
  ts: string;
}

export interface UiState {
  theme: ThemeMode;
  glass: boolean;
  sidebarCollapsed: boolean;
  tableDensity: "compact" | "comfortable";
  playgroundDraft: PlaygroundDraft;
  traceDraft: TraceDraft | null;
}

const DEFAULTS: UiState = {
  theme: "dark",
  glass: true,
  sidebarCollapsed: false,
  tableDensity: "compact",
  playgroundDraft: {
    prompt: "请用一句话介绍你自己。",
    system: "",
    temperature: 0.7,
    topP: 1.0,
    maxTokens: 128,
    enableThinking: false,
  },
  traceDraft: null,
};

function load(): UiState {
  try {
    const raw = localStorage.getItem(UI_KEY);
    if (!raw) return structuredClone(DEFAULTS);
    const parsed = JSON.parse(raw);
    return {
      ...structuredClone(DEFAULTS),
      ...parsed,
      playgroundDraft: {
        ...structuredClone(DEFAULTS.playgroundDraft),
        ...(parsed?.playgroundDraft || {}),
      },
    };
  } catch {
    return structuredClone(DEFAULTS);
  }
}

export const useUiStore = defineStore("ui", () => {
  const state = reactive<UiState>(load());

  function persist() {
    localStorage.setItem(UI_KEY, JSON.stringify(state));
  }

  function applyTheme() {
    document.documentElement.dataset.theme = state.theme;
    document.documentElement.dataset.glass = state.glass ? "true" : "false";
  }

  function toggleTheme() {
    state.theme = state.theme === "dark" ? "light" : "dark";
    applyTheme();
    persist();
  }

  function setTheme(theme: ThemeMode) {
    state.theme = theme;
    applyTheme();
    persist();
  }

  function toggleGlass() {
    state.glass = !state.glass;
    applyTheme();
    persist();
  }

  function setGlass(enabled: boolean) {
    state.glass = enabled;
    applyTheme();
    persist();
  }

  function toggleSidebar() {
    state.sidebarCollapsed = !state.sidebarCollapsed;
    persist();
  }

  function savePlaygroundDraft(draft: PlaygroundDraft) {
    state.playgroundDraft = { ...draft };
    persist();
  }

  function setTraceDraft(draft: TraceDraft | null) {
    state.traceDraft = draft;
    persist();
  }

  function resetUi() {
    Object.assign(state, structuredClone(DEFAULTS));
    applyTheme();
    persist();
  }

  return {
    state,
    applyTheme,
    toggleTheme,
    setTheme,
    toggleGlass,
    setGlass,
    toggleSidebar,
    savePlaygroundDraft,
    setTraceDraft,
    resetUi,
  };
});
