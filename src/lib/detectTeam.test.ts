import { describe, expect, it } from 'vitest'
import {
  answersPending,
  choiceName,
  convertNames,
  createDetector,
  createNameConverter,
  detectTeam,
  lineHeads,
  resolveVersions,
} from './detectTeam'
import aliasesFile from '../data/unitAliases.json'
import { baseName as baseOf, createAliases, versionOf } from './units'
import { ALIASES, getUnit, normalize, searchUnits, UNITS } from './units'
import readings from '../data/readings.json'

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
    expect(detectTeam('碧（露營）\n碧')).toEqual({ team: [{ id: AOI_CAMP }], pending: [], guesses: [], choices: [], unknown: [] })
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
    expect(detectTeam('單純的打法，霞光')).toEqual({ team: [], pending: [], guesses: [], choices: [], unknown: [] })
    expect(detectTeam('全自動打法:OOXXX auto on set')).toEqual({ team: [], pending: [], guesses: [], choices: [], unknown: [] })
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

describe('matching by sound', () => {
  it('recognises homophone spellings and reports them', () => {
    const result = detectTeam('1:17 伊麗亞（新年）>OXXOO')
    expect(result.team).toEqual([{ id: idOf('伊莉亞（新年）') }])
    expect(result.guesses).toEqual([{ written: '伊麗亞（新年）', name: '伊莉亞（新年）' }])
    expect(pending('珍琴').map((p) => p.name)).toEqual(['真琴'])
  })

  it('prefers exact names and reports nothing for them', () => {
    expect(detectTeam('伊莉亞（新年）').guesses).toEqual([])
  })

  it('does not guess inside ordinary sentences', () => {
    // 破音字只取常見讀音（其 qí、紅 hóng），才不會認成吉塔（jí）、宮子（gōng）
    expect(detectTeam('其他 >OOXXO\n紅字').guesses).toEqual([])
    // 名字後面接著中文時不比讀音：「依序開大」不是伊緒（yi xu）
    expect(detectTeam('依序開大\n其他叫法寫在這裡').guesses).toEqual([])
  })
})

describe('readings.json', () => {
  it('covers every character in the names (run pnpm readings after editing unitAliases.json)', () => {
    const covered = new Set(Object.values(readings).join(''))
    // 比對時名字會先換成簡體，兩種寫法都要查得到讀音
    const raw = UNITS.flatMap((u) => [u.tw ?? '', u.cn ?? '', ...ALIASES.all(u.id)]).join('')
    const names = raw + normalize(raw)
    // 日文新字體（仏、覇）讀音表不收：比對前一定會換成簡體（佛、霸），查簡體的就好
    const missing = [...new Set(names)].filter((c) => /\p{Script=Han}/u.test(c) && !covered.has(c) && !covered.has(normalize(c)))
    expect(missing).toEqual([])
  })
})

describe('nicknames', () => {
  // 用自己的別名表測，unitAliases.json 之後怎麼改都不影響
  const aliases = createAliases(UNITS, {
    names: { 普蕾西亞: ['豬妹'], 克蕾琪塔: ['富婆'], 伊緒: ['老師'], 璃乃: ['妹妹'], 茜里: ['妹妹'] },
    versions: { 夏日: ['泳裝', '水着'], 聖誕節: ['聖誕'] },
  })
  const detect = createDetector(UNITS, aliases.all)

  it('apply to every version of the character', () => {
    expect(detect('富婆>OOOOO').pending).toEqual([
      { name: '克蕾琪塔', candidates: [idOf('克蕾琪塔'), idOf('克蕾琪塔（聖誕節）'), idOf('克蕾琪塔（夏日）')].sort() },
    ])
  })

  it('combine with version names and their other names', () => {
    expect(detect('聖誕富婆>OOOOO').team).toEqual([{ id: idOf('克蕾琪塔（聖誕節）') }])
    expect(detect('泳裝豬妹>OOOOO').team).toEqual([{ id: idOf('普蕾西亞（夏日）') }])
    expect(detect('夏日豬妹 ub').team).toEqual([{ id: idOf('普蕾西亞（夏日）') }])
    expect(detect('泳裝凱留').team).toEqual([{ id: idOf('凱留（夏日）') }])
    expect(detect('豬妹（夏日）>OOOOO').team).toEqual([{ id: idOf('普蕾西亞（夏日）') }])
  })

  it('combine Japanese version names and names, mixed with Taiwanese ones', () => {
    const kyaruSummer = [{ id: idOf('凱留（夏日）') }]
    // 日文版本名（サマー）自動配對成夏日，不用寫在 versions
    expect(detect('サマーキャル>OOOOO').team).toEqual(kyaruSummer)
    expect(detect('水着キャル>OOOOO').team).toEqual(kyaruSummer)
    expect(detect('泳裝キャル>OOOOO').team).toEqual(kyaruSummer)
    expect(detect('サマー凱留>OOOOO').team).toEqual(kyaruSummer)
    expect(detect('キャル（夏日）>OOOOO').team).toEqual(kyaruSummer)
    expect(detect('クリスマスペコリーヌ>OOOOO').team).toEqual([{ id: idOf('貪吃佩可（聖誕節）') }])
  })

  it('give characters without a Taiwanese name the Taiwanese version names too', () => {
    const vampySummer = UNITS.find((u) => u.jp === 'ヴァンピィ（サマー）')!.id
    expect(detect('夏日ヴァンピィ>OOOOO').team).toEqual([{ id: vampySummer }])
    expect(detect('泳裝ヴァンピィ>OOOOO').team).toEqual([{ id: vampySummer }])
    expect(detect('ヴァンピィ（夏日）>OOOOO').team).toEqual([{ id: vampySummer }])
  })

  it('show the written nickname when it means different characters', () => {
    const [choice] = detect('妹妹>OOOOO').pending
    expect(choice.name).toBe('妹妹')
    expect(answersPending(getUnit(idOf('茜里（天使）'))!, { ...choice, candidates: [] }, aliases.all)).toBe(true)
  })

  it('are not taken out of ordinary sentences', () => {
    expect(detect('老師的軸').team).toEqual([])
    expect(detect('老師>OOOOO').pending[0].name).toBe('伊緒')
  })
})

