import type { DatabaseSync } from 'node:sqlite'
import { FINGERPRINT_FIELDS, type Fingerprint, type FingerprintField } from './shared.ts'
import { parseDbTime, type UnitRow } from './build.ts'

/** 每個欄位至少要有這個比例的已知角色值完全對上，才算找到（留一點空間給改名、調整數值） */
export const MIN_MATCH_RATIO = 0.9

export interface Located {
  table: string
  idColumn: string
  /** 指紋欄位名 → 現在資料庫裡的（雜湊）欄位名 */
  columns: Record<FingerprintField, string>
  /** 每個欄位對上的比例，失敗時印出來方便查 */
  ratios: Record<FingerprintField, number>
  /** 開始時間欄位（start_time） */
  startColumn: string
}

type Row = Record<string, unknown>

/**
 * 在表名、欄位名都被雜湊過的 master.db 裡，用內容找出 unit_data 和要用的欄位。
 *
 * 1. 每張表找「ID 欄」：值不重複，而且包含九成以上指紋裡的 unit_id
 * 2. 對每個指紋欄位，找出值跟指紋最吻合的欄位（同一個欄位不重複使用）
 * 3. 所有欄位都吻合的表裡，挑最差欄位分數最高的那張
 *
 * 找不到就丟錯，讓產生流程直接失敗，不會寫出錯的資料。
 */
export function locateUnitTable(db: DatabaseSync, fp: Fingerprint): Located {
  const ids = Object.keys(fp.unit_name).map(Number)
  const tables = db
    .prepare(`select name from sqlite_master where type = 'table'`)
    .all()
    .map((r) => String(r.name))

  let best: Located | null = null
  let bestScore = -1
  const report: string[] = []

  for (const table of tables) {
    const count = Number(db.prepare(`select count(*) as c from "${table}"`).get()?.c)
    // unit_data 一列一隻角色，數量跟角色數同一個級距；太少或太多的表直接跳過，省時間
    if (count < ids.length * MIN_MATCH_RATIO || count > ids.length * 20) continue
    const rows = db.prepare(`select * from "${table}"`).all() as Row[]
    const located = matchTable(table, rows, ids, fp)
    if (!located) continue
    const score = Math.min(...Object.values(located.ratios))
    report.push(`${table}: ${formatRatios(located.ratios)}`)
    if (score > bestScore) {
      best = located
      bestScore = score
    }
  }

  if (!best || bestScore < MIN_MATCH_RATIO) {
    throw new Error(
      `找不到角色資料表（每個欄位要對上 ${MIN_MATCH_RATIO * 100}% 以上）。候選：\n${report.join('\n') || '（沒有）'}`,
    )
  }
  return best
}

function matchTable(table: string, rows: Row[], ids: number[], fp: Fingerprint): Located | null {
  if (rows.length === 0) return null
  const columns = Object.keys(rows[0])
  const idSet = new Set(ids)

  const idColumn = columns.find((col) => {
    const values = rows.map((r) => r[col])
    if (!values.every((v) => typeof v === 'number' && Number.isInteger(v))) return false
    if (new Set(values).size !== values.length) return false
    const hits = values.filter((v) => idSet.has(v as number)).length
    return hits >= ids.length * MIN_MATCH_RATIO
  })
  if (!idColumn) return null

  const byId = new Map(rows.map((r) => [r[idColumn] as number, r]))
  const common = ids.filter((id) => byId.has(id))

  // 算出每個（指紋欄位, 資料庫欄位）的吻合比例，再由高到低分配，同一個欄位只給一個指紋欄位用
  // （例如台服的 kana 跟 unit_name 內容一樣，兩個都會很高，這樣才不會指到同一欄）
  const candidates: { field: FingerprintField; column: string; ratio: number }[] = []
  for (const field of FINGERPRINT_FIELDS) {
    for (const column of columns) {
      if (column === idColumn) continue
      const hits = common.filter((id) => byId.get(id)![column] === fp[field][id]).length
      candidates.push({ field, column, ratio: hits / ids.length })
    }
  }
  candidates.sort((a, b) => b.ratio - a.ratio)

  const assigned = new Map<FingerprintField, { column: string; ratio: number }>()
  const used = new Set<string>()
  for (const c of candidates) {
    if (assigned.has(c.field) || used.has(c.column)) continue
    assigned.set(c.field, c)
    used.add(c.column)
  }

  const pick = <T>(f: (v: { column: string; ratio: number }) => T) =>
    Object.fromEntries(FINGERPRINT_FIELDS.map((field) => [field, f(assigned.get(field) ?? { column: '', ratio: 0 })]))

  const startColumn = findStartColumn(rows, columns)
  if (!startColumn) return null

  return {
    table,
    idColumn,
    columns: pick((v) => v.column) as Record<FingerprintField, string>,
    ratios: pick((v) => v.ratio) as Record<FingerprintField, number>,
    startColumn,
  }
}

