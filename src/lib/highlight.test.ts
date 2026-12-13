import { describe, expect, it } from 'vitest'
import { highlightTimeline, type Token } from './highlight'

/** 把 token 轉成好讀的字串：[時間]、改變的符號與 auto 用 *X* 標出 */
function show(lines: Token[][]): string[] {
  return lines.map((tokens) =>
    tokens
      .map((t) => {
        if (t.type === 'time') return `[${t.text}]`
        if (t.type === 'ox') return [...t.text].map((c, i) => (t.changed[i] ? `*${c}*` : c)).join('')
        if (t.type === 'auto') return t.changed ? `*${t.text}*` : t.text
        return t.text
      })
      .join(''),
  )
}

describe('highlightTimeline', () => {
  it('marks times and symbols that differ from the previous operation', () => {
    const text = `CR:15/15/0/15/3
1:30 OOXOO auto off
1:18 涅妃>OOOOO
>眞穗>OOXOO
0:51 真穗>OOXXO auto off

全自動打法:OOXXX`
    expect(show(highlightTimeline(text))).toEqual([
      'CR:15/15/0/15/3',
      '[1:30] OOXOO auto *off*',
      '[1:18] 涅妃>OO*O*OO',
      '>眞穗>OO*X*OO',
      '[0:51] 真穗>OOX*X*O auto off',
      '',
      '全自動打法:OOXXX',
    ])
  })

  it('compares multiple operations on one line in order', () => {
    const text = `1:12 作碧 → OOOOO → 真穗(1st) → OOXOO
0:34 涅妃 → OOOOO → 真穗(2nd) → XXXXX Auto on`
    expect(show(highlightTimeline(text))).toEqual([
      '[1:12] 作碧 → OOOOO → 真穗(1st) → OO*X*OO',
      '[0:34] 涅妃 → OO*O*OO → 真穗(2nd) → *X**X**X**X**X* Auto *on*',
    ])
  })

  it('marks auto only when the state changes', () => {
    const text = `1:30 OOXOO [auto off]
1:12 碧>OOOOO auto on
1:06 真穗>OOOOO
1:03 真穗>OOXOO autoon
0:51 真穗>OOXXO Auto.off
全自動打法 auto on`
    expect(show(highlightTimeline(text))).toEqual([
      '[1:30] OOXOO [auto *off*]',
      '[1:12] 碧>OO*O*OO auto *on*',
      '[1:06] 真穗>OOOOO',
      '[1:03] 真穗>OO*X*OO autoon',
      '[0:51] 真穗>OOX*X*O Auto.*off*',
      '全自動打法 auto on',
    ])
  })

  it('treats wrapped lines as operations of the previous time point', () => {
    const text = `CR:0/15/15/15/3
1:30 auto on
XXXOO
1:10 可蘿>XOXOX
0:30 可蘿>OOOOO >
涅妃>OOXXO auto off
0:18 真步>auto on
涅妃>auto off>真步
>OOXXO >碧>OOOOO
全自動打法: OOXOX
傷害約3.4億`
    expect(show(highlightTimeline(text))).toEqual([
      'CR:0/15/15/15/3',
      '[1:30] auto *on*',
      'XXXOO',
      '[1:10] 可蘿>X*O*XO*X*',
      '[0:30] 可蘿>*O*O*O*O*O* >',
      '涅妃>OO*X**X*O auto *off*',
      '[0:18] 真步>auto *on*',
      '涅妃>auto *off*>真步',
      '>OOXXO >碧>OO*O**O*O',
      '全自動打法: OOXOX',
      '傷害約3.4億',
    ])
  })

  it('treats every line inside the timeline section as an operation line', () => {
    const text = `CR:15/0/15/15/0
1:30 auto on
【 OXOXO 】
1:00 黑貓【 OXXOO 】
0:45 帆希 【 XOOOO 】
>厄里斯【 XXOOO 】
0:14 帆希【 OOXOX 】
全自動打法: OXOXO
P.S.這組跟另一組闇法傷害差不多`
    expect(show(highlightTimeline(text))).toEqual([
      'CR:15/0/15/15/0',
      '[1:30] auto *on*',
      '【 OXOXO 】',
      '[1:00] 黑貓【 OX*X**O*O 】',
      '[0:45] 帆希 【 *X**O**O*OO 】',
      '>厄里斯【 X*X*OOO 】',
      '[0:14] 帆希【 *O**O**X*O*X* 】',
      '全自動打法: OXOXO',
      'P.S.這組跟另一組闇法傷害差不多',
    ])
  })

  it('handles ranges, → continuation and O/X glued to Auto', () => {
    const text = `0:18-17 涅妃 → OXXOOAuto off
→公雪 OXXOX`
    expect(show(highlightTimeline(text))).toEqual(['[0:18-17] 涅妃 → OXXOOAuto *off*', '→公雪 OXXO*X*'])
  })

  it('accepts times without a colon, lowercase o/x and a 戰鬥開始 line', () => {
    const text = `TP 8.0+

戰鬥開始Auto on（xxxoo）

110 新可 → xoxox（駕碧 on，新可 off）
    佛涅 → XOXXX，Auto off
009 駕碧 → oxoxo`
    expect(show(highlightTimeline(text))).toEqual([
      'TP 8.0+',
      '',
      '戰鬥開始Auto *on*（xxxoo）',
      '',
      '[110] 新可 → x*o*xo*x*（駕碧 on，新可 off）',
      '    佛涅 → XOX*X*X，Auto *off*',
      '[009] 駕碧 → *o**x**o*x*o*',
    ])
  })
})

