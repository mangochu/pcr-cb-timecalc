// 收集「沒認出的角色名」回報（前端見 src/lib/nameReport.ts），存進 D1。
// 只收：對不到的名字（短短的漢字、假名）＋手動選的角色 ID，格式不對就丟掉。

interface D1Statement {
  bind(...values: unknown[]): D1Statement
  first<T>(): Promise<T | null>
  run(): Promise<unknown>
}
interface Env {
  DB: { prepare(sql: string): D1Statement }
  ALLOWED_ORIGINS: string
}

/** 同一個人一天最多幾筆，超過的直接丟掉 */
const DAILY_LIMIT = 30
// 名字：文字（可以有「α花」這種字母）、分隔符號，至少一個漢字或假名
const NAME = /^[\p{L}ー‧・＝=＆&]{1,12}$/u
const HAS_CJK = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u
const MIN_UNIT_ID = 100000
const MAX_UNIT_ID = 189999

interface Report {
  names: string[]
  units: number[]
  v?: string
}

function parse(body: unknown): Report | null {
  if (typeof body !== 'object' || body === null) return null
  const { names, units, v } = body as Record<string, unknown>
  if (!Array.isArray(names) || names.length < 1 || names.length > 10) return null
  if (!names.every((n) => typeof n === 'string' && NAME.test(n) && HAS_CJK.test(n))) return null
  if (!Array.isArray(units) || units.length < 1 || units.length > 5) return null
  if (!units.every((u) => Number.isInteger(u) && u >= MIN_UNIT_ID && u <= MAX_UNIT_ID)) return null
  return { names, units, v: typeof v === 'string' ? v.slice(0, 32) : undefined }
}

async function clientId(request: Request): Promise<string> {
  const ip = request.headers.get('cf-connecting-ip') ?? ''
  const day = new Date().toISOString().slice(0, 10)
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${ip}|${day}`))
  return [...new Uint8Array(hash).slice(0, 12)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const origin = request.headers.get('origin') ?? ''
    const allowed = env.ALLOWED_ORIGINS.split(',').includes(origin)
    const cors: Record<string, string> = allowed
      ? { 'access-control-allow-origin': origin, 'access-control-allow-methods': 'POST', vary: 'origin' }
      : {}

    const url = new URL(request.url)
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors })
    if (url.pathname !== '/report' || request.method !== 'POST') return new Response('Not found', { status: 404 })
    if (!allowed) return new Response('Forbidden', { status: 403 })

    let report: Report | null = null
    try {
      report = parse(JSON.parse(await request.text()))
    } catch {
      // 格式不對
    }
    if (!report) return new Response('Bad request', { status: 400, headers: cors })

    const client = await clientId(request)
    const today = await env.DB.prepare(
      "SELECT COUNT(*) AS n FROM reports WHERE client = ? AND created_at > datetime('now', '-1 day')",
    )
      .bind(client)
      .first<{ n: number }>()
    if ((today?.n ?? 0) >= DAILY_LIMIT) return new Response(null, { status: 204, headers: cors })

    await env.DB.prepare('INSERT INTO reports (names, units, version, client) VALUES (?, ?, ?, ?)')
      .bind(JSON.stringify(report.names), JSON.stringify(report.units), report.v ?? null, client)
      .run()
    return new Response(null, { status: 204, headers: cors })
  },
}
