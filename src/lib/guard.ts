import { isCopy, type Line } from './advisor'
import { currenciesOf } from './news'
import { rng } from './risk'
import { closedSorted, fx, isClosed, outcome, rOf, sum, tradeDay, weekStart } from './stats'
import type { CheckIn, PlanRules, Settings, Trade } from './types'

type T = (en: string, fr: string) => string
export interface Limit { lost: number; limit: number; used: number; room: number }
/** Net loss over the days given, against a limit in % of the balance. No limit: undefined. */
export function limitOf(ts: Trade[], from: string, to: string, balance: number, pct?: number): Limit | undefined {
  if (!pct || !(balance > 0)) return undefined
  const lost = Math.max(0, -sum(ts.filter(x => isClosed(x) && tradeDay(x) >= from && tradeDay(x) <= to).map(x => x.pnl!))), limit = balance * pct / 100
  return { lost, limit, used: lost / limit, room: Math.max(0, limit - lost) }
}
/** Fall from the highest balance reached by trading. Payouts are not losses, so they are left out. */
export function drawdown(ts: Trade[], start: number) {
  let eq = start, peak = start; for (const x of closedSorted(ts)) { eq += x.pnl!; peak = Math.max(peak, eq) }
  return { money: peak - eq, pct: peak > 0 ? (peak - eq) / peak * 100 : 0 }
}
/** Losses in a row, up to the latest closed trade. */
export function losingRun(ts: Trade[]) { let n = 0; for (const x of closedSorted(ts).reverse()) { if (x.pnl! < 0) n++; else if (x.pnl! > 0) break } return n }

