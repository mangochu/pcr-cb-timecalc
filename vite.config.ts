import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  // GitHub Pages 專案頁面的子路徑：https://mangochu.github.io/pcr-cb-timecalc/
  base: '/pcr-cb-timecalc/',
  plugins: [
    vue(),
    // Service worker：部署新版後，開著的頁面會跳出「有新版本」提示，讓使用者自己按更新
    VitePWA({
      registerType: 'prompt',
      injectRegister: false,
      // 只用來偵測更新，不做成可安裝的 App
      manifest: false,
      workbox: {
        globPatterns: ['**/*.{js,css,html}'],
        // onnxruntime 的 wasm 約 30 MB，不放進預先快取；辨識模型另外存在 Cache Storage
        globIgnores: ['**/*.wasm'],
        cleanupOutdatedCaches: true,
      },
    }),
  ],
  worker: {
    format: 'es',
  },
})
