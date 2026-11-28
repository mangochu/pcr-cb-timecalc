// 從時間軸文字找出用到的角色，自動帶入隊伍
//
// 戰隊戰時間軸常常只寫名字不寫版本：「厄莉絲（夏日）」寫成「厄莉絲」、「涅妃‧涅羅」寫成「涅妃」。
// 所以只寫名字時，同名的每個版本都是候選；再用屬性挑：隊伍通常是同一個屬性居多，
// 選讓同屬性最多的那個版本。還是分不出來（例如火隊寫「日和」，本人、星素、公主都是火）就不猜，
// 留給使用者選。
//
// 自動推出來的寫法：去掉版本括號、名字中間有分隔符號的取前半；其他叫法（暱稱）寫在 unitAliases.json

import { aliasesOf, normalize, TEAM_SIZE, UNITS, type TeamMember, type Unit } from './units'

/** 只寫名字、對到好幾個版本，要使用者選的角色 */
export interface PendingChoice {
  /** 顯示用的名字（去掉版本） */
  name: string
  /** 候選角色 ID，依 ID 排序 */
  candidates: number[]
}

export interface DetectedTeam {
  team: TeamMember[]
  pending: PendingChoice[]
}

/** 名稱最後面的版本括號：「碧（露營）」→「碧」 */
const VERSION_SUFFIX = /[（(][^（）()]*[）)]$/
/** 名字中間的分隔：「涅妃‧涅羅」、「ネフィ＝ネラ」 */
const NAME_SEPARATOR = /[‧・＝=]/

type AliasesOf = (id: number) => string[]

export const baseName = (name: string) => name.replace(VERSION_SUFFIX, '')

/** 只寫名字時會用的寫法：去掉版本，以及有分隔符號時的前半 */
function shortNames(u: Unit): string[] {
  const out: string[] = []
  for (const name of [u.jp, u.tw ?? '']) {
    if (!name) continue
    const base = baseName(name)
    out.push(base)
    const first = base.split(NAME_SEPARATOR)[0]
    if (first !== base) out.push(first)
  }
  return out
}

/**
 * 這隻角色是不是待選的答案：在候選裡，或名字（去掉版本）跟待選的名字一樣。
 * 只看候選不夠：待選存在瀏覽器裡，角色資料更新後（例如新角色有了中文名）候選會過時
 */
export function answersPending(unit: Unit, choice: PendingChoice): boolean {
  if (choice.candidates.includes(unit.id)) return true
  const name = normalize(choice.name)
  return shortNames(unit).some((n) => normalize(n) === name)
}

