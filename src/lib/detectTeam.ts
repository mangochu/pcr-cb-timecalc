// 從時間軸文字找出用到的角色，自動帶入隊伍
//
// 戰隊戰時間軸常常只寫名字不寫版本：「厄莉絲（夏日）」寫成「厄莉絲」、「涅妃‧涅羅」寫成「涅妃」。
// 所以只寫名字時，同名的每個版本都是候選；再用屬性挑：隊伍通常是同一個屬性居多，
// 選讓同屬性最多的那個版本。還是分不出來（例如火隊寫「日和」，本人、星素、公主都是火）就不猜，
// 留給使用者選。
//
// 自動推出來的寫法：去掉版本括號、名字中間有分隔符號的取前半；其他叫法（暱稱）寫在 unitAliases.json。
// 都對不到時再依讀音比對，同音的別字（「伊利亞」→「伊莉亞」）也認得出來。

import readingsFile from '../data/readings.json'
import { classifyLines, TIME_LINE_RE } from './timeline'
import {
  ALIASES,
  baseName,
  displayName,
  getUnit,
  normalize,
  TEAM_SIZE,
  UNITS,
  type NameLang,
  type TeamMember,
  type Unit,
} from './units'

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
  /** 依讀音認出來的寫法 */
  guesses: SoundGuess[]
  /**
   * 時間軸裡所有「只寫名字、有好幾個版本」的角色，包含已經依屬性選好的。
   * 使用者把選好（或選錯）的版本移除時，用來把「選是哪個版本」放回來
   */
  choices: PendingChoice[]
  /**
   * 時間軸每一行開頭像名字、但哪個角色都對不到的寫法（「沙貓」），
   * 使用者手動選了角色時一起回報，用來增加暱稱
   */
  unknown: string[]
}

/** 名字中間的分隔：「涅妃‧涅羅」、「ネフィ＝ネラ」 */
const NAME_SEPARATOR = /[‧・＝=]/

type AliasesOf = (id: number) => string[]

export { baseName }

/** 只寫名字時會用的寫法：去掉版本，以及有分隔符號時的前半 */
function shortNames(u: Unit): string[] {
  const out: string[] = []
  for (const name of [u.jp, u.tw ?? '', u.cn ?? '']) {
    if (!name) continue
    const base = baseName(name)
    out.push(base)
    const first = base.split(NAME_SEPARATOR)[0]
    if (first !== base) out.push(first)
  }
  return out
}

/**
 * 這隻角色是不是待選的答案：在候選裡，或名字（去掉版本）、暱稱跟待選的名字一樣。
 * 只看候選不夠：待選存在瀏覽器裡，角色資料更新後（例如新角色有了中文名）候選會過時
 */
export function answersPending(unit: Unit, choice: PendingChoice, aliases: AliasesOf = ALIASES.all): boolean {
  if (choice.candidates.includes(unit.id)) return true
  const name = normalize(choice.name)
  return [...shortNames(unit), ...aliases(unit.id)].some((n) => normalize(n) === name)
}

/**
 * 待選角色顯示的名字：候選都是同一隻角色的版本就用設定語言的名字（凱留 → キャル），
 * 暱稱對到不同角色（「妹妹」是璃乃也是茜里）就顯示時間軸的寫法
 */
export function choiceName(choice: PendingChoice, lang: NameLang): string {
  const units = choice.candidates.map(getUnit).filter((u): u is Unit => u !== undefined)
  const bases = new Set(units.map((u) => baseName(displayName(u, lang))))
  return bases.size === 1 ? [...bases][0] : choice.name
}

interface Dictionary {
  /** 名稱 → 候選角色 */
  ids: Map<string, number[]>
  /** 只來自暱稱的名稱：「老師」「妹妹」是一般詞，後面接著漢字（「老師的軸」）時不算 */
  strict: Set<string>
}

