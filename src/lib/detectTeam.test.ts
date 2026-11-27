import { describe, expect, it } from 'vitest'
import { createDetector, detectTeam } from './detectTeam'
import { UNITS } from './units'

const ids = (text: string) => detectTeam(text).map((m) => m.id)

const NEFI = 129701 // 涅妃‧涅羅
const MAHO_GP = 139301 // 真穗（少戰）
const AOI = 104001 // 碧
const MAHO = 101001 // 真步
const PECO = 105801 // 貪吃佩可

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
  it('finds the units in a real timeline, in order of appearance', () => {
    expect(ids(SAMPLE)).toEqual([NEFI, MAHO_GP, AOI, MAHO])
  })

  it('understands shortened names', () => {
    expect(ids('涅妃‧涅羅>OOOOO')).toEqual([NEFI]) // 全名
    expect(ids('ネフィ>OOOOO')).toEqual([NEFI]) // 日文名的前半
    expect(ids('真穗（少戰）>OOOOO')).toEqual([MAHO_GP])
  })

  it('prefers the base unit when a short name fits several versions', () => {
    // 涅妃 也是「涅妃‧涅羅（鬼面佛心）」的簡寫，但本人優先
    expect(ids('涅妃')).toEqual([NEFI])
    expect(ids('碧')).toEqual([AOI])
    // 碧（露營）寫全名就是那個版本
    expect(ids('碧（露營）')).toEqual([122101])
  })

  it('matches Japanese names and names followed by notes', () => {
    expect(ids('ペコリーヌ')).toEqual([PECO])
    expect(ids('1:20 真穗第二發')).toEqual([MAHO_GP])
    expect(ids('1:20 碧ub')).toEqual([AOI])
  })

  it('does not take one-character names out of ordinary words', () => {
    expect(ids('單純的打法，霞光')).toEqual([])
    expect(ids('全自動打法:OOXXX auto on set')).toEqual([])
  })

  // 用自己的別名表測，unitAliases.json 之後怎麼改都不影響
  it('matches aliases', () => {
    const detect = createDetector(UNITS, (id) => (id === PECO ? ['佩可莉姆', '測試暱稱'] : []))
    expect(detect('佩可莉姆>OOOOO').map((m) => m.id)).toEqual([PECO])
    expect(detect('測試暱稱>OOOOO').map((m) => m.id)).toEqual([PECO])
  })

  it('keeps the 5 most mentioned units', () => {
    const text = ['碧', '碧', '真步', '真步', '涅妃', '涅妃', '真穗', '真穗', '貪吃佩可', '貪吃佩可', '日和'].join('\n')
    expect(ids(text)).toEqual([AOI, MAHO, NEFI, MAHO_GP, PECO])
  })
})
