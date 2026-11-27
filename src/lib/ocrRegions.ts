/** 圖片上的矩形，單位是原圖像素 */
export interface Box {
  x: number
  y: number
  width: number
  height: number
}

/** 辨識到的一段文字和它在原圖上的位置 */
export interface OcrItem {
  text: string
  box: Box
  /** 0~1；同一行合併辨識時，整行共用同一個分數 */
  confidence: number
}

/** 信心低於這個值的文字直接丟掉，不顯示框也不放進結果（多半是背景圖案被誤認） */
export const MIN_CONFIDENCE = 0.6

/**
 * 值得顯示的文字框：信心夠高，而且至少有一個字母、數字或漢字／假名
 * （只有符號或空白的框是背景雜訊）
 */
export function isUsable(item: Pick<OcrItem, 'text' | 'confidence'>): boolean {
  return item.confidence >= MIN_CONFIDENCE && /[\p{L}\p{N}]/u.test(item.text)
}

/** 剔除範圍，用 0~1 的比例記錄，一次放多張尺寸不同的截圖也能套用 */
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
 * 算出哪些文字被剔除：在剔除範圍內的會被剔除，
 * 另外手動點過的（toggled）會反過來，範圍內的可以點回來保留。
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
    if (inRegions(item.box, width, height, regions) !== toggled.has(i)) out.add(i)
  })
  return out
}

/**
 * 只用沒被剔除的文字框重新分行，再接成文字。
 * 不沿用辨識模型分好的行：背景雜訊的框常常很高，會把上下兩行黏成同一行，
 * 剔除雜訊之後要重新分才會正確。
 * 依垂直中心由上往下排，跟目前這行的中心差不到字高一半就算同一行，同一行由左到右接起來。
 */
export function buildText(items: OcrItem[], excluded: ReadonlySet<number>): string {
  const kept = items
    .filter((_, i) => !excluded.has(i))
    .map((item) => ({ item, cy: item.box.y + item.box.height / 2 }))
    .sort((a, b) => a.cy - b.cy)

  const lines: { cy: number; height: number; parts: typeof kept }[] = []
  for (const k of kept) {
    const line = lines.at(-1)
    const tolerance = Math.min(k.item.box.height, line?.height ?? Infinity) / 2
    if (line && Math.abs(k.cy - line.cy) <= tolerance) {
      line.parts.push(k)
      // 用平均值當這行的中心和字高，避免一路往下飄
      const n = line.parts.length
      line.cy += (k.cy - line.cy) / n
      line.height += (k.item.box.height - line.height) / n
    } else {
      lines.push({ cy: k.cy, height: k.item.box.height, parts: [k] })
    }
  }

  return lines
    .map((line) =>
      line.parts
        .sort((a, b) => a.item.box.x - b.item.box.x)
        .map((p) => p.item.text)
        .join(' '),
    )
    .filter((line) => line.trim() !== '')
    .join('\n')
}
