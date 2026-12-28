import { describe, expect, it } from 'vitest'
import { CHANGELOG, changelogFor } from './changelog'

describe('changelogFor', () => {
  const log = [
    { date: '2026-01-03', names: ['泳班'] },
    { date: '2026-01-02', items: ['新功能'], names: ['ルイズ'] },
    { date: '2026-01-01', items: ['第一版'] },
  ]

  it('shows features first, then names, on the all tab', () => {
    expect(changelogFor('all', log)).toEqual([
      { date: '2026-01-03', items: ['泳班'] },
      { date: '2026-01-02', items: ['新功能', 'ルイズ'] },
      { date: '2026-01-01', items: ['第一版'] },
    ])
  })

  it('drops dates with nothing in that tab', () => {
    expect(changelogFor('items', log).map((e) => e.date)).toEqual(['2026-01-02', '2026-01-01'])
    expect(changelogFor('names', log).map((e) => e.date)).toEqual(['2026-01-03', '2026-01-02'])
  })

  it('has no empty entries in the real log', () => {
    expect(CHANGELOG.every((e) => (e.items?.length ?? 0) + (e.names?.length ?? 0) > 0)).toBe(true)
  })
})
