import { MAX_PLAYABLE_ID, type Unit } from './shared.ts'

export interface UnitRow {
  unit_id: number
  unit_name: string | number
  kana: string | number
  search_area_width: string | number
  start_time: string | number
}

/**
 * master.db 的時間是日本時間字串，例如 2015/04/01 15:00:00，
 * 但有些時、分沒補零（2022/07/19 8:00:00），不能直接比字串。轉成毫秒時間戳，不是日期就回傳 null。
 */
export function parseDbTime(value: unknown): number | null {
  if (typeof value !== 'string') return null
  const m = /^(\d{4})\/(\d{1,2})\/(\d{1,2}) (\d{1,2}):(\d{1,2}):(\d{1,2})$/.exec(value)
  if (!m) return null
  const [y, mo, d, h, mi, s] = m.slice(1).map(Number)
  return Date.UTC(y, mo - 1, d, h - 9, mi, s)
}

/**
 * 玩家可以編進隊伍、而且已經開放（開始時間已過）的列。
 * 站位值是 0 的是劇情、活動專用的版本（例如 119401 ペコリーヌ），不能編隊，也沒有頭像
 */
function released(rows: UnitRow[], now: number): UnitRow[] {
  return playable(rows).filter((r) => (parseDbTime(r.start_time) ?? Infinity) <= now)
}

function playable(rows: UnitRow[]): UnitRow[] {
  return rows.filter((r) => r.unit_id < MAX_PLAYABLE_ID && Number(r.search_area_width) > 0)
}

/**
 * 最近一個「已經在資料庫裡、但還沒開放」的角色開放時間（ISO 字串），沒有就是 undefined。
 * 遊戲常在角色開放前就先更新資料庫，之後版本不一定會再變，
 * 所以要記下這個時間，時間到了就算版本沒變也要重新產生。
 */
export function nextRelease(rows: UnitRow[], now: Date): string | undefined {
  const times = playable(rows)
    .map((r) => parseDbTime(r.start_time))
    .filter((t): t is number => t !== null && t > now.getTime())
  return times.length ? new Date(Math.min(...times)).toISOString() : undefined
}

/**
 * 合併日服和台服的角色列，產生角色清單（頭像之後另外補）：
 * - 以日服已開放的角色為準，台服有同 ID 而且已開放的就帶入台服譯名
 * - 同名的只留 ID 最小的（170101 是 105701 ジータ的另一個版本，資料一模一樣）
 */
export function buildUnits(
  jpRows: UnitRow[],
  twRows: UnitRow[],
  now: Date,
  elements: Map<number, number> = new Map(),
): Omit<Unit, 'icons'>[] {
  const nowMs = now.getTime()
  const twNames = new Map(released(twRows, nowMs).map((r) => [r.unit_id, String(r.unit_name)]))
  const seen = new Set<string>()
  const units: Omit<Unit, 'icons'>[] = []
  for (const r of released(jpRows, nowMs).sort((a, b) => a.unit_id - b.unit_id)) {
    const jp = String(r.unit_name)
    if (seen.has(jp)) continue
    seen.add(jp)
    const tw = twNames.get(r.unit_id)
    const element = elements.get(r.unit_id)
    units.push({
      id: r.unit_id,
      jp,
      kana: String(r.kana),
      ...(tw ? { tw } : {}),
      range: Number(r.search_area_width),
      ...(element ? { element } : {}),
    })
  }
  return units
}

/** 一隻角色一行，git diff 才看得出是哪隻角色變了 */
export function stringifyUnitsFile(file: { versions: object; nextRelease?: string; units: Unit[] }): string {
  const lines = file.units.map((u) => `    ${JSON.stringify(u)}`)
  const next = file.nextRelease ? `  "nextRelease": ${JSON.stringify(file.nextRelease)},\n` : ''
  return `{\n  "versions": ${JSON.stringify(file.versions)},\n${next}  "units": [\n${lines.join(',\n')}\n  ]\n}\n`
}
