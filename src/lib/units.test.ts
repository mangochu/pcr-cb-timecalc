import { describe, expect, it } from 'vitest'
import {
  decodeTeam,
  displayName,
  encodeTeam,
  getUnit,
  iconUrl,
  mainElement,
  normalize,
  positionOf,
  searchUnits,
  sortByPosition,
  UNITS,
} from './units'

// 用真的角色資料測：ヒヨリ 200、ペコリーヌ 155、キャル 750、ユイ 800
const HIYORI = 100101
const YUI = 100201
const PECO = 105801
const KYARU = 106001

describe('normalize', () => {
  it('folds katakana, width and case so different spellings match', () => {
    expect(normalize('ペコリーヌ')).toBe('ぺこりーぬ')
    expect(normalize('ﾍﾟｺ')).toBe('ぺこ')
    expect(normalize(' ＡＢ c ')).toBe('abc')
  })
})

describe('searchUnits', () => {
  it('matches Japanese, kana and Taiwanese names', () => {
    expect(searchUnits('ペコ').map((u) => u.id)).toContain(PECO)
    expect(searchUnits('ぺこ').map((u) => u.id)).toContain(PECO)
    expect(searchUnits('佩可').map((u) => u.id)).toContain(PECO)
    expect(searchUnits('凱留').map((u) => u.id)).toContain(KYARU)
  })

  it('ranks exact matches before variants', () => {
    expect(searchUnits('日和')[0].id).toBe(HIYORI)
    expect(searchUnits('ヒヨリ')[0].id).toBe(HIYORI)
    // ネネカ 的各種版本假名都是 ねねか，還是要本人排第一
    expect(searchUnits('ネネカ')[0].jp).toBe('ネネカ')
    expect(searchUnits('ねねか')[0].jp).toBe('ネネカ')
  })

  it('returns everything for an empty query', () => {
    expect(searchUnits('  ')).toHaveLength(UNITS.length)
  })
})

describe('displayName', () => {
  it('prefers the Taiwanese name and falls back to Japanese', () => {
    expect(displayName(getUnit(HIYORI)!)).toBe('日和')
    expect(displayName({ id: 1, jp: 'テスト', kana: 'てすと', range: 1, icons: [] })).toBe('テスト')
  })
})

describe('iconUrl', () => {
  it('uses the 6-star icon only when it exists', () => {
    const unit = { id: 100101, jp: '', kana: '', range: 1, icons: [3] }
    expect(iconUrl(unit, true)).toMatch(/units\/icons\/100131\.webp$/)
    expect(iconUrl({ ...unit, icons: [3, 6] }, true)).toMatch(/units\/icons\/100161\.webp$/)
    expect(iconUrl({ ...unit, icons: [] })).toBeNull()
  })
})

describe('positionOf', () => {
  it('splits front, middle and back line at 300 and 600', () => {
    expect(positionOf({ range: 155 })).toBe('front') // ペコリーヌ
    expect(positionOf({ range: 299 })).toBe('front')
    expect(positionOf({ range: 300 })).toBe('middle')
    expect(positionOf({ range: 599 })).toBe('middle')
    expect(positionOf({ range: 600 })).toBe('back')
    expect(positionOf(getUnit(YUI)!)).toBe('back')
  })
})

describe('mainElement', () => {
  // ヒヨリ 火、ユイ 光、ペコリーヌ 光、キャル 闇
  it('returns the most common element', () => {
    expect(mainElement([{ id: HIYORI }, { id: YUI }, { id: PECO }])).toBe(4)
  })

  it('returns nothing for an empty team or a tie', () => {
    expect(mainElement([])).toBeUndefined()
    expect(mainElement([{ id: HIYORI }, { id: KYARU }])).toBeUndefined()
  })
})

describe('sortByPosition', () => {
  it('puts the back line on the left and the front line on the right, like the game', () => {
    const team = [{ id: HIYORI }, { id: YUI }, { id: PECO }, { id: KYARU }]
    expect(sortByPosition(team).map((m) => m.id)).toEqual([YUI, KYARU, HIYORI, PECO])
  })

  it('puts unknown units at the back', () => {
    expect(sortByPosition([{ id: HIYORI }, { id: 999901 }]).map((m) => m.id)).toEqual([999901, HIYORI])
  })
})

describe('team codes', () => {
  it('round-trips members and their star', () => {
    const team = [{ id: HIYORI, star6: true }, { id: YUI }]
    expect(encodeTeam(team)).toEqual([100161, 100231])
    expect(decodeTeam(encodeTeam(team))).toEqual(team)
  })

  it('rejects anything malformed', () => {
    expect(decodeTeam(undefined)).toBeUndefined()
    expect(decodeTeam([])).toBeUndefined()
    expect(decodeTeam([100101])).toBeUndefined()
    expect(decodeTeam(['100131'])).toBeUndefined()
  })
})
