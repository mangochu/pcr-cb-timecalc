// 繁簡、異體字對照表：時間軸寫「切噜」「欧」（簡體、文字辨識認成簡體），也對得到「切嚕」「歐」；
// 日文新字體也一樣（「剣」「黒」「仏」對得到「劍」「黑」「佛」）
//
// 比對前兩邊都把字換成簡體（只是比對用，畫面還是顯示繁體官方名）。
// 只收「簡體寫法跟角色名裡的字一樣」的字，幾百字而已，不用把整套繁簡轉換放進網頁。

import * as OpenCC from 'opencc-js'

const HAN = /\p{Script=Han}/u
const toSimplified = OpenCC.Converter({ from: 'tw', to: 'cn' })
const jpToSimplified = OpenCC.Converter({ from: 'jp', to: 'cn' })

/** 字 → 比對用的寫法（簡體）。只列會變的字，依 Unicode 排序 */
export function buildFolds(names: string[], chars: Set<string>): Record<string, string> {
  const nameChars = new Set([...names.join('')].filter((c) => HAN.test(c)))
  const targets = new Set([...nameChars].map(toSimplified))
  const folds: Record<string, string> = {}
  for (const char of [...new Set([...chars, ...nameChars])].sort()) {
    // 先當繁體轉；轉了沒變（或對不到名字用的字）再當日文新字體轉
    for (const simplified of [toSimplified(char), jpToSimplified(char)]) {
      if (simplified === char || simplified.length !== 1 || !targets.has(simplified)) continue
      folds[char] = simplified
      break
    }
  }
  return folds
}

/** 名字換成簡體（讀音表也要收簡體字，才查得到讀音） */
export const simplify = (text: string) => toSimplified(text)
