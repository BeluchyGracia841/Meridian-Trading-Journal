import { periodOf, shift, within, type Period } from './coach'
import { decisions } from './mind'
import { dayScore, history, type Book } from './routine'
import { slips } from './slips'
import { addDays, byDay, computeStats, isClosed, mean, today } from './stats'
import type { CheckIn, MistakeLog, Review, Trade } from './types'

export type AimKind = 'perDay' | 'slips' | 'plan' | 'routine'
export interface Aim { k: AimKind; n: number }
export interface ReviewSource { trades: Trade[]; mistakes: MistakeLog[]; checkins: CheckIn[]; book: Book }
export const reviewId = (p: Period) => `${p.kind}-${p.key}`
export const written = (r?: Review) => !!r && !!(r.well || r.wrong || r.lesson || r.goal || r.grade)

/** Was a measurable goal kept over a period? `value` is undefined while nothing can be measured. */
export function aimState(aim: Aim, p: Period, s: ReviewSource, now = today()): { value?: number; ok?: boolean } {
  const ts = decisions(within(s.trades, p)); let value: number | undefined
  if (aim.k === 'perDay') { const m = new Map<string, number>(); for (const x of ts) m.set(x.openedAt.slice(0, 10), (m.get(x.openedAt.slice(0, 10)) ?? 0) + 1); value = m.size ? Math.max(...m.values()) : undefined }
  else if (aim.k === 'slips') { const l = slips(s.trades, s.mistakes).filter(x => x.day >= p.from && x.day <= p.to); value = ts.length || l.length ? l.length : undefined }
  else if (aim.k === 'plan') { const l = ts.filter(x => isClosed(x) && x.followedPlan !== undefined); value = l.length ? Math.round(l.filter(x => x.followedPlan).length / l.length * 100) : undefined }
  else { const l = history(s.book, p.from, p.to, now); value = l.length ? Math.round(mean(l.map(d => d.score)) * 100) : undefined }
  return value === undefined ? {} : { value, ok: aim.k === 'perDay' || aim.k === 'slips' ? value <= aim.n : value >= aim.n }
}
/** One line per day with a trade, a mistake, a check-in or a routine. */
export function dayRows(p: Period, s: ReviewSource, now = today()) {
  const days = byDay(within(s.trades, p)), bad = slips(s.trades, s.mistakes), out: { day: string; n: number; net: number; slips: number; routine: number | null; mood?: number }[] = []
  for (let d = p.from; d <= p.to && d <= now; d = addDays(d, 1)) {
    const v = days.get(d), l = bad.filter(x => x.day === d).length, c = s.checkins.find(x => x.date === d), routine = dayScore(s.book, d, now), n = v ? decisions(v.trades).length : 0
    if (n || l || c || routine) out.push({ day: d, n, net: v?.pnl ?? 0, slips: l, routine, mood: c?.mood })
  }
  return out
}
/** Best and worst trade, day and market. The worst is only given when it is another one. */
export function extremes(ts: Trade[]) {
  const pick = <X,>(l: X[], v: (x: X) => number) => { const s = [...l].sort((a, b) => v(b) - v(a)); return { best: s[0], worst: s.length > 1 ? s.at(-1) : undefined } }, closed = decisions(ts).filter(isClosed), m = new Map<string, number>()
  for (const x of ts) if (isClosed(x)) m.set(x.pair, (m.get(x.pair) ?? 0) + x.pnl)
  return { trade: pick(closed, x => x.pnl), day: pick([...byDay(ts)].map(([day, v]) => ({ day, net: v.pnl })), x => x.net), market: pick([...m].map(([pair, net]) => ({ pair, net })), x => x.net) }
}
/** The latest periods, newest first, and how many were reviewed in a row. The current one only counts once written. */
export function reviewLog(reviews: Review[], kind: 'week' | 'month', n = 8, now = today()) {
  const by = new Map(reviews.filter(r => r.kind === kind).map(r => [r.period, r])), list: { p: Period; review?: Review }[] = []; let p = periodOf(kind, now)
  for (let i = 0; i < n; i++) { const r = by.get(p.key); list.push({ p, review: written(r) ? r : undefined }); p = shift(p, -1) }
  let streak = 0, q = periodOf(kind, now); if (!written(by.get(q.key))) q = shift(q, -1); while (written(by.get(q.key))) { streak++; q = shift(q, -1) }
  return { list, streak }
}
export const perAccount = (ts: Trade[]) => { const m = new Map<string, Trade[]>(); for (const x of ts) m.set(x.accountId, [...(m.get(x.accountId) ?? []), x]); return [...m].map(([id, l]) => ({ id, s: computeStats(l) })).filter(x => x.s.n).sort((a, b) => b.s.net - a.s.net) }
export const lessonsOf = (reviews: Review[], month: string) => reviews.filter(r => r.kind === 'week' && (r.period.startsWith(month) || addDays(r.period, 6).startsWith(month)) && written(r)).sort((a, b) => a.period.localeCompare(b.period))
