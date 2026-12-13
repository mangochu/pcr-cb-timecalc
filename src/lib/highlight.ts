import { classifyLines, TIME_LINE_RE } from './timeline'

export type Token =
  | { type: 'text'; text: string }
  | { type: 'time'; text: string }
  /** changed[i] 為 true 代表第 i 位角色跟前一個操作不同 */
  | { type: 'ox'; text: string; changed: boolean[] }
  /** changed 為 true 代表 auto 狀態跟前一次不同（第一次出現也算） */
  | { type: 'auto'; text: string; changed: boolean }

// 五位角色的 Set 狀態，大小寫皆可，可以直接黏著 auto（"OOXXOAuto off"）
const OX_SOURCE = '(?<![A-Za-z0-9])[OoXx]{5}(?=$|[^A-Za-z0-9]|[Aa][Uu][Tt][Oo])'
// auto on/off，容許 "autoon"、"Auto.on"、全大寫
const AUTO_SOURCE = '[Aa][Uu][Tt][Oo][\\s.]*([Oo][Nn]|[Oo][Ff][Ff])(?![A-Za-z])'
// 沒寫 auto、只在行尾放 ON/OFF 的 auto 欄（"0:58 泳黑 [ XXOOX ] ON"）；
// 只有緊跟在 O/X 後面（中間只有空白、右括號）才算，避免把「駕碧 on」這類說明當成 auto
const BARE_AUTO_SOURCE = '(?<=[\\s\\]】)）」])([Oo][Nn]|[Oo][Ff][Ff])(?=\\s*$)'
const OPERATION_RE = new RegExp(`(${OX_SOURCE})|${AUTO_SOURCE}|${BARE_AUTO_SOURCE}`, 'g')
// 用大寫 ON/OFF 當 auto 欄的時間軸（日服表格的「オート」欄）：O/X 後面接大寫 ON/OFF
const UPPER_COLUMN_RE = new RegExp(`${OX_SOURCE}[\\s\\]】)）」]*(?:ON|OFF)\\s*$`)

/**
 * 把時間軸切成上色用的 token：行首時間、操作（O/X）、auto on/off、其他文字。
 * 只有主要時間軸區段內的 O/X 與 auto 算操作，依序跟前一次比對差異；
 * 區段前後的說明（例如「全自動打法:OOXXX」）不上色也不參與比對。
 */
export function highlightTimeline(text: string): Token[][] {
  let prev: string | null = null
  let prevAuto: string | null = null
  const lines = text.split(/\r?\n/)
  const kinds = classifyLines(lines)
  // 有 auto 欄的時間軸，沒寫 O/X 的列（格子被說明蓋住）行尾的大寫 ON/OFF 也算 auto
  const hasAutoColumn = lines.some((line, i) => kinds[i] !== 'other' && UPPER_COLUMN_RE.test(line))

  return lines.map((line, i) => {
    const tokens: Token[] = []
    let rest = line

    const m = line.match(TIME_LINE_RE)
    if (m && kinds[i] === 'time') {
      if (m[1]) tokens.push({ type: 'text', text: m[1] })
      tokens.push({ type: 'time', text: m[0].slice(m[1].length) })
      rest = line.slice(m[0].length)
    }

    if (kinds[i] === 'other') {
      if (rest) tokens.push({ type: 'text', text: rest })
      return tokens
    }

    let last = 0
    let oxEnd = -1
    for (const om of rest.matchAll(OPERATION_RE)) {
      const [match, ox, auto, bare] = om
      const afterOx = oxEnd >= 0 && /^[\s\]】)）」]*$/.test(rest.slice(oxEnd, om.index))
      const columnOnly = oxEnd < 0 && hasAutoColumn && (bare === 'ON' || bare === 'OFF')
      if (bare && !afterOx && !columnOnly) continue
      if (om.index > last) tokens.push({ type: 'text', text: rest.slice(last, om.index) })
      if (ox) {
        const before = prev
        const state = ox.toUpperCase()
        tokens.push({ type: 'ox', text: ox, changed: [...state].map((c, i) => before !== null && c !== before[i]) })
        prev = state
        oxEnd = om.index + match.length
      } else if (bare) {
        const state = bare.toLowerCase()
        tokens.push({ type: 'auto', text: bare, changed: state !== prevAuto })
        prevAuto = state
      } else {
        // 只有 on/off 本身上色，"Auto " 當一般文字
        const state = auto.toLowerCase()
        tokens.push({ type: 'text', text: match.slice(0, -auto.length) })
        tokens.push({ type: 'auto', text: auto, changed: state !== prevAuto })
        prevAuto = state
      }
      last = om.index + match.length
    }
    if (last < rest.length) tokens.push({ type: 'text', text: rest.slice(last) })
    return tokens
  })
}
