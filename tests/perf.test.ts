import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'
import { balanceLine, before, breakdown, months, ranks, rolling, running, score, type DimCtx } from '../src/lib/perf'
import { balanceOf } from '../src/lib/prop'
import { pdfReport, tradeFacts, tradePdf } from '../src/lib/report'
import type { Account, Payout, Trade } from '../src/lib/types'

const T = (day: string, pnl: number | undefined, o: Partial<Trade> = {}) => ({ id: day + pnl, updatedAt: 0, accountId: 'a', pair: 'EURUSD', direction: 'long', session: 'London', risk: 100, mistakes: [], openedAt: `${day}T09:00`, closedAt: pnl === undefined ? undefined : `${day}T09:30`, pnl, ...o }) as unknown as Trade
const A = (o: Partial<Account> = {}) => ({ id: 'a', updatedAt: 0, name: 'Perso', kind: 'personal', balance: 1000, ...o }) as Account
const c: DimCtx = { accounts: [A()], strategies: [], weekdays: ['lun', 'mar', 'mer', 'jeu', 'ven', 'sam', 'dim'], t: (_e, f) => f }
describe('performance maths', () => {
  it('finds the period just before', () => { expect(before('2026-12-01', '2026-12-24')).toEqual(['2026-11-07', '2026-11-30']); expect(before('2026-03-01', '2026-03-01')).toEqual(['2026-02-28', '2026-02-28']) })
  it('groups by month, length, day and order in the day', () => {
    const l = [T('2026-11-30', 50), T('2026-12-01', -20), T('2026-12-01', 30, { openedAt: '2026-12-01T10:00', closedAt: '2026-12-01T15:00' }), T('2026-12-02', undefined)]
    expect(months(l).map(m => [m.key, m.net])).toEqual([['2026-11', 50], ['2026-12', 10]]); expect(breakdown(l, 'length', c).map(g => [g.key, g.n])).toEqual([['15 – 60 min', 2], ['4 – 24 h', 1]])
    expect(breakdown(l, 'weekday', c).map(g => g.key)).toEqual(['lun', 'mar']); expect(breakdown(l, 'rank', c).map(g => [g.key, g.net])).toEqual([['1er trade', 30], ['2e', 30]]); expect(ranks(l)(l[2])).toBe(1); expect(breakdown(l, 'emotion', c)).toEqual([])
  })
  it('runs totals from zero', () => { expect(running([T('2026-12-01', 10), T('2026-12-03', -4)]).map(p => [p.day, p.y])).toEqual([['2026-11-30', 0], ['2026-12-01', 10], ['2026-12-03', 6]]); expect(running([])).toEqual([]) })
  it('scores only from ten trades, between 0 and 100', () => {
    const l = Array.from({ length: 12 }, (_, i) => T(`2026-12-${String(i + 1).padStart(2, '0')}`, i % 3 ? 100 : -80, { followedPlan: i % 2 === 0 }))
    expect(score(l.slice(0, 9))).toBeNull(); const s = score(l)!; expect(s.parts).toHaveLength(6); for (const p of s.parts) { expect(p.value).toBeGreaterThanOrEqual(0); expect(p.value).toBeLessThanOrEqual(100) }
    expect(s.parts.find(p => p.id === 'plan')!.value).toBe(50); expect(rolling(l, 10)).toHaveLength(3); expect(score(l.map(x => ({ ...x, pnl: -10 })))!.parts.find(p => p.id === 'steady')!.value).toBe(0)
  })
  it('keeps the balance curve and the balance equal', () => {
    const a = A({ moves: [{ id: 'm', date: '2026-12-02', amount: 200 }, { id: 'n', date: '2026-12-04', amount: -50 }] }), ts = [T('2026-12-01', 100), T('2026-12-03', -40), T('2026-12-03', 999, { accountId: 'b' })], ps = [{ id: 'p', updatedAt: 0, accountId: 'a', kind: 'payout', status: 'received', date: '2026-12-05', amount: 60 }] as unknown as Payout[]
    expect(balanceOf(a, ts, ps)).toBe(1150); expect(balanceLine(a, ts, ps).at(-1)!.y).toBe(1150); expect(balanceLine(A(), [], [])).toEqual([])
    const p = A({ kind: 'prop', prop: { splitPct: 80 } as Account['prop'], moves: a.moves }); expect(balanceLine(p, ts, ps).at(-1)!.y).toBe(balanceOf(p, ts, ps))
  })
  it('describes and prints one trade', async () => {
    const x = T('2026-12-01', 200, { entry: 1.1, stop: 1.09, target: 1.12, exitBy: 'target', grade: 'A', followedPlan: true, notes: 'Ok' }), k = { accounts: [A()], strategies: [], t: c.t, money: (n: number) => `${n} EUR` }, f = Object.fromEntries(tradeFacts(x, k))
    expect(f['Ratio prévu']).toMatch(/^1:2/); expect(f['Durée du trade']).toBe('30 min'); expect(f['Fin du trade']).toBe('Objectif touché'); expect(f['Émotion']).toBeUndefined()
    const b = Buffer.from(await (await tradePdf(x, { ...k, coach: ['Bien.'], images: [], date: '1 déc.' })).arrayBuffer()); expect(b.subarray(0, 5).toString()).toBe('%PDF-')
    const i = { trades: [x], accounts: [A()], strategies: [], title: 'R', period: 'p', owner: 'o', currency: 'EUR', t: c.t, money: k.money, weekdays: c.weekdays }, full = await pdfReport({ ...i, comment: 'Bon mois\n\nCalme' }), small = await pdfReport({ ...i, parts: [] }); expect(full.size).toBeGreaterThan(small.size)
  }, 40000)
})
