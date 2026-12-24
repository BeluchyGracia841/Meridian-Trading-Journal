import type { CheckIn, RoutineDay, Settings, Trade } from './types'
import { fx, addDays, closedSorted, closeTime, computeStats, groupBy, mean, outcome, tradeDay, weekday } from './stats'

export type TiltKind = 'revenge' | 'size-up' | 'overload'
export interface Tilt { trade: Trade; kind: TiltKind }
/** Looks for behaviour that usually follows a loss. Copied trades are ignored so one decision counts once. */
export function detectTilt(trades: Trade[]): Tilt[] {
  const ts = trades.filter(t => outcome(t) !== 'open' && !(t.copyGroup && !t.copyMaster)).sort((a, b) => a.openedAt.localeCompare(b.openedAt))
  const out: Tilt[] = [], perDay = new Map<string, number>()
  ts.forEach((t, i) => {
    const day = t.openedAt.slice(0, 10), lossesBefore = ts.slice(0, i).filter(p => tradeDay(p) === day && outcome(p) === 'loss' && closeTime(p) <= t.openedAt)
    const last = lossesBefore.sort((a, b) => closeTime(a).localeCompare(closeTime(b))).at(-1)
    if (last) {
      const gap = (Date.parse(t.openedAt) - Date.parse(closeTime(last))) / 60000
      if (gap <= 30) out.push({ trade: t, kind: 'revenge' })
      if (last.risk > 0 && t.risk > last.risk * 1.4) out.push({ trade: t, kind: 'size-up' })
    }
    const n = (perDay.get(day) ?? 0) + 1; perDay.set(day, n)
    if (n === 5) out.push({ trade: t, kind: 'overload' })
  })
  return out
}

export const routineScore = (r: RoutineDay | undefined, tasks: string[]) => tasks.length ? tasks.filter(x => r?.done.includes(x)).length / tasks.length : 0
/** 40 % plan followed, 40 % trades without mistakes, 20 % routine, over the last 30 days. */
export function disciplineScore(trades: Trade[], routines: RoutineDay[], s: Settings, day: string) {
  const from = addDays(day, -29), ts = closedSorted(trades).filter(t => tradeDay(t) >= from && tradeDay(t) <= day)
  const judged = ts.filter(t => t.followedPlan !== undefined), rs = routines.filter(r => r.date >= from && r.date <= day)
  const parts: [number, number][] = []
  if (judged.length) parts.push([0.4, judged.filter(t => t.followedPlan).length / judged.length])
  if (ts.length) parts.push([0.4, ts.filter(t => !t.mistakes.length).length / ts.length])
  if (rs.length) parts.push([0.2, mean(rs.map(r => routineScore(r, s.routine)))])
  const w = parts.reduce((a, [x]) => a + x, 0)
  return w ? Math.round(parts.reduce((a, [x, v]) => a + x * v, 0) / w * 100) : null
}
/** Average trade result on days with a good versus a poor check-in. */
export function readinessEdge(trades: Trade[], checkins: CheckIn[]) {
  const score = (c: CheckIn) => (c.sleep + c.focus + c.mood + (6 - c.stress)) / 4
  const m = new Map(checkins.map(c => [c.date, score(c)]))
  const pick = (f: (x: number) => boolean) => computeStats(trades.filter(t => { const s = m.get(t.openedAt.slice(0, 10)); return s !== undefined && f(s) }))
  return { good: pick(x => x >= 3.5), poor: pick(x => x < 3.5) }
}

export interface Insight { tone: 'good' | 'bad'; en: string; fr: string }
const DAYS = { en: ['Mondays', 'Tuesdays', 'Wednesdays', 'Thursdays', 'Fridays', 'Saturdays', 'Sundays'], fr: ['le lundi', 'le mardi', 'le mercredi', 'le jeudi', 'le vendredi', 'le samedi', 'le dimanche'] }
/** Rule-based observations. A slice needs at least 5 trades to be mentioned. */
export function insights(trades: Trade[], money: (n: number) => string): Insight[] {
  const out: Insight[] = [], MIN = 5
  const extremes = (g: ReturnType<typeof groupBy>) => { const k = g.filter(x => x.n >= MIN); return { best: k[0]?.net > 0 ? k[0] : undefined, worst: k.length > 1 && k[k.length - 1].net < 0 ? k[k.length - 1] : undefined } }
  const pct = (x: number) => `${Math.round(x * 100)} %`
  const p = extremes(groupBy(trades, t => t.pair)), d = extremes(groupBy(trades, t => String(weekday(t)))), s = extremes(groupBy(trades, t => t.session))
  if (p.best) out.push({ tone: 'good', en: `${p.best.key} is your strongest market: ${money(p.best.net)} over ${p.best.n} trades.`, fr: `${p.best.key} est ton meilleur marché : ${money(p.best.net)} sur ${p.best.n} trades.` })
  if (p.worst) out.push({ tone: 'bad', en: `${p.worst.key} costs you ${money(-p.worst.net)} over ${p.worst.n} trades. Consider pausing it.`, fr: `${p.worst.key} te coûte ${money(-p.worst.net)} sur ${p.worst.n} trades. Envisage une pause.` })
  if (d.worst) out.push({ tone: 'bad', en: `You lose money on ${DAYS.en[+d.worst.key]}: ${money(d.worst.net)}, ${pct(d.worst.winRate)} winners.`, fr: `Tu perds de l’argent ${DAYS.fr[+d.worst.key]} : ${money(d.worst.net)}, ${pct(d.worst.winRate)} de gagnants.` })
  if (s.best) out.push({ tone: 'good', en: `Your best session is ${s.best.key}, averaging ${fx(s.best.avgR, 2)}R per trade.`, fr: `Ta meilleure session est ${s.best.key}, avec ${fx(s.best.avgR, 2)}R en moyenne par trade.` })
  const plan = trades.filter(t => t.followedPlan === true), off = trades.filter(t => t.followedPlan === false)
  if (plan.length >= MIN && off.length >= MIN) {
    const a = computeStats(plan), b = computeStats(off)
    out.push({ tone: a.expectancy > b.expectancy ? 'good' : 'bad', en: `On plan you average ${money(a.expectancy)} per trade, off plan ${money(b.expectancy)}.`, fr: `En suivant ton plan : ${money(a.expectancy)} par trade en moyenne. Hors plan : ${money(b.expectancy)}.` })
  }
  const m = groupBy(trades, t => t.mistakes).filter(x => x.net < 0).at(-1)
  if (m) out.push({ tone: 'bad', en: `Trades tagged “${m.key}” total ${money(m.net)}. It is your costliest mistake.`, fr: `Les trades marqués « ${m.key} » totalisent ${money(m.net)}. C’est ton erreur la plus chère.` })
  return out
}
