// 角色資料：名稱、搜尋、依站位排序、頭像網址
// 資料檔由 scripts/units/generate.ts 產生，不要手改；暫譯名、暱稱寫在 unitAliases.json

import unitsFile from '../data/units.json'
import aliasesFile from '../data/unitAliases.json'
import foldsFile from '../data/charFolds.json'

export interface Unit {
  id: number
  jp: string
  kana: string
  /** 台服正式譯名，台服還沒出的角色沒有 */
  tw?: string
  /** 國服正式譯名（簡體），國服還沒出的角色沒有 */
  cn?: string
  /** 站位值，越小站越前面 */
  range: number
  /** 屬性 1～5，見 ELEMENTS；雙人角色的個別成員沒有 */
  element?: number
  /** 1 物理、2 魔法，見 ATTACK_TYPES；雙人角色的個別成員沒有 */
  attackType?: number
  /** 職階 1～8，見 ROLES；雙人角色的個別成員沒有 */
  role?: number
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

/** 屬性圖示放在 public/elements/{編號}.webp（GameWith 攻略站的圖） */
export const elementIconUrl = (element: number) => `${import.meta.env.BASE_URL}elements/${element}.webp`

/** 物理／魔法，索引是 attackType */
export const ATTACK_TYPES: Record<number, string> = { 1: '物理', 2: '魔法' }

/** 職階名稱（台服），索引是職階編號；圖示放在 public/roles/{編號}.webp（GameWith 攻略站的圖） */
export const ROLES: Record<number, string> = {
  1: '攻擊者',
  2: '破防者',
  3: '增益者',
  4: '減益者',
  5: '增幅者',
  6: '治療者',
  7: '掩護者',
  8: '妨礙者',
}

export const roleIconUrl = (role: number) => `${import.meta.env.BASE_URL}roles/${role}.webp`

/** 隊伍裡的一隻角色；star6 決定顯示哪一張頭像，沒有就照設定（預設顯示 6 星） */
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
const BY_ID = new Map(UNITS.map((u) => [u.id, u]))

export function getUnit(id: number): Unit | undefined {
  return BY_ID.get(id)
}

/** 名稱最後面的版本括號：「碧（露營）」→「碧」 */
const VERSION_SUFFIX = /[（(]([^（）()]*)[）)]$/

export const baseName = (name: string) => name.replace(VERSION_SUFFIX, '')
/** 版本名稱：「碧（露營）」→「露營」，沒有版本是 undefined */
export const versionOf = (name: string) => VERSION_SUFFIX.exec(name)?.[1]

/**
 * unitAliases.json：
 * - names：名字 → 暱稱。寫不含版本的名字（「克蕾琪塔」）就套用到每個版本；寫全名（「克蕾琪塔（聖誕節）」）只套用那個版本。
 *   台服名、日文名都可以；台服還沒有譯名的角色，用日文全名寫暫譯名
 * - versions：版本名稱 → 其他叫法（「夏日」→「泳裝」「水着」），「泳裝豬妹」「聖誕富婆」「水着キャル」這類寫法會自動對到那個版本。
 *   用台服版本名寫；台服還沒有的版本用日文版本名（「ガンナー」）。日文版本名（サマー）不用另外寫，會自動配對
 */
export interface AliasesFile {
  names: Record<string, string[]>
  versions: Record<string, string[]>
}

export interface Aliases {
  /** 只指這一個版本的叫法（全名寫的暱稱、暫譯名） */
  exact: (id: number) => string[]
  /** 時間軸、搜尋會用到的所有叫法：exact、整隻角色的暱稱、「版本＋名字」的組合 */
  all: (id: number) => string[]
}

/** 角色名的語言：台服（繁中）、國服（簡中）、日服 */
export type NameLang = 'tw' | 'cn' | 'jp'

export const NAME_LANGS: { value: NameLang; label: string; short: string }[] = [
  { value: 'tw', label: '繁體中文', short: '繁中' },
  { value: 'cn', label: '简体中文', short: '简中' },
  { value: 'jp', label: '日本語', short: '日文' },
]

/**
 * 日文版本名 → 台服／國服版本名（サマー → 夏日），從兩邊都有的角色配出來。
 * 台服還沒出的角色（ヴァンピィ（サマー））靠這個也能用台服的版本名和其他叫法
 */
function versionPairs(units: Unit[], lang: 'tw' | 'cn'): Map<string, string> {
  const pairs = new Map<string, string>()
  for (const u of units) {
    const jp = versionOf(u.jp)
    const local = u[lang] ? versionOf(u[lang]) : undefined
    if (jp && local && !pairs.has(jp)) pairs.set(jp, local)
  }
  return pairs
}

/** 同一個日文名（不含版本）的角色有哪些譯名：台服名（不含版本）→ 台服／國服名（不含版本） */
type BaseNames = Map<string, Map<string, string>>

/**
 * 從有官方譯名的版本配出日文名對應的譯名。
 * 同一個日文名可能是不同角色（マホ 是真步，也是合作角色真穗），所以再用台服名分開
 */
function basePairs(units: Unit[], lang: 'tw' | 'cn'): BaseNames {
  const pairs: BaseNames = new Map()
  for (const u of units) {
    const local = u[lang]
    if (!local) continue
    const byTw = pairs.get(baseName(u.jp)) ?? new Map<string, string>()
    pairs.set(baseName(u.jp), byTw)
    const tw = baseName(u.tw ?? '')
    if (!byTw.has(tw)) byTw.set(tw, baseName(local))
  }
  return pairs
}

/** 這隻角色在 bases 裡的譯名：有台服名就要台服名也一樣；沒有台服名就要同一個日文名的譯名都一樣 */
function baseFor(unit: Unit, bases: BaseNames): string | undefined {
  const byTw = bases.get(baseName(unit.jp))
  if (!byTw) return undefined
  if (unit.tw) return byTw.get(baseName(unit.tw))
  const names = new Set(byTw.values())
  return names.size === 1 ? [...names][0] : undefined
}

export function createAliases(units: Unit[], file: AliasesFile): Aliases {
  const named = (name: string | undefined) => (name ? (file.names[name] ?? []) : [])
  const twVersionOf = versionPairs(units, 'tw')
  const cnVersionOf = versionPairs(units, 'cn')
  const exact = new Map<number, string[]>()
  const all = new Map<number, string[]>()
  for (const u of units) {
    const own = [...named(u.tw), ...named(u.jp)]
    const bases = [u.tw, u.jp].filter((n): n is string => !!n && versionOf(n) !== undefined).map(baseName)
    const nicknames = [...own, ...bases.flatMap(named)]
    // 「版本＋名字」：夏日凱留、泳裝豬妹、聖誕富婆、サマーキャル、水着キャル、泳キャル
    // 台服、日文的版本名和名字交叉組合，混著寫（泳キャル、サマー凱留）也認得
    const jpVersion = versionOf(u.jp)
    const twVersion = (u.tw ? versionOf(u.tw) : undefined) ?? (jpVersion ? twVersionOf.get(jpVersion) : undefined)
    // 國服的版本名常常跟台服不一樣（探險家／探索者、星素／星幽）
    const cnVersion = (u.cn ? versionOf(u.cn) : undefined) ?? (jpVersion ? cnVersionOf.get(jpVersion) : undefined)
    const prefixes = [
      twVersion,
      jpVersion,
      cnVersion,
      ...[twVersion, jpVersion].flatMap((v) => (v ? (file.versions[v] ?? []) : [])),
    ]
    const names = [...new Set([...[u.tw, u.cn, u.jp].filter((n): n is string => !!n).map(baseName), ...nicknames])]
    // 「名字（版本）」：伊利亚（新年）、キャル（夏日），跟台服全名同樣的寫法
    const combos = [
      ...[...new Set(prefixes)].flatMap((p) => (p ? names.map((n) => p + n) : [])),
      ...(twVersion ? names.map((n) => `${n}（${twVersion}）`) : []),
    ]
    exact.set(u.id, own)
    all.set(u.id, [...new Set([...nicknames, ...combos])])
  }
  return { exact: (id) => exact.get(id) ?? [], all: (id) => all.get(id) ?? [] }
}

export const ALIASES = createAliases(UNITS, aliasesFile)

/** 第一次用到其他語言的名字才建立 */
let localPairs: Record<'tw' | 'cn', { bases: BaseNames; versions: Map<string, string> }> | undefined
const getLocalPairs = () =>
  (localPairs ??= {
    tw: { bases: basePairs(UNITS, 'tw'), versions: versionPairs(UNITS, 'tw') },
    cn: { bases: basePairs(UNITS, 'cn'), versions: versionPairs(UNITS, 'cn') },
  })

/**
 * 還沒有官方譯名的角色：用同一隻角色其他版本的譯名加上版本名
 * （クルル（クリスマス）→ 库露露（圣诞节）），湊不出來就是 undefined
 */
function composedName(unit: Unit, lang: 'tw' | 'cn'): string | undefined {
  const { bases, versions } = getLocalPairs()[lang]
  const base = baseFor(unit, bases)
  if (!base) return undefined
  const jpVersion = versionOf(unit.jp)
  if (!jpVersion) return base
  // 國服還沒有這個版本：版本名用台服的轉簡體（佩可莉姆（阿斯特赖亚））
  const twVersion = lang === 'cn' ? versionOf(displayName(unit, 'tw')) : undefined
  const version = versions.get(jpVersion) ?? (twVersion && toSimplified(twVersion))
  return version ? `${base}（${version}）` : undefined
}

/** 繁體換成簡體，只換角色名用得到的字（charFolds.json） */
export const toSimplified = (text: string) => text.replace(/\p{Script=Han}/gu, (c) => FOLDS[c] ?? c)

/**
 * 顯示用名稱，依語言：
 * - 繁中：台服譯名 → 手動補的暫譯名 → 其他版本的譯名＋版本名 → 日文名
 * - 簡中：國服譯名 → 其他版本的譯名＋版本名 → 繁中的名字轉簡體 → 日文名
 * - 日文：日文名
 */
export function displayName(unit: Unit, lang: NameLang = 'tw'): string {
  if (lang === 'jp') return unit.jp
  if (lang === 'cn') {
    if (unit.cn) return unit.cn
    const composed = composedName(unit, 'cn')
    if (composed) return composed
    const tw = displayName(unit, 'tw')
    return tw === unit.jp ? tw : toSimplified(tw)
  }
  return unit.tw ?? ALIASES.exact(unit.id)[0] ?? composedName(unit, 'tw') ?? unit.jp
}

/** 角色的其他語言名字（滑鼠移上去時顯示），跟顯示的名字一樣的不列 */
export function otherNames(unit: Unit, lang: NameLang): string {
  const shown = displayName(unit, lang)
  return [...new Set(NAME_LANGS.map((l) => displayName(unit, l.value)))].filter((n) => n !== shown).join('／')
}

/** 頭像網址；沒有 6 星圖的角色就算選了 6 星也用 3 星圖 */
export function iconUrl(unit: Unit, star6 = false): string | null {
  const rarity = star6 && unit.icons.includes(6) ? 6 : unit.icons.includes(3) ? 3 : null
  return rarity === null ? null : `${import.meta.env.BASE_URL}units/icons/${unit.id + rarity * 10}.webp`
}

/**
 * normalize 的結果快取。開頁面時偵測角色的字典、顯示名稱、搜尋都會把同一批幾千個名字各正規化一次，
 * 快取起來只要算一次（Lighthouse 的 TBT 主要就是這裡）
 */
const NORMALIZED = new Map<string, string>()
const MAX_NORMALIZED = 50000

/**
 * 比對、搜尋用的正規化：全形轉半形、英文轉小寫、片假名轉平假名、拿掉空白和中點、
 * 繁簡和異體字統一成同一個字，讓「ﾍﾟｺ」「ペコ」「ぺこ」、「切嚕」「切噜」都對得上。
 * 只用來比較，不要拿來顯示。
 */
export function normalize(text: string): string {
  const cached = NORMALIZED.get(text)
  if (cached !== undefined) return cached
  const result = text
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60))
    .replace(/[\s・･‧]/g, '')
    .replace(/\p{Script=Han}/gu, (c) => FOLDS[VARIANT_CHARS[c] ?? c] ?? VARIANT_CHARS[c] ?? c)
  // 太多就整個清掉：時間軸裡的字串一直打會一直增加
  if (NORMALIZED.size >= MAX_NORMALIZED) NORMALIZED.clear()
  NORMALIZED.set(text, result)
  return result
}

