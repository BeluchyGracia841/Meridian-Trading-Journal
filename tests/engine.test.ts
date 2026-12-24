import { describe, expect, it } from 'vitest'
import { computeStats, rBuckets, sessionAt, weekStart } from '../src/lib/stats'
import { dailyRisk, INSTRUMENTS, monteCarlo, pipValue, positionSize, propStatus } from '../src/lib/risk'
import { btStats, parseCandles, runAuto, stepPosition, syntheticCandles } from '../src/lib/backtest'
import { parseCSV, parseTrades, toCSV } from '../src/lib/csv'
import { detectTilt } from '../src/lib/psych'
import type { Account, Trade } from '../src/lib/types'

let n = 0
const tr = (pnl: number | undefined, day = '2026-03-02', p: Partial<Trade> = {}): Trade => ({ id: String(n++).padStart(5, '0'), updatedAt: 0, dirty: 0, accountId: 'a', pair: 'EURUSD', direction: 'long', openedAt: `${day}T10:00`, session: 'London', risk: 100, pnl, mistakes: [], ...p })
const acc = (p: Partial<Account['prop']> = {}): Account => ({ id: 'a', updatedAt: 0, dirty: 0, name: 'x', kind: 'prop', balance: 100000, prop: { firm: '', phase: 'evaluation', targetPct: 8, dailyLossPct: 5, maxLossPct: 10, trailing: false, minDays: 2, consistencyPct: 0, splitPct: 80, ...p } })