describe('CN server names', () => {
  it('match the official names and version names', () => {
    expect(team('凯露（夏日）>OOOOO')).toEqual([idOf('凱留（夏日）')])
    // 國服的版本名跟台服不一樣：探索者（探險家）、星幽（星素）
    expect(team('探索者真步>OOOOO')).toEqual([MAHO_EXPLORER])
    expect(team('星幽优衣>OOOOO')).toEqual([idOf('優衣（星素）')])
    expect(pending('佩可莉姆>OOOOO')[0].candidates).toContain(PECO)
  })
})

describe('convertNames', () => {
  const convert = createNameConverter(
    UNITS,
    createAliases(UNITS, {
      names: { 凱留: ['黑貓', '黑'], 伊緒: ['老師'], 璃乃: ['妹妹'], 茜里: ['妹妹'], 貪吃佩可: ['peko'] },
      versions: { 夏日: ['泳'] },
    }).all,
  )

  it('writes the full name for a specific version and only the name for a bare one', () => {
    const text = '1:10 泳黑 → XOOOO\n0:50 黑貓+凱留（夏日）>OOXOO'
    expect(convert(text, 'cn')).toEqual({ text: '1:10 凯露（夏日） → XOOOO\n0:50 凯露+凯露（夏日）>OOXOO', count: 3 })
    expect(convert(text, 'jp').text).toBe('1:10 キャル（サマー） → XOOOO\n0:50 キャル+キャル（サマー）>OOXOO')
  })

  it('converts from any language, keeping what follows the name', () => {
    expect(convert('0:30 キャル（サマー）ub 佩可莉姆>OOOOO', 'tw').text).toBe('0:30 凱留（夏日）ub 貪吃佩可>OOOOO')
    // 半形片假名：正規化後長度不同，也要換對範圍
    expect(convert('0:58 ﾍﾟｺﾘｰﾇ>OOXOO', 'tw').text).toBe('0:58 貪吃佩可>OOXOO')
  })

  it('leaves ordinary words, nicknames of several characters, Latin nicknames and sound guesses alone', () => {
    const text = 'CR:15/15/0/15/3 老師的軸 boss auto\n0:45 妹妹>OOXOO peko\n0:20 純粹 其他 開場\n0:10 伊利亞'
    expect(convert(text, 'tw')).toEqual({ text, count: 0 })
  })

  it('counts nothing when the names are already official', () => {
    expect(convert('0:10 凱留（夏日）>OOOOO', 'tw')).toEqual({ text: '0:10 凱留（夏日）>OOOOO', count: 0 })
  })

  it('uses the real data through convertNames', () => {
    expect(convertNames('0:10 泳黑>OOOOO', 'jp').text).toBe('0:10 キャル（サマー）>OOOOO')
    expect(convertNames('', 'jp')).toEqual({ text: '', count: 0 })
  })

  it('reads JP short names seen in real timelines', () => {
    const tw = (name: string) => convertNames(`0:10 ${name}>OOOOO`, 'tw').text.slice(5, -6)
    expect(tw('ルイズ')).toBe('露易絲瑪莉')
    // 「クレ」加上原本的「水」前綴
    expect(tw('水クレ')).toBe('克蕾琪塔（夏日）')
    expect(tw('ニャル')).toBe('凱留（新年）')
  })

  it('reads short names users reported', () => {
    const tw = (name: string) => convertNames(`0:10 ${name}>OOOOO`, 'tw').text.slice(5, -6)
    expect(tw('泳班')).toBe('班比（夏日）')
    expect(tw('伊邪')).toBe('薇歐莉特（黃泉鯨命）')
    expect(tw('阿晶')).toBe('拉比林斯達（始源）')
  })
})

