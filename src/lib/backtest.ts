import type { BtTrade, Direction } from './types'
import { rng } from './risk'
import { mean, sum } from './stats'
import { parseCSV } from './csv'

export interface Candle { time: number; open: number; high: number; low: number; close: number }
export interface OpenPos { direction: Direction; entryTime: number; entry: number; stop: number; target: number }

/** Resolves a position on one candle. If stop and target are both touched, the stop is assumed first. */
export function stepPosition(p: OpenPos, c: Candle): BtTrade | null {
  const long = p.direction === 'long', risk = Math.abs(p.entry - p.stop)
  const done = (exit: number) => ({ ...p, exit, exitTime: c.time, r: (long ? exit - p.entry : p.entry - exit) / risk })
  if (long ? c.low <= p.stop : c.high >= p.stop) return done(long ? Math.min(p.stop, c.open) : Math.max(p.stop, c.open))
  if (long ? c.high >= p.target : c.low <= p.target) return done(p.target)
  return null
}
export const closeAt = (p: OpenPos, c: Candle): BtTrade => ({ ...p, exit: c.close, exitTime: c.time, r: (p.direction === 'long' ? c.close - p.entry : p.entry - c.close) / Math.abs(p.entry - p.stop) })

export function sma(x: number[], n: number) { let s = 0; return x.map((v, i) => { s += v; if (i >= n) s -= x[i - n]; return i >= n - 1 ? s / n : NaN }) }
export function rsi(x: number[], n: number) {
  let g = 0, l = 0
  return x.map((v, i) => {
    if (!i) return NaN
    const d = v - x[i - 1], up = Math.max(d, 0), dn = Math.max(-d, 0)
    if (i <= n) { g += up / n; l += dn / n; if (i < n) return NaN } else { g = (g * (n - 1) + up) / n; l = (l * (n - 1) + dn) / n }
    return l === 0 ? (g === 0 ? 50 : 100) : 100 - 100 / (1 + g / l)
  })
}
export function atr(c: Candle[], n = 14) {
  return sma(c.map((k, i) => i ? Math.max(k.high - k.low, Math.abs(k.high - c[i - 1].close), Math.abs(k.low - c[i - 1].close)) : k.high - k.low), n)
}

export type AutoStrategy = 'ma' | 'breakout' | 'rsi'
export interface AutoParams { strategy: AutoStrategy; fast: number; slow: number; atrMult: number; rr: number; cost: number; side: 'both' | Direction }

/** Signals use data up to bar i only; orders fill at the open of bar i+1, plus cost. */
export function runAuto(c: Candle[], p: AutoParams): BtTrade[] {
  const cl = c.map(k => k.close), f = sma(cl, p.fast), s = sma(cl, p.slow), rs = rsi(cl, p.fast), a = atr(c)
  const signal = (i: number): Direction | null => {
    if (p.strategy === 'ma') return f[i - 1] <= s[i - 1] && f[i] > s[i] ? 'long' : f[i - 1] >= s[i - 1] && f[i] < s[i] ? 'short' : null
    if (p.strategy === 'rsi') return rs[i - 1] < 30 && rs[i] >= 30 ? 'long' : rs[i - 1] > 70 && rs[i] <= 70 ? 'short' : null
    if (i < p.slow) return null
    const w = c.slice(i - p.slow, i)
    return cl[i] > Math.max(...w.map(k => k.high)) ? 'long' : cl[i] < Math.min(...w.map(k => k.low)) ? 'short' : null
  }
  const out: BtTrade[] = []
  let pos: OpenPos | null = null
  for (let i = 1; i < c.length; i++) {
    if (pos) { const t = stepPosition(pos, c[i]); if (t) { out.push(t); pos = null } }
    if (pos || i + 1 >= c.length || !(a[i] > 0)) continue
    const d = signal(i)
    if (!d || (p.side !== 'both' && d !== p.side)) continue
    const sg = d === 'long' ? 1 : -1, entry = c[i + 1].open + sg * p.cost, dist = a[i] * p.atrMult
    pos = { direction: d, entryTime: c[i + 1].time, entry, stop: entry - sg * dist, target: entry + sg * dist * p.rr }
  }
  if (pos) out.push(closeAt(pos, c[c.length - 1]))
  return out
}

