/**
 * 回報沒認出的角色名的 API：worker/ 部署到 Cloudflare Workers 後的網址（結尾不含 /）。
 * 是公開的值（會出現在網頁裡），留空就不啟用。使用次數統計的 token 在 vite.config.ts
 */
export const REPORT_URL = 'https://pcr-cb-timecalc-reports.pcr-cb-timecalc.workers.dev'
