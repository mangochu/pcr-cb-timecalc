/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/vue" />

/** 建置時的 commit 短碼（vite.config.ts 注入） */
declare const __APP_VERSION__: string
/** 建置時間，ISO 格式（vite.config.ts 注入） */
declare const __BUILD_TIME__: string

declare module '*.vue' {
  import type { DefineComponent } from 'vue'
  const component: DefineComponent<object, object, unknown>
  export default component
}