describe('bare ON/OFF auto column', () => {
  it('treats a trailing ON/OFF after the O/X set as auto', () => {
    const text = `時間 行動/施放UB S SET 狀態[泳千 / 晶α /公望 / 泳爱 /泳黑 ] AUTO
1:30 戰鬥開始 [ OXOOO ] ON
1:18 泳爱 [ OOOOO ] ON
1:01 泳千 [ OXOOX ] OFF
0:58 泳黑 [ XXOOX ] ON
0:48 公望 [ XXXOO ] ON`
    expect(show(highlightTimeline(text))).toEqual([
      '時間 行動/施放UB S SET 狀態[泳千 / 晶α /公望 / 泳爱 /泳黑 ] AUTO',
      '[1:30] 戰鬥開始 [ OXOOO ] *ON*',
      '[1:18] 泳爱 [ O*O*OOO ] ON',
      '[1:01] 泳千 [ O*X*OO*X* ] *OFF*',
      '[0:58] 泳黑 [ *X*XOOX ] *ON*',
      '[0:48] 公望 [ XX*X*O*O* ] ON',
    ])
  })

  it('ignores on/off without an O/X set before it or not at the end of the line', () => {
    const text = `1:30 泳千 on
1:10 泳千 OOXOO 駕碧 on，新可 off
1:00 泳千 OOXOX on`
    expect(show(highlightTimeline(text))).toEqual([
      '[1:30] 泳千 on',
      '[1:10] 泳千 OOXOO 駕碧 on，新可 off',
      '[1:00] 泳千 OOXO*X* *on*',
    ])
  })
})

describe('日服表格（開幕、オート欄）', () => {
  const text = `ロクス4.25億前後
開幕 OOOOX ON
1:22 イリヤ OOOXX
1:14 イリヤ OOOXX OFF
1:02 ネネカ XOOOO OFF
グリムスパーク後目押し
0:53 キャル ※キャル周辺がキラキラと ON
0:52 イリヤ OOOOO
0:22 イリヤ OXOXO OFF`

  it('開幕那行算時間軸的開頭，下一個操作跟它比對', () => {
    const lines = show(highlightTimeline(text))
    expect(lines[1]).toBe('開幕 OOOOX *ON*')
    expect(lines[2]).toBe('[1:22] イリヤ OOO*X*X')
  })

  it('有 auto 欄時，沒寫 O/X 的列行尾的 ON/OFF 也算 auto', () => {
    const lines = show(highlightTimeline(text))
    expect(lines[3]).toBe('[1:14] イリヤ OOOXX *OFF*')
    expect(lines[6]).toBe('[0:53] キャル ※キャル周辺がキラキラと *ON*')
    expect(lines[8]).toBe('[0:22] イリヤ O*X*O*X*O *OFF*')
  })
})

describe('marked times', () => {
  it('colors the time after a ★ marker', () => {
    const text = `　 110 泳菜 → oxoox
★ 109 跳秒時Auto on
　 100 沙貓 → ooxxo`
    expect(show(highlightTimeline(text))).toEqual(['　 [110] 泳菜 → oxoox', '★ [109] 跳秒時Auto *on*', '　 [100] 沙貓 → o*o**x**x**o*'])
  })
})
