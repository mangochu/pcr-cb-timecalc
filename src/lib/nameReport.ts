// 回報沒認出的角色名：時間軸裡有對不到角色的名字（「沙貓」），使用者又手動選了角色，
// 就把「名字」跟「手動選的角色」一起送出去。彙整後由人工挑過再加進 unitAliases.json，不會自動生效。
// 只送這幾個名字和角色 ID，不送整份時間軸。

import { REPORT_URL } from '../config'
import { answersPending, type DetectedTeam } from './detectTeam'
import { getUnit, type TeamMember } from './units'

export interface NameReport {
  /** 時間軸裡對不到角色的名字 */
  names: string[]
  /** 使用者手動選、不是從時間軸認出來的角色 */
  units: number[]
}

/** 沒有對不到的名字，或隊伍都是認出來的角色，就沒什麼好回報的 */
export function buildReport(detected: DetectedTeam, team: TeamMember[]): NameReport | null {
  if (!detected.unknown.length) return null
  const units = team
    .map((m) => m.id)
    .filter((id) => {
      if (detected.team.some((m) => m.id === id)) return false
      const unit = getUnit(id)
      return !unit || !detected.choices.some((c) => answersPending(unit, c))
    })
  if (!units.length) return null
  return { names: detected.unknown, units }
}

const SENT_KEY = 'pcr-cb-timecalc:nameReportsSent'
const MAX_SENT = 200

const reportKey = (r: NameReport) => `${r.names.join('|')}>${[...r.units].sort().join(',')}`

function sentKeys(): string[] {
  try {
    return JSON.parse(localStorage.getItem(SENT_KEY) ?? '[]') as string[]
  } catch {
    return []
  }
}

/** 送出回報；同樣的內容送過就不再送。失敗就算了，不影響使用 */
export function sendReport(report: NameReport, url = REPORT_URL): void {
  if (!url) return
  const key = reportKey(report)
  const sent = sentKeys()
  if (sent.includes(key)) return
  try {
    localStorage.setItem(SENT_KEY, JSON.stringify([...sent, key].slice(-MAX_SENT)))
  } catch {
    // 忽略
  }
  // text/plain 不會觸發 CORS 預檢，少一次來回
  fetch(`${url}/report`, {
    method: 'POST',
    headers: { 'content-type': 'text/plain' },
    body: JSON.stringify({ ...report, v: __APP_VERSION__ }),
    keepalive: true,
  }).catch(() => {})
}
