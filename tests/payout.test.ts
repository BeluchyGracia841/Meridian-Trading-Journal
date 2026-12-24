import { writeFileSync } from 'node:fs'
import { describe, expect, it, vi } from 'vitest'
vi.mock('write-excel-file/browser', async () => await import('write-excel-file/universal'))
import { all, JournalDB } from '../src/lib/db'
import { seedDemo } from '../src/lib/demo'
import { advisedPayouts, BUDGET0, monthlyPayouts, monthMoney, payoutAdvice, payoutReport, payoutSource, payoutSources, payoutWarning, splitMoney, type PayoutCtx } from '../src/lib/payoutCoach'
import { payoutExcel, payoutPdf } from '../src/lib/payoutFiles'

const row = { updatedAt: 0, dirty: 0 as const }, day = '2026-03-20', m = (n: number) => String(Math.round(n))
const own = (id: string, balance = 10000): any => ({ ...row, id, name: id, kind: 'personal', balance }), prop = (id: string, p: object = {}): any => ({ ...row, id, name: id, kind: 'prop', balance: 100000, prop: { firm: 'F', phase: 'funded', targetPct: 0, dailyLossPct: 5, maxLossPct: 10, trailing: false, minDays: 0, consistencyPct: 0, splitPct: 80, ...p } })
const tr = (accountId: string, pnl?: number, d = '2026-03-10', p: object = {}): any => ({ ...row, id: `${accountId}${d}${pnl}`, accountId, pair: 'EURUSD', direction: 'long', openedAt: `${d}T10:00`, closedAt: pnl === undefined ? undefined : `${d}T11:00`, session: 'London', risk: 500, pnl, mistakes: [], ...p })
const pay = (accountId: string, amount: number, date: string, p: object = {}): any => ({ ...row, id: accountId + date + amount, accountId, kind: 'payout', status: 'received', amount, date, ...p }), exp = (amount: number, category = 'housing', p: object = {}): any => ({ ...row, id: category + amount, label: category, amount, category, ...p })
const ctx = (o: Partial<PayoutCtx>): PayoutCtx => ({ accounts: [], trades: [], payouts: [], expenses: [], settings: { riskPct: 1 }, day, t: e => e, money: m, ...o }), text = (c: PayoutCtx) => payoutAdvice(c).map(x => x.text).join('|')