/** 名稱 → 候選角色。全名（含版本）只對到自己；只寫名字的對到同名的每個版本 */
function buildDictionary(units: Unit[], aliases: AliasesOf): Map<string, number[]> {
  const dict = new Map<string, Set<number>>()
  const add = (name: string, id: number) => {
    const key = normalize(name)
    if (!key) return
    if (!dict.has(key)) dict.set(key, new Set())
    dict.get(key)!.add(id)
  }
  for (const u of units) {
    for (const n of [u.jp, u.tw ?? '', ...aliases(u.id)]) add(n, u.id)
    for (const n of shortNames(u)) add(n, u.id)
  }
  return new Map([...dict].map(([k, ids]) => [k, [...ids].sort((a, b) => a - b)]))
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
function matchToken(token: string, dict: Map<string, number[]>, maxKeyLength: number): number[] | undefined {
  const exact = dict.get(token)
  if (exact) return exact
  for (let len = Math.min(token.length - 1, maxKeyLength); len >= 1; len--) {
    const ids = dict.get(token.slice(0, len))
    if (!ids) continue
    if (len === 1 && isCjk(token[1])) continue
    return ids
  }
  return undefined
}

interface Mention {
  candidates: number[]
  count: number
  first: number
}

/** 找出時間軸裡提到的角色（同一組候選算同一個），依出現次數取前 5 個，再依第一次出現排序 */
function findMentions(text: string, dict: Map<string, number[]>, maxKeyLength: number): Mention[] {
  const found = new Map<string, Mention>()
  let order = 0
  const add = (candidates: number[]) => {
    const key = candidates.join()
    const hit = found.get(key)
    if (hit) hit.count++
    else found.set(key, { candidates, count: 1, first: order++ })
  }
  for (const line of text.split(/\r?\n/)) {
    for (const segment of line.split(TOKEN_SEPARATOR)) {
      // 先整段（含括號）找最長的名字開頭：「碧（露營）」「碧（露營）ub」才對得到版本
      const whole = matchToken(normalize(segment), dict, maxKeyLength)
      if (whole) {
        add(whole)
        continue
      }
      for (const raw of segment.split(PAREN)) {
        const token = normalize(raw)
        const ids = token ? matchToken(token, dict, maxKeyLength) : undefined
        if (ids) add(ids)
      }
    }
  }
  return [...found.values()]
    .sort((a, b) => b.count - a.count || a.first - b.first)
    .slice(0, TEAM_SIZE)
    .sort((a, b) => a.first - b.first)
}

/** 窮舉組合的上限，超過就不猜（正常時間軸遠遠不到） */
const MAX_COMBINATIONS = 20000

/**
 * 決定每個只寫名字的角色是哪個版本：試遍所有組合，找出「同屬性最多」的組合；
 * 某個名字在所有最佳組合裡都是同一個版本才算確定，不然留給使用者選。
 */
export function resolveVersions(
  mentions: { candidates: number[] }[],
  elementOf: (id: number) => number | undefined,
): (number | undefined)[] {
  const fixed = mentions.filter((m) => m.candidates.length === 1).map((m) => m.candidates[0])
  const picks: (number | undefined)[] = mentions.map((m) => (m.candidates.length === 1 ? m.candidates[0] : undefined))
  const open = mentions.map((m, i) => ({ i, candidates: m.candidates })).filter((m) => m.candidates.length > 1)
  if (!open.length) return picks

  const total = open.reduce((n, m) => n * m.candidates.length, 1)
  if (total > MAX_COMBINATIONS) return picks

  const score = (ids: number[]) => {
    const counts = new Map<number, number>()
    for (const id of ids) {
      const el = elementOf(id)
      if (el) counts.set(el, (counts.get(el) ?? 0) + 1)
    }
    return Math.max(0, ...counts.values())
  }

  let best = -1
  let bestChoices: Set<number>[] = open.map(() => new Set())
  const current: number[] = []
  const walk = (depth: number) => {
    if (depth === open.length) {
      if (new Set(current).size !== current.length) return // 同一隻不能選兩次
      const s = score([...fixed, ...current])
      if (s > best) {
        best = s
        bestChoices = open.map(() => new Set())
      }
      if (s === best) current.forEach((id, i) => bestChoices[i].add(id))
      return
    }
    for (const id of open[depth].candidates) {
      current.push(id)
      walk(depth + 1)
      current.pop()
    }
  }
  walk(0)

  open.forEach((m, k) => {
    if (bestChoices[k].size === 1) picks[m.i] = [...bestChoices[k]][0]
  })
  return picks
}

/**
 * 建立偵測函式。角色、別名可以換掉，測試才不會跟著 unitAliases.json 的內容變
 */
export function createDetector(units: Unit[], aliases: AliasesOf): (text: string) => DetectedTeam {
  const dict = buildDictionary(units, aliases)
  const maxKeyLength = Math.max(...[...dict.keys()].map((k) => k.length))
  const byId = new Map(units.map((u) => [u.id, u]))
  return (text) => {
    const all = findMentions(text, dict, maxKeyLength)
    // 同一隻同時有寫全名和只寫名字（「碧（露營）」和「碧」）：當成同一隻，不另外算
    const fixed = new Set(all.filter((m) => m.candidates.length === 1).map((m) => m.candidates[0]))
    const mentions = all.filter((m) => m.candidates.length === 1 || !m.candidates.some((id) => fixed.has(id)))
    const picks = resolveVersions(mentions, (id) => byId.get(id)?.element)
    const team: TeamMember[] = []
    const pending: PendingChoice[] = []
    mentions.forEach((m, i) => {
      const pick = picks[i]
      if (pick !== undefined) team.push({ id: pick })
      else {
        const first = byId.get(m.candidates[0])!
        pending.push({ name: baseName(first.tw ?? first.jp), candidates: m.candidates })
      }
    })
    return { team, pending }
  }
}

export const detectTeam = createDetector(UNITS, aliasesOf)
