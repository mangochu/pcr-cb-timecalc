import { defineConfig, type Plugin } from 'vite'
import vue from '@vitejs/plugin-vue'
import { VitePWA } from 'vite-plugin-pwa'
import { execSync } from 'node:child_process'

/**
 * Cloudflare Web Analytics 的 token（Cloudflare 後台 → Web Analytics → 新增網站後拿到）。
 * 是公開的值（會出現在網頁裡），留空就不啟用
 */
const CF_BEACON_TOKEN = '97a06f626de846f59f6363750d9d7e8c'

/** 建置時的 commit 短碼；有沒 commit 的改動就加上 -dirty，不在 git 裡就是 dev */
function gitVersion(): string {
  try {
    const hash = execSync('git rev-parse --short HEAD', { encoding: 'utf8' }).trim()
    const dirty = execSync('git status --porcelain', { encoding: 'utf8' }).trim() !== ''
    return dirty ? `${hash}-dirty` : hash
  } catch {
    return 'dev'
  }
}

/** Cloudflare Web Analytics：只在正式建置、有 token 時加上（本機開發不算進使用次數） */
function analytics(): Plugin {
  return {
    name: 'cloudflare-web-analytics',
    apply: 'build',
    transformIndexHtml: () =>
      CF_BEACON_TOKEN
        ? [
            {
              tag: 'script',
              attrs: {
                defer: true,
                src: 'https://static.cloudflareinsights.com/beacon.min.js',
                'data-cf-beacon': JSON.stringify({ token: CF_BEACON_TOKEN }),
              },
              injectTo: 'body',
            },
          ]
        : [],
  }
}

export default defineConfig({
  // GitHub Pages 專案頁面的子路徑：https://mangochu.github.io/pcr-cb-timecalc/
  base: '/pcr-cb-timecalc/',
  // 版本資訊顯示在設定最下面，回報問題時好確認是哪一版
  define: {
    __APP_VERSION__: JSON.stringify(gitVersion()),
    __BUILD_TIME__: JSON.stringify(new Date().toISOString()),
  },
  plugins: [
    vue(),
    analytics(),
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
        // 啟用時接管已經開著的頁面；不然第一次安裝時開著的頁面不受控制，按「更新」不會重新載入
        clientsClaim: true,
      },
    }),
  ],
  worker: {
    format: 'es',
  },
})
