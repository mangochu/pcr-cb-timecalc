import { describe, expect, it } from 'vitest'
import { buildUnits, stringifyUnitsFile, type UnitRow } from './build.ts'

const row = (unit_id: number, unit_name: string, extra: Partial<UnitRow> = {}): UnitRow => ({
  unit_id,
  unit_name,
  kana: unit_name,
  search_area_width: 200,
  ...extra,
})

describe('buildUnits', () => {
  it('merges CN names by unit id', () => {
    const units = buildUnits([row(106001, 'キャル')], [row(106001, '凱留')], {}, [row(106001, '凯露'), row(100101, '日和莉')])
    expect(units).toEqual([{ id: 106001, jp: 'キャル', kana: 'キャル', tw: '凱留', cn: '凯露', range: 200 }])
  })

  it('merges TW names by unit id and keeps JP-only units', () => {
    const units = buildUnits(
      [row(100101, 'ヒヨリ', { kana: 'ひより' }), row(141201, 'ラッキーライラック', { search_area_width: 330 })],
      [row(100101, '日和')],
    )
    expect(units).toEqual([
      { id: 100101, jp: 'ヒヨリ', kana: 'ひより', tw: '日和', range: 200 },
      { id: 141201, jp: 'ラッキーライラック', kana: 'ラッキーライラック', range: 330 },
    ])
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
    )
    expect(units.map((u) => u.id)).toEqual([105701, 105801])
  })

  it('adds element, attack type and role, leaving them out for units without', () => {
    const units = buildUnits([row(100101, 'ヒヨリ'), row(118301, 'ハツネ（ハツネ&シオリ）')], [], {
      element: new Map([[100101, 1]]),
      attackType: new Map([[100101, 1]]),
      role: new Map([[100101, 1]]),
    })
    expect(units).toEqual([
      { id: 100101, jp: 'ヒヨリ', kana: 'ヒヨリ', range: 200, element: 1, attackType: 1, role: 1 },
      { id: 118301, jp: 'ハツネ（ハツネ&シオリ）', kana: 'ハツネ（ハツネ&シオリ）', range: 200 },
    ])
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
