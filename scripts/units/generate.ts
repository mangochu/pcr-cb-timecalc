/**
 * 產生角色資料（src/data/units.json）、比對用的讀音表、繁簡對照表（src/data/readings.json、charFolds.json）和頭像（public/units/icons/）。
 *
 * 資料來源：
 * - master.db：https://github.com/Expugn/priconne-database（社群機器人每小時同步遊戲資料）
 * - 頭像：https://redive.estertion.win/icon/unit/
 *
 * 流程：比對 master.db 版本 → 有更新才下載 → 用指紋找出角色表 → 合併日服、台服、國服 → 補下載缺的頭像。
 * 任何一步看起來不對（找不到表、角色數大減）就丟錯結束，不覆寫現有資料。
 *
 * 用法：pnpm units [--force] [--skip-icons] [--jp-db <路徑>] [--tw-db <路徑>] [--cn-db <路徑>]
 *   --force       版本沒變也重新產生
 *   --skip-icons  不下載頭像（只更新角色資料）
 *   --jp-db/--tw-db/--cn-db  用本機的 db 檔，不下載
 */
import { DatabaseSync } from 'node:sqlite'
import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { parseArgs } from 'node:util'
import sharp from 'sharp'
import {
  ATTACK_TYPE,
  assertNames,
  ELEMENT,
  ELEMENT_NAMES,
  formatRatios,
  locateUnitTable,
  readAttribute,
  readUnitRows,
  ROLE,
  ROLE_NAMES,
} from './locate.ts'
import { buildUnits, stringifyUnitsFile, type UnitAttributes } from './build.ts'
import { writeMatchData } from './readings.ts'
import {
  CACHE_DIR,
  FINGERPRINT_PATH,
  ICON_DIR,
  UNITS_PATH,
  iconId,
  readAliases,
  type AttributeFingerprint,
  type Fingerprint,
  type FingerprintFile,
  type IconRarity,
  type Unit,
  type UnitsFile,
} from './shared.ts'

const DB_REPO = 'https://raw.githubusercontent.com/Expugn/priconne-database/master'
// db 檔是 Git LFS，要從 media 網址才拿得到檔案本體
const DB_MEDIA = 'https://media.githubusercontent.com/media/Expugn/priconne-database/master'
const ICON_URL = (id: number) => `https://redive.estertion.win/icon/unit/${id}.webp`
const ICON_SIZE = 96
const ICON_RARITIES: IconRarity[] = [3, 6]
/** 角色數比上次少超過這個比例，多半是比對錯了，不寫入 */
const MAX_SHRINK = 0.05
const HEADERS = { 'User-Agent': 'pcr-cb-timecalc-units' }

type Region = 'jp' | 'tw' | 'cn'

const { values: args } = parseArgs({
  options: {
    force: { type: 'boolean', default: false },
    'skip-icons': { type: 'boolean', default: false },
    'jp-db': { type: 'string' },
    'tw-db': { type: 'string' },
    'cn-db': { type: 'string' },
  },
})

function readJson<T>(path: string): T | null {
  return existsSync(path) ? (JSON.parse(readFileSync(path, 'utf8')) as T) : null
}

/** 在 GitHub Actions 裡跑的時候，讓後面的步驟知道資料有沒有變 */
function setOutput(name: string, value: string) {
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `${name}=${value}\n`)
}

async function fetchOk(url: string): Promise<Response> {
  const res = await fetch(url, { headers: HEADERS })
  if (!res.ok) throw new Error(`下載失敗 ${res.status}：${url}`)
  return res
}

async function remoteVersions(): Promise<Required<UnitsFile['versions']>> {
  const json = (await (await fetchOk(`${DB_REPO}/version.json`)).json()) as Record<string, { version: unknown }>
  return { jp: String(json.JP.version), tw: String(json.TW.version), cn: String(json.CN.version) }
}

