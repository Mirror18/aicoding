import { defineStore } from "pinia";
import { reactive } from "vue";

const UI_KEY = "aicoding.admin.ui.v1";

export type ThemeMode = "dark" | "light" | "glass";

export const THEME_CYCLE: Record<ThemeMode, ThemeMode> = {
  dark: "light",
  light: "glass",
  glass: "dark",
};

export const THEME_CONFIG: Record<ThemeMode, { label: string; icon: string }> = {
  dark: { label: "暗黑模式", icon: "☾" },
  light: { label: "明亮模式", icon: "☀" },
  glass: { label: "毛玻璃模式", icon: "✦" },
};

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
  sidebarCollapsed: boolean;
  tableDensity: "compact" | "comfortable";
  playgroundDraft: PlaygroundDraft;
  traceDraft: TraceDraft | null;
}

const DEFAULTS: UiState = {
  theme: "dark",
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
  }

  function toggleTheme() {
    state.theme = THEME_CYCLE[state.theme] || "dark";
    applyTheme();
    persist();
  }

  function setTheme(theme: ThemeMode) {
    state.theme = theme;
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
    toggleSidebar,
    savePlaygroundDraft,
    setTraceDraft,
    resetUi,
  };
});
