// 角色資料：名稱、搜尋、依站位排序、頭像網址
// 資料檔由 scripts/units/generate.ts 產生，不要手改；暫譯名、簡稱寫在 unitAliases.json

import unitsFile from '../data/units.json'
import aliasesFile from '../data/unitAliases.json'

export interface Unit {
  id: number
  jp: string
  kana: string
  tw?: string
  /** 站位值，越小站越前面 */
  range: number
  /** 屬性 1～5，見 ELEMENTS；雙人角色的個別成員沒有 */
  element?: number
  /** 有哪些星級的頭像 */
  icons: number[]
}

/** 屬性名稱和遊戲裡用的顏色，索引是屬性編號 */
export const ELEMENTS: Record<number, { name: string; color: string }> = {
  1: { name: '火', color: '#e65d49' },
  2: { name: '水', color: '#1a78a7' },
  3: { name: '風', color: '#628d2e' },
  4: { name: '光', color: '#c7a004' },
  5: { name: '闇', color: '#b86ada' },
}

/** 隊伍裡的一隻角色；star6 決定顯示哪一張頭像 */
export interface TeamMember {
  id: number
  star6?: boolean
}

export const TEAM_SIZE = 5

export type Position = 'front' | 'middle' | 'back'

/** 前衛／中衛／後衛，依站位值分：300 以下前衛、600 以下中衛、其餘後衛（遊戲內的分法） */
export const POSITIONS: { value: Position; label: string }[] = [
  { value: 'front', label: '前衛' },
  { value: 'middle', label: '中衛' },
  { value: 'back', label: '後衛' },
]

export function positionOf(unit: Pick<Unit, 'range'>): Position {
  if (unit.range < 300) return 'front'
  if (unit.range < 600) return 'middle'
  return 'back'
}

export const UNITS: Unit[] = unitsFile.units
const ALIASES: Record<string, string[]> = aliasesFile
const BY_ID = new Map(UNITS.map((u) => [u.id, u]))

export function getUnit(id: number): Unit | undefined {
  return BY_ID.get(id)
}

export function aliasesOf(id: number): string[] {
  return ALIASES[id] ?? []
}

/** 顯示用名稱：台服正式譯名 → 手動補的暫譯名 → 日文名 */
export function displayName(unit: Unit): string {
  return unit.tw ?? aliasesOf(unit.id)[0] ?? unit.jp
}

/** 頭像網址；沒有 6 星圖的角色就算選了 6 星也用 3 星圖 */
export function iconUrl(unit: Unit, star6 = false): string | null {
  const rarity = star6 && unit.icons.includes(6) ? 6 : unit.icons.includes(3) ? 3 : null
  return rarity === null ? null : `${import.meta.env.BASE_URL}units/icons/${unit.id + rarity * 10}.webp`
}

/**
 * 搜尋用的正規化：全形轉半形、英文轉小寫、片假名轉平假名、拿掉空白和中點，
 * 讓「ﾍﾟｺ」「ペコ」「ぺこ」都對得上。
 */
export function normalize(text: string): string {
  return text
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60))
    .replace(/[\s・･‧]/g, '')
    .replace(/[眞]/g, (c) => VARIANT_CHARS[c])
}

/** 時間軸常見的異體字（輸入法或 OCR 打出來的），統一成角色名用的字 */
const VARIANT_CHARS: Record<string, string> = { 眞: '真' }

/** 名稱（日文、台服譯名、簡稱）和假名分開：同一隻角色的各種版本假名都一樣（ネネカ、ネネカ（ニューイヤー）都是ねねか） */
const SEARCH_KEYS = new Map(
  UNITS.map((u) => [
    u.id,
    { names: [u.jp, u.tw ?? '', ...aliasesOf(u.id)].map(normalize).filter(Boolean), kana: normalize(u.kana) },
  ]),
)

/**
 * 名稱或假名包含關鍵字的角色；沒有關鍵字就全部。
 * 名稱完全相符的排最前面，其次是名稱開頭相符或假名相符，
 * 搜「日和」「ネネカ」時本人才不會排在新年、夏日等版本後面。
 */
export function searchUnits(query: string, units: Unit[] = UNITS): Unit[] {
  const q = normalize(query)
  if (!q) return units
  const rank = (u: Unit) => {
    const { names, kana } = SEARCH_KEYS.get(u.id) ?? { names: [normalize(u.jp)], kana: normalize(u.kana) }
    if (names.includes(q)) return 0
    if (kana === q || names.some((k) => k.startsWith(q))) return 1
    if (kana.includes(q) || names.some((k) => k.includes(q))) return 2
    return 3
  }
  return units
    .map((u) => ({ u, r: rank(u) }))
    .filter((x) => x.r < 3)
    .sort((a, b) => a.r - b.r)
    .map((x) => x.u)
}

/** 隊伍的主屬性：人數最多的屬性；沒有屬性資料或最多的有兩個以上同票就是 undefined */
export function mainElement(team: TeamMember[]): number | undefined {
  const counts = new Map<number, number>()
  for (const m of team) {
    const el = getUnit(m.id)?.element
    if (el) counts.set(el, (counts.get(el) ?? 0) + 1)
  }
  const max = Math.max(0, ...counts.values())
  const top = [...counts].filter(([, n]) => n === max)
  return top.length === 1 ? top[0][0] : undefined
}

/**
 * 依遊戲畫面的站位排序：左邊是最後排、右邊是最前排（站位值大的在左）。
 * 不認得的角色（資料比分享來的隊伍舊）放最左邊。
 */
export function sortByPosition(team: TeamMember[]): TeamMember[] {
  const range = (m: TeamMember) => getUnit(m.id)?.range ?? Infinity
  return [...team].sort((a, b) => range(b) - range(a) || b.id - a.id)
}

/** 分享碼裡的隊伍：每隻角色記成頭像 ID（unit_id + 星級 × 10），一個數字就包含角色和星級 */
export function encodeTeam(team: TeamMember[]): number[] {
  return team.map((m) => m.id + (m.star6 ? 60 : 30))
}

/** 解析分享碼裡的隊伍；格式不對的整個丟掉（隊伍只是附加資訊，不要讓整筆紀錄匯入失敗） */
export function decodeTeam(raw: unknown): TeamMember[] | undefined {
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > TEAM_SIZE) return undefined
  const team: TeamMember[] = []
  for (const code of raw) {
    if (!Number.isInteger(code) || code < 100000 || code >= 1000000) return undefined
    const star = code % 100
    if (star !== 31 && star !== 61) return undefined
    const id = code - star + 1
    if (team.some((m) => m.id === id)) return undefined
    team.push(star === 61 ? { id, star6: true } : { id })
  }
  return team
}
