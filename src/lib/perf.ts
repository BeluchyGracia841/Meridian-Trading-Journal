import { addDays, byDay, closedSorted, closeTime, computeStats, groupBy, hourOf, isClosed, parseDay, sum, tradeDay, weekday, type Group } from './stats'
import { EMOTIONS } from '../ui/emotions'
import type { Account, Payout, Strategy, Trade } from './types'

type T = (en: string, fr: string) => string
/** The period of the same length just before. */
export function before(from: string, to: string): [string, string] { const n = Math.round((parseDay(to).getTime() - parseDay(from).getTime()) / 86400000) + 1; return [addDays(from, -n), addDays(from, -1)] }
export const between = (ts: Trade[], from: string, to: string) => ts.filter(x => tradeDay(x) >= from && tradeDay(x) <= to)
export const months = (ts: Trade[]) => groupBy(ts, x => tradeDay(x).slice(0, 7)).sort((a, b) => a.key.localeCompare(b.key))
export const minutes = (x: Trade) => x.closedAt ? Math.max(0, Math.round((Date.parse(x.closedAt) - Date.parse(x.openedAt)) / 60000)) : undefined
export function lengthText(m: number, t: T) { return m < 60 ? `${m} min` : m < 1440 ? `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}` : `${Math.floor(m / 1440)} ${t('d', 'j')}${Math.floor(m % 1440 / 60) ? ` ${Math.floor(m % 1440 / 60)} h` : ''}` }
export const exitName = (k: NonNullable<Trade['exitBy']>, t: T) => ({ target: t('Target hit', 'Objectif touché'), stop: t('Stop hit', 'Stop touché'), be: t('Break-even', 'Sorti à zéro'), manual: t('Closed by hand', 'Fermé à la main') })[k]

/** Win rate and average R over the last `n` trades, at each trade. */
export function rolling(ts: Trade[], n = 20) {
  const l = closedSorted(ts), out: { day: string; win: number; r: number }[] = []
  for (let i = n; i <= l.length; i++) { const s = computeStats(l.slice(i - n, i)); out.push({ day: tradeDay(l[i - 1]), win: s.winRate, r: s.avgR }) }
  return out
}
export interface Point { day: string; y: number }
/** Running total per day, starting from zero the day before. */
export function running(ts: Trade[], value: (x: Trade) => number = x => x.pnl ?? 0): Point[] {
  const d = [...byDay(ts)]; if (!d.length) return []
  let y = 0; return [{ day: addDays(d[0][0], -1), y: 0 }, ...d.map(([day, v]) => ({ day, y: y += sum(v.trades.map(value)) }))]
}

export interface ScorePart { id: 'profit' | 'ratio' | 'win' | 'steady' | 'protect' | 'plan'; value: number; raw: number }
/** Six habits marked from 0 to 100 on fixed scales, and their average. Needs ten closed trades. */
export function score(ts: Trade[]) {
  const s = computeStats(ts); if (s.n < 10) return null
  const at = (v: number, lo: number, hi: number) => Math.round(Math.max(0, Math.min(1, (v - lo) / (hi - lo))) * 100), pf = Math.min(s.profitFactor, 9.99), ratio = s.avgLoss ? s.avgWin / -s.avgLoss : s.avgWin ? 9.99 : 0, share = s.net > 0 ? Math.max(0, s.bestDay) / s.net : 1, rec = s.maxDD ? s.net / s.maxDD : s.net > 0 ? 9.99 : 0, judged = ts.filter(x => isClosed(x) && x.followedPlan !== undefined), kept = judged.length ? judged.filter(x => x.followedPlan).length / judged.length : null
  const parts: ScorePart[] = [{ id: 'profit', value: at(pf, .5, 2), raw: pf }, { id: 'ratio', value: at(ratio, .5, 2), raw: ratio }, { id: 'win', value: at(s.winRate, .2, .6), raw: s.winRate }, { id: 'steady', value: s.net > 0 ? at(1 - share, .2, .8) : 0, raw: share }, { id: 'protect', value: at(rec, 0, 3), raw: rec }, ...(kept === null ? [] : [{ id: 'plan' as const, value: Math.round(kept * 100), raw: kept }])]
  return { total: Math.round(sum(parts.map(p => p.value)) / parts.length), parts }
}

