/**
 * 一次性工具：產生比對用的指紋（fingerprint.json）。
 *
 * 新版 master.db 的表名、欄位名都被換成雜湊，而且每次遊戲更新都會變，
 * 所以 generate.ts 是拿這份指紋（已知角色的名字、站位值、屬性）去比對內容，找出現在是哪張表、哪個欄位。
 * 指紋只要夠多角色就好，平常不需要重跑。
 *
 * - 名字、站位值：從「還沒加密」的舊版 master.db 讀
 *   （日服 10052900、台服 00180024 是最後一版沒加密的，下載點見 https://github.com/Expugn/priconne-database 的 README）
 * - 屬性、物理／魔法、職階：從現在的日服 db 用已知角色當錨點找出來，一定要剛好找到一個欄位才寫入
 *   （屬性、職階是加密之後才有的；物理／魔法舊版也有，一起用錨點找比較簡單）
 *
 * 用法：node scripts/units/make-fingerprint.ts <現在的日服 db> [<舊版日服 db> <舊版台服 db>]
 *   沒給舊版 db 就沿用 fingerprint.json 裡現有的名字指紋，只重新產生錨點找的欄位
 */
import { DatabaseSync } from 'node:sqlite'
import { readFileSync, writeFileSync } from 'node:fs'
import { ATTACK_TYPE, ELEMENT, ROLE, type Attribute } from './locate.ts'
import {
  FINGERPRINT_FIELDS,
  FINGERPRINT_PATH,
  MAX_PLAYABLE_ID,
  UNITS_PATH,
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

const [currentJpPath, jpPath, twPath] = process.argv.slice(2)
if (!currentJpPath || (jpPath && !twPath)) {
  console.error('用法：node scripts/units/make-fingerprint.ts <現在的日服 db> [<舊版日服 db> <舊版台服 db>]')
  process.exit(1)
}
let names: Pick<FingerprintFile, 'jp' | 'tw'>
if (jpPath) {
  names = { jp: fromReadable(jpPath), tw: fromReadable(twPath) }
} else {
  const existing = JSON.parse(readFileSync(FINGERPRINT_PATH, 'utf8')) as FingerprintFile
  names = { jp: existing.jp, tw: existing.tw }
}
// 角色範圍用 units.json（已經用名字指紋從現在的 db 找出來的角色）
const unitIds = (JSON.parse(readFileSync(UNITS_PATH, 'utf8')) as UnitsFile).units.map((u) => u.id)
const db = new DatabaseSync(currentJpPath, { readOnly: true })
const [element, attackType, role] = ANCHORS.map((a) => fromAnchors(db, unitIds, a))
db.close()
const file: FingerprintFile = { ...names, element, attackType, role }
writeFileSync(FINGERPRINT_PATH, JSON.stringify(file) + '\n')
console.log(
  `寫入 ${FINGERPRINT_PATH}：日服 ${Object.keys(file.jp.unit_name).length} 隻、台服 ${Object.keys(file.tw.unit_name).length} 隻、` +
    `屬性 ${Object.keys(element).length} 隻、物理／魔法 ${Object.keys(attackType).length} 隻、職階 ${Object.keys(role).length} 隻`,
)
