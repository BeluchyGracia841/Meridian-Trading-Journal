import type { Session, Trade } from './types'

export const pad = (n: number) => String(n).padStart(2, '0')
export const dayKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
export const today = () => dayKey(new Date())
export const parseDay = (s: string) => { const [y, m, d] = s.slice(0, 10).split('-').map(Number); return new Date(y, m - 1, d) }
export const addDays = (s: string, n: number) => { const d = parseDay(s); d.setDate(d.getDate() + n); return dayKey(d) }
export const weekStart = (s: string) => addDays(s, -((parseDay(s).getDay() + 6) % 7))
export const nowLocal = () => { const d = new Date(); return `${dayKey(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}` }

export const closeTime = (t: Trade) => t.closedAt || t.openedAt
export const tradeDay = (t: Trade) => closeTime(t).slice(0, 10)
export const isClosed = (t: Trade): t is Trade & { pnl: number } => typeof t.pnl === 'number'
export const outcome = (t: Trade) => !isClosed(t) ? 'open' : t.pnl > 0 ? 'win' : t.pnl < 0 ? 'loss' : 'be'
export const rOf = (t: Trade) => isClosed(t) && t.risk > 0 ? t.pnl / t.risk : undefined
export const closedSorted = (ts: Trade[]) => ts.filter(isClosed).sort((a, b) => closeTime(a).localeCompare(closeTime(b)) || a.id.localeCompare(b.id))
export const sum = (a: number[]) => a.reduce((x, y) => x + y, 0)
export const mean = (a: number[]) => a.length ? sum(a) / a.length : 0

const ZONES: [Session, string, number, number][] = [['New York', 'America/New_York', 8, 17], ['London', 'Europe/London', 8, 17], ['Tokyo', 'Asia/Tokyo', 9, 18]]
export function hourIn(tz: string, d: Date) {
  const p = new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(d)
  return Number(p.find(x => x.type === 'hour')!.value) + Number(p.find(x => x.type === 'minute')!.value) / 60
}
export function sessionAt(d: Date): Session {
  for (const [name, tz, a, b] of ZONES) { const h = hourIn(tz, d); if (h >= a && h < b) return name }
  return 'Off-hours'
}
export const MARKETS = ZONES.map(([name, tz, open, close]) => ({ name, tz, open, close })).reverse()

export interface Stats {
  n: number; wins: number; losses: number; be: number; net: number; winRate: number; grossWin: number; grossLoss: number
  profitFactor: number; avgWin: number; avgLoss: number; expectancy: number; avgR: number; maxDD: number
  bestDay: number; worstDay: number; winStreak: number; lossStreak: number; days: number; sharpe: number
}
export function computeStats(trades: Trade[]): Stats {
  const ts = closedSorted(trades)
  const pnl = ts.map(t => t.pnl!)
  const w = pnl.filter(x => x > 0), l = pnl.filter(x => x < 0)
  let eq = 0, peak = 0, maxDD = 0, ws = 0, ls = 0, winStreak = 0, lossStreak = 0
  for (const p of pnl) {
    eq += p; peak = Math.max(peak, eq); maxDD = Math.max(maxDD, peak - eq)
    ws = p > 0 ? ws + 1 : 0; ls = p < 0 ? ls + 1 : 0
    winStreak = Math.max(winStreak, ws); lossStreak = Math.max(lossStreak, ls)
  }
  const daily = [...byDay(ts).values()].map(d => d.pnl)
  const m = mean(daily), sd = daily.length > 1 ? Math.sqrt(sum(daily.map(x => (x - m) ** 2)) / (daily.length - 1)) : 0
  const grossWin = sum(w), grossLoss = -sum(l)
  return {
    n: ts.length, wins: w.length, losses: l.length, be: ts.length - w.length - l.length, net: sum(pnl),
    winRate: ts.length ? w.length / ts.length : 0, grossWin, grossLoss,
    profitFactor: grossLoss ? grossWin / grossLoss : grossWin ? Infinity : 0,
    avgWin: mean(w), avgLoss: mean(l), expectancy: mean(pnl), avgR: mean(ts.map(rOf).filter((x): x is number => x !== undefined)),
    maxDD, bestDay: daily.length ? Math.max(...daily) : 0, worstDay: daily.length ? Math.min(...daily) : 0,
    winStreak, lossStreak, days: daily.length, sharpe: sd ? (m / sd) * Math.sqrt(252) : 0,
  }
}
export function byDay(trades: Trade[]) {
  const m = new Map<string, { pnl: number; trades: Trade[] }>()
  for (const t of closedSorted(trades)) {
    const d = m.get(tradeDay(t)) ?? { pnl: 0, trades: [] }
    d.pnl += t.pnl!; d.trades.push(t); m.set(tradeDay(t), d)
  }
  return m
}
export function equityCurve(trades: Trade[], start = 0) {
  let eq = start, peak = start
  return [...byDay(trades)].map(([day, d]) => { eq += d.pnl; peak = Math.max(peak, eq); return { day, equity: eq, dd: eq - peak, pnl: d.pnl } })
}
export interface Group { key: string; n: number; net: number; winRate: number; avgR: number; pf: number }
export function groupBy(trades: Trade[], key: (t: Trade) => string | string[] | undefined): Group[] {
  const m = new Map<string, Trade[]>()
  for (const t of trades.filter(isClosed)) for (const k of [key(t) ?? []].flat()) m.set(k, [...(m.get(k) ?? []), t])
  return [...m].map(([k, ts]) => { const s = computeStats(ts); return { key: k, n: s.n, net: s.net, winRate: s.winRate, avgR: s.avgR, pf: s.profitFactor } }).sort((a, b) => b.net - a.net)
}
export const weekday = (t: Trade) => (parseDay(t.openedAt).getDay() + 6) % 7
export const hourOf = (t: Trade) => Number(t.openedAt.slice(11, 13))
export function rBuckets(trades: Trade[]) {
  const edges = [-Infinity, -2, -1, 0, 1, 2, 3, Infinity]
  const labels = ['≤ −2R', '−2 : −1R', '−1 : 0R', '0 : 1R', '1 : 2R', '2 : 3R', '≥ 3R']
  const rs = trades.map(rOf).filter((x): x is number => x !== undefined)
  // Losing buckets are (a, b], winning ones [a, b): a full −1R stop belongs to "−2 : −1R".
  return labels.map((label, i) => ({ label, negative: i < 3, n: rs.filter(r => i < 3 ? r > edges[i] && r <= edges[i + 1] && r < 0 || (i === 0 && r === -Infinity) : r >= edges[i] && r < edges[i + 1]).length }))
}

/** Fixed decimals with the separator of the language on screen. */
export function fx(n: number, digits: number) {
  const s = n.toFixed(digits)
  return typeof document !== 'undefined' && document.documentElement.lang === 'fr' ? s.replace('.', ',') : s
}
