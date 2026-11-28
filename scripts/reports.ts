// 彙整「沒認出的角色名」回報：每個名字被配上哪些角色、幾次。
// 用法：
//   pnpm reports                     所有還沒處理的回報
//   pnpm reports --since 2026-12-01  只看這天（含）之後的回報
//   pnpm reports --all               已經認得的名字也列出來
// 已經加進暱稱、現在認得的名字預設不列。看完自己挑合理的加進 src/data/unitAliases.json，再跑 pnpm readings。
// 需要先 pnpm wrangler login。

import { execSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { parseArgs } from 'node:util'
import { runnerImport } from 'vite'
import { UNITS_PATH, type Unit } from './units/shared.ts'

const { values: args } = parseArgs({
  options: { since: { type: 'string' }, all: { type: 'boolean', default: false } },
})
if (args.since !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(args.since)) {
  console.error('--since 的格式是 YYYY-MM-DD，例如 --since 2026-12-01')
  process.exit(1)
}

const DB = 'pcr-cb-timecalc-reports'
const where = args.since ? ` WHERE created_at >= '${args.since}'` : ''
const raw = execSync(
  `pnpm --silent wrangler d1 execute ${DB} --remote --json --config worker/wrangler.toml ` +
    `--command "SELECT names, units, created_at FROM reports${where} ORDER BY id"`,
  { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] },
)
const rows = (JSON.parse(raw) as { results: { names: string; units: string; created_at: string }[] }[])[0].results

const units: Unit[] = JSON.parse(readFileSync(UNITS_PATH, 'utf8')).units
const nameOf = new Map(units.map((u) => [u.id, u.tw ?? u.jp]))

// 用網站同一份偵測邏輯判斷名字現在認不認得（暱稱、讀音、簡體都算）
type Detect = (text: string) => { unknown: string[] }
const { module } = await runnerImport<{ detectTeam: Detect }>('/src/lib/detectTeam.ts', { logLevel: 'error' })
const known = (name: string) => module.detectTeam(`1:00 ${name} → ooooo`).unknown.length === 0

/** 名字 → 角色 ID → 次數 */
const pairs = new Map<string, Map<number, number>>()
for (const row of rows) {
  for (const name of JSON.parse(row.names) as string[]) {
    const counts = pairs.get(name) ?? new Map<number, number>()
    pairs.set(name, counts)
    for (const id of JSON.parse(row.units) as number[]) counts.set(id, (counts.get(id) ?? 0) + 1)
  }
}

const skipped = args.all ? [] : [...pairs.keys()].filter(known)
for (const name of skipped) pairs.delete(name)

const range = rows.length ? `（${rows[0].created_at} ～ ${rows.at(-1)!.created_at}）` : ''
console.log(`共 ${rows.length} 筆回報${range}${args.since ? `，${args.since} 之後` : ''}`)
if (skipped.length) console.log(`略過 ${skipped.length} 個已經認得的名字：${skipped.join('、')}（--all 會列出來）`)
console.log()

const top = (m: Map<number, number>) => Math.max(...m.values())
for (const [name, counts] of [...pairs].sort((a, b) => top(b[1]) - top(a[1]))) {
  const list = [...counts]
    .sort((a, b) => b[1] - a[1])
    .map(([id, n]) => `${nameOf.get(id) ?? id} ×${n}`)
    .join('、')
  console.log(`${name} → ${list}`)
}
if (!pairs.size) console.log('沒有需要處理的名字')
