import { DatabaseSync } from 'node:sqlite'
import { describe, expect, it } from 'vitest'
import { findStartColumn, locateUnitTable, readUnitRows } from './locate.ts'
import type { Fingerprint } from './shared.ts'

const UNITS = Array.from({ length: 20 }, (_, i) => ({
  id: 100101 + i * 100,
  name: `角色${i}`,
  kana: `かな${i}`,
  range: 100 + i * 37,
}))

const fingerprint: Fingerprint = {
  unit_name: Object.fromEntries(UNITS.map((u) => [u.id, u.name])),
  kana: Object.fromEntries(UNITS.map((u) => [u.id, u.kana])),
  search_area_width: Object.fromEntries(UNITS.map((u) => [u.id, u.range])),
}

/** 模擬加密過的 master.db：表名、欄位名都是亂碼，欄位順序也打亂 */
function makeDb(opts: { renamed?: number; sameKana?: boolean } = {}) {
  const db = new DatabaseSync(':memory:')
  db.exec(`create table v1_aaa (c_start text, c_kana text, c_id integer, c_range integer, c_prefab integer, c_name text, c_end text)`)
  const insert = db.prepare(`insert into v1_aaa values (?, ?, ?, ?, ?, ?, ?)`)
  UNITS.forEach((u, i) => {
    const name = i < (opts.renamed ?? 0) ? `改名${i}` : u.name
    // 時沒補零的寫法也要能認
    insert.run('2022/07/19 8:00:00', opts.sameKana ? name : u.kana, u.id, u.range, u.id, name, '2030/12/31 15:00:00')
  })
  // 干擾用：一樣有 unit_id 和名字（像 unit_profile），但沒有站位值和日期
  db.exec(`create table v1_bbb (x_id integer, x_name text, x_voice text)`)
  const decoy = db.prepare(`insert into v1_bbb values (?, ?, ?)`)
  for (const u of UNITS) decoy.run(u.id, u.name, '聲優')
  return db
}

describe('locateUnitTable', () => {
  it('finds the unit table and columns by content', () => {
    const loc = locateUnitTable(makeDb(), fingerprint)
    expect(loc).toMatchObject({
      table: 'v1_aaa',
      idColumn: 'c_id',
      columns: { unit_name: 'c_name', kana: 'c_kana', search_area_width: 'c_range' },
      startColumn: 'c_start',
    })
  })

  it('reads rows with the original column names', () => {
    const db = makeDb()
    const rows = readUnitRows(db, locateUnitTable(db, fingerprint))
    expect(rows[0]).toEqual({
      unit_id: 100101,
      unit_name: '角色0',
      kana: 'かな0',
      search_area_width: 100,
      start_time: '2022/07/19 8:00:00',
    })
  })

  it('tolerates a few renamed units', () => {
    expect(locateUnitTable(makeDb({ renamed: 1 }), fingerprint).columns.unit_name).toBe('c_name')
  })

  it('assigns different columns when name and kana are identical (TW data)', () => {
    const twFingerprint = { ...fingerprint, kana: fingerprint.unit_name }
    const { columns } = locateUnitTable(makeDb({ sameKana: true }), twFingerprint)
    expect(new Set([columns.unit_name, columns.kana])).toEqual(new Set(['c_name', 'c_kana']))
  })

  it('throws instead of guessing when too much has changed', () => {
    expect(() => locateUnitTable(makeDb({ renamed: 10 }), fingerprint)).toThrow('找不到角色資料表')
  })
})

describe('findStartColumn', () => {
  it('picks the earlier of the two date columns', () => {
    const rows = [
      { a: '2030/12/31 15:00:00', b: '2015/04/01 15:00:00', n: 1 },
      { a: '2030/12/31 15:00:00', b: '2022/07/19 8:00:00', n: 2 },
    ]
    expect(findStartColumn(rows, ['a', 'b', 'n'])).toBe('b')
  })

  it('gives up unless there are exactly two date columns', () => {
    expect(findStartColumn([{ a: '2015/04/01 15:00:00' }], ['a'])).toBeNull()
  })
})