/**
 * 開始時間的值會變（遊戲改過很多角色的開始時間），沒辦法用指紋比對，改用形狀判斷：
 * unit_data 剛好有兩個日期欄位（start_time、end_time），每一列都是開始 ≤ 結束。
 */
export function findStartColumn(rows: Row[], columns: string[]): string | null {
  const dates = columns.filter((c) => rows.every((r) => parseDbTime(r[c]) !== null))
  if (dates.length !== 2) return null
  const [a, b] = dates
  const le = (x: string, y: string) => rows.every((r) => parseDbTime(r[x])! <= parseDbTime(r[y])!)
  if (le(a, b)) return a
  if (le(b, a)) return b
  return null
}

export function formatRatios(ratios: Record<string, number>): string {
  return Object.entries(ratios)
    .map(([k, v]) => `${k} ${(v * 100).toFixed(1)}%`)
    .join(', ')
}

/** 依找到的位置讀出所有角色列，換成原本的欄位名 */
export function readUnitRows(db: DatabaseSync, loc: Located): UnitRow[] {
  const select = [
    `"${loc.idColumn}" as unit_id`,
    ...FINGERPRINT_FIELDS.map((f) => `"${loc.columns[f]}" as ${f}`),
    `"${loc.startColumn}" as start_time`,
  ].join(', ')
  return db.prepare(`select ${select} from "${loc.table}" order by unit_id`).all() as never
}

/** 屬性編號：1 火、2 水、3 風、4 光、5 闇（跟遊戲的屬性名稱表一致，產生時會核對） */
export const ELEMENT_NAMES = ['火', '水', '風', '光', '闇'] as const

/**
 * 找出每隻角色的屬性：一張表有 unit_id 欄和屬性欄（1～5），屬性值跟指紋對上九成以上。
 * 也核對屬性名稱表，確定 1～5 還是對應火水風光闇，不然直接丟錯。
 */
export function readElements(db: DatabaseSync, fp: Record<string, number>): Map<number, number> {
  assertElementNames(db)
  const ids = Object.keys(fp).map(Number)
  const idSet = new Set(ids)
  const tables = db
    .prepare(`select name from sqlite_master where type = 'table'`)
    .all()
    .map((r) => String(r.name))

  let best: { map: Map<number, number>; ratio: number } | null = null
  for (const table of tables) {
    const count = Number(db.prepare(`select count(*) as c from "${table}"`).get()?.c)
    if (count < ids.length * MIN_MATCH_RATIO || count > ids.length * 20) continue
    const rows = db.prepare(`select * from "${table}"`).all() as Row[]
    const columns = Object.keys(rows[0] ?? {})
    for (const idColumn of columns) {
      const values = rows.map((r) => r[idColumn])
      if (new Set(values).size !== values.length) continue
      if (values.filter((v) => idSet.has(v as number)).length < ids.length * MIN_MATCH_RATIO) continue
      for (const column of columns) {
        if (column === idColumn || !rows.every((r) => Number.isInteger(r[column]) && (r[column] as number) >= 1 && (r[column] as number) <= 5)) continue
        const map = new Map(rows.map((r) => [r[idColumn] as number, r[column] as number]))
        const ratio = ids.filter((id) => map.get(id) === fp[id]).length / ids.length
        if (!best || ratio > best.ratio) best = { map, ratio }
      }
    }
  }
  if (!best || best.ratio < MIN_MATCH_RATIO) {
    throw new Error(`找不到屬性資料（最接近的只對上 ${((best?.ratio ?? 0) * 100).toFixed(1)}%）`)
  }
  console.log(`屬性：對上 ${(best.ratio * 100).toFixed(1)}%`)
  return best.map
}

/** 屬性名稱表：5 列，編號 1～5 依序是火水風光闇 */
function assertElementNames(db: DatabaseSync) {
  const tables = db
    .prepare(`select name from sqlite_master where type = 'table'`)
    .all()
    .map((r) => String(r.name))
  for (const table of tables) {
    if (Number(db.prepare(`select count(*) as c from "${table}"`).get()?.c) !== ELEMENT_NAMES.length) continue
    const rows = db.prepare(`select * from "${table}"`).all() as Row[]
    const columns = Object.keys(rows[0])
    const nameColumn = columns.find((c) => rows.every((r) => ELEMENT_NAMES.includes(r[c] as never)))
    if (!nameColumn) continue
    const ok = columns.some((c) => rows.every((r) => r[c] === ELEMENT_NAMES.indexOf(r[nameColumn] as never) + 1))
    if (ok) return
    throw new Error('屬性名稱表的編號跟以前不一樣了（1～5 不再是火水風光闇），請檢查')
  }
  throw new Error('找不到屬性名稱表（火水風光闇）')
}
