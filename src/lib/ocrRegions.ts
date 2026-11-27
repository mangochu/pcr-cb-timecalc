/** 圖片上的矩形，單位是原圖像素 */
export interface Box {
  x: number
  y: number
  width: number
  height: number
}

/** 辨識到的一段文字；line 是它屬於第幾行（辨識模型分好的） */
export interface OcrItem {
  text: string
  box: Box
  line: number
  /** 0~1；同一行合併辨識時，整行共用同一個分數 */
  confidence: number
}

/** 信心低於這個值的文字預設剔除（多半是背景圖案被誤認），點一下可以救回來 */
export const LOW_CONFIDENCE = 0.6

/** 至少有一個字母、數字或漢字／假名；只有符號或空白的框（背景雜訊）直接丟掉 */
export function hasContent(text: string): boolean {
  return /[\p{L}\p{N}]/u.test(text)
}

/** 剔除範圍，用 0~1 的比例記錄，換一張尺寸不同的截圖也能沿用 */
export interface Region {
  x: number
  y: number
  w: number
  h: number
}

/** 把拖曳的兩個角（0~1 比例）轉成範圍，超出圖片的部分截掉 */
export function regionFromPoints(ax: number, ay: number, bx: number, by: number): Region {
  const clamp = (v: number) => Math.min(1, Math.max(0, v))
  const x1 = clamp(Math.min(ax, bx))
  const y1 = clamp(Math.min(ay, by))
  const x2 = clamp(Math.max(ax, bx))
  const y2 = clamp(Math.max(ay, by))
  return { x: x1, y: y1, w: x2 - x1, h: y2 - y1 }
}

/** 文字框的中心點落在任一剔除範圍內，就算被剔除 */
export function inRegions(box: Box, width: number, height: number, regions: Region[]): boolean {
  if (!width || !height) return false
  const cx = (box.x + box.width / 2) / width
  const cy = (box.y + box.height / 2) / height
  return regions.some((r) => cx >= r.x && cx <= r.x + r.w && cy >= r.y && cy <= r.y + r.h)
}

/**
 * 算出哪些文字被剔除：在剔除範圍內、或信心太低的會被剔除，
 * 另外手動點過的（toggled）會反過來，被剔除的可以點回來保留。
 */
export function excludedIndexes(
  items: OcrItem[],
  width: number,
  height: number,
  regions: Region[],
  toggled: ReadonlySet<number>,
): Set<number> {
  const out = new Set<number>()
  items.forEach((item, i) => {
    const auto = item.confidence < LOW_CONFIDENCE || inRegions(item.box, width, height, regions)
    if (auto !== toggled.has(i)) out.add(i)
  })
  return out
}

/** 依原本的行把沒被剔除的文字接回去，整行都被剔除就不留空行 */
export function buildText(items: OcrItem[], excluded: ReadonlySet<number>): string {
  const lines = new Map<number, string[]>()
  items.forEach((item, i) => {
    if (excluded.has(i)) return
    const parts = lines.get(item.line) ?? []
    parts.push(item.text)
    lines.set(item.line, parts)
  })
  return [...lines.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([, parts]) => parts.join(' '))
    .filter((line) => line.trim() !== '')
    .join('\n')
}
