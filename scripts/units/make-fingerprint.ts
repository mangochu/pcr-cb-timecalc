/**
 * 一次性工具：從「還沒加密」的舊版 master.db 產生比對用的指紋（fingerprint.json）。
 *
 * 新版 master.db 的表名、欄位名都被換成雜湊，而且每次遊戲更新都會變，
 * 所以 generate.ts 是拿這份指紋（已知角色的名字、站位值等）去比對內容，找出現在是哪張表、哪個欄位。
 * 指紋只要舊版資料夠多角色就好，平常不需要重跑。
 *
 * 用法：node scripts/units/make-fingerprint.ts <舊版日服 db> <舊版台服 db>
 * 舊版下載點見 https://github.com/Expugn/priconne-database 的 README
 * （日服 10052900、台服 00180024 是最後一版沒加密的）
 */
import { DatabaseSync } from 'node:sqlite'
import { writeFileSync } from 'node:fs'
import { FINGERPRINT_FIELDS, FINGERPRINT_PATH, MAX_PLAYABLE_ID, type Fingerprint } from './shared.ts'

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

const [jpPath, twPath] = process.argv.slice(2)
if (!jpPath || !twPath) {
  console.error('用法：node scripts/units/make-fingerprint.ts <舊版日服 db> <舊版台服 db>')
  process.exit(1)
}
const out = { jp: fromReadable(jpPath), tw: fromReadable(twPath) }
writeFileSync(FINGERPRINT_PATH, JSON.stringify(out) + '\n')
console.log(`寫入 ${FINGERPRINT_PATH}：日服 ${Object.keys(out.jp.unit_name).length} 隻、台服 ${Object.keys(out.tw.unit_name).length} 隻`)
