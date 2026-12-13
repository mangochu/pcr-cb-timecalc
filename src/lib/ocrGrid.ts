// 表格式時間軸（每一格一個大 ○ 或 ―）的 O/X 辨識。
// 文字辨識模型找的是一行一行的字，表格裡單獨一個的大符號常常整格漏掉，
// 漏一格整列就對不上位置。這裡直接看圖：把深色筆畫切成一塊一塊，
// 認出圓圈、橫線、叉叉，排成直行和橫列，每列五格都認到才換成 OOXOO。
import type { Box, OcrItem } from './ocrRegions'

/** 跟 ImageData 一樣的 RGBA 像素 */
export interface Pixels {
  width: number
  height: number
  data: Uint8ClampedArray | Uint8Array
}

/** 一條時間軸固定是五位角色 */
const PARTY_SIZE = 5
/** 至少要有這麼多列五格都認到，才當成表格 */
const MIN_ROWS = 3
/** 只有 O/X 符號（含 OCR 常見的誤認）的文字框 */
const SYMBOL_TEXT_RE = /^[\sO0oōòóôö○〇◯Xx×✕✖\-‐‑‒–—―−ーｰ一]+$/

interface Cell {
  box: Box
  symbol: 'O' | 'X'
  cx: number
  cy: number
}

const center = (b: Box) => ({ cx: b.x + b.width / 2, cy: b.y + b.height / 2 })
const isSymbolText = (text: string) => SYMBOL_TEXT_RE.test(text)

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b)
  return sorted[Math.floor(sorted.length / 2)] ?? 0
}

/**
 * 深色的像素（符號是黑色的）；文字框裡的像素不算。
 * 不限制彩度：重點格的橘色底很亮本來就不算，但橘底上的細橫線邊緣會混到橘色
 */
function darkMask(px: Pixels, textBoxes: Box[]): Uint8Array {
  const { width, height, data } = px
  const mask = new Uint8Array(width * height)
  for (let i = 0; i < width * height; i++) {
    const luma = 0.299 * data[i * 4] + 0.587 * data[i * 4 + 1] + 0.114 * data[i * 4 + 2]
    if (luma < 130) mask[i] = 1
  }
  for (const box of textBoxes) {
    const x1 = Math.max(0, Math.floor(box.x))
    const x2 = Math.min(width, Math.ceil(box.x + box.width))
    for (let y = Math.max(0, Math.floor(box.y)); y < Math.min(height, Math.ceil(box.y + box.height)); y++) {
      mask.fill(0, y * width + x1, y * width + Math.max(x1, x2))
    }
  }
  return mask
}

interface Stroke {
  x1: number
  y1: number
  x2: number
  y2: number
  count: number
}

/** 相連的深色像素（八方向）切成一塊一塊 */
function strokes(mask: Uint8Array, width: number, height: number, maxSize: number): Stroke[] {
  const seen = new Uint8Array(mask.length)
  const stack = new Int32Array(mask.length)
  const out: Stroke[] = []
  for (let start = 0; start < mask.length; start++) {
    if (!mask[start] || seen[start]) continue
    let top = 0
    stack[top++] = start
    seen[start] = 1
    const b: Stroke = { x1: width, y1: height, x2: 0, y2: 0, count: 0 }
    while (top) {
      const p = stack[--top]
      const x = p % width
      const y = (p - x) / width
      b.count++
      if (x < b.x1) b.x1 = x
      if (x > b.x2) b.x2 = x
      if (y < b.y1) b.y1 = y
      if (y > b.y2) b.y2 = y
      for (let dy = -1; dy <= 1; dy++) {
        const ny = y + dy
        if (ny < 0 || ny >= height) continue
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx
          if (nx < 0 || nx >= width) continue
          const q = ny * width + nx
          if (mask[q] && !seen[q]) {
            seen[q] = 1
            stack[top++] = q
          }
        }
      }
    }
    // 表格線、整塊深色背景太大，直接略過
    if (b.x2 - b.x1 < maxSize && b.y2 - b.y1 < maxSize) out.push(b)
  }
  return out
}

/** 圓圈（中間空的方塊）是 O；橫線、叉叉（中間有筆畫）是 X；其他筆畫不算 */
function classify(b: Stroke, mask: Uint8Array, width: number, unit: number): Cell | null {
  const w = b.x2 - b.x1 + 1
  const h = b.y2 - b.y1 + 1
  const box = { x: b.x1, y: b.y1, width: w, height: h }
  const cell = (symbol: 'O' | 'X'): Cell => ({ box, symbol, ...center(box) })
  const fill = b.count / (w * h)
  if (Math.max(w, h) > unit * 2.5) return null
  // 橫線：扁、實心
  if (w >= unit * 0.5 && h <= w * 0.35 && fill >= 0.5) return cell('X')
  if (Math.min(w, h) < unit * 0.5 || Math.min(w, h) / Math.max(w, h) < 0.7) return null
  // 看正中間 30% 的範圍有多少筆畫
  let dark = 0
  let total = 0
  for (let y = Math.round(b.y1 + h * 0.35); y <= b.y1 + h * 0.65; y++) {
    for (let x = Math.round(b.x1 + w * 0.35); x <= b.x1 + w * 0.65; x++) {
      total++
      dark += mask[y * width + x]
    }
  }
  const centerDark = total ? dark / total : 0
  if (centerDark < 0.05 && fill < 0.55) return cell('O')
  if (centerDark > 0.3 && fill < 0.45) return cell('X')
  return null
}