/** 下載 master.db，依版本存在 .cache 裡，同版本不重複下載 */
async function downloadDb(region: Region, version: string): Promise<string> {
  mkdirSync(CACHE_DIR, { recursive: true })
  const path = join(CACHE_DIR, `${region}-${version}.db`)
  if (existsSync(path)) return path
  // 舊版本的快取用不到了，清掉
  for (const f of readdirSync(CACHE_DIR)) if (f.startsWith(`${region}-`)) rmSync(join(CACHE_DIR, f))
  console.log(`下載 ${region} master.db（${version}）…`)
  const buf = Buffer.from(await (await fetchOk(`${DB_MEDIA}/master_${region}.db`)).arrayBuffer())
  if (buf.subarray(0, 15).toString() !== 'SQLite format 3') throw new Error(`${region} master.db 不是 SQLite 檔`)
  writeFileSync(path, buf)
  return path
}

function loadRows(region: Region, path: string, fp: Fingerprint) {
  const db = new DatabaseSync(path, { readOnly: true })
  try {
    const loc = locateUnitTable(db, fp)
    console.log(`${region} 角色表：${loc.table.slice(0, 15)}…（${formatRatios(loc.ratios)}）`)
    return readUnitRows(db, loc)
  } finally {
    db.close()
  }
}

/** 屬性、物理／魔法、職階：只從日服讀（台服晚出的角色也要有） */
function loadAttributes(path: string, fp: AttributeFingerprint): UnitAttributes {
  const db = new DatabaseSync(path, { readOnly: true })
  try {
    assertNames(db, ELEMENT_NAMES, '屬性')
    assertNames(db, ROLE_NAMES, '職階')
    return {
      element: readAttribute(db, fp.element, ELEMENT),
      attackType: readAttribute(db, fp.attackType, ATTACK_TYPE),
      role: readAttribute(db, fp.role, ROLE),
    }
  } finally {
    db.close()
  }
}

/**
 * 下載一張頭像並縮小；上游還沒有這張圖（404）就回傳 false。
 * 上游的 Cloudflare 偶爾對個別圖片回 5xx（520、525 之類，常見於剛出的新角色），
 * 重試幾次還是不行就先跳過，下次排程會再補抓，不要讓整次更新失敗
 */
async function downloadIcon(id: number): Promise<boolean> {
  let res: Response | undefined
  for (let attempt = 1; attempt <= 3; attempt++) {
    res = await fetch(ICON_URL(id), { headers: HEADERS })
    if (res.status < 500) break
    await res.body?.cancel()
    if (attempt < 3) await new Promise((r) => setTimeout(r, attempt * 2000))
  }
  if (!res) return false
  if (res.status === 404) return false
  if (res.status >= 500) {
    console.warn(`頭像暫時抓不到 ${res.status}，先跳過：${ICON_URL(id)}`)
    return false
  }
  if (!res.ok) throw new Error(`頭像下載失敗 ${res.status}：${ICON_URL(id)}`)
  if (!res.headers.get('content-type')?.startsWith('image/')) throw new Error(`頭像不是圖片：${ICON_URL(id)}`)
  const out = await sharp(Buffer.from(await res.arrayBuffer()))
    .resize(ICON_SIZE, ICON_SIZE)
    .webp({ quality: 80 })
    .toBuffer()
  writeFileSync(join(ICON_DIR, `${id}.webp`), out)
  return true
}

/** 同時最多跑 limit 個 */
async function pool<T>(items: T[], limit: number, fn: (item: T) => Promise<void>) {
  const queue = [...items]
  await Promise.all(
    Array.from({ length: limit }, async () => {
      for (let item = queue.shift(); item !== undefined; item = queue.shift()) await fn(item)
    }),
  )
}

/**
 * 補齊頭像：檔案已經在的直接沿用，缺的才去下載。
 * 6 星頭像會在角色開放 6 星之後才出現，所以每次更新都會再試一次。
 */
async function fillIcons(units: Omit<Unit, 'icons'>[]): Promise<Unit[]> {
  mkdirSync(ICON_DIR, { recursive: true })
  const result = units.map((u) => ({
    ...u,
    icons: ICON_RARITIES.filter((r) => existsSync(join(ICON_DIR, `${iconId(u.id, r)}.webp`))),
  }))
  if (args['skip-icons']) return result

  const missing = result.flatMap((u) => ICON_RARITIES.filter((r) => !u.icons.includes(r)).map((r) => ({ u, r })))
  let added = 0
  await pool(missing, 8, async ({ u, r }) => {
    if (await downloadIcon(iconId(u.id, r))) {
      u.icons.push(r)
      added++
    }
  })
  for (const u of result) u.icons.sort()
  console.log(`頭像：檢查 ${missing.length} 張，新增 ${added} 張`)
  return result
}

