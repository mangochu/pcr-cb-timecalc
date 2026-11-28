import { describe, expect, it } from 'vitest'
import { answersPending, createDetector, detectTeam, resolveVersions } from './detectTeam'
import { getUnit, UNITS } from './units'

const team = (text: string) => detectTeam(text).team.map((m) => m.id)
const pending = (text: string) => detectTeam(text).pending

/** 用台服譯名找 ID（測試用真的角色資料） */
const idOf = (tw: string) => {
  const unit = UNITS.find((u) => u.tw === tw)
  if (!unit) throw new Error(`找不到 ${tw}`)
  return unit.id
}

// 括號裡是屬性
const NEFI = idOf('涅妃‧涅羅') // 火
const MAHO_GP = idOf('真穗（少戰）') // 火，沒有其他版本
const AOI_WORK = idOf('碧（工作服）') // 火，碧唯一的火屬性版本
const AOI_CAMP = idOf('碧（露營）') // 風
const MAHO = idOf('真步') // 火
const MAHO_SUMMER = idOf('真步（夏日）') // 火
const MAHO_EXPLORER = idOf('真步（探險家）') // 風
const ERIS = idOf('厄莉絲') // 闇
const ERIS_SUMMER = idOf('厄莉絲（夏日）') // 風
const PECO = idOf('貪吃佩可')

const SAMPLE = `CR:15/15/0/15/3
1:30 OOXOO auto off
1:18 涅妃>OOOOO
>眞穗>OOXOO
1:12 碧>OOOOO
>真穗（第二發)>OOXOO auto on
1:06 真穗>OOOOO
0:53 真步>OOOOO
0:16 真步>OXXOO

全自動打法:OOXXX
傷害約3.5億`

describe('detectTeam', () => {
  it('resolves a real timeline by element and leaves ties to the user', () => {
    const result = detectTeam(SAMPLE)
    // 涅妃、真穗、碧（工作服）都是火；碧只有工作服是火
    expect(result.team.map((m) => m.id)).toEqual([NEFI, MAHO_GP, AOI_WORK])
    // 真步本人和夏日都是火，分不出來
    expect(result.pending).toHaveLength(1)
    expect(result.pending[0].name).toBe('真步')
    expect(result.pending[0].candidates).toEqual(expect.arrayContaining([MAHO, MAHO_SUMMER]))
  })

  it('treats a bare name as every version of that character', () => {
    expect(pending('厄莉絲')).toEqual([{ name: '厄莉絲', candidates: [ERIS, ERIS_SUMMER] }])
  })

  it('picks the version that matches the rest of the team', () => {
    // 厄莉絲（夏日）和真步（探險家）都是風
    expect(team('厄莉絲\n真步（探險家）')).toEqual([ERIS_SUMMER, MAHO_EXPLORER])
  })

  it('uses the exact version when the full name is written', () => {
    expect(team('碧（露營）>OOOOO')).toEqual([AOI_CAMP])
    expect(team('涅妃‧涅羅（鬼面佛心）>OOOOO')).toEqual([idOf('涅妃‧涅羅（鬼面佛心）')])
    expect(team('マホ（ガルパン）')).toEqual([MAHO_GP])
    // 同時寫了全名和只寫名字：當成同一隻
    expect(detectTeam('碧（露營）\n碧')).toEqual({ team: [{ id: AOI_CAMP }], pending: [] })
  })

  it('treats names without a version as every version', () => {
    // 沒有括號的名字（包括全名、日文名、取前半的簡寫）
    for (const name of ['涅妃‧涅羅', '涅妃', 'ネフィ＝ネラ', 'ネフィ']) {
      expect(pending(name)[0].candidates).toContain(NEFI)
    }
    expect(pending('ペコリーヌ')[0].candidates).toContain(PECO)
  })

  it('matches names followed by notes', () => {
    expect(team('1:20 真穗第二發')).toEqual([MAHO_GP])
    expect(team('1:20 碧（露營）ub')).toEqual([AOI_CAMP])
  })

  it('does not take one-character names out of ordinary words', () => {
    expect(detectTeam('單純的打法，霞光')).toEqual({ team: [], pending: [] })
    expect(detectTeam('全自動打法:OOXXX auto on set')).toEqual({ team: [], pending: [] })
  })

  // 用自己的別名表測，unitAliases.json 之後怎麼改都不影響
  it('matches aliases to exactly that unit', () => {
    const detect = createDetector(UNITS, (id) => (id === PECO ? ['測試暱稱'] : []))
    expect(detect('測試暱稱>OOOOO').team).toEqual([{ id: PECO }])
  })

  it('keeps the 5 most mentioned characters', () => {
    const names = ['真穗（少戰）', '碧（露營）', '真步（探險家）', '厄莉絲（夏日）', '碧（工作服）']
    const text = [...names, ...names, '貪吃佩可（夏日）'].join('\n')
    expect(team(text)).toEqual([MAHO_GP, AOI_CAMP, MAHO_EXPLORER, ERIS_SUMMER, AOI_WORK])
  })
})

describe('resolveVersions', () => {
  const elements: Record<number, number> = { 1: 1, 2: 1, 3: 1, 11: 1, 12: 3, 21: 3, 22: 3 }
  const elementOf = (id: number) => elements[id]

  it('picks the only candidate that joins the main element', () => {
    expect(resolveVersions([{ candidates: [1] }, { candidates: [2] }, { candidates: [11, 12] }], elementOf)).toEqual([1, 2, 11])
  })

  it('leaves a name open when several candidates are equally good', () => {
    expect(resolveVersions([{ candidates: [1] }, { candidates: [21, 22] }], elementOf)).toEqual([1, undefined])
  })

  it('never picks the same unit twice', () => {
    expect(resolveVersions([{ candidates: [1, 2] }, { candidates: [1, 2] }, { candidates: [3] }], elementOf)).toEqual([
      undefined,
      undefined,
      3,
    ])
  })
})

describe('answersPending', () => {
  // 待選存在瀏覽器裡，候選可能是舊資料算的（可璃亞（夏日）那時還沒有中文名，不在候選裡）
  const stale = { name: '可璃亞', candidates: [idOf('可璃亞（墮落）'), idOf('可璃亞（女武神）')] }

  it('accepts candidates and any version with the same name', () => {
    expect(answersPending(getUnit(idOf('可璃亞（墮落）'))!, stale)).toBe(true)
    expect(answersPending(getUnit(idOf('可璃亞（夏日）'))!, stale)).toBe(true)
  })

  it('rejects other characters', () => {
    expect(answersPending(getUnit(idOf('志那都'))!, stale)).toBe(false)
  })
})
