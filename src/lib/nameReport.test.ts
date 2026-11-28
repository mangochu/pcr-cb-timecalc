import { beforeEach, describe, expect, it, vi } from 'vitest'
import { buildReport, sendReport } from './nameReport'
import type { DetectedTeam } from './detectTeam'

const HIYORI = 100101
const YUI = 100201
const REI = 100301

const detected = (over: Partial<DetectedTeam>): DetectedTeam => ({
  team: [],
  pending: [],
  guesses: [],
  choices: [],
  unknown: [],
  ...over,
})

describe('buildReport', () => {
  it('pairs unknown names with the characters picked by hand', () => {
    const d = detected({ team: [{ id: YUI }], unknown: ['沙貓'] })
    expect(buildReport(d, [{ id: YUI }, { id: HIYORI }])).toEqual({ names: ['沙貓'], units: [HIYORI] })
  })

  it('skips characters that answer a version choice', () => {
    const d = detected({ choices: [{ name: '日和', candidates: [HIYORI] }], unknown: ['沙貓'] })
    expect(buildReport(d, [{ id: HIYORI }, { id: REI }])).toEqual({ names: ['沙貓'], units: [REI] })
  })

  it('has nothing to report when every name was recognized or nothing was picked by hand', () => {
    expect(buildReport(detected({ team: [{ id: YUI }] }), [{ id: YUI }, { id: HIYORI }])).toBeNull()
    expect(buildReport(detected({ team: [{ id: YUI }], unknown: ['沙貓'] }), [{ id: YUI }])).toBeNull()
  })
})

describe('sendReport', () => {
  beforeEach(() => {
    const store = new Map<string, string>()
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
    })
  })

  it('sends the same report only once', () => {
    const fetch = vi.fn(() => Promise.resolve(new Response()))
    vi.stubGlobal('fetch', fetch)
    const report = { names: ['沙貓'], units: [HIYORI] }
    sendReport(report, 'https://example.test')
    sendReport(report, 'https://example.test')
    expect(fetch).toHaveBeenCalledTimes(1)
    expect(fetch.mock.calls[0]).toMatchObject(['https://example.test/report', { method: 'POST' }])
    vi.unstubAllGlobals()
  })

  it('does nothing without a URL', () => {
    const fetch = vi.fn()
    vi.stubGlobal('fetch', fetch)
    sendReport({ names: ['沙貓'], units: [HIYORI] }, '')
    expect(fetch).not.toHaveBeenCalled()
    vi.unstubAllGlobals()
  })
})
