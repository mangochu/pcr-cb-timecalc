import { watchEffect } from 'vue'
import type { NameLang } from '../lib/units'
import { useStorage } from './useStorage'

export type Theme = 'system' | 'light' | 'dark'
export type FontSize = 'small' | 'medium' | 'large'

/**
 * 有 6 星頭像的角色預設顯示 6 星。很多元件（每個頭像）都要讀，所以放在模組層共用同一個值；
 * 隊伍裡個別切換過星級的角色以個別設定為準（TeamMember.star6）
 */
export const star6ByDefault = useStorage('star6ByDefault', true)

/** 第一次打開時依瀏覽器語言：簡體中文 → 簡中、日文 → 日文，其他都是繁中 */
function defaultNameLang(): NameLang {
  const lang = navigator.language.toLowerCase()
  if (/^zh-(cn|sg|hans)/.test(lang)) return 'cn'
  if (lang.startsWith('ja')) return 'jp'
  return 'tw'
}

/** 隊伍、選角視窗、分享圖片顯示哪一國的角色名。很多元件都要讀，放在模組層共用 */
export const nameLang = useStorage<NameLang>('nameLang', defaultNameLang())

/** 存紀錄時匿名回報沒認出的角色名（見 lib/nameReport.ts） */
export const reportNames = useStorage('reportNames', true)

/**
 * 使用者設定：外觀、時間軸字體大小、換算結果上色。
 * 外觀和字體寫在 <html> 的 data-theme / data-font 上，由 CSS 決定配色與 --tl-font。
 * index.html 開頭也會先套一次，避免重新整理時閃一下預設配色。
 */
export function useSettings() {
  const theme = useStorage<Theme>('theme', 'system')
  const fontSize = useStorage<FontSize>('fontSize', 'medium')
  const colorTime = useStorage('colorTime', true)
  const colorOps = useStorage('colorOps', true)

  watchEffect(() => {
    const root = document.documentElement
    if (theme.value === 'system') delete root.dataset.theme
    else root.dataset.theme = theme.value
    if (fontSize.value === 'medium') delete root.dataset.font
    else root.dataset.font = fontSize.value
  })

  return { theme, fontSize, colorTime, colorOps, star6ByDefault, reportNames, nameLang }
}
