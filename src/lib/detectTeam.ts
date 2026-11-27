// 從時間軸文字找出用到的角色，自動帶入隊伍
//
// 時間軸裡的角色名通常是台服譯名的簡寫：
// - 去掉版本：「真穗（少戰）」寫成「真穗」
// - 只寫名字的前半：「涅妃‧涅羅」寫成「涅妃」
// 這些簡寫由名稱自動推出來；其他叫法（陸服譯名、暱稱）寫在 unitAliases.json

import { aliasesOf, normalize, TEAM_SIZE, UNITS, type TeamMember, type Unit } from './units'

/** 名稱最後面的版本括號：「碧（露營）」→「碧」 */
const VERSION_SUFFIX = /[（(][^（）()]*[）)]$/
/** 名字中間的分隔：「涅妃‧涅羅」、「ネフィ＝ネラ」 */
const NAME_SEPARATOR = /[‧・＝=]/

type AliasesOf = (id: number) => string[]

function ownNames(u: Unit, aliases: AliasesOf): string[] {
  return [u.jp, u.tw ?? '', ...aliases(u.id)].filter(Boolean)
}

/** 從正式名稱推出來的簡寫 */
function derivedNames(u: Unit): string[] {
  const out: string[] = []
  for (const name of [u.jp, u.tw ?? '']) {
    if (!name) continue
    const base = name.replace(VERSION_SUFFIX, '')
    out.push(base)
    const first = base.split(NAME_SEPARATOR)[0]
    if (first !== base) out.push(first)
  }
  return out
}

const isVariant = (u: Unit) => VERSION_SUFFIX.test(u.tw ?? u.jp)

/**
 * 名稱 → 角色。正式名稱、別名優先；推出來的簡寫如果對到好幾隻：
 * 只有一隻是本人（沒有版本括號）就給本人，不然就不收（例如「莉莉」只有墮落、夏日、女武神三個版本，猜不出是哪個）
 */
function buildDictionary(units: Unit[], aliases: AliasesOf): Map<string, number> {
  const dict = new Map<string, number>()
  for (const u of units) for (const n of ownNames(u, aliases)) if (!dict.has(normalize(n))) dict.set(normalize(n), u.id)

  const derived = new Map<string, Unit[]>()
  for (const u of units) {
    for (const n of new Set(derivedNames(u).map(normalize))) {
      if (!n || dict.has(n)) continue
      derived.set(n, [...(derived.get(n) ?? []), u])
    }
  }
  for (const [n, candidates] of derived) {
    const bases = candidates.filter((u) => !isVariant(u))
    if (candidates.length === 1) dict.set(n, candidates[0].id)
    else if (bases.length === 1) dict.set(n, bases[0].id)
  }
  return dict
}


/** 時間軸裡用來分隔角色名的符號：>、空白、冒號、逗號… */
const TOKEN_SEPARATOR = /[\s>＞<＜:：,，、。;；[\]【】「」『』/／|｜+＋~～=＝*＊!！?？→←]+/
/** 括號先不拆，「碧（露營）」整段才對得到版本；對不到再拆開（「真穗（第二發）」） */
const PAREN = /[()（）]+/

const isCjk = (c: string) => /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(c)

/**
 * 一段文字裡的角色名：整段剛好是名字，或開頭是名字、後面接著非名字的東西（「真穗第二發」「碧ub」）。
 * 只有一個字的名字（碧、霞、純…）後面不能再接漢字或假名，不然「純粹」也會被當成「純」。
 */
function matchToken(token: string, dict: Map<string, number>, maxKeyLength: number): number | undefined {
  const exact = dict.get(token)
  if (exact !== undefined) return exact
  for (let len = Math.min(token.length - 1, maxKeyLength); len >= 1; len--) {
    const id = dict.get(token.slice(0, len))
    if (id === undefined) continue
    if (len === 1 && isCjk(token[1])) continue
    return id
  }
  return undefined
}

/**
 * 建立偵測函式：找出時間軸裡出現的角色，依第一次出現的順序。
 * 超過 5 隻時留出現次數最多的 5 隻（多半是說明文字裡提到的其他角色）。
 * 角色、別名可以換掉，測試才不會跟著 unitAliases.json 的內容變
 */
export function createDetector(units: Unit[], aliases: AliasesOf): (text: string) => TeamMember[] {
  const dict = buildDictionary(units, aliases)
  const maxKeyLength = Math.max(...[...dict.keys()].map((k) => k.length))
  return (text) => detect(text, dict, maxKeyLength)
}

export const detectTeam = createDetector(UNITS, aliasesOf)

function detect(text: string, dict: Map<string, number>, maxKeyLength: number): TeamMember[] {
  const found = new Map<number, { count: number; first: number }>()
  let order = 0
  const add = (id: number) => {
    const hit = found.get(id)
    if (hit) hit.count++
    else found.set(id, { count: 1, first: order++ })
  }
  for (const line of text.split(/\r?\n/)) {
    for (const segment of line.split(TOKEN_SEPARATOR)) {
      const whole = dict.get(normalize(segment))
      if (whole !== undefined) {
        add(whole)
        continue
      }
      for (const raw of segment.split(PAREN)) {
        const token = normalize(raw)
        const id = token ? matchToken(token, dict, maxKeyLength) : undefined
        if (id !== undefined) add(id)
      }
    }
  }
  return [...found]
    .sort(([, a], [, b]) => b.count - a.count || a.first - b.first)
    .slice(0, TEAM_SIZE)
    .sort(([, a], [, b]) => a.first - b.first)
    .map(([id]) => ({ id }))
}
