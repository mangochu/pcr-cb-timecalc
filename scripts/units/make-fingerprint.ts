/**
 * 一次性工具：產生比對用的指紋（fingerprint.json）。
 *
 * 新版 master.db 的表名、欄位名都被換成雜湊，而且每次遊戲更新都會變，
 * 所以 generate.ts 是拿這份指紋（已知角色的名字、站位值、屬性）去比對內容，找出現在是哪張表、哪個欄位。
 * 指紋只要夠多角色就好，平常不需要重跑。
 *
 * - 名字、站位值：從「還沒加密」的舊版 master.db 讀
 *   （日服 10052900、台服 00180024 是最後一版沒加密的，下載點見 https://github.com/Expugn/priconne-database 的 README）
 * - 國服的名字、站位值：國服沒有沒加密的舊版，從現在的國服 db 用已知角色的名字當錨點找出角色表
 * - 屬性、物理／魔法、職階：從現在的日服 db 用已知角色當錨點找出來，一定要剛好找到一個欄位才寫入
 *   （屬性、職階是加密之後才有的；物理／魔法舊版也有，一起用錨點找比較簡單）
 *
 * 用法：node scripts/units/make-fingerprint.ts [<現在的日服 db>] [--old-jp <舊版日服 db> --old-tw <舊版台服 db>] [--cn <現在的國服 db>]
 *   沒給的就沿用 fingerprint.json 裡現有的指紋（沒給現在的日服 db 就不重新找屬性、物理／魔法、職階）
 */
import { DatabaseSync } from 'node:sqlite'
import { readFileSync, writeFileSync } from 'node:fs'
import { parseArgs } from 'node:util'
import { ATTACK_TYPE, ELEMENT, ROLE, type Attribute } from './locate.ts'
import {
  FINGERPRINT_FIELDS,
  FINGERPRINT_PATH,
  MAX_PLAYABLE_ID,
  UNITS_PATH,
  type AttributeFingerprint,
  type Fingerprint,
  type FingerprintFile,
  type UnitsFile,
} from './shared.ts'

/** 錨點：unit_id → 值，由使用者確認過 */
const ANCHORS: { attr: Attribute; anchors: Record<number, number> }[] = [
  // 1 火、2 水、3 風、4 光、5 闇：厄莉絲是闇、厄莉絲（夏日）是風
  { attr: ELEMENT, anchors: { 129001: 5, 135001: 3 } },
  // 1 物理、2 魔法：日和、佩可是物理，優衣、凱留是魔法（角色簡介寫的【物理】【魔法】）
  { attr: ATTACK_TYPE, anchors: { 100101: 1, 105801: 1, 100201: 2, 106001: 2 } },
  // 職階：日和攻擊者、怜破防者、優衣治療者、宮子掩護者
  { attr: ROLE, anchors: { 100101: 1, 100301: 2, 100201: 6, 100701: 7 } },
]

/**
 * 國服角色表的錨點：unit_id → 欄位值（由使用者確認過）。
 * unit_name 是簡體譯名，kana 欄是拼音
 */
const CN_ANCHORS: Record<'unit_name' | 'kana', Record<number, string>> = {
  unit_name: { 100101: '日和莉', 106001: '凯露', 107801: '凯露（夏日）' },
  kana: { 100101: 'riheli', 106001: 'kailu' },
}

/**
 * 在加密過的 db 裡用錨點找出角色表：有一欄是 unit_id（值不重複、包含錨點角色），
 * 名字欄、假名欄的值跟錨點完全一樣，還有一欄跟日服的站位值對上九成以上。一定要剛好找到一張表
 */
function fromNameAnchors(path: string, jpRange: Record<string, string | number>): Fingerprint {
  const db = new DatabaseSync(path, { readOnly: true })
  const found: Fingerprint[] = []
  for (const { name } of db.prepare(`select name from sqlite_master where type = 'table'`).all()) {
    const rows = db.prepare(`select * from "${String(name)}"`).all()
    if (rows.length < 100 || rows.length > 10000) continue
    const columns = Object.keys(rows[0])
    for (const idColumn of columns) {
      const values = rows.map((r) => r[idColumn])
      if (!values.every((v) => Number.isInteger(v)) || new Set(values).size !== values.length) continue
      const byId = new Map(rows.map((r) => [Number(r[idColumn]), r]))
      const matches = (anchors: Record<number, string>) => (column: string) =>
        Object.entries(anchors).every(([id, v]) => byId.get(Number(id))?.[column] === v)
      const nameColumn = columns.find(matches(CN_ANCHORS.unit_name))
      const kanaColumn = columns.find(matches(CN_ANCHORS.kana))
      if (!nameColumn || !kanaColumn) continue
      const shared = [...byId.keys()].filter((id) => id < MAX_PLAYABLE_ID && String(id) in jpRange)
      const rangeColumn = columns.find(
        (c) => c !== idColumn && shared.filter((id) => byId.get(id)![c] === jpRange[id]).length >= shared.length * 0.9,
      )
      if (!rangeColumn) continue
      const fp: Fingerprint = { unit_name: {}, kana: {}, search_area_width: {} }
      for (const [id, row] of byId) {
        if (id >= MAX_PLAYABLE_ID) continue
        fp.unit_name[id] = row[nameColumn] as string
        fp.kana[id] = row[kanaColumn] as string
        fp.search_area_width[id] = row[rangeColumn] as number
      }
      found.push(fp)
    }
  }
  db.close()
  if (found.length !== 1) throw new Error(`國服角色表應該剛好一張，找到 ${found.length} 張`)
  return found[0]
}

