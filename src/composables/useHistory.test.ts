import { describe, expect, it } from 'vitest'
import { defaultTitle, useHistory } from './useHistory'

const entry = (remaining: number) => ({ remaining, input: 'CR:15/15/0/15/3\n1:30 OOXOO', output: '' })

describe('useHistory', () => {
  it('uses the first line as the default title', () => {
    expect(defaultTitle('\n  CR:15/15/0/15/3  \n1:30 OOXOO')).toBe('CR:15/15/0/15/3')
  })

  it('keeps a custom title when saving again without one (e.g. on copy)', () => {
    const history = useHistory()
    history.clear()
    history.save({ ...entry(59), title: '五王 狂暴' })
    history.save(entry(59))
    expect(history.entries.value).toHaveLength(1)
    expect(history.entries.value[0].title).toBe('五王 狂暴')

    // 同一份軸換了秒數也沿用標題
    history.save(entry(45))
    expect(history.entries.value.map((e) => e.title)).toEqual(['五王 狂暴', '五王 狂暴'])
    expect(history.findTitle(entry(0).input)).toBe('五王 狂暴')
  })

  it('overwrites the loaded entry in place even after the timeline changed', () => {
    const history = useHistory()
    history.clear()
    const a = history.save({ remaining: 59, input: 'A', output: '', title: '五王' })
    history.save({ remaining: 59, input: 'B', output: '' })
    // 載入 A、改了時間軸（變成 A2）再覆蓋：還是同一筆、位置不變
    const id = history.save({ remaining: 50, input: 'A2', output: 'new', title: '五王 改' }, { replaceId: a })
    expect(id).toBe(a)
    expect(history.entries.value.map((e) => [e.input, e.title])).toEqual([['B', 'B'], ['A2', '五王 改']])
  })

  it('saves a copy as a new entry even when nothing changed', () => {
    const history = useHistory()
    history.clear()
    const a = history.save({ remaining: 59, input: 'A', output: '', title: '五王' })
    const b = history.save({ remaining: 59, input: 'A', output: '', title: '五王 備份' }, { asNew: true })
    expect(b).not.toBe(a)
    expect(history.entries.value.map((e) => e.title)).toEqual(['五王 備份', '五王'])
  })

  it('saves as a new entry without an id to overwrite', () => {
    const history = useHistory()
    history.clear()
    const a = history.save({ remaining: 59, input: 'A', output: '' })
    const b = history.save({ remaining: 59, input: 'A2', output: '' })
    expect(b).not.toBe(a)
    expect(history.entries.value).toHaveLength(2)
  })

  it('updates an existing entry in place to keep the manual order', () => {
    const history = useHistory()
    history.clear()
    history.save({ remaining: 59, input: 'A', output: '' })
    history.save({ remaining: 59, input: 'B', output: '' })
    history.save({ remaining: 59, input: 'C', output: '' })
    // 手動排成 A, C, B
    const [c, b, a] = history.entries.value
    history.entries.value = [a, c, b]

    history.save({ remaining: 59, input: 'C', output: 'new' })
    expect(history.entries.value.map((e) => e.input)).toEqual(['A', 'C', 'B'])
    expect(history.entries.value[1]).toMatchObject({ id: c.id, output: 'new' })

    // 新的放最上面
    history.save({ remaining: 59, input: 'D', output: '' })
    expect(history.entries.value.map((e) => e.input)).toEqual(['D', 'A', 'C', 'B'])
  })

  it('imports shared entries on top, skipping exact duplicates', () => {
    const history = useHistory()
    history.clear()
    history.save({ remaining: 59, input: 'A', output: '' })
    const result = history.importEntries([
      { title: '新的', remaining: 59, input: '1:30 OOXOO\n0:10 碧>OOOOO' },
      { title: '', remaining: 59, input: 'A' }, // 跟已經有的一模一樣（沒標題就是第一行）
      { title: '', remaining: 45, input: 'A' },
      { title: '', remaining: 45, input: 'A' }, // 同一包裡重複
    ])
    expect(result).toEqual({ added: 2, skipped: 2 })
    expect(history.entries.value.map((e) => [e.title, e.remaining, e.input])).toEqual([
      ['新的', 59, '1:30 OOXOO\n0:10 碧>OOOOO'],
      ['A', 45, 'A'],
      ['A', 59, 'A'],
    ])
    // 換算結果在匯入時重新計算
    expect(history.entries.value[0].output).toBe('0:59 OOXOO')
  })

  it('keeps copies that differ only in team or title (save as new, export, import)', () => {
    const history = useHistory()
    history.clear()
    const base = { remaining: 59, input: 'A', output: '' }
    history.save({ ...base, title: '五王', team: [{ id: 100101 }] })
    history.save({ ...base, title: '五王', team: [{ id: 100201 }] }, { asNew: true })
    history.save({ ...base, title: '五王 備份', team: [{ id: 100101 }] }, { asNew: true })
    const exported = history.entries.value.map(({ title, remaining, input, team }) => ({ title, remaining, input, team }))

    history.clear()
    expect(history.importEntries(exported)).toEqual({ added: 3, skipped: 0 })
    // 再匯入一次，全部一模一樣就都略過
    expect(history.importEntries(exported)).toEqual({ added: 0, skipped: 3 })
  })

  it('keeps the team when saving and importing', () => {
    const history = useHistory()
    history.clear()
    const team = [{ id: 100101 }, { id: 105801, star6: true }]
    history.save({ ...entry(59), team })
    expect(history.entries.value[0].team).toEqual(team)
    history.importEntries([{ title: 'b', remaining: 30, input: 'B', team }])
    expect(history.entries.value[0].team).toEqual(team)
  })

  it('falls back to the first line for a new timeline', () => {
    const history = useHistory()
    history.clear()
    history.save(entry(59))
    expect(history.entries.value[0].title).toBe('CR:15/15/0/15/3')
  })
})
