import type { Account, PropRules, Trade } from './types'
import { byDay, closedSorted, tradeDay } from './stats'

export interface Instrument { symbol: string; pip: number; contract: number; quote: string; rate: number; unit: string }
/** `rate` converts the quote currency to USD. Non-USD values are only starting points the user must check. */
export const INSTRUMENTS: Instrument[] = [
  ['EURUSD', 0.0001, 100000, 'USD', 1, 'pips'], ['GBPUSD', 0.0001, 100000, 'USD', 1, 'pips'], ['AUDUSD', 0.0001, 100000, 'USD', 1, 'pips'], ['NZDUSD', 0.0001, 100000, 'USD', 1, 'pips'],
  ['USDJPY', 0.01, 100000, 'JPY', 0.0065, 'pips'], ['GBPJPY', 0.01, 100000, 'JPY', 0.0065, 'pips'], ['EURJPY', 0.01, 100000, 'JPY', 0.0065, 'pips'],
  ['USDCAD', 0.0001, 100000, 'CAD', 0.72, 'pips'], ['USDCHF', 0.0001, 100000, 'CHF', 1.2, 'pips'], ['EURGBP', 0.0001, 100000, 'GBP', 1.3, 'pips'],
  ['XAUUSD', 0.1, 100, 'USD', 1, 'pips'], ['XAGUSD', 0.01, 5000, 'USD', 1, 'pips'],
  ['US30', 1, 1, 'USD', 1, 'points'], ['NAS100', 1, 1, 'USD', 1, 'points'], ['SPX500', 1, 1, 'USD', 1, 'points'], ['GER40', 1, 1, 'EUR', 1.15, 'points'], ['UK100', 1, 1, 'GBP', 1.3, 'points'],
  ['ES', 0.25, 50, 'USD', 1, 'ticks'], ['NQ', 0.25, 20, 'USD', 1, 'ticks'], ['MES', 0.25, 5, 'USD', 1, 'ticks'], ['MNQ', 0.25, 2, 'USD', 1, 'ticks'],
  ['BTCUSD', 1, 1, 'USD', 1, 'points'], ['ETHUSD', 1, 1, 'USD', 1, 'points'],
].map(([symbol, pip, contract, quote, rate, unit]) => ({ symbol, pip, contract, quote, rate, unit }) as Instrument)

export const isFuture = (s: string) => ['ES', 'NQ', 'MES', 'MNQ'].includes(s)
export const pipValue = (i: Instrument, rate = i.rate) => i.pip * i.contract * rate

export function positionSize(o: { balance: number; riskPct: number; stop: number; rr: number; pipValue: number; step?: number }) {
  const step = o.step ?? 0.01, risk = o.balance * o.riskPct / 100
  if (!(o.stop > 0) || !(o.pipValue > 0) || !(risk > 0)) return null
  // Round down: rounding up would silently exceed the risk rule.
  const lots = Math.floor(risk / (o.stop * o.pipValue) / step + 1e-9) * step
  const actual = lots * o.stop * o.pipValue
  return { lots, risk: actual, wanted: risk, profit: actual * o.rr, pct: actual / o.balance * 100 }
}

export function dailyRisk(o: { balance: number; riskPct: number; limitPct: number; lost: number }) {
  const perTrade = o.balance * o.riskPct / 100, limit = o.balance * o.limitPct / 100, lost = Math.max(0, o.lost)
  const room = Math.max(0, limit - lost)
  const fit = (x: number) => perTrade > 0 ? Math.floor(x / perTrade + 1e-9) : 0
  return { perTrade, limit, room, max: fit(limit), left: fit(room), used: limit ? Math.min(1, lost / limit) : 0 }
}