/** 時間軸常見的異體字（輸入法或 OCR 打出來的），統一成角色名用的字 */
const VARIANT_CHARS: Record<string, string> = { 眞: '真' }
/** 繁體 → 簡體，只收角色名用到的字（scripts/units/folds.ts 產生） */
const FOLDS: Record<string, string> = foldsFile

/**
 * 名稱（日文、台服譯名、簡稱）和假名分開：同一隻角色的各種版本假名都一樣（ネネカ、ネネカ（ニューイヤー）都是ねねか）。
 * 第一次搜尋才建立：只有選角視窗用得到，不用拖慢開頁面
 */
let searchKeys: Map<number, { names: string[]; kana: string }> | undefined
const getSearchKeys = () =>
  (searchKeys ??= new Map(
    UNITS.map((u) => [
      u.id,
      { names: [u.jp, u.tw ?? '', u.cn ?? '', ...ALIASES.all(u.id)].map(normalize).filter(Boolean), kana: normalize(u.kana) },
    ]),
  ))

/**
 * 名稱或假名包含關鍵字的角色；沒有關鍵字就全部。
 * 名稱完全相符的排最前面，其次是名稱開頭相符或假名相符，
 * 搜「日和」「ネネカ」時本人才不會排在新年、夏日等版本後面。
 */
export function searchUnits(query: string, units: Unit[] = UNITS): Unit[] {
  const q = normalize(query)
  if (!q) return units
  const keys = getSearchKeys()
  const rank = (u: Unit) => {
    const { names, kana } = keys.get(u.id) ?? { names: [normalize(u.jp)], kana: normalize(u.kana) }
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
