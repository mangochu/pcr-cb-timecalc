import { describe, expect, it } from 'vitest'
import { buildReadings } from './readings.ts'

describe('buildReadings', () => {
  it('keeps only characters that sound like a character in the names', () => {
    const table = buildReadings(['伊莉亞'], new Set(['利', '雅', '貓']))
    expect(table.li).toContain('利')
    expect(table.li).toContain('莉')
    expect(table.ya).toContain('雅')
    expect(Object.values(table).join('')).not.toContain('貓')
  })

  it('writes ü as v', () => {
    expect(buildReadings(['旅'], new Set()).lv).toBe('旅')
  })
})