async function main() {
  const previous = readJson<UnitsFile>(UNITS_PATH)
  const versions = await remoteVersions()
  // 上次有角色還沒有頭像（上游晚一點才放圖），版本沒變也要再跑一次
  const incomplete = previous?.units.some((u) => !u.icons.includes(3)) ?? false
  const sameVersion =
    previous?.versions.jp === versions.jp && previous?.versions.tw === versions.tw && previous?.versions.cn === versions.cn
  if (sameVersion && !incomplete && !args.force) {
    console.log(`master.db 沒有更新（日服 ${versions.jp}、台服 ${versions.tw}、國服 ${versions.cn}），不用重新產生`)
    setOutput('changed', 'false')
    return
  }

  const fp = readJson<FingerprintFile>(FINGERPRINT_PATH)
  if (!fp) throw new Error(`找不到 ${FINGERPRINT_PATH}`)

  const jpDb = args['jp-db'] ?? (await downloadDb('jp', versions.jp))
  const jpRows = loadRows('jp', jpDb, fp.jp)
  const twRows = loadRows('tw', args['tw-db'] ?? (await downloadDb('tw', versions.tw)), fp.tw)
  const cnRows = loadRows('cn', args['cn-db'] ?? (await downloadDb('cn', versions.cn)), fp.cn)
  const built = buildUnits(jpRows, twRows, loadAttributes(jpDb, fp), cnRows)

  if (previous && built.length < previous.units.length * (1 - MAX_SHRINK)) {
    throw new Error(`角色數從 ${previous.units.length} 變成 ${built.length}，可能比對錯了，不寫入`)
  }

  const units = await fillIcons(built)
  const before = stringifyUnitsFile(previous ?? { versions: {}, units: [] })
  const after = stringifyUnitsFile({ versions, units })
  mkdirSync(join(UNITS_PATH, '..'), { recursive: true })
  writeFileSync(UNITS_PATH, after)
  const matchDataChanged = writeMatchData()
  setOutput('changed', String(before !== after || matchDataChanged))

  const aliases = readAliases()
  const noChinese = units.filter((u) => !u.tw && !aliases.names[u.jp]?.length)
  console.log(
    `寫入 ${units.length} 隻角色（台服譯名 ${units.filter((u) => u.tw).length} 隻、國服譯名 ${units.filter((u) => u.cn).length} 隻）`,
  )
  if (noChinese.length) {
    console.log(`\n沒有中文名的角色（可以在 src/data/unitAliases.json 的 names 用日文全名補暫譯名）：`)
    for (const u of noChinese) console.log(`  ${u.id} ${u.jp}`)
  }
  const noIcon = units.filter((u) => !u.icons.includes(3))
  if (noIcon.length) console.log(`\n還沒有頭像：${noIcon.map((u) => `${u.id} ${u.jp}`).join('、')}`)

  // GitHub Actions 的執行摘要頁面，不用翻 log 就看得到結果
  if (process.env.GITHUB_STEP_SUMMARY) {
    const list = (us: Unit[]) => us.map((u) => `- ${u.id} ${u.jp}`).join('\n')
    const added = units.filter((u) => !previous?.units.some((p) => p.id === u.id))
    appendFileSync(
      process.env.GITHUB_STEP_SUMMARY,
      [
        `## 角色資料：日服 ${versions.jp}、台服 ${versions.tw}、國服 ${versions.cn}`,
        `共 ${units.length} 隻角色${before === after ? '，沒有變動' : ''}`,
        added.length ? `### 新角色\n${list(added)}` : '',
        noChinese.length ? `### 沒有中文名（可在 src/data/unitAliases.json 補上）\n${list(noChinese)}` : '',
        noIcon.length ? `### 還沒有頭像\n${list(noIcon)}` : '',
      ]
        .filter(Boolean)
        .join('\n\n') + '\n',
    )
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err)
  process.exitCode = 1
})