describe('stats', () => {
  it('computes the headline figures', () => {
    const s = computeStats([tr(200), tr(-100, '2026-03-03'), tr(-100, '2026-03-04'), tr(0, '2026-03-05'), tr(300, '2026-03-06'), tr(undefined)])
    expect(s).toMatchObject({ n: 5, wins: 2, losses: 2, be: 1, net: 300, winRate: 0.4, profitFactor: 2.5, maxDD: 200, lossStreak: 2, avgR: 0.6 })
  })
  it('handles no trades and no losses', () => { expect(computeStats([]).profitFactor).toBe(0); expect(computeStats([tr(5)]).profitFactor).toBe(Infinity) })
  it('places every R result in exactly one bucket', () => { const b = rBuckets([-250, -200, -100, -50, 0, 50, 100, 250, 300].map(x => tr(x))); expect(b.map(x => x.n)).toEqual([2, 1, 1, 2, 1, 1, 1]); expect(b.reduce((a, x) => a + x.n, 0)).toBe(9) })
  it('knows sessions across daylight saving', () => { expect(sessionAt(new Date('2026-01-14T09:00Z'))).toBe('London'); expect(sessionAt(new Date('2026-07-14T12:30Z'))).toBe('New York'); expect(sessionAt(new Date('2026-01-14T12:30Z'))).toBe('London'); expect(sessionAt(new Date('2026-01-14T01:00Z'))).toBe('Tokyo') })
  it('starts weeks on Monday', () => { expect(weekStart('2026-03-08')).toBe('2026-03-02'); expect(weekStart('2026-03-02')).toBe('2026-03-02') })
})
describe('risk', () => {
  it('matches the reference example: 10,000 at 1 %, 20 pips on EURUSD = 0.50 lot', () => { const r = positionSize({ balance: 10000, riskPct: 1, stop: 20, rr: 2, pipValue: pipValue(INSTRUMENTS[0]) })!; expect(r.lots).toBeCloseTo(0.5); expect(r.risk).toBeCloseTo(100); expect(r.profit).toBeCloseTo(200) })
  it('never rounds above the risk rule', () => { for (let s = 3; s < 90; s++) { const r = positionSize({ balance: 10000, riskPct: 1, stop: s, rr: 2, pipValue: 10 })!; expect(r.risk).toBeLessThanOrEqual(100.0001) } })
  it('uses the right gold and futures values', () => { expect(pipValue(INSTRUMENTS.find(i => i.symbol === 'XAUUSD')!)).toBeCloseTo(10); expect(pipValue(INSTRUMENTS.find(i => i.symbol === 'ES')!)).toBe(12.5); expect(pipValue(INSTRUMENTS.find(i => i.symbol === 'MNQ')!)).toBe(0.5) })
  it('matches the reference daily limit: 200 lost of 300 leaves 1 trade', () => expect(dailyRisk({ balance: 10000, riskPct: 1, limitPct: 3, lost: 200 })).toMatchObject({ limit: 300, room: 100, max: 3, left: 1 }))
})
describe('prop rules', () => {
  it('passes only with target and days', () => { expect(propStatus(acc(), [tr(8000)], '2026-03-02').state).toBe('active'); expect(propStatus(acc(), [tr(4000), tr(4000, '2026-03-03')], '2026-03-03').state).toBe('passed') })
  it('detects a daily breach even if the day recovers', () => expect(propStatus(acc(), [tr(-5000), tr(6000)], '2026-03-02').breach).toEqual({ rule: 'daily', day: '2026-03-02' }))
  it('distinguishes static and trailing drawdown', () => { const ts = [tr(4000), tr(4000, '2026-03-03'), tr(-4000, '2026-03-04'), tr(-4000, '2026-03-05'), tr(-2500, '2026-03-06')]; expect(propStatus(acc({ targetPct: 20 }), ts, '2026-03-06').state).toBe('active'); expect(propStatus(acc({ targetPct: 20, trailing: true }), ts, '2026-03-06').breach?.rule).toBe('max') })
  it('applies the consistency rule', () => { const ts = [tr(7000), tr(1500, '2026-03-03')]; expect(propStatus(acc({ consistencyPct: 50 }), ts, '2026-03-03').state).toBe('active') })
  it('ignores other accounts', () => expect(propStatus(acc(), [tr(-9000, '2026-03-02', { accountId: 'b' })], '2026-03-02').equity).toBe(100000))
  it('simulates sane odds', () => { const o = { riskPct: 1, targetPct: 8, maxLossPct: 10, dailyLossPct: 5, trailing: false, perDay: 2 }; expect(monteCarlo({ ...o, rs: [1] })!.pass).toBe(1); expect(monteCarlo({ ...o, rs: [-1] })!.fail).toBe(1); const fair = monteCarlo({ ...o, dailyLossPct: 0, maxTrades: 5000, rs: [1, -1] })!; expect(fair.pass).toBeGreaterThan(0.52); expect(fair.pass).toBeLessThan(0.59) })
})
describe('backtest', () => {
  const pos = { direction: 'long' as const, entryTime: 0, entry: 100, stop: 99, target: 102 }
  it('assumes the stop first, and fills gaps at the open', () => { expect(stepPosition(pos, { time: 1, open: 100, high: 103, low: 98, close: 101 })!.r).toBe(-1); expect(stepPosition(pos, { time: 1, open: 97, high: 98, low: 96, close: 97 })!.r).toBe(-3); expect(stepPosition(pos, { time: 1, open: 100, high: 101, low: 99.5, close: 100 })).toBeNull(); expect(stepPosition({ ...pos, direction: 'short', stop: 101, target: 98 }, { time: 1, open: 100, high: 100.5, low: 97, close: 98 })!.r).toBe(2) })
  it('has no look-ahead: past trades do not change when future bars do', () => {
    const c = syntheticCandles(900)
    for (const strategy of ['ma', 'breakout', 'rsi'] as const) { const p = { strategy, fast: 14, slow: 30, atrMult: 1.5, rr: 2, cost: 0, side: 'both' as const }, full = runAuto(c, p), cut = runAuto(c.slice(0, 600), p), t = c[590].time; expect(full.length).toBeGreaterThan(5); expect(cut.filter(x => x.exitTime < t)).toEqual(full.filter(x => x.exitTime < t)) }
  })
  it('costs reduce the result', () => { const c = syntheticCandles(), p = { strategy: 'ma' as const, fast: 10, slow: 30, atrMult: 1.5, rr: 2, cost: 0, side: 'both' as const }; expect(btStats(runAuto(c, { ...p, cost: 0.0003 })).net).toBeLessThan(btStats(runAuto(c, p)).net) })
  it('reads TradingView, MT4 and MT5 files', () => { for (const s of ['time,open,high,low,close\n2026-01-05T00:00:00Z,1,2,0.5,1.5', '2026.01.05,00:00,1,2,0.5,1.5,100', '<DATE>\t<TIME>\t<OPEN>\t<HIGH>\t<LOW>\t<CLOSE>\n2026.01.05\t00:00:00\t1\t2\t0.5\t1.5', 'time,open,high,low,close\n1767571200,1,2,0.5,1.5']) expect(parseCandles(s)).toEqual([{ time: 1767571200, open: 1, high: 2, low: 0.5, close: 1.5 }]) })
})
describe('csv', () => {
  it('imports an MT5-style history with costs', () => { const r = parseTrades('Time,Position,Symbol,Type,Volume,Price,S / L,Time,Price,Commission,Swap,Profit\n2026.03.02 10:00:05,1,XAUUSD,buy,0.5,2650.10,,2026.03.02 11:30:00,2655.10,-3.50,-1,"1 250.00"\n,,,balance,,,,,,,,5000'); expect(r.skipped).toBe(1); expect(r.trades[0]).toMatchObject({ pair: 'XAUUSD', direction: 'long', openedAt: '2026-03-02T10:00', closedAt: '2026-03-02T11:30', entry: 2650.1, exit: 2655.1, pnl: 1245.5 }) })
  it('reads French decimals', () => expect(parseTrades('Paire;Sens;Date;Résultat\nEURUSD;vente;2026-03-02 10:00;-1.250,50').trades[0]).toMatchObject({ direction: 'short', pnl: -1250.5 }))
  it('names missing columns', () => expect(parseTrades('a,b\n1,2').missing).toContain('pnl'))
  it('neutralises formulas and round-trips quotes', () => { const s = toCSV([['=1+1', 'a "b", c', -5]]); expect(s).toContain("'=1+1"); expect(parseCSV(s)[0]).toEqual(["'=1+1", 'a "b", c', '-5']) })
})
it('detects tilt once per decision', () => {
  const a = tr(-100, '2026-03-02', { closedAt: '2026-03-02T10:20' }), b = tr(50, '2026-03-02', { openedAt: '2026-03-02T10:30', risk: 200, copyGroup: 'g', copyMaster: true }), c = { ...b, id: 'copy', copyMaster: undefined }
  expect(detectTilt([a, b, c]).map(x => x.kind)).toEqual(['revenge', 'size-up'])
})
