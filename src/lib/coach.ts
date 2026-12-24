import type { Account, CheckIn, CoachReport, MistakeLog, Review, RoutineDay, Settings, Trade } from './types'
import { addDays, closedSorted, computeStats, dayKey, fx, groupBy, mean, parseDay, today, tradeDay, weekday, weekStart, type Stats } from './stats'
import { detectTilt, routineScore } from './psych'

export type PeriodKind = 'week' | 'month' | 'year'
export interface Period { kind: PeriodKind; key: string; from: string; to: string }
/** Key: Monday of the week, YYYY-MM or YYYY. */
export function periodOf(kind: PeriodKind, day: string): Period {
  if (kind === 'week') { const from = weekStart(day); return { kind, key: from, from, to: addDays(from, 6) } }
  if (kind === 'year') { const y = day.slice(0, 4); return { kind, key: y, from: `${y}-01-01`, to: `${y}-12-31` } }
  const d = parseDay(day)
  return { kind, key: day.slice(0, 7), from: `${day.slice(0, 7)}-01`, to: dayKey(new Date(d.getFullYear(), d.getMonth() + 1, 0)) }
}
export const shift = (p: Period, by: -1 | 1) => periodOf(p.kind, by < 0 ? addDays(p.from, -1) : addDays(p.to, 1))
export const within = (ts: Trade[], p: Period) => ts.filter(t => tradeDay(t) >= p.from && tradeDay(t) <= p.to)

/** Sub-periods for the chart: days of a week, weeks of a month, months of a year. */
export function slices(p: Period) {
  const out: { from: string; to: string }[] = []
  for (let from = p.from; from <= p.to;) {
    const end = p.kind === 'week' ? from : p.kind === 'month' ? addDays(weekStart(from), 6) : periodOf('month', from).to, to = end < p.to ? end : p.to
    out.push({ from, to }); from = addDays(to, 1)
  }
  return out
}

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']
const r2 = (n: number) => Math.round(n * 100) / 100
const brief = (s: Stats) => ({ trades: s.n, wins: s.wins, losses: s.losses, breakEven: s.be, net: r2(s.net), winRatePct: Math.round(s.winRate * 100), profitFactor: Number.isFinite(s.profitFactor) ? r2(s.profitFactor) : null, averageR: r2(s.avgR), expectancy: r2(s.expectancy), maxDrawdown: r2(s.maxDD), longestLosingStreak: s.lossStreak })
const table = (g: ReturnType<typeof groupBy>, n = 6) => (g.length > n ? [...g.slice(0, n / 2), ...g.slice(-n / 2)] : g).map(x => ({ name: x.key, trades: x.n, net: r2(x.net), winRatePct: Math.round(x.winRate * 100), averageR: r2(x.avgR) }))

export interface CoachSource { trades: Trade[]; accounts: Account[]; routines: RoutineDay[]; checkins: CheckIn[]; mistakes: MistakeLog[]; reviews: Review[]; settings: Settings }
/** What the AI receives: figures only. The trader's own texts are added when they ask for it; names of people and accounts never are. */
export function coachInput(src: CoachSource, p: Period, withNotes: boolean, now = today()) {
  const ts = closedSorted(within(src.trades, p)), inP = (d: string) => d >= p.from && d <= p.to, judged = ts.filter(t => t.followedPlan !== undefined)
  const tilt = detectTilt(ts), checks = src.checkins.filter(c => inP(c.date)), routine = src.routines.filter(r => inP(r.date))
  const avg = (k: 'sleep' | 'stress' | 'focus' | 'mood') => r2(mean(checks.map(c => c[k])))
  const clip = (s: string) => s.trim().slice(0, 400)
  return {
    lang: src.settings.lang, period: { kind: p.kind, from: p.from, to: p.to, finished: p.to < now }, currency: src.settings.currency,
    rules: { riskPerTradePct: src.settings.riskPct, dailyLossLimitPct: src.settings.dailyLossPct },
    stats: brief(computeStats(ts)), previous: brief(computeStats(within(src.trades, shift(p, -1)))),
    markets: table(groupBy(ts, t => t.pair)), sessions: table(groupBy(ts, t => t.session)), weekdays: table(groupBy(ts, t => DAYS[weekday(t)]), 7), emotions: table(groupBy(ts, t => t.emotion), 7),
    mistakes: table(groupBy(ts, t => t.mistakes)), mistakesLoggedAlone: src.mistakes.filter(m => inP(m.date)).length,
    ...(p.kind === 'year' ? { months: table(groupBy(ts, t => tradeDay(t).slice(0, 7)), 12) } : {}),
    discipline: {
      tradesJudged: judged.length, tradesOffPlan: judged.filter(t => !t.followedPlan).length,
      newTradeSoonAfterLoss: tilt.filter(x => x.kind === 'revenge').length, riskRaisedAfterLoss: tilt.filter(x => x.kind === 'size-up').length, daysWithFiveTradesOrMore: tilt.filter(x => x.kind === 'overload').length,
      routineDays: routine.length, routineAveragePct: Math.round(mean(routine.map(r => routineScore(r, src.settings.routine))) * 100),
    },
    ...(checks.length ? { checkInsOutOf5: { days: checks.length, sleep: avg('sleep'), stress: avg('stress'), focus: avg('focus'), mood: avg('mood') } } : {}),
    ...(withNotes ? { notes: [
      ...src.reviews.filter(r => inP(r.kind === 'month' ? `${r.period}-01` : r.period)).slice(-6).map(r => clip(`Review ${r.period}: + ${r.well} | - ${r.wrong} | lesson: ${r.lesson} | goal: ${r.goal}`)),
      ...ts.filter(t => t.after || t.notes).slice(-20).map(t => clip(`${tradeDay(t)} ${t.pair} ${r2(t.pnl!)}: ${[t.after, t.notes].filter(Boolean).join(' / ')}`)),
    ] } : {}),
  }
}
export type CoachInput = ReturnType<typeof coachInput>