function fromReadable(path: string): Fingerprint {
  const db = new DatabaseSync(path, { readOnly: true })
  const rows = db
    .prepare(`select unit_id, ${FINGERPRINT_FIELDS.join(', ')} from unit_data where unit_id < ? order by unit_id`)
    .all(MAX_PLAYABLE_ID)
  const fp = Object.fromEntries(FINGERPRINT_FIELDS.map((f) => [f, {}])) as Fingerprint
  for (const row of rows) {
    for (const f of FINGERPRINT_FIELDS) fp[f][String(row.unit_id)] = row[f] as string | number
  }
  db.close()
  return fp
}

/** 用錨點在現在的 db 裡找欄位：值都在範圍內、涵蓋九成五以上的角色、錨點全部對上，而且只能有一個 */
function fromAnchors(
  db: DatabaseSync,
  unitIds: number[],
  { attr, anchors }: (typeof ANCHORS)[number],
): Record<string, number> {
  const ids = new Set(unitIds)
  // 同一張表可能有好幾個 unit_id 欄（unit_data 就有），同一個欄位只算一次
  const found = new Map<string, Map<number, number>>()
  for (const { name } of db.prepare(`select name from sqlite_master where type = 'table'`).all()) {
    const rows = db.prepare(`select * from "${String(name)}"`).all()
    if (rows.length < 100 || rows.length > 10000) continue
    const columns = Object.keys(rows[0])
    for (const idColumn of columns) {
      const values = rows.map((r) => r[idColumn])
      if (new Set(values).size !== values.length) continue
      if (values.filter((v) => ids.has(v as number)).length < ids.size * 0.95) continue
      for (const column of columns) {
        const inRange = (v: unknown) => Number.isInteger(v) && Number(v) >= attr.min && Number(v) <= attr.max
        if (column === idColumn || !rows.every((r) => inRange(r[column]))) continue
        const map = new Map(rows.map((r) => [Number(r[idColumn]), Number(r[column])]))
        if (Object.entries(anchors).every(([id, v]) => map.get(Number(id)) === v)) found.set(`${String(name)}.${column}`, map)
      }
    }
  }
  if (found.size !== 1) throw new Error(`${attr.label}欄位應該剛好一個，找到 ${found.size} 個`)
  const [map] = found.values()
  return Object.fromEntries(unitIds.filter((id) => map.has(id)).map((id) => [id, map.get(id)!]))
}

const { values: opts, positionals } = parseArgs({
  allowPositionals: true,
  options: { 'old-jp': { type: 'string' }, 'old-tw': { type: 'string' }, cn: { type: 'string' } },
})
const [currentJpPath] = positionals
if (!opts['old-jp'] !== !opts['old-tw']) {
  console.error('用法：node scripts/units/make-fingerprint.ts [<現在的日服 db>] [--old-jp <舊版日服 db> --old-tw <舊版台服 db>] [--cn <現在的國服 db>]')
  process.exit(1)
}
const existing = JSON.parse(readFileSync(FINGERPRINT_PATH, 'utf8')) as Partial<FingerprintFile>
const jp = opts['old-jp'] ? fromReadable(opts['old-jp']) : existing.jp
const tw = opts['old-tw'] ? fromReadable(opts['old-tw']) : existing.tw
if (!jp || !tw) throw new Error('fingerprint.json 沒有日服、台服的指紋，要給 --old-jp、--old-tw')
const cn = opts.cn ? fromNameAnchors(opts.cn, jp.search_area_width) : existing.cn
if (!cn) throw new Error('fingerprint.json 沒有國服的指紋，要給 --cn')
const names = { jp, tw, cn }
// 角色範圍用 units.json（已經用名字指紋從現在的 db 找出來的角色）
const unitIds = (JSON.parse(readFileSync(UNITS_PATH, 'utf8')) as UnitsFile).units.map((u) => u.id)
let attributes: AttributeFingerprint
if (currentJpPath) {
  const db = new DatabaseSync(currentJpPath, { readOnly: true })
  const [element, attackType, role] = ANCHORS.map((a) => fromAnchors(db, unitIds, a))
  db.close()
  attributes = { element, attackType, role }
} else {
  if (!existing.element || !existing.attackType || !existing.role) throw new Error('fingerprint.json 沒有屬性指紋，要給現在的日服 db')
  attributes = { element: existing.element, attackType: existing.attackType, role: existing.role }
}
const { element, attackType, role } = attributes
const file: FingerprintFile = { ...names, element, attackType, role }
writeFileSync(FINGERPRINT_PATH, JSON.stringify(file) + '\n')
console.log(
  `寫入 ${FINGERPRINT_PATH}：日服 ${Object.keys(file.jp.unit_name).length} 隻、台服 ${Object.keys(file.tw.unit_name).length} 隻、` +
    `國服 ${Object.keys(file.cn.unit_name).length} 隻、` +
    `屬性 ${Object.keys(element).length} 隻、物理／魔法 ${Object.keys(attackType).length} 隻、職階 ${Object.keys(role).length} 隻`,
)
