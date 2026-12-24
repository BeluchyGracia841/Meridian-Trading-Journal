import { afterEach, describe, expect, it, vi } from 'vitest'
import { checkReport, GET, POST } from '../api/coach'
import { cleanEvents } from '../api/calendar'
import { coachInput, localReport, periodOf, shift, slices, type CoachSource } from '../src/lib/coach'
import { defaultSettings } from '../src/lib/db'
import { currenciesOf, relevant, type NewsEvent } from '../src/lib/news'
import { dueAlerts, toICS } from '../src/lib/reminders'
import { SCENES } from '../src/ui/scenes'
import type { Trade } from '../src/lib/types'
import { readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'

let n = 0
const tr = (pnl: number, day: string, p: Partial<Trade> = {}): Trade => ({ id: String(n++), updatedAt: 0, dirty: 0, accountId: 'secret-account', pair: 'EURUSD', direction: 'long', openedAt: `${day}T10:00`, closedAt: `${day}T11:00`, session: 'London', risk: 100, pnl, mistakes: [], ...p })
const src = (trades: Trade[]): CoachSource => ({ trades, accounts: [], routines: [], checkins: [], mistakes: [], reviews: [], settings: defaultSettings('en') })
const money = (x: number) => `$${x}`

describe('coach periods', () => {
  it('finds the bounds, leap year and year change included', () => {
    expect(periodOf('week', '2026-01-01')).toMatchObject({ from: '2025-12-29', to: '2026-01-04' })
    expect(periodOf('month', '2028-02-10').to).toBe('2028-02-29')
    expect(shift(periodOf('month', '2026-01-15'), -1).key).toBe('2025-12'); expect(shift(periodOf('year', '2026-05-01'), 1).key).toBe('2027')
  })
  it('splits every period without gap or overlap', () => {
    expect(slices(periodOf('week', '2026-03-04'))).toHaveLength(7); expect(slices(periodOf('year', '2026-03-04'))).toHaveLength(12)
    const m = slices(periodOf('month', '2026-03-04')); expect(m[0].from).toBe('2026-03-01'); expect(m.at(-1)!.to).toBe('2026-03-31')
    for (let i = 1; i < m.length; i++) expect(Date.parse(m[i].from) - Date.parse(m[i - 1].to)).toBe(86400000)
  })
})
describe('coach figures', () => {
  const ts = [tr(200, '2026-03-02', { followedPlan: true, notes: 'private words' }), tr(-100, '2026-03-03', { followedPlan: false, mistakes: ['FOMO'] }), tr(-100, '2026-03-03', { followedPlan: false, mistakes: ['FOMO'], openedAt: '2026-03-03T11:10', closedAt: '2026-03-03T12:00' }), tr(500, '2026-02-25')]
  const p = periodOf('week', '2026-03-04'), i = coachInput(src(ts), p, false, '2026-03-04')
  it('counts only the period and compares with the one before', () => { expect(i.stats).toMatchObject({ trades: 3, net: 0 }); expect(i.previous).toMatchObject({ trades: 1, net: 500 }); expect(i.period.finished).toBe(false); expect(i.discipline).toMatchObject({ tradesOffPlan: 2, newTradeSoonAfterLoss: 1 }) })
  it('sends the trader’s words only on request, and never the account', () => { expect(JSON.stringify(i)).not.toMatch(/private words|secret-account/); const w = JSON.stringify(coachInput(src(ts), p, true)); expect(w).toContain('private words'); expect(w).not.toContain('secret-account') })
  it('names the costly mistake and gives an action', () => { const r = localReport(i, money); expect(r.weaknesses.join()).toContain('FOMO'); expect(r.actions.length).toBeGreaterThan(0); expect(r.summary).toContain('small') })
  it('handles an empty period', () => { expect(localReport(coachInput(src([]), p, false), money)).toMatchObject({ strengths: [], weaknesses: [], actions: [] }) })
})
describe('coach server', () => {
  afterEach(() => vi.unstubAllEnvs())
  const ask = (code: string, body = '{"stats":{}}') => POST(new Request('http://x/api/coach', { method: 'POST', headers: { 'x-coach-code': code }, body }))
  it('stays closed without a key, a code, or a long enough code', async () => {
    vi.stubEnv('ANTHROPIC_API_KEY', ''); vi.stubEnv('COACH_ACCESS_CODE', ''); expect((await ask('')).status).toBe(503)
    vi.stubEnv('ANTHROPIC_API_KEY', 'k'); expect((await ask('')).status).toBe(503); vi.stubEnv('COACH_ACCESS_CODE', 'short'); expect((await ask('short')).status).toBe(503)
    expect(await GET().json()).toEqual({ ready: false })
  })
  it('refuses a wrong code and bad bodies before calling the AI', async () => {
    vi.stubEnv('ANTHROPIC_API_KEY', 'k'); vi.stubEnv('COACH_ACCESS_CODE', 'a long é code'); const ok = encodeURIComponent('a long é code')
    expect((await ask('wrong')).status).toBe(401); expect((await ask(ok, 'nope')).status).toBe(400); expect((await ask(ok, 'null')).status).toBe(400); expect((await ask(ok, 'x'.repeat(50000))).status).toBe(413)
  })
  it('sends a valid request through the real SDK and reads the answer', async () => {
    const report = { headline: 'h', summary: 's', strengths: ['a'], weaknesses: [], actions: ['b'], question: 'q' }
    let sent: any, headers: any, stop = 'end_turn', text = JSON.stringify(report), status = 200
    const srv = createServer((q, r) => { let b = ''; q.on('data', d => b += d).on('end', () => { sent = JSON.parse(b); headers = q.headers; r.writeHead(status, { 'content-type': 'application/json' }); r.end(JSON.stringify(status === 200 ? { id: 'm', type: 'message', role: 'assistant', model: 'claude-opus-5-6', stop_reason: stop, stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 }, content: [{ type: 'thinking', thinking: '', signature: '' }, { type: 'text', text }] } : { type: 'error', error: { type: 'x', message: 'x' } })) }) })
    await new Promise<void>(r => srv.listen(0, '127.0.0.1', r))
    vi.stubEnv('ANTHROPIC_API_KEY', 'test-key'); vi.stubEnv('COACH_ACCESS_CODE', 'twelve-chars-ok'); vi.stubEnv('ANTHROPIC_BASE_URL', `http://127.0.0.1:${(srv.address() as AddressInfo).port}`); vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      const r = await ask('twelve-chars-ok'); expect(r.status).toBe(200); expect(await r.json()).toEqual({ report })
      expect(headers.authorization).toBe('Bearer test-key'); expect(headers['anthropic-beta']).toContain('server-side-fallback'); expect(sent).toMatchObject({ model: 'claude-opus-5-6', output_config: { effort: 'medium', format: { type: 'json_schema' } } }); expect(sent).not.toHaveProperty('temperature')
      stop = 'refusal'; expect((await ask('twelve-chars-ok')).status).toBe(422); stop = 'schema_enforcement_failed'; expect((await ask('twelve-chars-ok')).status).toBe(502)
      stop = 'end_turn'; text = '{"headline":'; expect((await ask('twelve-chars-ok')).status).toBe(502)
      status = 401; const bad = await ask('twelve-chars-ok'); expect(bad.status).toBe(503); expect(JSON.stringify(await bad.json())).not.toContain('test-key'); status = 429; expect((await ask('twelve-chars-ok')).status).toBe(429)
    } finally { srv.close(); vi.restoreAllMocks() }
  })
  it('rejects a malformed report', () => { expect(() => checkReport({ headline: 'x' })).toThrow(); expect(checkReport({ headline: 'a', summary: 'b', question: 'c', strengths: [], weaknesses: ['d'], actions: [], extra: 1 })).not.toHaveProperty('extra') })
})
describe('news and reminders', () => {
  const now = new Date(2026, 2, 4, 9, 0), ev = (min: number, p: Partial<NewsEvent> = {}): NewsEvent => ({ title: 'CPI', currency: 'USD', at: now.getTime() + min * 60000, impact: 'High', forecast: '1%', previous: '', ...p }), s = defaultSettings('en'), none = { events: [], routineDone: 1, reviewSaved: true }
  it('links markets to currencies', () => { expect(currenciesOf('EUR/USD')).toEqual(['USD', 'EUR']); expect(currenciesOf('XAUUSD')).toEqual(['USD']); expect(currenciesOf('GER40')).toEqual(['EUR']); expect(currenciesOf('')).toEqual([]) })
  it('keeps the events that matter', () => { expect(relevant(ev(5), s)).toBe(true); expect(relevant(ev(5, { currency: 'NZD' }), s)).toBe(false); expect(relevant(ev(5, { impact: 'Medium' }), s)).toBe(false) })
  it('groups same-time news, once, and only inside the window', () => {
    const x = { ...none, events: [ev(10), ev(10, { title: 'Core CPI' }), ev(40), ev(-1)] }, a = dueAlerts(now, s, x, new Set())
    expect(a).toHaveLength(1); expect(a[0].body).toContain('Core CPI'); expect(dueAlerts(now, s, x, new Set([a[0].id]))).toEqual([])
  })
  it('reminds of the routine at its time, not once done, not on days off', () => {
    const x = { ...none, routineDone: .5 }, k = (d: Date, y = x) => dueAlerts(d, s, y, new Set()).filter(a => a.kind === 'routine').length
    expect(k(now)).toBe(1); expect(k(new Date(2026, 2, 4, 7, 59))).toBe(0); expect(k(new Date(2026, 2, 4, 12, 1))).toBe(0); expect(k(now, none)).toBe(0); expect(k(new Date(2026, 2, 7, 9, 0))).toBe(0)
  })
  it('reminds of the review on its day until saved', () => { const f = new Date(2026, 2, 6, 19, 0); expect(dueAlerts(f, s, { ...none, reviewSaved: false }, new Set())[0].kind).toBe('review'); expect(dueAlerts(f, s, none, new Set())).toEqual([]) })
  it('writes a valid calendar file', () => {
    const f = toICS(defaultSettings('fr'), [ev(60, { title: 'Très long, titre; é'.repeat(6) }), ev(-60)], now), lines = f.split('\r\n')
    expect(f.match(/BEGIN:VEVENT/g)).toHaveLength(3); expect(f).toContain('DTSTART:20260305T080000'.replace('0305', '0304')); expect(f).toContain('BYDAY=MO,TU,WE,TH,FR'); expect(f).toContain('TRIGGER:-PT15M'); expect(lines.every(l => new TextEncoder().encode(l).length <= 75)).toBe(true)
  })
  it('cleans the feed', () => { expect(cleanEvents([{ title: 'A', country: 'USD', date: '2026-12-21T06:00:00-05:00', impact: 'High', forecast: '', previous: '' }, { title: 'B', date: 'bad', impact: 'High' }])).toEqual([{ title: 'A', currency: 'USD', at: Date.parse('2026-12-21T11:00Z'), impact: 'High', forecast: '', previous: '' }]); expect(() => cleanEvents({})).toThrow() })
})
it('gives every page its own 3D scene', () => {
  const routes = [...readFileSync('src/main.tsx', 'utf8').matchAll(/'(\/[a-z]*)': /g)].map(m => m[1]); expect(routes.length).toBe(27)
  const c = { accent: '#E2A63B', gain: '#29A97E', loss: '#E5604D', ink: '#9AABAC', panel: '#3A4D54' }
  expect(new Set(routes.map(r => SCENES[r])).size).toBe(27)
  for (const [k, b] of Object.entries(SCENES)) { const s = b(c); for (const t of [0, .5, 6, 100]) s.tick(t); s.g.updateMatrixWorld(true); s.g.traverse(o => expect(o.matrixWorld.elements.every(Number.isFinite), k).toBe(true)) }
})
