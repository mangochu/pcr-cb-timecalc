import { watchEffect } from 'vue'
import { useStorage } from './useStorage'

export type Theme = 'system' | 'light' | 'dark'
export type FontSize = 'small' | 'medium' | 'large'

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

  return { theme, fontSize, colorTime, colorOps }
}
