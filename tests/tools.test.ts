import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'
import { defaultSettings } from '../src/lib/db'
import { activity, activityWeeks, badges, journalRun, portrait, safety, type MeIn } from '../src/lib/me'
import { dueAlerts, isQuiet, opensAt, timedOf, toICS, upcoming } from '../src/lib/reminders'
import { INSTRUMENTS } from '../src/lib/risk'
import { exitsOf, fromPrices, gainAt, lotLoss, marginOf, marketsOf, needRate, pipWorth, sizeFor, stepOf } from '../src/lib/sizing'
import type { Account, Reminders, Trade } from '../src/lib/types'

const I = (s: string) => INSTRUMENTS.find(i => i.symbol === s)!
describe('position size', () => {
  it('values a pip, and says when a rate was guessed', () => {
    expect(pipWorth(I('EURUSD'), 'USD')).toEqual({ value: 10, sure: true }); expect(pipWorth(I('XAUUSD'), 'USD').value).toBe(10)
    expect(pipWorth(I('USDJPY'), 'USD', 150)).toEqual({ value: 6.6667, sure: true }); expect(pipWorth(I('USDJPY'), 'USD').sure).toBe(false)
    expect(pipWorth(I('EURUSD'), 'EUR', 1.25)).toEqual({ value: 8, sure: true }); expect(pipWorth(I('EURUSD'), 'XOF')).toEqual({ value: undefined, sure: false })
  })
  it('reads prices', () => {
    expect(fromPrices(I('EURUSD'), 1.1, 1.098, 1.104)).toEqual({ direction: 'long', stop: 20, rr: 2, wrong: false }); expect(fromPrices(I('XAUUSD'), 2650, 2655, 2660)).toMatchObject({ direction: 'short', stop: 50, wrong: true, rr: undefined }); expect(fromPrices(I('EURUSD'), 1.1, 1.1)).toBeUndefined()
  })
  it('never goes above the risk, costs included', () => {
    const o = { stop: 20, pip: 10, step: .01 }; expect(sizeFor({ ...o, risk: 100 })).toEqual({ lots: .5, loss: 100 })
    const c = { ...o, fee: 7, spread: 1 }, r = sizeFor({ ...c, risk: 100 })!; expect(lotLoss(c)).toBe(217); expect(r.lots).toBe(.46); expect(r.loss).toBeLessThanOrEqual(100); expect(gainAt(1, 2, c)).toBe(383)
    expect(sizeFor({ stop: 40, pip: 12.5, step: stepOf(I('ES')), risk: 400 })!.lots).toBe(0); expect(sizeFor({ ...o, stop: 0, risk: 100 })).toBeUndefined()
  })
  it('splits exits, without losing a lot', () => {
    const o = { stop: 20, pip: 10, step: .01 }, x = exitsOf('thirds', .5, 2, o); expect(x.rows.map(r => r.lots)).toEqual([.16, .16, .18]); expect(x.split).toBe(true)
    const h = exitsOf('half', .5, 2, o); expect(h.total).toBeCloseTo(150); expect(h.safe).toBeCloseTo(50); expect(exitsOf('half', .01, 2, o)).toMatchObject({ split: false }); expect(exitsOf('half', .01, 2, o).rows).toHaveLength(1)
  })
  it('gives the win rate needed and the margin', () => { expect(needRate(100, 200)).toBeCloseTo(1 / 3); expect(needRate(100, -5)).toBeUndefined(); expect(marginOf(1, 1.1, I('EURUSD'), 10, 100)).toBeCloseTo(1100) })
  it('lets a personal market replace a built-in one', () => { const l = marketsOf({ calc: { own: [{ ...I('US30'), contract: 5 }] } }); expect(l.filter(i => i.symbol === 'US30')).toHaveLength(1); expect(l.at(-1)!.contract).toBe(5) })
})