/** 依座標把相近的值分成一群，回傳每群的成員 */
function cluster<T>(list: T[], key: (t: T) => number, tolerance: number): T[][] {
  const groups: { mean: number; items: T[] }[] = []
  for (const t of [...list].sort((a, b) => key(a) - key(b))) {
    const g = groups.at(-1)
    if (g && key(t) - g.mean <= tolerance) {
      g.items.push(t)
      g.mean += (key(t) - g.mean) / g.items.length
    } else {
      groups.push({ mean: key(t), items: [t] })
    }
  }
  return groups.map((g) => g.items)
}

function union(boxes: Box[]): Box {
  const x1 = Math.min(...boxes.map((b) => b.x))
  const y1 = Math.min(...boxes.map((b) => b.y))
  const x2 = Math.max(...boxes.map((b) => b.x + b.width))
  const y2 = Math.max(...boxes.map((b) => b.y + b.height))
  return { x: x1, y: y1, width: x2 - x1, height: y2 - y1 }
}

/**
 * 認出表格式時間軸的 O/X 格子，把每列五格換成一個 "OOXOO" 文字框，
 * 取代辨識模型在格子裡認到的零碎符號。認不出表格時原樣回傳。
 */
export function readGrid(items: OcrItem[], px: Pixels): OcrItem[] {
  const texts = items.filter((i) => !isSymbolText(i.text))
  // 用一般文字的字高當基準，換算符號應有的大小
  const unit = median(texts.map((i) => i.box.height))
  if (!unit || px.width * px.height === 0) return items
  // 特別高的框多半是雜訊（例如把一整塊格子認成 "8888"），不拿來遮
  const mask = darkMask(
    px,
    texts.filter((i) => i.box.height <= unit * 2).map((i) => i.box),
  )
  const cells = strokes(mask, px.width, px.height, unit * 3)
    .map((b) => classify(b, mask, px.width, unit))
    .filter((c): c is Cell => c !== null)

  const rows = cluster(cells, (c) => c.cy, unit * 0.5)
  const busyRows = rows.filter((r) => r.length >= 3)
  const columns = cluster(
    busyRows.flat(),
    (c) => c.cx,
    unit * 0.6,
  ).filter((col) => col.length >= Math.max(2, busyRows.length * 0.4))
  if (columns.length !== PARTY_SIZE) return items

  const colCenters = columns.map((col) => median(col.map((c) => c.cx)))
  const colTolerance = Math.min(...colCenters.slice(1).map((x, i) => x - colCenters[i])) / 2
  const gridLeft = Math.min(...columns.flat().map((c) => c.box.x))
  const gridRight = Math.max(...columns.flat().map((c) => c.box.x + c.box.width))

  const synthetic: OcrItem[] = []
  for (const row of rows) {
    const slots: (Cell | undefined)[] = colCenters.map((x) => {
      const hits = row.filter((c) => Math.abs(c.cx - x) <= colTolerance)
      return hits.length === 1 ? hits[0] : undefined
    })
    if (slots.some((s) => !s)) continue
    const filled = slots as Cell[]
    const box = union(filled.map((c) => c.box))
    const cy = box.y + box.height / 2
    // 左邊要有時間或角色名，才是時間軸的一列（排除表頭的角色頭像）
    const anchored = texts.some(
      (t) => t.box.x + t.box.width <= gridLeft + unit * 0.5 && Math.abs(center(t.box).cy - cy) <= unit * 0.6,
    )
    if (!anchored) continue
    synthetic.push({ text: filled.map((c) => c.symbol).join(''), box, confidence: 1 })
  }
  if (synthetic.length < MIN_ROWS) return items

  // 格子範圍裡辨識模型認到的零碎符號、跨好幾列的雜訊框都換掉
  const rowBands = synthetic.map((s) => s.box)
  const replaced = (item: OcrItem) => {
    const { cx, cy } = center(item.box)
    if (cx < gridLeft || cx > gridRight) return false
    if (item.box.height > unit * 2) return true
    return isSymbolText(item.text) && rowBands.some((b) => Math.abs(cy - (b.y + b.height / 2)) <= unit * 0.6)
  }
  return [...items.filter((i) => !replaced(i)), ...synthetic]
}