/** 名稱 → 候選角色。全名（含版本）只對到自己；只寫名字、暱稱對到每個版本 */
function buildDictionary(units: Unit[], aliases: AliasesOf): Dictionary {
  const dict = new Map<string, Set<number>>()
  const official = new Set<string>()
  const add = (name: string, id: number, isOfficial: boolean) => {
    const key = normalize(name)
    if (!key) return
    if (!dict.has(key)) dict.set(key, new Set())
    dict.get(key)!.add(id)
    if (isOfficial) official.add(key)
  }
  for (const u of units) {
    for (const n of [u.jp, u.tw ?? '', u.cn ?? '', ...shortNames(u)]) add(n, u.id, true)
    for (const n of aliases(u.id)) add(n, u.id, false)
  }
  return {
    ids: new Map([...dict].map(([k, ids]) => [k, [...ids].sort((a, b) => a - b)])),
    strict: new Set([...dict.keys()].filter((k) => !official.has(k))),
  }
}

/** 時間軸裡用來分隔角色名的符號：>、空白、冒號、逗號… */
const TOKEN_SEPARATOR = /[\s>＞<＜:：,，、。;；[\]【】「」『』/／|｜+＋~～=＝*＊!！?？→←]+/
/** 括號先不拆，「碧（露營）」整段才對得到版本；對不到再拆開（「真穗（第二發）」） */
const PAREN = /[()（）]+/

const isCjk = (c: string) => /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(c)

/**
 * 一段文字裡的角色名：整段剛好是名字，或開頭是名字、後面接著非名字的東西（「真穗第二發」「碧ub」）。
 * 只有一個字的名字（碧、霞、純…）和暱稱後面不能再接漢字或假名，
 * 不然「純粹」會被當成「純」、「老師的軸」會被當成伊緒。
 */
function matchToken(token: string, dict: Dictionary, maxKeyLength: number): Omit<MatchResult, 'guess'> | undefined {
  const exact = dict.ids.get(token)
  if (exact) return { ids: exact, key: token, length: token.length }
  for (let len = Math.min(token.length - 1, maxKeyLength); len >= 1; len--) {
    const key = token.slice(0, len)
    const ids = dict.ids.get(key)
    if (!ids) continue
    if ((len === 1 || dict.strict.has(key)) && isCjk(token[len])) continue
    return { ids, key, length: len }
  }
  return undefined
}

/** 讀音表：讀音 → 這個讀音的常用字（scripts/units/readings.ts 產生） */
export type Readings = Record<string, string>

const HAN = /\p{Script=Han}/u

/**
 * 依讀音比對：字一樣或讀音相同（「伊利亞」對「伊莉亞」）。完全對不到名字時才用。
 * 為了不亂認：至少兩個字（單字名同音字太多）、後面不能再接漢字或假名、
 * 同一個長度只對到一個名字才算（同音的名字有好幾個就不猜）。
 */
function createSoundMatcher(dict: Map<string, number[]>, readings: Readings) {
  const readingsOf = new Map<string, string[]>()
  for (const [reading, chars] of Object.entries(readings)) {
    for (const c of chars) {
      const list = readingsOf.get(c)
      if (list) list.push(reading)
      else readingsOf.set(c, [reading])
    }
  }
  const sameSound = (a: string, b: string) => {
    if (a === b) return true
    const ra = readingsOf.get(a)
    const rb = readingsOf.get(b)
    return !!ra && !!rb && ra.some((r) => rb.includes(r))
  }
  const keys = [...dict.keys()].filter((k) => k.length >= 2 && HAN.test(k))
  const maxLength = Math.max(0, ...keys.map((k) => k.length))

  // 依「長度＋第一個字的讀音」分組：比對時只看第一個字同音的名字，不用每次掃過幾千個名字
  // （時間軸裡對不到名字的詞很多，「開場」「目押」都會來這裡比，開頁面時很花時間）。
  // 一個字可以用「字本身」或它的每個讀音找到；同音 ⇔ 字一樣或有共同讀音，跟 sameSound 一致
  const soundIds = (c: string) => ['=' + c, ...(readingsOf.get(c) ?? [])]
  const buckets = new Map<string, number[]>()
  keys.forEach((k, index) => {
    for (const id of soundIds([...k][0])) {
      const bucket = `${k.length}|${id}`
      const list = buckets.get(bucket)
      if (list) list.push(index)
      else buckets.set(bucket, [index])
    }
  })
  /** 長度 len、第一個字跟 c 同音的名字，照原本的順序（取第一個當顯示用的名字） */
  const candidates = (len: number, c: string) => {
    const found = new Set<number>()
    for (const id of soundIds(c)) for (const index of buckets.get(`${len}|${id}`) ?? []) found.add(index)
    return [...found].sort((a, b) => a - b).map((index) => keys[index])
  }

  return (token: string): Omit<MatchResult, 'guess'> | undefined => {
    if (!HAN.test(token)) return undefined
    for (let len = Math.min(token.length, maxLength); len >= 2; len--) {
      if (len < token.length && isCjk(token[len])) continue
      const head = token.slice(0, len)
      const hits = candidates(len, head[0]).filter((k) => [...k].every((c, i) => sameSound(head[i], c)))
      if (!hits.length) continue
      const ids = new Set(hits.map((k) => dict.get(k)!.join()))
      return ids.size === 1 ? { ids: dict.get(hits[0])!, key: hits[0], length: len } : undefined
    }
    return undefined
  }
}

