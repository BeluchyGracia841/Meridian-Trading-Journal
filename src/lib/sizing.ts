import { INSTRUMENTS, isFuture, type Instrument } from './risk'
import type { Direction, Settings } from './types'

/** Rough dollar value of one unit of a currency. Only starting points: the trader checks them once. */
const USD: Record<string, number> = { USD: 1, EUR: 1.15, GBP: 1.3, JPY: .0065, CAD: .72, CHF: 1.2, AUD: .66, NZD: .6 }
export const marketsOf = (s: Pick<Settings, 'calc'>): Instrument[] => [...INSTRUMENTS.filter(i => !s.calc?.own?.some(o => o.symbol === i.symbol)), ...(s.calc?.own ?? [])]
export const stepOf = (i: Instrument) => isFuture(i.symbol) || i.unit === 'ticks' ? 1 : .01
/** Value of one pip for one lot, in the currency of the account. `sure` when no exchange rate had to be guessed. */
export function pipWorth(i: Instrument, currency: string, price?: number): { value?: number; sure: boolean } {
  const raw = i.pip * i.contract, r2 = (n: number) => Math.round(n * 1e4) / 1e4
  if (i.quote === currency) return { value: r2(raw), sure: true }
  if (/^[A-Z]{6}$/.test(i.symbol) && i.symbol.startsWith(currency) && price && price > 0) return { value: r2(raw / price), sure: true }
  const a = USD[i.quote], b = USD[currency]
  return { value: a && b ? r2(raw * a / b) : undefined, sure: false }
}
/** Reads the direction from the entry and the stop, and turns prices into distances. */
export function fromPrices(i: Instrument, entry?: number, stop?: number, target?: number) {
  if (!entry || !stop || entry === stop) return undefined
  const direction: Direction = stop < entry ? 'long' : 'short', d = Math.abs(entry - stop), wrong = !!target && (direction === 'long' ? target <= entry : target >= entry)
  return { direction, stop: Math.round(d / i.pip * 100) / 100, rr: target && !wrong ? Math.round(Math.abs(target - entry) / d * 100) / 100 : undefined, wrong }
}
export interface SizeIn { risk: number; stop: number; pip: number; fee?: number; spread?: number; step: number }
/** What one lot loses at the stop, costs included. */
export const lotLoss = (o: Omit<SizeIn, 'risk'>) => (o.stop + (o.spread ?? 0)) * o.pip + (o.fee ?? 0)
/** Biggest size that stays under the risk. Always rounded down. */
export function sizeFor(o: SizeIn) {
  const one = lotLoss(o); if (!(o.stop > 0) || !(o.pip > 0) || !(o.risk > 0)) return undefined
  const lots = Math.round(Math.floor(o.risk / one / o.step + 1e-9) * o.step * 100) / 100
  return { lots, loss: lots * one }
}
/** Net result of a size closed at `r` times the stop distance. */
export const gainAt = (lots: number, r: number, o: Omit<SizeIn, 'risk'>) => lots * ((o.stop * r - (o.spread ?? 0)) * o.pip - (o.fee ?? 0))
/** Win rate from which the trade pays over time. */
export const needRate = (loss: number, gain: number) => gain > 0 && loss > 0 ? loss / (loss + gain) : undefined
/** Money blocked by the broker for the position. */
export const marginOf = (lots: number, price: number, i: Instrument, pip: number, leverage: number) => leverage > 0 ? lots * price * pip / i.pip / leverage : undefined

export type ExitPlan = 'one' | 'half' | 'thirds'
/** Closing in several parts: each share is rounded down, the last one takes what is left. */
export function exitsOf(kind: ExitPlan, lots: number, rr: number, o: Omit<SizeIn, 'risk'>) {
  const parts = (kind === 'one' ? [[rr, 1]] : kind === 'half' ? [[1, .5], [rr, .5]] : [[1, 1 / 3], [2, 1 / 3], [Math.max(rr, 3), 1 / 3]]) as [number, number][]
  let left = lots; const rows = parts.map(([r, share], k) => { const size = k === parts.length - 1 ? left : Math.floor(lots * share / o.step + 1e-9) * o.step; left = Math.round((left - size) * 100) / 100; return { r, lots: Math.round(size * 100) / 100, gain: gainAt(size, r, o) } })
  return { rows: rows.filter(x => x.lots > 0), split: rows.every(x => x.lots > 0), total: rows.reduce((a, x) => a + x.gain, 0), /** First part taken, the rest stopped at the entry. */ safe: rows[0].gain + (kind === 'one' ? 0 : rows.slice(1).reduce((a, x) => a + (x.lots ? gainAt(x.lots, 0, o) : 0), 0)) }
}
/** Decimals to show for a price of this market. */
export const decimals = (i: Instrument, entry?: number) => Math.min(5, Math.max((String(i.pip).split('.')[1] ?? '').length + (i.pip < 1 ? 1 : 0), (String(entry ?? '').split('.')[1] ?? '').length))