const DAY_FR: Record<string, string> = { Monday: 'lundi', Tuesday: 'mardi', Wednesday: 'mercredi', Thursday: 'jeudi', Friday: 'vendredi', Saturday: 'samedi', Sunday: 'dimanche' }
/** The built-in analysis: fixed rules on the same figures, computed on the device, free and offline. */
export function localReport(i: CoachInput, money: (n: number) => string): CoachReport {
  const fr = i.lang === 'fr', t = (en: string, f: string) => fr ? f : en, s = i.stats, d = i.discipline, MIN = i.period.kind === 'week' ? 3 : 5
  const strengths: string[] = [], weaknesses: string[] = [], actions: string[] = []
  const R = (n: number) => `${fx(n, 2)}R`, solid = (g: CoachInput['markets']) => g.filter(x => x.trades >= MIN)
  const offPct = d.tradesJudged ? Math.round(d.tradesOffPlan / d.tradesJudged * 100) : 0
  if (d.tradesJudged >= MIN && offPct <= 10) strengths.push(t(`You followed your plan on ${100 - offPct}% of trades.`, `Tu as suivi ton plan sur ${100 - offPct} % des trades.`))
  if (d.tradesJudged >= MIN && offPct >= 20) { weaknesses.push(t(`${offPct}% of your trades were off plan.`, `${offPct} % de tes trades étaient hors plan.`)); actions.push(t('Write a plan for each trade before you enter it. No plan, no trade.', 'Écris un plan pour chaque trade avant d’entrer. Pas de plan, pas de trade.')) }
  const m = [...i.mistakes].filter(x => x.net < 0).sort((a, b) => a.net - b.net)[0]
  if (m) { weaknesses.push(t(`“${m.name}” is your costliest mistake: ${money(m.net)} over ${m.trades} trades.`, `« ${m.name} » est ton erreur la plus chère : ${money(m.net)} sur ${m.trades} trades.`)); actions.push(t(`Aim for zero trades tagged “${m.name}” next time.`, `Vise zéro trade marqué « ${m.name} » la prochaine fois.`)) }
  if (d.newTradeSoonAfterLoss) { weaknesses.push(t(`You re-entered within 30 minutes of a loss ${d.newTradeSoonAfterLoss} times.`, `Tu as repris un trade moins de 30 minutes après une perte ${d.newTradeSoonAfterLoss} fois.`)); actions.push(t('After a loss, wait 30 minutes before the next trade.', 'Après une perte, attends 30 minutes avant le trade suivant.')) }
  if (d.riskRaisedAfterLoss) { weaknesses.push(t(`You raised your risk after a loss ${d.riskRaisedAfterLoss} times.`, `Tu as augmenté ton risque après une perte ${d.riskRaisedAfterLoss} fois.`)); actions.push(t(`Keep risk at ${fx(i.rules.riskPerTradePct, 1)}% per trade, whatever the last result.`, `Garde ${fx(i.rules.riskPerTradePct, 1)} % de risque par trade, quel que soit le dernier résultat.`)) }
  const best = solid(i.markets)[0], worst = solid(i.markets).at(-1)
  if (best && best.net > 0) strengths.push(t(`${best.name} works for you: ${money(best.net)} over ${best.trades} trades.`, `${best.name} te réussit : ${money(best.net)} sur ${best.trades} trades.`))
  if (worst && worst.net < 0) { weaknesses.push(t(`${worst.name} costs you ${money(-worst.net)} over ${worst.trades} trades.`, `${worst.name} te coûte ${money(-worst.net)} sur ${worst.trades} trades.`)); actions.push(t(`Review your ${worst.name} trades before taking another one.`, `Relis tes trades sur ${worst.name} avant d’en reprendre un.`)) }
  const day = solid(i.weekdays).at(-1)
  if (day && day.net < 0 && i.period.kind !== 'week') weaknesses.push(t(`${day.name} is your weakest day: ${money(day.net)}.`, `Le ${DAY_FR[day.name]} est ton jour le plus faible : ${money(day.net)}.`))
  if (s.averageR > 0 && s.trades >= MIN) strengths.push(t(`Your average trade earns ${R(s.averageR)}.`, `Ton trade moyen rapporte ${R(s.averageR)}.`))
  if (d.routineDays && d.routineAveragePct >= 80) strengths.push(t(`Routine kept at ${d.routineAveragePct}%.`, `Routine tenue à ${d.routineAveragePct} %.`))
  else if (d.routineDays) actions.push(t(`Raise your routine from ${d.routineAveragePct}% to 80%.`, `Fais passer ta routine de ${d.routineAveragePct} % à 80 %.`))
  if (!actions.length) actions.push(t('Keep the same risk and the same rules.', 'Garde le même risque et les mêmes règles.'))
  const change = s.net - i.previous.net
  const headline = !s.trades ? t('No closed trades in this period.', 'Aucun trade clôturé sur cette période.')
    : s.net > 0 && offPct >= 20 ? t('A winning period, but discipline slipped.', 'Une période gagnante, mais la discipline a baissé.')
      : s.net > 0 ? t('A winning period.', 'Une période gagnante.')
        : s.net === 0 ? t('A flat period.', 'Une période neutre.')
          : offPct < 20 && !m ? t('A losing period, with your rules respected.', 'Une période perdante, mais tes règles ont été respectées.') : t('A losing period, partly avoidable.', 'Une période perdante, en partie évitable.')
  const summary = !s.trades ? t('Close or import trades to get a comment.', 'Clôture ou importe des trades pour obtenir un commentaire.') : [
    t(`${s.trades} trades, ${s.winRatePct}% winners, ${money(s.net)}.`, `${s.trades} trades, ${s.winRatePct} % de gagnants, ${money(s.net)}.`),
    i.previous.trades ? (change >= 0 ? t(`That is ${money(change)} better than the period before.`, `C’est ${money(change)} de mieux que la période précédente.`) : t(`That is ${money(-change)} less than the period before.`, `C’est ${money(-change)} de moins que la période précédente.`)) : '',
    s.trades < 20 ? t('The sample is small: treat these remarks as leads, not proof.', 'L’échantillon est petit : prends ces remarques comme des pistes, pas des preuves.') : '',
    i.period.finished ? '' : t('The period is not over yet.', 'La période n’est pas terminée.'),
  ].filter(Boolean).join(' ')
  return { headline, summary, strengths: strengths.slice(0, 3), weaknesses: weaknesses.slice(0, 3), actions: s.trades ? actions.slice(0, 3) : [], question: s.trades ? t('Which trade would you not take again, and why?', 'Quel trade ne reprendrais-tu pas, et pourquoi ?') : '' }
}

export type CoachError = 'not-configured' | 'bad-code' | 'busy' | 'refused' | 'failed' | 'offline'
/** False when the site has no server side, or its owner has not set a key. */
export async function coachReady() { try { const r = await fetch('/api/coach'); return r.ok && (await r.json()).ready === true } catch { return false } }
export async function askCoach(input: CoachInput, code: string): Promise<CoachReport> {
  let r: Response
  try { r = await fetch('/api/coach', { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-coach-code': encodeURIComponent(code) }, body: JSON.stringify(input) }) } catch { throw 'offline' satisfies CoachError }
  const b = await r.json().catch(() => ({}))
  if (!r.ok || !b.report) throw (['not-configured', 'bad-code', 'busy', 'refused'].includes(b.error) ? b.error : 'failed') as CoachError
  return b.report
}
