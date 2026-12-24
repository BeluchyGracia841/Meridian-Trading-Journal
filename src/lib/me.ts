import { decisions } from './mind'
import { written } from './reviews'
import { streaks, type Book } from './routine'
import { cleanRun, slips } from './slips'
import { addDays, closedSorted, computeStats, groupBy, isClosed, parseDay, sum, today, weekStart } from './stats'
import type { Account, CheckIn, MistakeLog, Payout, Plan, Review, Settings, Trade, TradingPlan } from './types'

export interface MeIn { trades: Trade[]; checkins: CheckIn[]; plans: Plan[]; reviews: Review[]; mistakes: MistakeLog[]; payouts: Payout[]; accounts: Account[]; tplan: TradingPlan[]; book: Book }
/** How many things were written in the journal on each day. */
export function activity(x: MeIn): Map<string, number> {
  const m = new Map<string, number>(), add = (d?: string, n = 1) => { if (d) m.set(d.slice(0, 10), (m.get(d.slice(0, 10)) ?? 0) + n) }
  decisions(x.trades).forEach(t => add(t.openedAt)); x.checkins.forEach(c => add(c.date)); x.plans.forEach(p => add(p.date)); x.mistakes.forEach(s => add(s.date))
  x.book.days.forEach(d => { if (d.done.length || d.log?.some(l => l.done.length)) add(d.date) })
  return m
}
const off = (d: string) => [0, 6].includes(parseDay(d).getDay())
/** Weekdays in a row with something written. Weekends never break it, and today is not lost before it ends. */
export function journalRun(days: Map<string, number>, now = today()) {
  const first = [...days.keys()].sort()[0]; if (!first) return { now: 0, best: 0 }
  let run = 0, best = 0; for (let d = first; d <= now; d = addDays(d, 1)) { if (days.get(d)) { if (!off(d)) run++ } else if (!off(d) && d !== now) run = 0; best = Math.max(best, run) }
  return { now: run, best }
}
/** Weeks of a calendar, Monday first; days still to come are undefined. */
export function activityWeeks(days: Map<string, number>, n = 20, now = today()) {
  const w = weekStart(now); return Array.from({ length: n }, (_, i) => Array.from({ length: 7 }, (_, k) => { const day = addDays(w, (i - n + 1) * 7 + k); return { day, n: day > now ? undefined : days.get(day) ?? 0 } }))
}
export type BadgeId = 'plan' | 'trades50' | 'trades200' | 'run10' | 'run30' | 'reviews4' | 'reviews12' | 'clean10' | 'routine10' | 'passed' | 'payout' | 'checkins20'
export interface Badge { id: BadgeId; have: number; need: number; done: boolean }
/** Milestones that reward discipline. None of them pushes to trade more in one day or to win more. */
export function badges(x: MeIn, now = today()): Badge[] {
  const own = decisions(x.trades), run = journalRun(activity(x), now).best, rev = x.reviews.filter(written).length, b = (id: BadgeId, have: number, need: number) => ({ id, have: Math.min(have, need), need, done: have >= need })
  return [b('plan', x.tplan.length ? 1 : 0, 1), b('run10', run, 10), b('reviews4', rev, 4), b('checkins20', x.checkins.length, 20), b('clean10', own.length ? cleanRun(own, slips(x.trades, x.mistakes)).best : 0, 10), b('routine10', streaks(x.book, now).best, 10),
    b('trades50', own.filter(isClosed).length, 50), b('run30', run, 30), b('reviews12', rev, 12), b('trades200', own.filter(isClosed).length, 200), b('passed', x.accounts.filter(a => a.ended?.result === 'passed' || a.prop?.phase === 'funded').length, 1), b('payout', x.payouts.filter(p => p.kind === 'payout' && p.status === 'received').length, 1)]
}
/** The trader in a few figures, copies counted once. Best market and session need five trades. */
export function portrait(trades: Trade[], from?: string) {
  const ts = closedSorted(decisions(trades)).filter(x => !from || x.openedAt >= from), top = (g: ReturnType<typeof groupBy>) => g.filter(x => x.n >= 5 && x.avgR > 0).sort((a, b) => b.avgR - a.avgR)[0], judged = ts.filter(x => x.followedPlan !== undefined), held = ts.flatMap(x => x.closedAt ? [Math.max(0, (Date.parse(x.closedAt) - Date.parse(x.openedAt)) / 60000)] : []).sort((a, b) => a - b)
  return { s: computeStats(ts), market: top(groupBy(ts, x => x.pair)), session: top(groupBy(ts, x => x.session)), plan: judged.length ? sum(judged.map(x => x.followedPlan ? 1 : 0)) / judged.length : undefined, held: held.length ? held[held.length >> 1] : undefined, since: ts[0]?.openedAt.slice(0, 10) }
}
export const SAFE_DAYS = 30
/** What protects the journal, most important first. */
export function safety(p: { pass?: string; kind: string }, s: Pick<Settings, 'lastBackup' | 'lockMin'>, persisted: boolean, now = Date.now()) {
  return [{ id: 'backup' as const, ok: !!s.lastBackup && now - s.lastBackup < SAFE_DAYS * 86400000 }, { id: 'pass' as const, ok: !!p.pass }, { id: 'store' as const, ok: persisted }, { id: 'lock' as const, ok: !!p.pass && !!s.lockMin }]
}
