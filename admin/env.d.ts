/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_STANDALONE_LAYER?: string;
  readonly VITE_GATEWAY_URL?: string;
  readonly VITE_AUTH_ENABLED?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
