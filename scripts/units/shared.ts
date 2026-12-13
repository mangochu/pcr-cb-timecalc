import { existsSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const root = (p: string) => fileURLToPath(new URL(`../../${p}`, import.meta.url))

export const FINGERPRINT_PATH = root('scripts/units/fingerprint.json')
export const UNITS_PATH = root('src/data/units.json')
export const ALIASES_PATH = root('src/data/unitAliases.json')
export const READINGS_PATH = root('src/data/readings.json')
export const FOLDS_PATH = root('src/data/charFolds.json')
export const ICON_DIR = root('public/units/icons')
export const CACHE_DIR = root('.cache/units')

/** unit_id 小於這個值的是玩家角色，再上去是敵人、NPC */
export const MAX_PLAYABLE_ID = 190000

/**
 * 指紋記錄的欄位（舊版 unit_data 的欄位名）。
 * 不放 start_time：遊戲每次復刻都會改開始時間，跟舊資料對不上（也不拿它判斷任何事）
 */
export const FINGERPRINT_FIELDS = ['unit_name', 'kana', 'search_area_width'] as const
export type FingerprintField = (typeof FINGERPRINT_FIELDS)[number]

/** 欄位名 → { unit_id → 值 } */
export type Fingerprint = Record<FingerprintField, Record<string, string | number>>

/** 加密之後才拿得到的欄位：{ unit_id → 值 }，用錨點角色找出來（見 make-fingerprint.ts） */
export interface AttributeFingerprint {
  element: Record<string, number>
  attackType: Record<string, number>
  role: Record<string, number>
}

/** fingerprint.json */
export interface FingerprintFile extends AttributeFingerprint {
  jp: Fingerprint
  tw: Fingerprint
  /** 國服沒有沒加密的舊版 db，是從加密後的 db 用錨點角色找出來的（見 make-fingerprint.ts） */
  cn: Fingerprint
}

/** 有哪些星級的頭像。戰隊戰的角色都是 3 星以上，所以只收 3 星和 6 星的圖 */
export type IconRarity = 3 | 6

export interface Unit {
  id: number
  /** 日文名 */
  jp: string
  /** 日文假名讀音 */
  kana: string
  /** 台服正式譯名，台服還沒出的角色沒有 */
  tw?: string
  /** 國服正式譯名（簡體），國服還沒出的角色沒有 */
  cn?: string
  /** 站位值（search_area_width），越小站越前面 */
  range: number
  /** 屬性：1 火、2 水、3 風、4 光、5 闇；雙人角色的個別成員沒有 */
  element?: number
  /** 1 物理、2 魔法；雙人角色的個別成員沒有 */
  attackType?: number
  /** 職階 1～8：攻擊者、破防者、增益者、減益者、增幅者、治療者、掩護者、妨礙者 */
  role?: number
  /** 已經下載好的頭像星級，空的代表上游還沒有圖 */
  icons: IconRarity[]
}

export interface UnitsFile {
  /** 產生這份資料時的 master.db 版本，版本沒變就不用重新產生 */
  versions: { jp: string; tw: string; cn?: string }
  units: Unit[]
}

/** 頭像檔名用遊戲內的 icon id：3 星是 unit_id + 30、6 星是 unit_id + 60 */
export const iconId = (unitId: number, rarity: IconRarity) => unitId + rarity * 10

/** src/data/unitAliases.json，格式說明見 src/lib/units.ts 的 AliasesFile */
export interface AliasesFile {
  names: Record<string, string[]>
  versions: Record<string, string[]>
}

export function readAliases(): AliasesFile {
  if (!existsSync(ALIASES_PATH)) return { names: {}, versions: {} }
  const file = JSON.parse(readFileSync(ALIASES_PATH, 'utf8')) as Partial<AliasesFile>
  return { names: file.names ?? {}, versions: file.versions ?? {} }
}