export function btStats(ts: BtTrade[]) {
  const r = ts.map(t => t.r), w = r.filter(x => x > 0), l = r.filter(x => x < 0)
  let eq = 0, peak = 0, dd = 0
  const curve = r.map(x => { eq += x; peak = Math.max(peak, eq); dd = Math.max(dd, peak - eq); return eq })
  return { n: r.length, net: eq, winRate: r.length ? w.length / r.length : 0, avg: mean(r), pf: l.length ? sum(w) / -sum(l) : w.length ? Infinity : 0, dd, curve }
}

export function syntheticCandles(n = 1500, seed = 42): Candle[] {
  const r = rng(seed), out: Candle[] = []
  const gauss = () => Math.sqrt(-2 * Math.log(r() || 1e-9)) * Math.cos(2 * Math.PI * r())
  let p = 1.1, drift = 0, vol = 0.0006
  for (let i = 0; i < n; i++) {
    if (i % 90 === 0) { drift = (r() - 0.5) * 0.00025; vol = 0.0004 + r() * 0.0006 }
    const open = p; let hi = p, lo = p
    for (let k = 0; k < 8; k++) { p += drift / 8 + gauss() * vol / 2.8; hi = Math.max(hi, p); lo = Math.min(lo, p) }
    const x = (v: number) => Math.round(v * 1e5) / 1e5
    out.push({ time: 1735776000 + i * 3600, open: x(open), high: x(hi), low: x(lo), close: x(p) })
  }
  return out
}

/** Reads TradingView, MT4 and MT5 candle exports. Times without an offset are taken as UTC. */
export function parseCandles(text: string): Candle[] {
  const rows = parseCSV(text)
  if (!rows.length) return []
  const head = rows[0].map(h => h.toLowerCase().replace(/[<>]/g, '').trim())
  const hasHead = head.includes('open')
  const at = (n: string) => head.indexOf(n)
  const twoCol = !hasHead && /^\d{4}[.\-/]\d/.test(rows[0][0]) && /^\d{1,2}:\d{2}/.test(rows[0][1] ?? '')
  const o0 = twoCol ? 2 : 1
  const ix = hasHead ? { d: [at('date'), at('time'), at('datetime')].filter(i => i >= 0), o: at('open'), h: at('high'), l: at('low'), c: at('close') } : { d: twoCol ? [0, 1] : [0], o: o0, h: o0 + 1, l: o0 + 2, c: o0 + 3 }
  const map = new Map<number, Candle>()
  for (const r of hasHead ? rows.slice(1) : rows) {
    const raw = ix.d.map(i => r[i]).join(' ').trim()
    let time = /^\d{9,13}$/.test(raw) ? Number(raw) / (raw.length > 11 ? 1000 : 1) : NaN
    if (Number.isNaN(time)) {
      let s = raw.replace(/^(\d{4})[./](\d{1,2})[./](\d{1,2})/, (_, y, m, d) => `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`).replace(' ', 'T')
      if (!/(Z|[+-]\d{2}:?\d{2})$/.test(s.slice(10))) s += s.length > 10 ? 'Z' : ''
      time = Date.parse(s) / 1000
    }
    const [open, high, low, close] = [ix.o, ix.h, ix.l, ix.c].map(i => Number(r[i]))
    if ([time, open, high, low, close].every(Number.isFinite) && high >= low) map.set(Math.floor(time), { time: Math.floor(time), open, high, low, close })
  }
  return [...map.values()].sort((a, b) => a.time - b.time)
}
