/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_API_BASE?: string
  readonly VITE_MEDIA_CDN?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
