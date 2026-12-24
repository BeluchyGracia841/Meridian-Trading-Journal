import { describe, expect, it } from 'vitest'
import type { Ctx } from '../src/lib/advisor'
import { answer, questions } from '../src/lib/ask'
import { defaultSettings } from '../src/lib/db'
import { closestLimit, myDay } from '../src/lib/home'
import { cleanRate, leaks, progress } from '../src/lib/leaks'
import { planCheck, planLines, planSize, planStats, ratioOf, rulesOf, tradeOf } from '../src/lib/planner'
import type { Plan, Trade } from '../src/lib/types'

let n = 0
const day = (i: number) => new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10), t = (e: string) => e, money = (x: number) => `$${x}`
const T = (i: number, pnl: number, o: Partial<Trade> = {}): Trade => ({ id: `t${String(n++).padStart(4, '0')}`, updatedAt: 0, dirty: 0, accountId: 'a', pair: 'EURUSD', direction: 'long', openedAt: `${day(i)}T09:00`, closedAt: `${day(i)}T10:00`, session: 'London', risk: 100, pnl, mistakes: [], ...o } as Trade)
const C = (trades: Trade[] = [], o: Partial<Ctx> = {}): Ctx => ({ settings: defaultSettings('en'), accounts: [], trades, events: [], t, ...o })
const P = (o: Partial<Plan> = {}): Plan => ({ id: `p${n++}`, updatedAt: 0, date: '2026-03-04', pair: 'EURUSD', bias: 'neutral', direction: 'long', thesis: 'x', checks: [], status: 'planned', entry: 1.08, stop: 1.077, target: 1.086, ...o } as Plan)
const mix = [...Array.from({ length: 10 }, (_, i) => T(i, 100)), ...Array.from({ length: 5 }, (_, i) => T(10 + i, -100, { mistakes: ['FOMO'], followedPlan: false }))]