describe('timed reminders', () => {
  const base = defaultSettings('fr'), S = (r: Partial<Reminders>) => ({ ...base, reminders: { ...base.reminders, news: { ...base.reminders.news, on: false }, review: { ...base.reminders.review, on: false }, ...r } }), x = { reviews: [] as string[], accounts: [] as Account[], allTrades: [] as Trade[], payouts: [] }, wed = '2026-06-10'
  const own = [{ id: 'a', text: 'Niveaux', time: '09:00', days: [3] }, { id: 'b', text: 'Une fois', time: '10:00', days: [], date: '2026-06-12' }], due = (d: Date, s: ReturnType<typeof S>, day = x) => dueAlerts(d, s, { events: [], routines: [], reviewSaved: true, day }, new Set()).map(a => a.kind)
  it('rings on its day, for two hours', () => { const s = S({ own }); expect(due(new Date(2026, 5, 10, 9, 5), s)).toEqual(['own']); expect(due(new Date(2026, 5, 10, 8, 59), s)).toEqual([]); expect(due(new Date(2026, 5, 10, 11, 1), s)).toEqual([]); expect(due(new Date(2026, 5, 11, 9, 5), s)).toEqual([]); expect(due(new Date(2026, 5, 12, 10, 0), s)).toEqual(['own']); expect(due(new Date(2026, 5, 10, 9, 5), S({ own: [{ ...own[0], off: true }] }))).toEqual([]) })
  it('stays silent in quiet hours and during a pause', () => {
    const q = { on: true, from: '22:00', to: '07:00' }, r = S({ quiet: q }).reminders; expect([23, 3, 7, 12].map(h => isQuiet(new Date(2026, 5, 10, h), r))).toEqual([true, true, false, false]); expect(isQuiet(new Date(2026, 5, 10, 12), S({ quiet: { on: true, from: '11:00', to: '13:00' } }).reminders)).toBe(true)
    const d = new Date(2026, 5, 10, 9, 5); expect(due(d, S({ own, quiet: { on: true, from: '08:00', to: '10:00' } }))).toEqual([]); expect(due(d, S({ own, pausedUntil: d.getTime() + 1000 }))).toEqual([]); expect(due(d, S({ own, pausedUntil: d.getTime() - 1000 }))).toEqual(['own'])
  })
  it('finds the opening of London through summer time, not at weekends', () => { expect(new Date(opensAt('London', wed)!).toISOString()).toBe('2026-06-10T07:00:00.000Z'); expect(new Date(opensAt('London', '2026-01-14')!).toISOString()).toBe('2026-01-14T08:00:00.000Z'); expect(opensAt('London', '2026-06-13')).toBeUndefined() })
  it('asks for the monthly review on the last day, until written', () => { const s = S({ month: { on: true } }), k = (d: string, y = x) => timedOf(d, s, y).map(a => a.kind); expect(k('2026-06-30')).toEqual(['month']); expect(k('2026-06-29')).toEqual([]); expect(k('2026-06-30', { ...x, reviews: ['month-2026-06'] })).toEqual([]) })
  it('lists the coming days in order', () => { const l = upcoming(new Date(2026, 5, 10, 9, 30), S({ own, stop: { on: true, time: '17:00' } }), { ...x, events: [], rituals: [] }); expect(l[0].kind).toBe('stop'); expect(l.filter(a => a.kind === 'stop')).toHaveLength(5); expect(l.filter(a => a.kind === 'own').map(a => a.title)).toEqual(['Une fois']); expect(l.map(a => a.at)).toEqual(l.map(a => a.at).sort((a, b) => a - b)) })
  it('writes them in the calendar file', () => { const f = toICS(S({ own, month: { on: true }, journal: { on: true, time: '20:00' }, open: { on: true, minutes: 15, names: ['London'] } }), [], [], new Date(2026, 5, 10, 9, 0)); expect(f).toContain('BYMONTHDAY=-1'); expect(f).toContain('DTSTART:20260612T100000'); expect(f).toContain('DTSTART:20260611T070000Z'); expect(f.match(/BEGIN:VEVENT/g)!.length).toBe(f.match(/END:VEVENT/g)!.length) })
})

describe('profile', () => {
  const tr = (d: string, p: Partial<Trade> = {}) => ({ id: d + Math.random(), accountId: 'A', pair: 'EURUSD', direction: 'long', openedAt: `${d}T09:00`, closedAt: `${d}T10:00`, session: 'London', risk: 100, pnl: 100, mistakes: [], ...p }) as Trade, X = (trades: Trade[], p: Partial<MeIn> = {}): MeIn => ({ trades, checkins: [], plans: [], reviews: [], mistakes: [], payouts: [], accounts: [], tplan: [], book: { rituals: [], days: [], old: [] }, ...p })
  it('counts weekdays in a row over a weekend, today still open', () => { const a = activity(X(['2026-06-04', '2026-06-05', '2026-06-08', '2026-06-09'].map(d => tr(d)))); expect(journalRun(a, '2026-06-10')).toEqual({ now: 4, best: 4 }); expect(journalRun(a, '2026-06-11')).toEqual({ now: 0, best: 4 }); expect(journalRun(new Map(), '2026-06-11')).toEqual({ now: 0, best: 0 }) })
  it('draws whole weeks, days to come left out', () => { const w = activityWeeks(new Map([['2026-06-10', 2]]), 3, '2026-06-10'); expect(w).toHaveLength(3); expect(w[2][2]).toEqual({ day: '2026-06-10', n: 2 }); expect(w[2][3].n).toBeUndefined() })
  it('counts copies once in badges and figures', () => { const l = [tr('2026-06-10', { copyGroup: 'g', copyMaster: true }), tr('2026-06-10', { copyGroup: 'g', accountId: 'B' })]; expect(badges(X(l), '2026-06-10').find(b => b.id === 'trades50')).toEqual({ id: 'trades50', have: 1, need: 50, done: false }); expect(portrait(l).s.n).toBe(1); expect(portrait(l).market).toBeUndefined(); expect(portrait(l, '2026-06-11').s.n).toBe(0) })
  it('checks what protects the journal', () => { const now = Date.now(); expect(safety({ kind: 'local', pass: 'x' }, { lastBackup: now - 86400000, lockMin: 5 }, true, now).every(s => s.ok)).toBe(true); expect(safety({ kind: 'local' }, { lastBackup: now - 40 * 86400000, lockMin: 5 }, false, now).some(s => s.ok)).toBe(false) })
})
