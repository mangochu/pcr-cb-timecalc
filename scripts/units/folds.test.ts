import { describe, expect, it } from 'vitest'
import { buildFolds } from './folds.ts'

describe('buildFolds', () => {
  it('maps traditional and variant characters to the simplified form used in the names', () => {
    // 名字用「嚕」「里」：嚕 → 噜；「裡」的簡體也是「里」，一起統一
    expect(buildFolds(['切嚕', '茜里'], new Set(['裡', '貓']))).toEqual({ 嚕: '噜', 裡: '里' })
  })

  it('maps Japanese shinjitai to the same simplified form', () => {
    expect(buildFolds(['劍聖', '黑貓'], new Set(['剣', '黒']))).toMatchObject({ 劍: '剑', 剣: '剑', 黒: '黑' })
  })
})