/** 依讀音認出來的寫法，在選角視窗列出來，認錯了一眼看得出 */
export interface SoundGuess {
  /** 時間軸裡的寫法 */
  written: string
  /** 認成的名字 */
  name: string
}

interface Mention {
  candidates: number[]
  count: number
  first: number
  guesses: SoundGuess[]
  /** 第一次對到的名稱（正規化過），待選時顯示用 */
  key: string
}

interface MatchResult {
  ids: number[]
  /** 對到的字典 key（正規化過） */
  key: string
  /** 從 token 開頭算起對到幾個字（正規化後的字數） */
  length: number
  guess?: SoundGuess
}
type Matcher = (raw: string) => MatchResult | undefined

/** 時間軸裡的一個角色名：原文的位置和對到的角色 */
interface NameHit extends MatchResult {
  /** 在原文的起點、終點（UTF-16 位置） */
  start: number
  end: number
}

/**
 * 正規化前的 raw 要取多長，正規化之後才剛好是 head。
 * 正規化會改變長度（半形假名的濁音合併、拿掉中點），所以從短到長試
 */
function rawLength(raw: string, head: string): number | undefined {
  for (let r = 1; r <= raw.length; r++) if (normalize(raw.slice(0, r)) === head) return r
  return undefined
}

/** 用分隔符號切開，留著每一段在原文的位置 */
function splitWithOffsets(text: string, separator: RegExp, offset: number): { text: string; start: number }[] {
  const out: { text: string; start: number }[] = []
  const re = new RegExp(separator.source, 'g')
  let last = 0
  for (const m of text.matchAll(re)) {
    out.push({ text: text.slice(last, m.index), start: offset + last })
    last = m.index + m[0].length
  }
  out.push({ text: text.slice(last), start: offset + last })
  return out
}

/** 找出時間軸裡每一個角色名，依出現順序 */
function scanNames(text: string, match: Matcher): NameHit[] {
  const hits: NameHit[] = []
  const add = (raw: string, start: number, hit: MatchResult) => {
    const head = normalize(raw).slice(0, hit.length)
    const length = rawLength(raw, head) ?? raw.length
    hits.push({ ...hit, start, end: start + length })
  }
  for (const line of splitWithOffsets(text, /\r?\n/, 0)) {
    for (const segment of splitWithOffsets(line.text, TOKEN_SEPARATOR, line.start)) {
      // 先整段（含括號）找最長的名字開頭：「碧（露營）」「碧（露營）ub」才對得到版本
      const whole = match(segment.text)
      if (whole) {
        add(segment.text, segment.start, whole)
        continue
      }
      for (const piece of splitWithOffsets(segment.text, PAREN, segment.start)) {
        const hit = match(piece.text)
        if (hit) add(piece.text, piece.start, hit)
      }
    }
  }
  return hits
}

/** 時間軸裡提到的角色（同一組候選算同一個），依出現次數取前 5 個，再依第一次出現排序 */
function findMentions(hits: NameHit[]): Mention[] {
  const found = new Map<string, Mention>()
  let order = 0
  for (const { ids: candidates, key: name, guess } of hits) {
    const key = candidates.join()
    const hit = found.get(key) ?? { candidates, count: 0, first: order++, guesses: [], key: name }
    found.set(key, hit)
    hit.count++
    if (guess && !hit.guesses.some((g) => g.written === guess.written)) hit.guesses.push(guess)
  }
  return [...found.values()]
    .sort((a, b) => b.count - a.count || a.first - b.first)
    .slice(0, TEAM_SIZE)
    .sort((a, b) => a.first - b.first)
}

