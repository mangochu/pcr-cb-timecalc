// 分享圖片：把隊伍和時間軸畫成一張 PNG（Canvas 2D，不用額外套件）。
// 頭像、屬性圖示都在同一個網域，畫上去不會讓 canvas 變成不能匯出

import { highlightTimeline } from './highlight'
import { displayName, elementIconUrl, getUnit, iconUrl, sortByPosition, type NameLang, type TeamMember } from './units'

export type ImageTheme = 'light' | 'dark'

export interface ShareImageOptions {
  title: string
  /** 圖片副標，例如「補償刀 0:59」 */
  subtitle: string
  team: TeamMember[]
  /** 預設顯示 6 星頭像（個別角色沒設定時） */
  star6ByDefault: boolean
  /** 角色名用哪一國的 */
  nameLang: NameLang
  text: string
  theme: ImageTheme
  colorTime: boolean
  colorOps: boolean
  footer: string
}

const PALETTES = {
  light: {
    bg: '#f6f7f9',
    surface: '#ffffff',
    surface2: '#eef0f4',
    text: '#1c1f26',
    muted: '#5f6675',
    border: '#d7dbe3',
    time: '#1971c2',
    changed: '#e03131',
  },
  dark: {
    bg: '#14161b',
    surface: '#1d2027',
    surface2: '#262a33',
    text: '#e6e8ee',
    muted: '#9aa1b0',
    border: '#353a46',
    time: '#74c0fc',
    changed: '#ff6b6b',
  },
} satisfies Record<ImageTheme, Record<string, string>>

const SANS = `system-ui, -apple-system, 'Segoe UI', 'Noto Sans TC', 'Microsoft JhengHei', sans-serif`
const MONO = `ui-monospace, 'Cascadia Mono', 'Consolas', 'Noto Sans Mono CJK TC', 'Microsoft JhengHei', monospace`

/** 版面（CSS px，輸出時乘上 SCALE） */
const WIDTH = 720
const SCALE = 2
const PAD = 28
const ICON = 96
const ICON_GAP = 14
/** 時間軸字體：太寬的行先縮小字體（最小 TL_FONT_MIN），還是放不下才換行 */
const TL_FONT = 19
const TL_FONT_MIN = 15
const TL_LINE_RATIO = 1.6
const TL_PAD = 20

interface Run {
  text: string
  color: string
  bold: boolean
}

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => resolve(null)
    img.src = src
  })
}

const font = (size: number, bold: boolean, family = SANS) => `${bold ? 700 : 400} ${size}px ${family}`

/** 把一行切成上色的片段 */
function toRuns(text: string, palette: (typeof PALETTES)[ImageTheme], colorTime: boolean, colorOps: boolean): Run[][] {
  return highlightTimeline(text).map((tokens) => {
    const runs: Run[] = []
    const push = (text: string, color: string, bold: boolean) => runs.push({ text, color, bold })
    for (const t of tokens) {
      if (t.type === 'time') push(t.text, colorTime ? palette.time : palette.text, colorTime)
      else if (t.type === 'ox')
        [...t.text].forEach((c, i) => {
          const hit = colorOps && t.changed[i]
          push(c, hit ? palette.changed : palette.text, hit)
        })
      else if (t.type === 'auto') {
        const hit = colorOps && t.changed
        push(t.text, hit ? palette.changed : palette.text, hit)
      } else push(t.text.replace(/\t/g, '  '), palette.text, false)
    }
    return runs
  })
}

/** 依寬度換行（逐字量，中英混排也不會超出） */
function wrapRuns(ctx: CanvasRenderingContext2D, lines: Run[][], maxWidth: number, size: number): Run[][] {
  const out: Run[][] = []
  for (const runs of lines) {
    let line: Run[] = []
    let width = 0
    for (const run of runs) {
      ctx.font = font(size, run.bold, MONO)
      for (const ch of run.text) {
        const w = ctx.measureText(ch).width
        if (width + w > maxWidth && width > 0) {
          out.push(line)
          line = []
          width = 0
        }
        const prev = line[line.length - 1]
        if (prev && prev.color === run.color && prev.bold === run.bold) prev.text += ch
        else line.push({ ...run, text: ch })
        width += w
      }
    }
    out.push(line)
  }
  // 去掉頭尾的空行
  while (out.length && !out[0].some((r) => r.text.trim())) out.shift()
  while (out.length && !out[out.length - 1].some((r) => r.text.trim())) out.pop()
  return out
}

function lineWidth(ctx: CanvasRenderingContext2D, runs: Run[], size: number): number {
  return runs.reduce((w, run) => {
    ctx.font = font(size, run.bold, MONO)
    return w + ctx.measureText(run.text).width
  }, 0)
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath()
  ctx.roundRect(x, y, w, h, r)
}

/** 名字太長先縮小字體，到最小還放不下才截斷 */
function fitName(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  for (let size = 14; size >= 11; size--) {
    ctx.font = font(size, false)
    if (ctx.measureText(text).width <= maxWidth) return text
  }
  return fitText(ctx, text, maxWidth)
}

/** 太長就截斷加上… */
function fitText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (ctx.measureText(text).width <= maxWidth) return text
  let s = text
  while (s.length > 1 && ctx.measureText(`${s}…`).width > maxWidth) s = s.slice(0, -1)
  return `${s}…`
}