export const PROP_TEMPLATES: Record<string, Omit<PropRules, 'firm'>> = {
  'two-step': { phase: 'evaluation', targetPct: 8, dailyLossPct: 5, maxLossPct: 10, trailing: false, minDays: 4, consistencyPct: 0, splitPct: 80 },
  'one-step': { phase: 'evaluation', targetPct: 10, dailyLossPct: 3, maxLossPct: 6, trailing: true, minDays: 3, consistencyPct: 0, splitPct: 80 },
  futures: { phase: 'evaluation', targetPct: 6, dailyLossPct: 2, maxLossPct: 4, trailing: true, minDays: 5, consistencyPct: 50, splitPct: 90 },
  funded: { phase: 'funded', targetPct: 0, dailyLossPct: 5, maxLossPct: 10, trailing: false, minDays: 0, consistencyPct: 0, splitPct: 80 },
}

/** Evaluates rules on closed trades only: floating losses are not visible to the journal. */
export function propStatus(a: Account, trades: Trade[], day: string) {
  const r = a.prop!, start = a.balance, ts = closedSorted(trades.filter(t => t.accountId === a.id))
  const maxLoss = start * r.maxLossPct / 100, dailyLimit = start * r.dailyLossPct / 100, target = start * r.targetPct / 100
  let eq = start, peak = start, breach: null | { rule: 'daily' | 'max'; day: string } = null
  const dayPnl = new Map<string, number>()
  for (const t of ts) {
    const d = tradeDay(t), p = (dayPnl.get(d) ?? 0) + t.pnl!
    dayPnl.set(d, p); eq += t.pnl!
    const floor = (r.trailing ? peak : start) - maxLoss
    if (!breach && maxLoss > 0 && eq <= floor) breach = { rule: 'max', day: d }
    if (!breach && dailyLimit > 0 && p <= -dailyLimit) breach = { rule: 'daily', day: d }
    peak = Math.max(peak, eq)
  }
  const profit = eq - start, floor = (r.trailing ? peak : start) - maxLoss, todayPnl = dayPnl.get(day) ?? 0
  const best = Math.max(0, ...dayPnl.values()), share = profit > 0 ? best / profit * 100 : 0
  const consistent = !r.consistencyPct || (profit > 0 && share <= r.consistencyPct)
  const targetHit = target > 0 && profit >= target - 1e-9, daysOk = dayPnl.size >= r.minDays
  return {
    equity: eq, profit, target, floor, room: Math.max(0, eq - floor), maxLoss, dailyLimit, todayPnl,
    dailyRoom: dailyLimit ? Math.max(0, dailyLimit + todayPnl) : Infinity,
    days: dayPnl.size, share, consistent, targetHit, daysOk, breach,
    state: breach ? 'breached' as const : targetHit && daysOk && consistent ? 'passed' as const : 'active' as const,
  }
}

export function rng(seed: number) { return () => { seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296 } }

/** Bootstrap: replays random draws of the trader's own R results against the firm's rules. */
export function monteCarlo(o: { rs: number[]; riskPct: number; targetPct: number; maxLossPct: number; dailyLossPct: number; trailing: boolean; perDay: number; maxTrades?: number; runs?: number; seed?: number }) {
  const { rs, runs = 2000, maxTrades = 300 } = o, rand = rng(o.seed ?? 7)
  let pass = 0, fail = 0
  const lengths: number[] = []
  if (!rs.length) return null
  for (let i = 0; i < runs; i++) {
    let eq = 0, peak = 0, day = 0
    for (let n = 1; n <= maxTrades; n++) {
      if ((n - 1) % o.perDay === 0) day = 0
      const x = rs[Math.floor(rand() * rs.length)] * o.riskPct
      eq += x; day += x
      if (eq <= (o.trailing ? peak : 0) - o.maxLossPct || (o.dailyLossPct > 0 && day <= -o.dailyLossPct)) { fail++; break }
      if (o.targetPct > 0 && eq >= o.targetPct) { pass++; lengths.push(n); break }
      peak = Math.max(peak, eq)
    }
  }
  lengths.sort((a, b) => a - b)
  return { pass: pass / runs, fail: fail / runs, open: 1 - (pass + fail) / runs, median: lengths[lengths.length >> 1] ?? null }
}

/** P&L of one day for one account, used by the daily stop banner. */
export const lossOn = (trades: Trade[], day: string) => Math.max(0, -(byDay(trades).get(day)?.pnl ?? 0))
