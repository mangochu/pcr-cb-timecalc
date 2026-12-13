// 讀音表：時間軸用了同音的別字（「伊利亞」寫成「伊莉亞」）也認得出角色
//
// 只收「讀音有出現在角色名裡」的常用字：讀音跟所有角色名都對不上的字，留著也比對不到任何角色。
// 常用字 = Big5 常用字（台灣）＋ GB2312 一級字（簡體），約 6700 字，篩完剩四千多字、十幾 KB。

import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { pinyin } from 'pinyin-pro'
import { buildFolds, simplify } from './folds.ts'
import { FOLDS_PATH, READINGS_PATH, readAliases, UNITS_PATH, type UnitsFile } from './shared.ts'

const HAN = /\p{Script=Han}/u

/**
 * 一個字最常見的讀音（不分聲調），ü 寫成 v（旅 → lv）。
 * 破音字只取最常見的：取所有讀音的話，「其他」（其也讀 jī）會被認成吉塔、「紅字」（紅也讀 gōng）會被認成宮子。
 * 代價：名字裡用冷門讀音的字（志那都的「都」dū、剎鬼的「剎」shā），寫成同音別字時認不出來，
 * 常見的錯字寫法可以補在 unitAliases.json。
 */
function readingsOf(char: string): string[] {
  const reading = pinyin(char, { toneType: 'none' }).replace(/ü/g, 'v')
  return /^[a-z]+$/.test(reading) ? [reading] : []
}

/** 用編碼表的字元範圍列出常用字（Node 內建 big5、gbk 解碼，不用另外放字表） */
function decodeRange(encoding: string, hi: [number, number], lo: [number, number][]): string[] {
  const decoder = new TextDecoder(encoding)
  const out: string[] = []
  for (let h = hi[0]; h <= hi[1]; h++) {
    for (const [from, to] of lo) {
      for (let l = from; l <= to; l++) {
        const char = decoder.decode(new Uint8Array([h, l]))
        if (char.length === 1 && HAN.test(char)) out.push(char)
      }
    }
  }
  return out
}

export function commonChars(): Set<string> {
  return new Set([
    // Big5 常用字 A440–C67E
    ...decodeRange('big5', [0xa4, 0xc6], [
      [0x40, 0x7e],
      [0xa1, 0xfe],
    ]),
    // GB2312 一級字 B0A1–D7FE
    ...decodeRange('gbk', [0xb0, 0xd7], [[0xa1, 0xfe]]),
  ])
}

/**
 * 日文常用漢字：JIS 第一水準 889F–9872。繁簡對照表要收日文新字體（剣 → 剑），
 * 讀音表不用：新字體會先換成簡體再比讀音
 */
export function japaneseChars(): Set<string> {
  const decoder = new TextDecoder('shift_jis')
  const out = new Set<string>()
  for (let h = 0x88; h <= 0x98; h++) {
    for (let l = 0x40; l <= 0xfc; l++) {
      const code = (h << 8) | l
      if (l === 0x7f || code < 0x889f || code > 0x9872) continue
      const char = decoder.decode(new Uint8Array([h, l]))
      if (char.length === 1 && HAN.test(char)) out.add(char)
    }
  }
  return out
}

/**
 * 讀音 → 這個讀音的字（依 Unicode 排序，diff 才穩定）。
 * names 是角色名（台服譯名、暱稱），裡面的字不是常用字也會收進來。
 */
export function buildReadings(names: string[], chars: Set<string> = commonChars()): Record<string, string> {
  const nameChars = new Set([...names.join('')].filter((c) => HAN.test(c)))
  const used = new Set([...nameChars].flatMap(readingsOf))
  const table = new Map<string, string[]>()
  for (const char of [...new Set([...chars, ...nameChars])].sort()) {
    for (const r of readingsOf(char)) {
      if (!used.has(r)) continue
      if (!table.has(r)) table.set(r, [])
      table.get(r)!.push(char)
    }
  }
  return Object.fromEntries([...table].sort(([a], [b]) => (a < b ? -1 : 1)).map(([r, cs]) => [r, cs.join('')]))
}

/** 一行一筆的 JSON 物件，git diff 才看得出改了哪些 */
function stringifyMap(map: Record<string, string>): string {
  const lines = Object.entries(map).map(([k, v]) => `  ${JSON.stringify(k)}: ${JSON.stringify(v)}`)
  return `{\n${lines.join(',\n')}\n}\n`
}

/** 寫檔，回傳內容有沒有變 */
function writeIfChanged(path: string, text: string): boolean {
  const before = existsSync(path) ? readFileSync(path, 'utf8') : ''
  if (before !== text) writeFileSync(path, text)
  return before !== text
}

/**
 * 依目前的角色資料和暱稱，重新產生比對用的讀音表和繁簡對照表，回傳有沒有變。
 * 比對時名字會先換成簡體（見 folds.ts），所以讀音表也要收名字的簡體字
 */
export function writeMatchData(): boolean {
  const units = (JSON.parse(readFileSync(UNITS_PATH, 'utf8')) as UnitsFile).units
  const aliases = readAliases()
  const names = [
    ...units.map((u) => u.tw ?? ''),
    ...units.map((u) => u.cn ?? ''),
    ...Object.values(aliases.names).flat(),
    ...Object.values(aliases.versions).flat(),
  ]
  const chars = commonChars()
  const readings = buildReadings([...names, ...names.map(simplify)], chars)
  const readingsChanged = writeIfChanged(READINGS_PATH, stringifyMap(readings))
  // 日文名、日文版本名裡的漢字（儀装束、鬼面仏心）也要轉
  const jpNames = units.map((u) => u.jp)
  const foldChars = new Set([...chars, ...japaneseChars(), ...jpNames.join('')])
  const foldsChanged = writeIfChanged(FOLDS_PATH, stringifyMap(buildFolds(names, foldChars)))
  return readingsChanged || foldsChanged
}