/** 行首的標記、箭頭、括號，名字前面可能有 */
const LINE_LEAD = /^[\s★☆*＊※>＞→⇒➡\-(（【「]+/
/**
 * 名字：連續的文字（漢字、假名，也可以有「α花」這種希臘、英文字母），中間可以有分隔符號、＆。
 * 至少要有一個漢字或假名，「Boss」這種不算；結尾黏著的英文拿掉（「跳秒時Auto」→「跳秒時」）
 */
const NAME_HEAD = /^[\p{L}ー‧・＝=＆&]+/u
const TRAILING_LATIN = /[A-Za-z]+$/
const HAS_CJK = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u
/** 「戰鬥開始」這類不是名字的開頭 */
const NOT_NAME = /^(?:戰鬥開始|战斗开始|開場|开场|開局|开局)/
/** 回報上限：名字長度、每份時間軸幾個 */
const MAX_UNKNOWN_LENGTH = 12
const MAX_UNKNOWN = 10

/**
 * 時間軸每一行（時間後面）開頭的名字，通常就是要放 UB 的角色：「0:15 真雪 → oxoxo」的「真雪」。
 * 只看主要時間軸區段，前後的說明不算
 */
export function lineHeads(text: string): string[] {
  const lines = text.split(/\r?\n/)
  const kinds = classifyLines(lines)
  const heads: string[] = []
  lines.forEach((line, i) => {
    if (kinds[i] === 'other') return
    const m = kinds[i] === 'time' ? line.match(TIME_LINE_RE) : null
    const rest = (m ? line.slice(m[0].length) : line).replace(LINE_LEAD, '')
    const head = rest.match(NAME_HEAD)?.[0].replace(TRAILING_LATIN, '')
    if (head && HAS_CJK.test(head) && !NOT_NAME.test(head) && [...head].length <= MAX_UNKNOWN_LENGTH && !heads.includes(head)) heads.push(head)
  })
  return heads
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

interface NameMatcher {
  match: Matcher
  byId: Map<number, Unit>
  labels: Map<string, string>
}

/** 名稱字典和比對函式，偵測隊伍和換名共用 */
function createNameMatcher(units: Unit[], aliases: AliasesOf, readings: Readings = readingsFile): NameMatcher {
  const dict = buildDictionary(units, aliases)
  const maxKeyLength = Math.max(...[...dict.ids.keys()].map((k) => k.length))
  const byId = new Map(units.map((u) => [u.id, u]))
  // 讀音比對要另外建讀音表和索引，只有對不到名字時才用到：第一次用才建立，時間軸是空的就不用建
  let soundMatcher: ReturnType<typeof createSoundMatcher> | undefined
  const bySound = (token: string) => (soundMatcher ??= createSoundMatcher(dict.ids, readings))(token)
  // 字典的 key 是正規化過的，顯示時換回原本的寫法（台服譯名優先）
  const labels = new Map<string, string>()
  for (const u of units) {
    for (const n of [u.tw ?? '', ...aliases(u.id), ...shortNames(u), u.jp]) {
      const key = normalize(n)
      if (key && !labels.has(key)) labels.set(key, n)
    }
  }
  const match: Matcher = (raw) => {
    const token = normalize(raw)
    if (!token) return undefined
    const exact = matchToken(token, dict, maxKeyLength)
    if (exact) return exact
    const hit = bySound(token)
    if (!hit) return undefined
    return { ...hit, guess: { written: raw.trim(), name: labels.get(hit.key) ?? hit.key } }
  }
  return { match, byId, labels }
}

/**
 * 建立偵測函式。角色、別名可以換掉，測試才不會跟著 unitAliases.json 的內容變
 */
export function createDetector(units: Unit[], aliases: AliasesOf, readings?: Readings): (text: string) => DetectedTeam {
  return detectWith(createNameMatcher(units, aliases, readings))
}

function detectWith({ match, byId, labels }: NameMatcher): (text: string) => DetectedTeam {
  return (text) => {
    const all = findMentions(scanNames(text, match))
    // 同一隻同時有寫全名和只寫名字（「碧（露營）」和「碧」）：當成同一隻，不另外算
    const fixed = new Set(all.filter((m) => m.candidates.length === 1).map((m) => m.candidates[0]))
    const mentions = all.filter((m) => m.candidates.length === 1 || !m.candidates.some((id) => fixed.has(id)))
    const picks = resolveVersions(mentions, (id) => byId.get(id)?.element)
    const team: TeamMember[] = []
    const pending: PendingChoice[] = []
    const choices: PendingChoice[] = []
    mentions.forEach((m, i) => {
      // 同一隻角色的版本：顯示名字；暱稱對到不同角色（「妹妹」是璃乃也是茜里）：顯示時間軸的寫法
      const bases = new Set(m.candidates.map((id) => byId.get(id)!).map((u) => baseName(u.tw ?? u.jp)))
      const choice = { name: bases.size === 1 ? [...bases][0] : (labels.get(m.key) ?? m.key), candidates: m.candidates }
      if (m.candidates.length > 1) choices.push(choice)
      const pick = picks[i]
      if (pick !== undefined) team.push({ id: pick })
      else pending.push(choice)
    })
    const unknown = lineHeads(text)
      .filter((head) => !match(head))
      .slice(0, MAX_UNKNOWN)
    return { team, pending, guesses: mentions.flatMap((m) => m.guesses), choices, unknown }
  }
}

/** 只有英文字母的寫法（peko、kkr、E）：可能是一般英文字，換名時不動 */
const LATIN_ONLY = /^[\p{Script=Latin}\d\s]+$/u

/** 換名的結果 */
export interface ConvertedNames {
  text: string
  /** 換了幾個名字 */
  count: number
}

/**
 * 把時間軸裡認得的角色名換成某一國的官方名：
 * - 寫了版本（「泳黑」「凱留（夏日）」）：換成那個版本的全名（凯露（夏日））
 * - 只寫名字、分不出版本（「凱留」「黑貓」）：只換名字（凯露），不替使用者決定版本
 * - 暱稱對到不同角色（「妹妹」）、依讀音猜的、只有英文字母的寫法：不換
 */
function convertWith({ match, byId }: NameMatcher): (text: string, lang: NameLang) => ConvertedNames {
  return (text, lang) => {
    let out = ''
    let last = 0
    let count = 0
    for (const hit of scanNames(text, match)) {
      if (hit.guess) continue
      const written = text.slice(hit.start, hit.end)
      if (LATIN_ONLY.test(written)) continue
      const units = hit.ids.map((id) => byId.get(id)).filter((u): u is Unit => u !== undefined)
      const names = new Set(units.map((u) => (units.length === 1 ? displayName(u, lang) : baseName(displayName(u, lang)))))
      if (names.size !== 1) continue
      const [name] = names
      if (name === written) continue
      out += text.slice(last, hit.start) + name
      last = hit.end
      count++
    }
    return { text: out + text.slice(last), count }
  }
}

/** 換名函式；角色、別名可以換掉，測試才不會跟著 unitAliases.json 的內容變 */
export function createNameConverter(units: Unit[], aliases: AliasesOf, readings?: Readings) {
  return convertWith(createNameMatcher(units, aliases, readings))
}

let matcher: NameMatcher | undefined
let detector: ReturnType<typeof detectWith> | undefined
let converter: ReturnType<typeof convertWith> | undefined
/** 字典有幾千個名字，建立很花時間：第一次用到才建，偵測和換名共用 */
const getMatcher = () => (matcher ??= createNameMatcher(UNITS, ALIASES.all))

/**
 * 從時間軸找出角色。
 * 時間軸是空的（第一次打開）就不建字典，直接回傳空的，等有內容再建
 */
export function detectTeam(text: string): DetectedTeam {
  if (!text.trim()) return { team: [], pending: [], guesses: [], choices: [], unknown: [] }
  return (detector ??= detectWith(getMatcher()))(text)
}

/** 把時間軸裡的角色名換成某一國的官方名（見 convertWith） */
export function convertNames(text: string, lang: NameLang): ConvertedNames {
  if (!text.trim()) return { text, count: 0 }
  return (converter ??= convertWith(getMatcher()))(text, lang)
}