export async function renderShareImage(opts: ShareImageOptions): Promise<HTMLCanvasElement> {
  const palette = PALETTES[opts.theme]
  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d')!

  const members = sortByPosition(opts.team).map((m) => {
    const unit = getUnit(m.id)
    const src = unit ? iconUrl(unit, m.star6 ?? opts.star6ByDefault) : null
    return { unit, src }
  })
  const [icons, elements] = await Promise.all([
    Promise.all(members.map((m) => (m.src ? loadImage(m.src) : Promise.resolve(null)))),
    Promise.all(members.map((m) => (m.unit?.element ? loadImage(elementIconUrl(m.unit.element)) : Promise.resolve(null)))),
  ])

  const inner = WIDTH - PAD * 2
  const runs = toRuns(opts.text, palette, opts.colorTime, opts.colorOps)
  const tlWidth = inner - TL_PAD * 2
  const widest = Math.max(0, ...runs.map((r) => lineWidth(ctx, r, TL_FONT)))
  const tlFont = widest > tlWidth ? Math.max(TL_FONT_MIN, Math.floor((TL_FONT * tlWidth) / widest)) : TL_FONT
  const tlLine = Math.round(tlFont * TL_LINE_RATIO)
  const lines = wrapRuns(ctx, runs, tlWidth, tlFont)

  // 先算高度
  const titleH = 34
  const subtitleH = opts.subtitle ? 24 : 0
  const teamH = members.length ? 16 + ICON + 26 : 0
  const tlH = TL_PAD * 2 + Math.max(1, lines.length) * tlLine
  const footerH = 36
  const height = PAD + titleH + subtitleH + teamH + 18 + tlH + footerH

  canvas.width = WIDTH * SCALE
  canvas.height = height * SCALE
  ctx.scale(SCALE, SCALE)
  ctx.textBaseline = 'middle'

  ctx.fillStyle = palette.bg
  ctx.fillRect(0, 0, WIDTH, height)

  let y = PAD
  ctx.fillStyle = palette.text
  ctx.font = font(26, true)
  ctx.fillText(fitText(ctx, opts.title, inner), PAD, y + titleH / 2)
  y += titleH
  if (opts.subtitle) {
    ctx.fillStyle = palette.muted
    ctx.font = font(15, false)
    ctx.fillText(opts.subtitle, PAD, y + subtitleH / 2)
    y += subtitleH
  }

  // 隊伍：左邊後排、右邊前排，跟遊戲畫面一樣；整排置中
  if (members.length) {
    y += 16
    const rowW = members.length * ICON + (members.length - 1) * ICON_GAP
    let x = (WIDTH - rowW) / 2
    members.forEach((m, i) => {
      ctx.save()
      roundRect(ctx, x, y, ICON, ICON, 12)
      ctx.fillStyle = palette.surface2
      ctx.fill()
      ctx.clip()
      const img = icons[i]
      if (img) ctx.drawImage(img, x, y, ICON, ICON)
      else {
        ctx.fillStyle = palette.muted
        ctx.font = font(36, true)
        ctx.textAlign = 'center'
        ctx.fillText(m.unit ? displayName(m.unit, opts.nameLang).slice(0, 1) : '?', x + ICON / 2, y + ICON / 2)
        ctx.textAlign = 'left'
      }
      ctx.restore()
      ctx.strokeStyle = palette.border
      ctx.lineWidth = 1
      roundRect(ctx, x + 0.5, y + 0.5, ICON - 1, ICON - 1, 12)
      ctx.stroke()

      const el = elements[i]
      if (el) {
        const s = 26
        ctx.save()
        ctx.beginPath()
        ctx.arc(x + ICON - s / 2 - 2, y + ICON - s / 2 - 2, s / 2 + 2, 0, Math.PI * 2)
        ctx.fillStyle = palette.surface
        ctx.fill()
        ctx.restore()
        ctx.drawImage(el, x + ICON - s - 2, y + ICON - s - 2, s, s)
      }

      ctx.fillStyle = palette.text
      ctx.textAlign = 'center'
      const name = m.unit ? displayName(m.unit, opts.nameLang) : '未知角色'
      ctx.fillText(fitName(ctx, name, ICON + ICON_GAP - 4), x + ICON / 2, y + ICON + 14)
      ctx.textAlign = 'left'
      x += ICON + ICON_GAP
    })
    y += ICON + 26
  }

  // 時間軸
  y += 18
  roundRect(ctx, PAD, y, inner, tlH, 10)
  ctx.fillStyle = palette.surface
  ctx.fill()
  ctx.strokeStyle = palette.border
  ctx.lineWidth = 1
  ctx.stroke()
  let ty = y + TL_PAD + tlLine / 2
  for (const line of lines) {
    let x = PAD + TL_PAD
    for (const run of line) {
      ctx.font = font(tlFont, run.bold, MONO)
      ctx.fillStyle = run.color
      ctx.fillText(run.text, x, ty)
      x += ctx.measureText(run.text).width
    }
    ty += tlLine
  }
  y += tlH

  ctx.fillStyle = palette.muted
  ctx.font = font(13, false)
  ctx.textAlign = 'right'
  ctx.fillText(opts.footer, WIDTH - PAD, y + footerH / 2 + 2)
  ctx.textAlign = 'left'

  return canvas
}

export function canvasToBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('無法產生圖片'))), 'image/png'),
  )
}
