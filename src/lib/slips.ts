import { isCopy } from './advisor'
import { decisions } from './mind'
import { addDays, closeTime, computeStats, groupBy, isClosed, outcome, today, tradeDay, weekStart } from './stats'
import type { MistakeLog, Trade } from './types'

export interface Slip { tag: string; day: string; time?: string; trade?: Trade; log?: MistakeLog }
/** Every mistake, from the page or from a trade, latest first. A copied trade is one decision. */
export function slips(trades: Trade[], logs: MistakeLog[]): Slip[] {
  return [...trades.filter(x => !isCopy(x)).flatMap(x => x.mistakes.map(tag => ({ tag, day: tradeDay(x), time: closeTime(x).slice(11, 16), trade: x }))), ...logs.map(log => ({ tag: log.tag, day: log.date, time: log.time, log }))]
    .sort((a, b) => b.day.localeCompare(a.day) || (b.time ?? '').localeCompare(a.time ?? ''))
}
export const within = <X extends { day: string }>(l: X[], from: string, to: string) => l.filter(s => s.day >= from && s.day <= to)
/** Trading days in a row without a mistake: now, and the longest run. A day without trade or note counts for nothing. */
export function cleanRun(trades: Trade[], l: Slip[]) {
  const bad = new Set(l.map(s => s.day)), days = [...new Set([...trades.map(tradeDay), ...bad])].sort()
  let run = 0, best = 0; for (const d of days) { run = bad.has(d) ? 0 : run + 1; best = Math.max(best, run) }
  return { now: run, best, days: days.length }
}
export function weeks(l: Slip[], n = 8, now = today()) { const w = weekStart(now); return Array.from({ length: n }, (_, i) => { const from = addDays(w, (i - n + 1) * 7); return { from, n: within(l, from, addDays(from, 6)).length } }) }

export interface SlipRow { tag: string; n: number; before?: number; last: string; trades: number; net: number; avgR: number }
/** One line per mistake over `days` days, compared with as many days before. Without `days`, everything. */
export function table(trades: Trade[], logs: MistakeLog[], days?: number, now = today()): SlipRow[] {
  const all = slips(trades, logs), from = days ? addDays(now, 1 - days) : '', cur = all.filter(s => s.day >= from), old = days ? within(all, addDays(from, -days), addDays(from, -1)) : []
  const ts = trades.filter(x => tradeDay(x) >= from), cash = new Map(groupBy(ts, x => x.mistakes).map(g => [g.key, g.net])), own = decisions(ts).filter(isClosed)
  return [...new Set(cur.map(s => s.tag))].map(tag => { const hit = own.filter(x => x.mistakes.includes(tag)); return { tag, n: cur.filter(s => s.tag === tag).length, before: days ? old.filter(s => s.tag === tag).length : undefined, last: cur.find(s => s.tag === tag)!.day, trades: hit.length, net: cash.get(tag) ?? 0, avgR: computeStats(hit).avgR } }).sort((a, b) => b.n - a.n || a.net - b.net)
}
/** Share of trades with a mistake in each group, leaving out groups too small to say anything. */
export function rateBy(trades: Trade[], key: (x: Trade) => string, min = 5) {
  const m = new Map<string, { n: number; bad: number }>(); for (const x of decisions(trades).filter(isClosed)) { const k = key(x), g = m.get(k) ?? { n: 0, bad: 0 }; g.n++; if (x.mistakes.length) g.bad++; m.set(k, g) }
  return [...m].filter(([, g]) => g.n >= min).map(([key, g]) => ({ key, n: g.n, rate: g.bad / g.n }))
}
/** Is a mistake more likely when the previous trade of the day was lost? */
export function afterLoss(trades: Trade[]) {
  const ts = decisions(trades).filter(isClosed).sort((a, b) => closeTime(a).localeCompare(closeTime(b))), g = { loss: { n: 0, bad: 0 }, other: { n: 0, bad: 0 } }
  for (const x of ts) { const prev = ts.filter(p => p !== x && tradeDay(p) === x.openedAt.slice(0, 10) && closeTime(p) <= x.openedAt).at(-1), k = prev && outcome(prev) === 'loss' ? g.loss : g.other; k.n++; if (x.mistakes.length) k.bad++ }
  if (g.loss.n < 5 || g.other.n < 5) return undefined
  return { loss: g.loss.bad / g.loss.n, other: g.other.bad / g.other.n, n: g.loss.n }
}
export const triggers = (l: Slip[]) => { const m = new Map<string, number>(); for (const s of l) if (s.log?.trigger) m.set(s.log.trigger, (m.get(s.log.trigger) ?? 0) + 1); return [...m].map(([label, value]) => ({ label, value })).sort((a, b) => b.value - a.value) }
/** Trades with at least one mistake against the clean ones. */
export function cleanGap(trades: Trade[]) { const own = decisions(trades).filter(isClosed); return { bad: computeStats(own.filter(x => x.mistakes.length)), clean: computeStats(own.filter(x => !x.mistakes.length)) } }
