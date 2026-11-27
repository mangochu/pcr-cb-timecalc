import { describe, expect, it } from 'vitest'
import { buildUnits, nextRelease, parseDbTime, stringifyUnitsFile, type UnitRow } from './build.ts'

const row = (unit_id: number, unit_name: string, extra: Partial<UnitRow> = {}): UnitRow => ({
  unit_id,
  unit_name,
  kana: unit_name,
  search_area_width: 200,
  start_time: '2015/04/01 15:00:00',
  ...extra,
})

const NOW = new Date('2026-11-28T00:00:00Z')

describe('parseDbTime', () => {
  it('reads JST times, with or without zero padding', () => {
    expect(parseDbTime('2015/04/01 15:00:00')).toBe(Date.parse('2015-04-01T06:00:00Z'))
    expect(parseDbTime('2022/07/19 8:00:00')).toBe(Date.parse('2022-07-18T23:00:00Z'))
    expect(parseDbTime('abc')).toBeNull()
    expect(parseDbTime(123)).toBeNull()
  })
})

describe('buildUnits', () => {
  it('merges TW names by unit id and keeps JP-only units', () => {
    const units = buildUnits(
      [row(100101, 'ヒヨリ', { kana: 'ひより' }), row(141201, 'ラッキーライラック', { search_area_width: 330 })],
      [row(100101, '日和')],
      NOW,
    )
    expect(units).toEqual([
      { id: 100101, jp: 'ヒヨリ', kana: 'ひより', tw: '日和', range: 200 },
      { id: 141201, jp: 'ラッキーライラック', kana: 'ラッキーライラック', range: 330 },
    ])
  })

  it('drops units that are not released yet, here or in TW', () => {
    const future = { start_time: '2026/12/01 12:00:00' }
    const units = buildUnits([row(100101, 'ヒヨリ'), row(100201, 'ユイ', future)], [row(100101, '日和', future)], NOW)
    expect(units).toEqual([{ id: 100101, jp: 'ヒヨリ', kana: 'ヒヨリ', range: 200 }])
  })

  it('drops story-only versions (range 0), enemies and same-name duplicates', () => {
    const units = buildUnits(
      [
        row(105801, 'ペコリーヌ'),
        row(119401, 'ペコリーヌ', { search_area_width: 0 }),
        row(105701, 'ジータ'),
        row(170101, 'ジータ'),
        row(300101, '敵'),
      ],
      [],
      NOW,
    )
    expect(units.map((u) => u.id)).toEqual([105701, 105801])
  })
})

describe('nextRelease', () => {
  it('returns the earliest upcoming playable release', () => {
    const rows = [
      row(100101, 'a'),
      row(100201, 'b', { start_time: '2026/12/10 12:00:00' }),
      row(100301, 'c', { start_time: '2026/12/01 12:00:00' }),
      row(100401, 'd', { start_time: '2026/11/29 12:00:00', search_area_width: 0 }),
    ]
    expect(nextRelease(rows, NOW)).toBe('2026-12-01T03:00:00.000Z')
    expect(nextRelease([row(100101, 'a')], NOW)).toBeUndefined()
  })
})

describe('stringifyUnitsFile', () => {
  it('writes one unit per line', () => {
    const text = stringifyUnitsFile({
      versions: { jp: '1', tw: '2' },
      units: [
        { id: 1, jp: 'a', kana: 'a', range: 1, icons: [3] },
        { id: 2, jp: 'b', kana: 'b', range: 2, icons: [] },
      ],
    })
    expect(text.split('\n')).toHaveLength(8)
    expect(JSON.parse(text).units).toHaveLength(2)
  })
})