/** First, second or later entry of its day. Copies share the rank of their original. */
export function ranks(ts: Trade[]) {
  const m = new Map<string, Set<string>>(); for (const x of ts) { const d = x.openedAt.slice(0, 10); m.set(d, (m.get(d) ?? new Set()).add(`${x.openedAt} ${x.pair}`)) }
  const at = new Map([...m].map(([d, v]) => [d, [...v].sort()])); return (x: Trade) => at.get(x.openedAt.slice(0, 10))!.indexOf(`${x.openedAt} ${x.pair}`)
}
export type Dim = 'pair' | 'strategy' | 'account' | 'session' | 'direction' | 'weekday' | 'hour' | 'month' | 'length' | 'rank' | 'plan' | 'grade' | 'exit' | 'emotion' | 'mistake'
export interface DimCtx { accounts: Account[]; strategies: Strategy[]; weekdays: string[]; t: T }
export const dimName = (d: Dim, t: T) => ({ pair: t('Market', 'Marché'), strategy: t('Strategy', 'Stratégie'), account: t('Account', 'Compte'), session: t('Session', 'Session'), direction: t('Direction', 'Direction'), weekday: t('Day of the week', 'Jour de la semaine'), hour: t('Hour of entry', 'Heure d’entrée'), month: t('Month', 'Mois'), length: t('Time in the trade', 'Durée du trade'), rank: t('Trade number in the day', 'Rang du trade dans la journée'), plan: t('Plan followed', 'Plan suivi'), grade: t('Setup quality', 'Qualité du setup'), exit: t('How it ended', 'Fin du trade'), emotion: t('Emotion', 'Émotion'), mistake: t('Mistake', 'Erreur') })[d]
/** Results grouped by one aspect. Ordered aspects (hours, days, lengths) keep their natural order. */
export function breakdown(ts: Trade[], d: Dim, c: DimCtx): Group[] {
  const { t } = c, name = new Map([...c.accounts, ...c.strategies].map(x => [x.id, x.name])), L = [t('Under 15 min', 'Moins de 15 min'), '15 – 60 min', '1 – 4 h', '4 – 24 h', t('Over a day', 'Plus d’un jour')], N = [t('1st trade', '1er trade'), t('2nd', '2e'), t('3rd', '3e'), t('4th and later', '4e et plus')], rank = d === 'rank' ? ranks(ts) : () => 0
  const len = (x: Trade) => { const m = minutes(x); return m === undefined ? undefined : L[m < 15 ? 0 : m < 60 ? 1 : m < 240 ? 2 : m < 1440 ? 3 : 4] }
  const key: Record<Dim, (x: Trade) => string | string[] | undefined> = {
    pair: x => x.pair, strategy: x => name.get(x.strategyId!) ?? t('No strategy', 'Sans stratégie'), account: x => name.get(x.accountId) ?? '–', session: x => x.session === 'Off-hours' ? t('Off-hours', 'Hors session') : x.session, direction: x => x.direction === 'long' ? 'Long' : 'Short',
    weekday: x => c.weekdays[weekday(x)], hour: x => `${String(hourOf(x)).padStart(2, '0')} h`, month: x => tradeDay(x).slice(0, 7), length: len, rank: x => N[Math.min(3, rank(x))], plan: x => x.followedPlan === undefined ? undefined : x.followedPlan ? t('In the plan', 'Dans le plan') : t('Outside the plan', 'Hors plan'),
    grade: x => x.grade, exit: x => x.exitBy && exitName(x.exitBy, t), emotion: x => x.emotion && t(...EMOTIONS[x.emotion]), mistake: x => x.mistakes,
  }
  const g = groupBy(ts, key[d]), order = { weekday: c.weekdays, length: L, rank: N, grade: ['A', 'B', 'C'] }[d as string]
  return order ? g.sort((a, b) => order.indexOf(a.key) - order.indexOf(b.key)) : d === 'hour' || d === 'month' ? g.sort((a, b) => a.key.localeCompare(b.key)) : g
}

/** Money that moves the balance of an account: results, withdrawals, deposits and corrections, day by day. */
export function balanceLine(a: Account, trades: Trade[], payouts: Payout[]): Point[] {
  const m = new Map<string, number>(), add = (d: string, n: number) => m.set(d, (m.get(d) ?? 0) + n), split = (a.prop?.splitPct || 100) / 100
  for (const x of trades) if (x.accountId === a.id && isClosed(x)) add(tradeDay(x), x.pnl)
  for (const p of payouts) if (p.accountId === a.id && p.kind === 'payout' && (a.prop || p.status === 'received')) add(p.date, -p.amount / split)
  if (!a.prop) for (const v of a.moves ?? []) add(v.date, v.amount)
  const d = [...m].sort((x, y) => x[0].localeCompare(y[0])); if (!d.length) return []
  let y = a.balance; return [{ day: addDays(d[0][0], -1), y }, ...d.map(([day, n]) => ({ day, y: y += n }))]
}
export const lastTrade = (ts: Trade[]) => ts.reduce((m, x) => closeTime(x) > m ? closeTime(x) : m, '').slice(0, 10) || undefined
