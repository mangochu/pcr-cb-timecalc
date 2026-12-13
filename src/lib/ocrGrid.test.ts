import { describe, expect, it } from 'vitest'
import { readGrid, type Pixels } from './ocrGrid'
import { buildText, type OcrItem } from './ocrRegions'
import { normalizeOcrText } from './ocrNormalize'

const WIDTH = 500
const ROW = 40
const COLS = [200, 250, 300, 350, 400]

/** 白底的圖，可以畫黑色（或指定顏色）的圓圈、橫線、整塊底色 */
function canvas(height: number) {
  const data = new Uint8ClampedArray(WIDTH * height * 4).fill(255)
  const set = (x: number, y: number, rgb: [number, number, number]) => {
    const i = (Math.round(y) * WIDTH + Math.round(x)) * 4
    data.set(rgb, i)
  }
  const px: Pixels = { width: WIDTH, height, data }
  return {
    px,
    ring(cx: number, cy: number, r = 13, rgb: [number, number, number] = [0, 0, 0]) {
      for (let y = cy - r - 2; y <= cy + r + 2; y++)
        for (let x = cx - r - 2; x <= cx + r + 2; x++) {
          const d = Math.hypot(x - cx, y - cy)
          if (d <= r && d >= r - 3) set(x, y, rgb)
        }
    },
    dash(cx: number, cy: number, rgb: [number, number, number] = [0, 0, 0]) {
      for (let y = cy; y <= cy + 1; y++) for (let x = cx - 12; x <= cx + 12; x++) set(x, y, rgb)
    },
    fill(x1: number, y1: number, x2: number, y2: number, rgb: [number, number, number]) {
      for (let y = y1; y <= y2; y++) for (let x = x1; x <= x2; x++) set(x, y, rgb)
    },
  }
}

const item = (text: string, x: number, y: number, width: number, height = 36): OcrItem => ({
  text,
  box: { x, y, width, height },
  confidence: 0.95,
})

/** 每列：時間（或空字串）、名字、五格（O 是圓圈、- 是橫線） */
function table(rows: [string, string, string][], extra: (c: ReturnType<typeof canvas>, rowY: number[]) => void = () => {}) {
  const c = canvas(ROW * (rows.length + 1))
  const rowY = rows.map((_, i) => ROW * (i + 1))
  const items: OcrItem[] = []
  rows.forEach(([time, name, cells], i) => {
    const y = rowY[i]
    if (time) items.push(item(time, 0, y - 18, 60))
    items.push(item(name, 70, y - 18, 90))
    ;[...cells].forEach((s, col) => (s === 'O' ? c.ring(COLS[col], y) : c.dash(COLS[col], y)))
  })
  extra(c, rowY)
  return { px: c.px, items }
}

const text = (items: OcrItem[]) => normalizeOcrText(buildText(items, new Set()))

describe('readGrid', () => {
  it('把表格每一列的圓圈和橫線認成 O/X，取代辨識模型漏掉的格子', () => {
    const { px, items } = table([
      ['1:22', 'イリヤ', 'OOO--'],
      ['1:10', 'キャル', 'OO-O-'],
      ['', 'イリヤ', '-OO-O'],
      ['0:43', 'キャル', '--OOO'],
    ])
    // 辨識模型只認到零碎的幾格
    const ocr = [...items, item('O', 188, ROW - 18, 25), item('一', 238, ROW * 3 - 18, 25)]
    expect(text(readGrid(ocr, px))).toBe('1:22 イリヤ OOOXX\n1:10 キャル OOXOX\nイリヤ XOOXO\n0:43 キャル XXOOO')
  })

  it('重點格的橘色底上的橫線也認得', () => {
    const { px, items } = table(
      [
        ['1:22', 'イリヤ', 'OOOOO'],
        ['1:14', 'イリヤ', 'OOOOO'],
        ['1:10', 'キャル', 'OOOOO'],
      ],
      (c, rowY) => {
        // 第二列第四格改成橘底上的深褐色橫線
        c.fill(COLS[3] - 20, rowY[1] - 18, COLS[3] + 20, rowY[1] + 18, [255, 190, 0])
        c.dash(COLS[3], rowY[1], [110, 80, 20])
      },
    )
    expect(text(readGrid(items, px))).toBe('1:22 イリヤ OOOOO\n1:14 イリヤ OOOXO\n1:10 キャル OOOOO')
  })

  it('表格右邊オート欄的 ON／OFF 留在同一行', () => {
    const { px, items } = table([
      ['1:22', 'イリヤ', 'OOOOO'],
      ['1:14', 'イリヤ', 'OOO--'],
      ['1:10', 'キャル', 'OOOOO'],
    ])
    const ocr = [...items, item('OFF', 440, ROW * 2 - 18, 50)]
    expect(text(readGrid(ocr, px))).toBe('1:22 イリヤ OOOOO\n1:14 イリヤ OOOXX OFF\n1:10 キャル OOOOO')
  })

  it('格子被說明文字蓋住的列保持原樣', () => {
    const { px, items } = table([
      ['1:22', 'イリヤ', 'OOOOO'],
      ['0:53', 'キャル', 'OOOOO'],
      ['0:52', 'イリヤ', 'OOOOO'],
      ['0:43', 'キャル', 'OOOOO'],
    ])
    const ocr = [...items, item('※キャル周辺がキラキラと', 180, ROW * 2 - 18, 250)]
    expect(text(readGrid(ocr, px))).toBe(
      '1:22 イリヤ OOOOO\n0:53 キャル ※キャル周辺がキラキラと\n0:52 イリヤ OOOOO\n0:43 キャル OOOOO',
    )
  })

  it('沒有表格（一般文字截圖）或列數太少時原樣回傳', () => {
    const plain = canvas(200)
    const items = [item('1:20 ユイ OOXOO', 0, 10, 200), item('1:05 涅妃 OOOOO', 0, 60, 200)]
    expect(readGrid(items, plain.px)).toBe(items)

    const few = table([
      ['1:22', 'イリヤ', 'OOOOO'],
      ['1:14', 'イリヤ', 'OOOOO'],
    ])
    expect(readGrid(few.items, few.px)).toBe(few.items)
  })

  it('表頭的頭像列左邊沒有時間或名字，不算時間軸', () => {
    const { px, items } = table([
      ['', '', 'OOOOO'],
      ['1:22', 'イリヤ', 'OOOOO'],
      ['1:14', 'イリヤ', 'OOOOO'],
      ['1:10', 'キャル', 'OOOOO'],
    ])
    // 第一列沒有時間和名字
    const ocr = items.filter((i) => i.text !== '')
    expect(text(readGrid(ocr, px))).toBe('1:22 イリヤ OOOOO\n1:14 イリヤ OOOOO\n1:10 キャル OOOOO')
  })
})
