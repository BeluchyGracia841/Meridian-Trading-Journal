import { describe, expect, it } from 'vitest'
import { breakEven, drawdown, forecast, guard, limitOf, losingRun, shared, sizeAudit } from '../src/lib/guard'
import { learn, priceMoney, tradeGaps } from '../src/lib/journal'
import { byWeekday, habits, pace, run } from '../src/lib/month'
import { byDay } from '../src/lib/stats'
import type { Trade } from '../src/lib/types'

let n = 0; const t = (_: string, f: string) => f, money = (x: number) => `${Math.round(x)} $`
const tr = (day: string, pnl: number | undefined, p: Partial<Trade> = {}): Trade => ({ id: String(++n).padStart(4, '0'), updatedAt: 0, dirty: 0, accountId: 'a', pair: 'EURUSD', direction: 'long', openedAt: `${day}T09:00`, session: 'London', risk: 100, stop: 1, pnl, mistakes: [], ...p })
const D = '2026-03-18', S = { riskPct: 1, dailyLossPct: 3, limits: { week: 5, month: 8 } }, go = (ts: Trade[], o: object = {}) => guard({ trades: ts, everything: ts, start: 10000, balance: 10000, day: D, settings: S, money, t, ...o })
describe('may I trade now', () => {
  it('says yes with the usual risk', () => { const g = go([]); expect(g.light).toBe('go'); expect(g.risk).toBe(100); expect(g.reasons).toEqual([]) })
  it('stops at the daily, weekly and monthly limits', () => {
    expect(go([tr(D, -300)]).light).toBe('stop'); expect(go([tr(D, -300)]).risk).toBe(0)
    const w = go([tr('2026-03-16', -250), tr('2026-03-17', -250)]); expect(w.reasons[0].text).toBe('500 $ perdus cette semaine : ta limite de la semaine est atteinte.')
    const m = go([tr('2026-03-03', -400), tr('2026-03-10', -400)]); expect(m.reasons[0].text).toContain('ce mois-ci'); expect(go([tr('2026-02-27', -900)]).light).not.toBe('stop')
  })
  it('counts open risk in what is left', () => { expect(go([tr(D, undefined, { risk: 250 })]).risk).toBe(50); expect(go([tr(D, undefined, { risk: 300 })]).light).toBe('stop'); expect(go([tr(D, undefined, { stop: undefined })]).light).toBe('slow') })
  it('cuts the size after losses and far from the peak', () => { const l = ['2026-02-02', '2026-02-03', '2026-02-04'].map(d => tr(d, -50)); expect(go(l).factor).toBe(.5); expect(go([tr('2026-02-02', -900)]).factor).toBe(.25); expect(go([tr('2026-02-02', -900)]).risk).toBe(25) })
  it('follows the plan, the prop firm and the check-in', () => { const c = { id: D, updatedAt: 0, dirty: 0 as const, date: D, sleep: 1, stress: 1, focus: 3, mood: 3 }; expect(go([tr(D, 10)], { rules: { pairs: [], sessions: [], maxTrades: 1 } }).light).toBe('stop'); expect(go([], { propRoom: 0 }).light).toBe('stop'); expect(go([], { propRoom: 40 }).risk).toBe(40); expect(go([], { checkin: c })).toMatchObject({ light: 'slow', risk: 50 }) })
  it('measures falls and streaks', () => { const l = [tr('2026-03-01', 1000), tr('2026-03-02', -550), tr('2026-03-03', 0), tr('2026-03-04', -1)]; expect(drawdown(l, 10000).pct).toBeCloseTo(551 / 110, 5); expect(losingRun(l)).toBe(2); expect(limitOf(l, '2026-03-01', '2026-03-02', 10000, 5)!.lost).toBe(0); expect(limitOf(l, '', '', 10000)).toBeUndefined() })
})
describe('risk habits', () => {
  it('sees oversized trades and broken stops', () => { const a = sizeAudit([tr(D, -100), tr(D, -180), tr(D, 50, { risk: 300 })], 10000, 1)!; expect(a).toMatchObject({ n: 3, over: 1, beyond: 1, extra: 80, max: 3 }); expect(sizeAudit([], 1, 1)).toBeNull() })
  it('gives the win rate needed', () => { const b = breakEven([tr(D, 200), tr(D, -100), tr(D, -100)])!; expect(b.ratio).toBe(2); expect(b.needed).toBeCloseTo(1 / 3); expect(b.actual).toBeCloseTo(1 / 3) })
  it('simulates: more risk, more falls, same draw', () => { const rs = [2, -1, -1, 1.5, -1], a = forecast({ rs, riskPct: .5 })!, b = forecast({ rs, riskPct: 3 })!; expect(b.fall20).toBeGreaterThan(a.fall20); expect(a).toEqual(forecast({ rs, riskPct: .5 })); expect(a.low).toBeLessThan(a.mid); expect(forecast({ rs: [], riskPct: 1 })).toBeNull(); expect(forecast({ rs: [1], riskPct: 1, trades: 2, runs: 3 })!.mid).toBeCloseTo(.0201) })
  it('groups positions by currency', () => expect(shared([tr(D, undefined), tr(D, undefined, { pair: 'XAUUSD' }), tr(D, undefined, { pair: 'EURGBP' })])[0]).toMatchObject({ n: 2, risk: 200 }))
})
describe('journal', () => {
  const full = { strategyId: 's', followedPlan: true, emotion: 'calm' as const, after: 'ok' }
  it('names what is missing', () => { expect(tradeGaps(tr(D, 1, full))).toEqual([]); expect(tradeGaps(tr(D, 1))).toEqual(['strategy', 'plan', 'emotion', 'after']); expect(tradeGaps(tr(D, 1, { ...full, strategyId: undefined }), false)).toEqual([]); expect(tradeGaps(tr(D, undefined))).toEqual([]); expect(tradeGaps(tr(D, undefined, { closedAt: `${D}T10:00` }))).toEqual(['result']) })
  it('turns prices into money', () => { const g = { pair: 'XAUUSD', direction: 'long' as const, size: .5, entry: 2650 }; expect(priceMoney(g, 2644, 'USD')).toBe(-300); expect(priceMoney({ ...g, direction: 'short' }, 2644, 'USD')).toBe(300); expect(priceMoney({ pair: 'EUR/USD', direction: 'long', size: 1, entry: 1.08 }, 1.079, 'USD')).toBe(-100); expect(priceMoney(g, 2644, 'EUR')).toBeUndefined(); expect(priceMoney({ ...g, pair: 'USDJPY' }, 1, 'USD')).toBeUndefined() })
  it('teaches only with enough trades', () => { const on = Array.from({ length: 5 }, () => tr(D, 100, { followedPlan: true })), off = Array.from({ length: 5 }, () => tr(D, -100, { followedPlan: false, mistakes: ['FOMO'] })); expect(learn(on, money, t)).toEqual([]); const l = learn([...on, ...off], money, t); expect(l[0].tone).toBe('good'); expect(l[1].text).toContain('FOMO, 500 $'); expect(learn([...on, ...off.map(x => ({ ...x, copyGroup: 'g' }))], money, t)).toEqual([]) })
})
describe('calendar', () => {
  it('counts weekdays left and off', () => expect(pace('2026-03', D, new Set(['2026-03-02', D]))).toEqual({ left: 9, off: 11 }))
  it('finds streaks and costly days', () => {
    const l = ['2026-03-02', '2026-03-09', '2026-03-16'].map(d => tr(d, -90)).concat(['2026-03-03', '2026-03-10', '2026-03-17'].map(d => tr(d, 120))), days = byDay(l); expect(run(days)).toBe(1); expect(byWeekday(days)[0]).toMatchObject({ n: 3, net: -270 })
    const h = habits(days, i => ['lundi', 'mardi'][i], money, t); expect(h.map(x => x.text)).toEqual(['Ton meilleur jour est le mardi : 120 $ en moyenne sur 3 jours.', 'Le lundi te coûte 90 $ en moyenne sur 3 jours. Trade plus petit, ou pas du tout.'])
    expect(habits(byDay(['2026-03-02', '2026-03-03', '2026-03-04'].map(d => tr(d, -10))), String, money, t)[0].text).toContain('3 jours perdants'); expect(habits(new Map(), String, money, t)).toEqual([])
  })
})
