/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_STANDALONE_LAYER?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
