import { defineStore } from "pinia";
import { reactive } from "vue";

const UI_KEY = "aicoding.admin.ui.v1";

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
  theme: "dark" | "light";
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
    state.theme = state.theme === "dark" ? "light" : "dark";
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
    toggleSidebar,
    savePlaygroundDraft,
    setTraceDraft,
    resetUi,
  };
});