describe('habits', () => {
  it('prices a habit and leaves out what is too rare or does well', () => {
    const l = leaks(mix, C(mix)); expect(l.map(x => x.id).sort()).toEqual(['m:FOMO', 'off']); expect(l[0]).toMatchObject({ n: 5, avgR: -1, restR: 1, lostR: 5, money: -500, total: 500 })
    expect(leaks(mix.slice(0, 13), C(mix))).toEqual([])
  })
  it('counts a copy once in trades and in full in money', () => {
    const l = mix.map((x, i) => i < 10 ? x : { ...x, copyGroup: `g${i}`, copyMaster: true }), all = [...l, ...l.slice(10).map(x => ({ ...x, id: `${x.id}c`, copyMaster: undefined, pnl: -200, risk: 200 }))]
    expect(leaks(all, C(all)).find(x => x.id === 'off')).toMatchObject({ n: 5, money: -1500, total: -500 })
  })
  it('follows the habit chosen from its start', () => {
    const later = [...mix, ...Array.from({ length: 20 }, (_, i) => T(20 + i, 50, i ? {} : { mistakes: ['FOMO'] }))], p = progress('m:FOMO', `${day(16)}T00:00`, later, C(later))
    expect(p).toMatchObject({ n: 20, hits: 1, clean: 19, done: false }); expect(p.before).toBeCloseTo(1 / 3); expect(p.last[0]).toBe(true)
    const more = [...later, T(45, 10)]; expect(progress('m:FOMO', `${day(16)}T00:00`, more, C(more)).done).toBe(true)
    expect(progress('m:FOMO', `${day(300)}T00:00`, mix, C(mix))).toMatchObject({ n: 0, clean: 0, done: false })
  })
  it('groups clean trades by ten, latest last', () => expect(cleanRate([...mix, ...Array.from({ length: 5 }, (_, i) => T(20 + i, 10))]).map(x => x.clean)).toEqual([1, .5]))
})
describe('questions', () => {
  const ask = (l: Trade[], o = {}) => (q: Parameters<typeof answer>[0]) => answer(q, { trades: l, strategies: [], ctx: C(l), money, start: 10000, riskPct: 1, hasOne: true, ...o })
  it('always answers, with no broken figure', () => { for (const l of [[], mix.slice(0, 1), mix, [...mix, ...mix.map(x => ({ ...x, id: `${x.id}b` }))]]) for (const [q] of questions(t)) { const a = ask(l)(q); expect(a.short).toBeTruthy(); expect(JSON.stringify(a)).not.toMatch(/NaN|undefined|Infinity/) } })
  it('explains a bad run', () => { const l = [...Array.from({ length: 20 }, (_, i) => T(i, i % 2 ? 150 : -100)), ...Array.from({ length: 10 }, (_, i) => T(30 + i, -100, { followedPlan: false }))], a = ask(l)('why'); expect(a.short).toContain('-1.00R'); expect(a.lines.filter(x => x.tone === 'bad').length).toBeGreaterThanOrEqual(2) })
  it('finds the trade of the day that starts losing', () => { const l = Array.from({ length: 8 }, (_, i) => [T(i, 100), T(i, -100, { openedAt: `${day(i)}T14:00` })]).flat(); expect(ask(l)('stop').short).toContain('1 per day') })
  it('sees winners cut early', () => { const l = Array.from({ length: 10 }, (_, i) => T(i, 100, { entry: 1, stop: .9, target: 1.3 })); expect(ask(l)('exit').short).toContain('33%') })
  it('says how far a bigger size is', () => { expect(ask(mix)('size').short).toMatch(/^Not yet/); const g = Array.from({ length: 40 }, (_, i) => T(i, i % 3 ? 100 : -100, { followedPlan: true })); expect(ask(g)('size').short).toContain('every condition') })
})
describe('plans', () => {
  it('sizes without going over the risk', () => { expect(planSize(P(), 100, 'USD')).toMatchObject({ size: .33, unit: 'lots' }); expect(planSize(P(), 100, 'USD')!.loss).toBeLessThanOrEqual(100); expect(planSize(P(), 100, 'EUR')).toBeUndefined(); expect(planSize(P({ pair: 'USDJPY' }), 100, 'USD')).toBeUndefined(); expect(ratioOf(P())).toBeCloseTo(2) })
  it('spots a wrong level, an off-plan market and the news of that day', () => {
    const say = (p: Plan, o = {}) => planCheck(p, C([], o)).map(x => x.text).join(' '), plan = { id: 'main', text: '', updatedAt: 0, rules: { pairs: ['XAUUSD'], sessions: [], minRR: 3 } } as unknown as Ctx['plan'], events = [{ title: 'CPI', currency: 'USD', at: Date.parse('2026-03-04T14:30'), impact: 'High' as const, forecast: '', previous: '' }]
    expect(say(P())).toBe(''); expect(say(P({ stop: 1.09 }))).toContain('below the entry'); expect(say(P({ direction: 'short' }))).toContain('above the entry'); expect(say(P(), { plan })).toMatch(/not in your plan.*Ratio of 1:2/); expect(say(P(), { events })).toContain('14:30 USD CPI'); expect(say(P({ date: '2026-03-05' }), { events })).toBe(''); expect(say(P({ stop: undefined }))).toContain('No stop')
  })
  it('compares planned trades with the others and prices the missed ones', () => {
    const a = P({ status: 'taken' }), l = [...Array.from({ length: 5 }, (_, i) => T(i, 100, { planId: a.id })), ...Array.from({ length: 5 }, (_, i) => T(i, -50))], s = planStats([a, P({ status: 'skipped', missed: 'target' }), P({ status: 'skipped', missed: 'stop' }), P({ date: '2026-03-01' })], l, '2026-03-04')
    expect(s).toMatchObject({ total: 4, taken: 1, skipped: 2, judged: 2 }); expect(s.missedR).toBeCloseTo(1); expect(s.late).toHaveLength(1); expect(planLines(s, t)[0]).toMatchObject({ tone: 'good' }); expect(tradeOf(a, l)!.id).toBe(l[0].id)
    expect(rulesOf(P({ strategyId: 's' }), ['A', 'B'], [{ id: 's', name: 'S', description: '', rules: ['B', 'C'], updatedAt: 0 } as never])).toEqual(['A', 'B', 'C'])
  })
})
describe('my day', () => {
  const i = (o = {}) => myDay({ day: '2026-03-04', hour: 9, trades: [], plans: [], checkins: [], lessons: [], reviews: [], book: { rituals: [], days: [], old: [] }, strategies: false, t, ...o }).map(x => `${x.id}:${x.done}`)
  it('lists only what applies', () => { expect(i()).toEqual(['state:false', 'plan:false']); expect(i({ hour: 18, plans: [P(), P({ date: '2026-03-02' })], trades: [T(0, 5, { openedAt: '2026-03-03T09:00', pnl: undefined })] })).toEqual(['state:false', 'plan:true', 'late:false', 'open:false', 'evening:false']); expect(i({ day: '2026-03-07' })).toContain('review:false') })
  it('shows the limit most used', () => { expect(closestLimit({ day: { lost: 1, limit: 10, used: .1, room: 9 }, week: { lost: 5, limit: 10, used: .5, room: 5 }, month: undefined })!.k).toBe('week'); expect(closestLimit({ day: undefined, week: undefined, month: undefined })).toBeUndefined() })
})