describe('choiceName', () => {
  it('shows the name in the chosen language, or the written one for different characters', () => {
    const [kyaru] = pending('凱留>OOOOO')
    expect(choiceName(kyaru, 'jp')).toBe('キャル')
    expect(choiceName(kyaru, 'cn')).toBe('凯露')
    expect(choiceName({ name: '妹妹', candidates: [idOf('璃乃'), idOf('茜里')] }, 'jp')).toBe('妹妹')
  })
})

describe('unitAliases.json', () => {
  it('only names existing characters and versions (catches typos)', () => {
    const names = new Set(UNITS.flatMap((u) => [u.tw, u.jp]).filter((n): n is string => !!n).flatMap((n) => [n, baseOf(n)]))
    // 版本用台服版本名，台服還沒有的版本用日文版本名
    const versions = new Set(UNITS.flatMap((u) => [u.tw, u.jp].map((n) => (n ? versionOf(n) : undefined))))
    expect(Object.keys(aliasesFile.names).filter((n) => !names.has(n))).toEqual([])
    expect(Object.keys(aliasesFile.versions).filter((v) => !versions.has(v))).toEqual([])
  })
})

describe('simplified and variant characters', () => {
  it('match the traditional names exactly, without a sound guess', () => {
    expect(detectTeam('薇欧莉特>OOOOO')).toMatchObject({ pending: [{ name: '薇歐莉特' }], guesses: [] })
    expect(detectTeam('可可萝>OOOOO')).toMatchObject({ pending: [{ name: '可可蘿' }], guesses: [] })
  })

  it('work in the unit search too', () => {
    expect(searchUnits('可可萝').map((u) => u.tw)).toContain('可可蘿')
  })

  it('include Japanese shinjitai', () => {
    // 覇 → 霸、黒 → 黑、歩 → 步
    expect(normalize('覇瞳天星')).toBe(normalize('霸瞳天星'))
    expect(detectTeam('覇瞳皇帝>OOOOO').team).toEqual([{ id: idOf('霸瞳皇帝') }])
    expect(detectTeam('黒>OOOOO\n真歩>OOOOO')).toMatchObject({ guesses: [] })
    expect(detectTeam('真歩（夏日）>OOOOO').team).toEqual([{ id: MAHO_SUMMER }])
  })
})

describe('choices', () => {
  it('lists every bare name with several versions, including ones already picked by element', () => {
    // 厄莉絲依屬性選成夏日（風），但移除後要能重選版本
    const result = detectTeam('厄莉絲\n真步（探險家）')
    expect(result.team.map((m) => m.id)).toContain(ERIS_SUMMER)
    expect(result.choices).toEqual([{ name: '厄莉絲', candidates: [ERIS, ERIS_SUMMER] }])
  })
})

describe('unknown names', () => {
  const sample = `TP 9.0+

戰鬥開始Auto off（oooox）
　 115 真雪 → oxxox（沙貓、真雪 off）
★ 109 跳秒時Auto on
　     菫（Auto）→ ooooo
　 100 沙貓 → ooxxo
★ 016 沙貓（斷1技）
　 002 泳菜 → ooooo

#註1：016沙貓越快越好`

  it('takes the name at the start of each timeline line', () => {
    expect(lineHeads(sample)).toEqual(['真雪', '跳秒時', '菫', '沙貓', '泳菜'])
  })

  it('reports only the names that match no character', () => {
    const detect = createDetector(UNITS, () => [])
    const unknown = detect('1:10 沙貓 → ooooo\n1:00 凱留 → oxooo').unknown
    expect(unknown).toEqual(['沙貓'])
  })
})

describe('unknown names with letters', () => {
  const sample = `戰鬥開始Auto on（oxoox）
122 伊利亞 → oxoxx（伊利亞 off）
042 Boss → oxooo（霸黑 on，α花 off），Auto on
018 菫 → Auto on
017 α花（Auto）→ ooooo（伊利亞、α花 on）
012 伊利亞 → oooxo（伊利亞 off），Auto off`

  it('keeps names that start with a letter and skips words with no kanji or kana', () => {
    expect(lineHeads(sample)).toEqual(['伊利亞', '菫', 'α花'])
  })

  it('reports α花 when nothing matches it', () => {
    // 不帶暱稱：α花 後來加進暱稱了，這裡只測字母開頭的名字也會回報（菫也是暱稱，所以一起被列出來）
    const detect = createDetector(UNITS, () => [])
    expect(detect(sample).unknown).toContain('α花')
  })
})
