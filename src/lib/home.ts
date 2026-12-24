import { dueNotes } from './academy'
import { tradeGaps } from './journal'
import type { Limit } from './guard'
import { decisions } from './mind'
import { dayScore, type Book } from './routine'
import { addDays, isClosed, weekStart } from './stats'
import type { CheckIn, Lesson, Plan, Review, Trade, TradingPlan } from './types'

type T = (en: string, fr: string) => string
export interface Todo { id: string; text: string; to: string; done: boolean }
export interface DayIn { day: string; hour: number; trades: Trade[]; plans: Plan[]; checkins: CheckIn[]; lessons: Lesson[]; reviews: Review[]; tplan?: TradingPlan; book: Book; strategies: boolean; t: T }
/** What is left to do today, in the order of a trading day. Only what applies is listed. */
export function myDay(i: DayIn): Todo[] {
  const { day, t } = i, out: Todo[] = [], c = i.checkins.find(x => x.date === day), r = dayScore(i.book, day, day), add = (id: string, done: boolean, to: string, en: string, fr: string) => { out.push({ id, done, to, text: t(en, fr) }) }, s = (n: number) => n > 1 ? 's' : ''
  add('state', !!c, '/psychology', 'Check in: sleep, focus, mood, stress', 'Faire le point : sommeil, concentration, humeur, stress')
  if (r !== null) add('routine', r >= 1, '/routine', r >= 1 ? 'Routine done' : `Finish my routine (${Math.round(r * 100)}%)`, r >= 1 ? 'Routine faite' : `Terminer ma routine (${Math.round(r * 100)} %)`)
  if (i.tplan) add('read', i.tplan.readOn === day, '/plan', 'Read my trading plan again', 'Relire mon plan de trading')
  const today = i.plans.filter(p => p.date === day), wait = today.filter(p => p.status === 'planned').length, late = i.plans.filter(p => p.status === 'planned' && p.date < day).length
  add('plan', today.length > 0, '/planner', today.length ? `${today.length} idea${s(today.length)} planned, ${wait} waiting` : 'Plan my trades of the day', today.length ? `${today.length} idée${s(today.length)} prévue${s(today.length)}, ${wait} en attente` : 'Prévoir mes trades du jour')
  if (late) add('late', false, '/planner', `Sort ${late} idea${s(late)} from past days`, `Trier ${late} idée${s(late)} des jours passés`)
  const own = decisions(i.trades), open = own.filter(x => !isClosed(x) && x.openedAt.slice(0, 10) < day).length, holes = own.filter(x => isClosed(x) && x.openedAt.slice(0, 10) >= addDays(day, -6) && tradeGaps(x, i.strategies).length).length
  if (open) add('open', false, '/journal', `Update ${open} open trade${s(open)}`, `Mettre à jour ${open} trade${s(open)} ouvert${s(open)}`)
  if (holes) add('gaps', false, '/journal', `Complete ${holes} trade${s(holes)} of the last 7 days`, `Compléter ${holes} trade${s(holes)} des 7 derniers jours`)
  const notes = dueNotes(i.lessons, day).length; if (notes) add('notes', false, '/education', `Recall ${notes} note${s(notes)}`, `Réviser ${notes} note${s(notes)}`)
  if (i.hour >= 17 || c?.evening) add('evening', !!c?.evening, '/psychology', 'Look back on the day', 'Faire le bilan de la journée')
  const wd = new Date(`${day}T12:00`).getDay(), wk = weekStart(day); if (wd === 6 || wd === 0) add('review', i.reviews.some(x => x.kind === 'week' && x.period === wk), '/weekly', 'Write my weekly review', 'Écrire mon bilan de semaine')
  return out
}
/** The loss limit most used, to show the one that matters. */
export function closestLimit(l: Record<'day' | 'week' | 'month', Limit | undefined>) { return (['day', 'week', 'month'] as const).flatMap(k => l[k] ? [{ k, ...l[k] }] : []).sort((a, b) => b.used - a.used)[0] }
