/**
 * 一次性工具：產生比對用的指紋（fingerprint.json）。
 *
 * 新版 master.db 的表名、欄位名都被換成雜湊，而且每次遊戲更新都會變，
 * 所以 generate.ts 是拿這份指紋（已知角色的名字、站位值、屬性）去比對內容，找出現在是哪張表、哪個欄位。
 * 指紋只要夠多角色就好，平常不需要重跑。
 *
 * - 名字、站位值：從「還沒加密」的舊版 master.db 讀
 *   （日服 10052900、台服 00180024 是最後一版沒加密的，下載點見 https://github.com/Expugn/priconne-database 的 README）
 * - 屬性：屬性是加密之後才有的，從現在的日服 db 用已知角色當錨點找出來
 *   （厄莉絲 129001 是闇、厄莉絲（夏日）135001 是風），一定要剛好找到一個欄位才寫入
 *
 * 用法：node scripts/units/make-fingerprint.ts <舊版日服 db> <舊版台服 db> <現在的日服 db>
 */
import { DatabaseSync } from 'node:sqlite'
import { readFileSync, writeFileSync } from 'node:fs'
import { FINGERPRINT_FIELDS, FINGERPRINT_PATH, MAX_PLAYABLE_ID, UNITS_PATH, type Fingerprint, type UnitsFile } from './shared.ts'

/** 屬性錨點：unit_id → 屬性（1 火、2 水、3 風、4 光、5 闇），由使用者確認過 */
const ELEMENT_ANCHORS: Record<number, number> = { 129001: 5, 135001: 3 }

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

/** 用錨點在現在的 db 裡找屬性欄：值都是 1～5、涵蓋九成五以上的角色、錨點全部對上，而且只能有一個 */
function elementsFromAnchors(path: string, unitIds: number[]): Record<string, number> {
  const db = new DatabaseSync(path, { readOnly: true })
  const ids = new Set(unitIds)
  const found: Map<number, number>[] = []
  for (const { name } of db.prepare(`select name from sqlite_master where type = 'table'`).all()) {
    const rows = db.prepare(`select * from "${String(name)}"`).all()
    if (rows.length < 100 || rows.length > 10000) continue
    const columns = Object.keys(rows[0])
    for (const idColumn of columns) {
      const values = rows.map((r) => r[idColumn])
      if (new Set(values).size !== values.length) continue
      if (values.filter((v) => ids.has(v as number)).length < ids.size * 0.95) continue
      for (const column of columns) {
        if (column === idColumn || !rows.every((r) => Number.isInteger(r[column]) && Number(r[column]) >= 1 && Number(r[column]) <= 5)) continue
        const map = new Map(rows.map((r) => [Number(r[idColumn]), Number(r[column])]))
        if (Object.entries(ELEMENT_ANCHORS).every(([id, el]) => map.get(Number(id)) === el)) found.push(map)
      }
    }
  }
  db.close()
  if (found.length !== 1) throw new Error(`屬性欄位應該剛好一個，找到 ${found.length} 個`)
  return Object.fromEntries(unitIds.filter((id) => found[0].has(id)).map((id) => [id, found[0].get(id)!]))
}

const [jpPath, twPath, currentJpPath] = process.argv.slice(2)
if (!jpPath || !twPath || !currentJpPath) {
  console.error('用法：node scripts/units/make-fingerprint.ts <舊版日服 db> <舊版台服 db> <現在的日服 db>')
  process.exit(1)
}
const jp = fromReadable(jpPath)
const tw = fromReadable(twPath)
// 角色範圍用 units.json（已經用名字指紋從現在的 db 找出來的角色）
const unitIds = (JSON.parse(readFileSync(UNITS_PATH, 'utf8')) as UnitsFile).units.map((u) => u.id)
const element = elementsFromAnchors(currentJpPath, unitIds)
writeFileSync(FINGERPRINT_PATH, JSON.stringify({ jp, tw, element }) + '\n')
console.log(
  `寫入 ${FINGERPRINT_PATH}：日服 ${Object.keys(jp.unit_name).length} 隻、台服 ${Object.keys(tw.unit_name).length} 隻、屬性 ${Object.keys(element).length} 隻`,
)
