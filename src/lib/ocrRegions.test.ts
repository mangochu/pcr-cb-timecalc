import { describe, expect, it } from 'vitest'
import { buildText, excludedIndexes, inRegions, isUsable, regionFromPoints, type OcrItem } from './ocrRegions'

const item = (text: string, x: number, y: number, width = 20, height = 10): OcrItem => ({
  text,
  box: { x, y, width, height },
  confidence: 0.95,
})

// 100x100 的圖：左邊是時間軸，右邊是 TOTAL DAMAGE
const items = [
  item('1:20 ユイ', 0, 0),
  item('TOTAL DAMAGE', 70, 0),
  item('1:05 OOXOO', 0, 20),
  item('431229', 70, 40),
]

describe('regionFromPoints', () => {
  it('不管拖曳方向都得到正的寬高，並截在圖片內', () => {
    const r = regionFromPoints(0.8, 0.9, 0.2, -0.1)
    expect(r.x).toBeCloseTo(0.2)
    expect(r.y).toBe(0)
    expect(r.w).toBeCloseTo(0.6)
    expect(r.h).toBeCloseTo(0.9)
  })
})

describe('isUsable', () => {
  it('只有符號或空白的框算雜訊', () => {
    expect(isUsable({ text: '', confidence: 0.99 })).toBe(false)
    expect(isUsable({ text: ' ・ - ', confidence: 0.99 })).toBe(false)
    expect(isUsable({ text: '>可蘿', confidence: 0.99 })).toBe(true)
    expect(isUsable({ text: '0:01', confidence: 0.99 })).toBe(true)
  })

  it('信心低於門檻的不顯示', () => {
    expect(isUsable({ text: 'Ty', confidence: 0.55 })).toBe(false)
    expect(isUsable({ text: 'Ty', confidence: 0.6 })).toBe(true)
  })
})

describe('inRegions', () => {
  it('用文字框中心點判斷', () => {
    const r = [{ x: 0.6, y: 0, w: 0.4, h: 1 }]
    expect(inRegions(items[1].box, 100, 100, r)).toBe(true)
    expect(inRegions(items[0].box, 100, 100, r)).toBe(false)
  })
  it('還不知道圖片尺寸時不剔除', () => {
    expect(inRegions(items[1].box, 0, 0, [{ x: 0, y: 0, w: 1, h: 1 }])).toBe(false)
  })
})

describe('excludedIndexes / buildText', () => {
  const right = [{ x: 0.6, y: 0, w: 0.4, h: 1 }]

  it('剔除右邊範圍，整行都被剔除的不留空行', () => {
    const ex = excludedIndexes(items, 100, 100, right, new Set())
    expect([...ex]).toEqual([1, 3])
    expect(buildText(items, ex)).toBe('1:20 ユイ\n1:05 OOXOO')
  })

  it('手動點選會反轉：範圍外的被剔除、範圍內的被保留', () => {
    const ex = excludedIndexes(items, 100, 100, right, new Set([2, 3]))
    expect(buildText(items, ex)).toBe('1:20 ユイ\n431229')
  })

  it('用位置重新分行：剔除很高的雜訊框之後，上下兩行不會黏在一起', () => {
    // 字高 30、行距 45，跟實際截圖差不多；右邊有個跨好幾行的背景雜訊框
    const shot = [
      item('0:53 可蘿 OOXXX>章鱼 OOXOX', 0, 315, 520, 30),
      item('>克 OXXXX', 0, 360, 190, 30),
      item('Auto on', 220, 362, 90, 26), // 同一行但位置稍微偏一點
      item('0:52 切嚕 OXOXX', 0, 405, 300, 30),
      item('雜訊', 680, 300, 150, 140),
    ]
    const ex = excludedIndexes(shot, 834, 1000, [{ x: 0.8, y: 0, w: 0.2, h: 1 }], new Set())
    expect(buildText(shot, ex)).toBe('0:53 可蘿 OOXXX>章鱼 OOXOX\n>克 OXXXX Auto on\n0:52 切嚕 OXOXX')
  })

  it('同一行由左到右接，不管辨識回傳的順序', () => {
    const shot = [item('OOXOO', 50, 1), item('1:05', 0, 0)]
    expect(buildText(shot, new Set())).toBe('1:05 OOXOO')
  })

  it('沒有剔除時同一行用空白接起來', () => {
    expect(buildText(items, new Set())).toBe('1:20 ユイ TOTAL DAMAGE\n1:05 OOXOO\n431229')
  })
})
