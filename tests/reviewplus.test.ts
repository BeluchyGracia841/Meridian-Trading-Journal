import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'
import { periodOf } from '../src/lib/coach'
import { addCopy, closeCopy, copyRows, copySummary } from '../src/lib/copies'
import { all, defaultSettings, JournalDB } from '../src/lib/db'
import { seedDemo } from '../src/lib/demo'
import { dueAlerts } from '../src/lib/reminders'
import { aimState, dayRows, extremes, reviewLog } from '../src/lib/reviews'
import type { Account, Review, Trade } from '../src/lib/types'

const acc = (id: string, x: Partial<Account> = {}) => ({ id, name: id, balance: 10000, ...x }) as Account
const tr = (id: string, x: Partial<Trade> = {}) => ({ id, accountId: 'A', pair: 'EURUSD', direction: 'long', openedAt: '2026-06-10T09:00', closedAt: '2026-06-10T10:00', risk: 100, pnl: 200, mistakes: [], ...x }) as Trade
const accounts = [acc('A'), acc('B', { copyFrom: 'A', copyRatio: 2 })]
const pair = (g: string, m: Partial<Trade>, c: Partial<Trade>) => [tr(`${g}m`, { copyGroup: g, copyMaster: true, ...m }), tr(`${g}c`, { copyGroup: g, accountId: 'B', risk: 200, ...m, ...c })]
const state = (l: Trade[], tol?: number) => copyRows(l, accounts, tol)[0]

describe('copies', () => {
  it('gives each copy its state', () => {
    expect(state(pair('g', {}, { pnl: 400 })).state).toBe('check')
    expect(state(pair('g', {}, { pnl: 400, copyOk: true })).state).toBe('ok')
    expect(state(pair('g', {}, { pnl: 380 })).state).toBe('ok')
    expect(state(pair('g', {}, { pnl: 380 }), 2).state).toBe('gap')
    expect(state(pair('g', {}, { pnl: 200 }))).toMatchObject({ state: 'gap', want: 400, gap: -200 })
    expect(state(pair('g', {}, { pnl: undefined, closedAt: undefined })).state).toBe('late')
    expect(state(pair('g', { pnl: undefined, closedAt: undefined }, { pnl: 50 })).state).toBe('early')
    expect(state(pair('g', { pnl: undefined, closedAt: undefined }, {})).state).toBe('live')
  })
  it('compares a trade closed at zero with its risk', () => expect(state(pair('g', { pnl: 0 }, { pnl: -4 }))).toMatchObject({ pct: 2, state: 'ok' }))
  it('names a different size', () => expect(state(pair('g', { size: 1 }, { size: 1, pnl: 200 })).causes).toEqual(['size']))
  it('finds a forgotten copy only after the first one, and adds it', () => {
    const l = [...pair('g', {}, { pnl: 400 }), tr('old', { openedAt: '2026-06-01T09:00' }), tr('new', { openedAt: '2026-06-12T09:00', size: 1 })], miss = copyRows(l, accounts).filter(r => r.state === 'missing')
    expect(miss.map(r => r.master.id)).toEqual(['new'])
    const rows = addCopy(miss[0].master, accounts[1]); expect(rows).toHaveLength(2); expect(rows[1]).toMatchObject({ accountId: 'B', pnl: 400, risk: 200, size: 2 }); expect(rows[1].copyMaster).toBeUndefined()
    const after = [...l.filter(x => x.id !== 'new'), ...rows]; expect(copyRows(after, accounts).some(r => r.state === 'missing')).toBe(false)
    expect(copyRows([...l.filter(x => x.id !== 'new'), { ...l.find(x => x.id === 'new')!, noCopy: ['B'] }], accounts).some(r => r.state === 'missing')).toBe(false)
  })
  it('closes a late copy with the expected result', () => { const r = state(pair('g', {}, { pnl: undefined, closedAt: undefined })); expect(closeCopy(r)).toMatchObject({ id: 'gc', pnl: 400, closedAt: '2026-06-10T10:00' }) })
  it('sums up', () => expect(copySummary(copyRows([...pair('g', {}, { pnl: 380 }), ...pair('h', {}, { pnl: 390 })], accounts))).toMatchObject({ n: 2, want: 800, got: 770, gap: -30, todo: 0 }))
  it('leaves copies to sort out in the demo', async () => { const db = new JournalDB('cp'); await seedDemo(db, 'fr'); const s = copyRows(await all(db, 'trades'), await all(db, 'accounts')).map(r => r.state); expect(s).toContain('missing'); expect(s).toContain('gap') })
})

describe('reviews', () => {
  const week = periodOf('week', '2026-06-10'), src = (trades: Trade[]) => ({ trades, mistakes: [], checkins: [], book: { rituals: [], days: [], sections: [] } as never })
  it('checks a goal, copies counted once', () => {
    const s = src([...pair('g', {}, { pnl: 400 }), tr('x', { followedPlan: true }), tr('y', { followedPlan: false })])
    expect(aimState({ k: 'perDay', n: 3 }, week, s)).toEqual({ value: 3, ok: true }); expect(aimState({ k: 'perDay', n: 2 }, week, s).ok).toBe(false)
    expect(aimState({ k: 'plan', n: 80 }, week, s)).toEqual({ value: 50, ok: false }); expect(aimState({ k: 'plan', n: 80 }, periodOf('week', '2026-05-01'), s)).toEqual({})
  })
  it('lists days and extremes', () => {
    const l = [tr('a'), tr('b', { pair: 'XAUUSD', pnl: -50, openedAt: '2026-06-11T09:00', closedAt: '2026-06-11T10:00' })], d = dayRows(week, src(l), '2026-06-30'); expect(d.map(x => [x.day, x.n, x.net])).toEqual([['2026-06-10', 1, 200], ['2026-06-11', 1, -50]])
    const e = extremes(l); expect(e.trade.best.id).toBe('a'); expect(e.market.worst?.pair).toBe('XAUUSD'); expect(extremes([tr('a')]).trade.worst).toBeUndefined()
  })
  it('counts reviews in a row, without blaming the current week', () => {
    const r = (period: string) => ({ id: `week-${period}`, kind: 'week', period, well: 'x', wrong: '', lesson: '', goal: '', grade: 0 }) as Review
    expect(reviewLog([r('2026-06-08'), r('2026-06-01')], 'week', 4, '2026-06-17')).toMatchObject({ streak: 2 }); expect(reviewLog([r('2026-06-01')], 'week', 4, '2026-06-17').streak).toBe(0)
  })
})
it('reminds of a backup, unless it is recent, off, or the demo', () => {
  const now = new Date(2026, 5, 10, 12), base = { ...defaultSettings('fr') }, x = { events: [], routines: [], reviewSaved: true, trades: 12 }, on = (s: object, y: object = {}) => dueAlerts(now, { ...base, ...s }, { ...x, ...y }, new Set()).some(a => a.kind === 'backup')
  expect(on({})).toBe(true); expect(on({ lastBackup: now.getTime() - 5 * 86400000 })).toBe(false); expect(on({ lastBackup: now.getTime() - 8 * 86400000, backupDays: 7 })).toBe(true); expect(on({ backupDays: 0 })).toBe(false); expect(on({}, { trades: 0 })).toBe(false)
})