export interface GuardIn { trades: Trade[]; everything: Trade[]; start: number; balance: number; day: string; settings: Pick<Settings, 'riskPct' | 'dailyLossPct' | 'limits'>; rules?: PlanRules; checkin?: CheckIn; propRoom?: number; money: (n: number) => string; t: T }
/** One answer for "may I trade now?", with its reasons. `trades` are those of the account, `everything` those of the journal. */
export function guard(g: GuardIn) {
  const { trades: ts, day, settings: s, balance: b, t, money, rules } = g, stop: Line[] = [], slow: Line[] = []
  const limits = { day: limitOf(ts, day, day, b, s.dailyLossPct), week: limitOf(ts, weekStart(day), day, b, s.limits?.week), month: limitOf(ts, `${day.slice(0, 7)}-01`, day, b, s.limits?.month) }
  const open = ts.filter(x => !isClosed(x)), openRisk = sum(open.map(x => x.risk)), dd = drawdown(ts, g.start), run = losingRun(ts), today = g.everything.filter(x => !isCopy(x) && x.openedAt.startsWith(day)), lostToday = today.filter(x => outcome(x) === 'loss').length
  const rooms = [limits.day?.room, limits.week?.room, limits.month?.room, g.propRoom].filter((x): x is number => x !== undefined), room = Math.max(0, Math.min(b, ...rooms) - openRisk)
  const bad = (en: string, fr: string) => stop.push({ tone: 'bad', text: t(en, fr) }), warn = (en: string, fr: string) => slow.push({ tone: 'warn', text: t(en, fr) })
  const names = { day: [t('today', 'aujourd’hui'), t('your daily limit', 'ta limite du jour')], week: [t('this week', 'cette semaine'), t('your weekly limit', 'ta limite de la semaine')], month: [t('this month', 'ce mois-ci'), t('your monthly limit', 'ta limite du mois')] }
  for (const k of ['day', 'week', 'month'] as const) {
    const l = limits[k]; if (!l) continue; const [when, what] = names[k]
    if (l.used >= 1 - 1e-9) bad(`${money(l.lost)} lost ${when}: ${what} is reached.`, `${money(l.lost)} perdus ${when} : ${what} est atteinte.`)
    else if (l.used >= .5) warn(`${Math.round(l.used * 100)}% of ${what} is used.`, `${Math.round(l.used * 100)} % de ${what} est consommée.`)
  }
  if (g.propRoom !== undefined && g.propRoom <= 0) bad('The limit of your prop firm is reached.', 'La limite de ta prop firm est atteinte.')
  if (rules?.maxLosses && lostToday >= rules.maxLosses) bad(`${lostToday} losses today: your plan says stop.`, `${lostToday} perte${lostToday > 1 ? 's' : ''} aujourd’hui : ton plan dit stop.`)
  if (rules?.maxTrades && today.length >= rules.maxTrades) bad(`${today.length} trades today: that is the most your plan allows.`, `${today.length} trade${today.length > 1 ? 's' : ''} aujourd’hui : c’est le maximum de ton plan.`)
  if (!stop.length && openRisk > 0 && room <= 0) bad('Your open positions already use all the loss you allow yourself.', 'Tes positions ouvertes utilisent déjà toute la perte que tu t’autorises.')
  const bare = open.filter(x => !x.stop).length; if (bare) warn(`${bare} open position${bare > 1 ? 's have' : ' has'} no stop in the journal.`, `${bare} position${bare > 1 ? 's ouvertes n’ont' : ' ouverte n’a'} pas de stop dans le journal.`)
  if (run >= 3) warn(`${run} losses in a row. Cut your size until the next win.`, `${run} pertes d’affilée. Réduis ta taille jusqu’au prochain gain.`)
  if (dd.pct >= 4) warn(`You are ${fx(dd.pct, 1)}% below your highest balance.`, `Tu es ${fx(dd.pct, 1)} % sous ton plus haut solde.`)
  const c = g.checkin, tired = !!c && (c.sleep <= 2 || c.stress >= 4); if (c && tired) warn(c.sleep <= 2 ? 'You slept badly. Trade smaller, or take the day off.' : 'Your stress is high. Trade smaller, or take the day off.', c.sleep <= 2 ? 'Tu as mal dormi. Trade plus petit, ou prends ta journée.' : 'Ton stress est élevé. Trade plus petit, ou prends ta journée.')
  const factor = Math.min(dd.pct >= 8 ? .25 : dd.pct >= 4 ? .5 : 1, run >= 3 || tired ? .5 : 1), light = stop.length ? 'stop' as const : slow.length ? 'slow' as const : 'go' as const
  return { light, reasons: [...stop, ...slow], limits, open, openRisk, dd, run, room, factor, risk: stop.length ? 0 : Math.max(0, Math.min(b * s.riskPct / 100 * factor, room)) }
}
/** Currencies shared by at least two open positions: they can lose together. */
export function shared(open: Trade[]) {
  const m = new Map<string, Trade[]>(); for (const x of open) for (const c of new Set(currenciesOf(x.pair))) m.set(c, [...(m.get(c) ?? []), x])
  return [...m].filter(([, v]) => v.length > 1).map(([currency, v]) => ({ currency, n: v.length, risk: sum(v.map(x => x.risk)) })).sort((a, b) => b.risk - a.risk)
}
/** Was the size kept, and was the stop kept, over the latest trades? */
export function sizeAudit(ts: Trade[], balance: number, riskPct: number, last = 50) {
  const l = closedSorted(ts).filter(x => x.risk > 0).slice(-last), pct = l.map(x => x.risk / balance * 100), beyond = l.filter(x => rOf(x)! < -1.1)
  if (!l.length || !(balance > 0)) return null
  return { n: l.length, avg: sum(pct) / l.length, max: Math.max(...pct), over: pct.filter(p => p > riskPct * 1.05).length, beyond: beyond.length, extra: sum(beyond.map(x => -x.pnl! - x.risk)) }
}
/** Win rate needed to break even with the trader's own average win and loss. */
export function breakEven(ts: Trade[]) {
  const w = ts.filter(x => outcome(x) === 'win'), l = ts.filter(x => outcome(x) === 'loss'); if (!w.length || !l.length) return null
  const ratio = (sum(w.map(x => x.pnl!)) / w.length) / (-sum(l.map(x => x.pnl!)) / l.length)
  return { ratio, needed: 1 / (1 + ratio), actual: w.length / (w.length + l.length), n: w.length + l.length }
}
/** Replays random draws of the trader's own results, compounded. The past does not promise the future. */
export function forecast(o: { rs: number[]; riskPct: number; trades?: number; runs?: number; seed?: number }) {
  const { rs, trades = 100, runs = 1000 } = o, rand = rng(o.seed ?? 11), ends: number[] = [], falls: number[] = []; if (!rs.length) return null
  for (let i = 0; i < runs; i++) {
    let eq = 1, peak = 1, fall = 0
    for (let n = 0; n < trades; n++) { eq = Math.max(0, eq * (1 + rs[Math.floor(rand() * rs.length)] * o.riskPct / 100)); peak = Math.max(peak, eq); fall = Math.max(fall, 1 - eq / peak) }
    ends.push(eq - 1); falls.push(fall)
  }
  ends.sort((a, b) => a - b); const at = (p: number) => ends[Math.floor(p * (runs - 1))]
  return { mid: at(.5), low: at(.1), high: at(.9), fall10: falls.filter(x => x >= .1).length / runs, fall20: falls.filter(x => x >= .2).length / runs }
}