describe('what an account can pay', () => {
  const src = (a: any, trades: any[], payouts: any[] = []) => payoutSource(a, ctx({ trades, payouts }))
  it('applies the profit split of a funded account', () => expect(src(prop('f'), [tr('f', 5000)])).toMatchObject({ kind: 'funded', profit: 5000, share: 4000, safe: 4000, ready: true }))
  it('takes earlier payouts and open risk into account', () => { expect(src(prop('f'), [tr('f', 5000)], [pay('f', 1600, '2026-03-12')])).toMatchObject({ profit: 3000, share: 2400 }); expect(src(prop('f'), [tr('f', 5000), tr('f')]).safe).toBe(3600) })
  it('keeps a cushion with a trailing limit', () => { expect(src(prop('f', { trailing: true, lock: true }), [tr('f', 12000)])).toMatchObject({ share: 9600, safe: 5600 }); expect(src(prop('f', { trailing: true }), [tr('f', 4000)]).safe).toBe(3200) })
  it('waits for the payout day, and stops on a broken rule', () => { expect(src(prop('f', { payoutDays: 14, start: '2026-03-10' }), [tr('f', 1000)])).toMatchObject({ ready: false, why: 'date', day: '2026-03-24' }); expect(src(prop('f'), [tr('f', -5000), tr('f', 9000, '2026-03-11')])).toMatchObject({ share: 0, safe: 0, why: 'breach' }) })
  it('counts nothing on a challenge, half on an own account', () => { expect(src(prop('c', { phase: 'evaluation' }), [tr('c', 5000)])).toMatchObject({ kind: 'challenge', share: 0, safe: 0 }); expect(src(own('o'), [tr('o', 2000)], [pay('o', 400, '2026-03-12')])).toMatchObject({ profit: 1600, share: 1600, safe: 800 }); expect(src(own('o'), [tr('o', -100)])).toMatchObject({ share: 0, safe: 0 }) })
})
describe('payout coach', () => {
  const accounts = [own('o'), prop('f'), prop('c', { phase: 'evaluation' }), { ...own('d'), kind: 'demo' }], trades = [tr('o', 4000), tr('f', 1000), tr('c', 3000), tr('d', 9000)]
  it('works out what is left to take out', () => {
    const c = ctx({ expenses: [exp(1500), exp(300, 'food', { month: '2026-03' }), exp(999, 'other', { month: '2026-02' })], payouts: [pay('o', 200, '2026-03-02'), pay('o', 100, '2026-02-26', { status: 'pending' })], settings: { riskPct: 1, budget: { ...BUDGET0, income: 500 } } })
    expect(monthMoney(c)).toMatchObject({ expenses: 1800, income: 500, received: 200, pending: 100, need: 1000 }); expect(monthMoney({ ...c, settings: { riskPct: 1, budget: { ...BUDGET0, income: 500, tax: 20 } } }).need).toBe(1325)
  })
  it('uses funded accounts first, own accounts only for the rest', () => {
    const c = ctx({ accounts, trades, expenses: [exp(2000)] }), p = advisedPayouts(payoutSources(c), monthMoney(c).need); expect([...p.amounts]).toEqual([['f', 800], ['o', 1200]]); expect(p.missing).toBe(0)
    const s = text(c); expect(s).toContain('Start with f: 800 for you, which takes 1000'); expect(s).toContain('Then o: 1200. 2800 of profit stays'); expect(s).toContain('c: this profit is virtual'); expect(s).not.toContain('9000')
    expect([...advisedPayouts(payoutSources(c), 0).amounts]).toEqual([['f', 800]]); expect(text({ ...c, expenses: [exp(9000)] })).toContain('would still be missing')
  })
  it('asks for expenses and follows up late payouts', () => { const s = text(ctx({ accounts, trades, payouts: [pay('o', 100, '2026-03-05', { status: 'pending' })] })); expect(s).toContain('Add your expenses'); expect(s).toContain('pending for 15 days') })
  it('warns without blocking', () => { const f = payoutSource(prop('f'), ctx({ trades: [tr('f', 1000)] })), w = (n: number, s = f) => payoutWarning(n, s, e => e, m); expect(w(800)).toBeNull(); expect(w(900)).toContain('available (800)'); const o = payoutSource(own('o'), ctx({ trades: [tr('o', 1000)] })); expect(w(400, o)).toBeNull(); expect(w(700, o)).toContain('Above the 500'); expect(w(1200, o)).toContain('from your capital') })
})
describe('split and report', () => {
  it('pays needs in order, then shares the rest', () => {
    const ok = splitMoney(2000, { income: 0, tax: 10, save: 50, trade: 30 }, [exp(300, 'food'), exp(700)]); expect(ok).toMatchObject({ tax: 200, save: 400, trade: 240, free: 160, missing: 0 }); expect(ok.parts.map(p => p.category)).toEqual(['housing', 'food'])
    const short = splitMoney(800, BUDGET0, [exp(300, 'food'), exp(700)]); expect(short.parts.map(p => p.got)).toEqual([700, 100]); expect(short).toMatchObject({ missing: 200, save: 0, free: 0 })
    const all = splitMoney(1000, { income: 500, tax: 0, save: 80, trade: 80 }, []); expect(all.save + all.trade + all.free).toBe(1500); expect(all.free).toBe(0)
  })
  const c = ctx({ accounts: [own('o'), prop('f')], payouts: [pay('f', 800, '2026-03-03'), pay('o', 300, '2026-03-18', { status: 'pending' }), pay('f', 100, '2026-03-05', { kind: 'fee' }), pay('o', 50, '2026-02-10')], expenses: [exp(1000)] })
  it('separates prop firms from own accounts', () => {
    const r = payoutReport('2026-03-01', '2026-03-31', 'all', c); expect([r.received, r.pending, r.fees, r.net, r.taken, r.firm]).toEqual([800, 300, 100, 700, 1300, 200]); expect(r.month!.split.missing).toBe(200); expect(r.coach.length).toBeGreaterThan(0)
    const p = payoutReport('2026-03-01', '2026-03-31', 'prop', c), o = payoutReport('2026-03-16', '2026-03-22', 'own', c); expect([p.received, p.rows.length, p.month]).toEqual([800, 2, null]); expect([o.pending, o.received, o.month]).toEqual([300, 0, null]); expect(payoutReport('2026-02-01', '2026-02-28', 'all', c).coach).toEqual([]); expect(monthlyPayouts(c.payouts, day, 2).map(x => x.value)).toEqual([50, 800])
  })
  it('writes the files, even for an empty period', async () => {
    const db = new JournalDB('pay'); await seedDemo(db, 'fr'); const money = (n: number) => new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'USD', currencyDisplay: 'narrowSymbol' }).format(n), t = (_: string, f: string) => f, payouts = await all(db, 'payouts'), last = payouts.map(p => p.date).sort().at(-1)!, d: PayoutCtx = { accounts: await all(db, 'accounts'), trades: await all(db, 'trades'), payouts, expenses: await all(db, 'expenses'), settings: { riskPct: 1 }, day: last, t, money }, f = { t, money, currency: 'USD', owner: 'Démo', period: 'Test' }
    const end = new Date(Number(last.slice(0, 4)), Number(last.slice(5, 7)), 0).getDate()
    for (const [n, r] of [['full', payoutReport(`${last.slice(0, 7)}-01`, `${last.slice(0, 7)}-${end}`, 'all', d)], ['empty', payoutReport('2001-01-01', '2001-01-07', 'prop', d)]] as const) { const pdf = Buffer.from(await (await payoutPdf(r, f)).arrayBuffer()), x = Buffer.from(await (await payoutExcel(r, f)).arrayBuffer()); expect(pdf.subarray(0, 5).toString()).toBe('%PDF-'); expect(x.subarray(0, 2).toString()).toBe('PK'); if (process.env.REPORT_OUT) { writeFileSync(`${process.env.REPORT_OUT}/pay-${n}.pdf`, pdf); writeFileSync(`${process.env.REPORT_OUT}/pay-${n}.xlsx`, x) } }
  }, 40000)
})
