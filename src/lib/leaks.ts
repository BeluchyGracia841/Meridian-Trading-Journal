import { byOpenDay, checkTrade, mistakeTip, ruleName, ruleTip, type Ctx, type RuleId } from './advisor'
import { decisions } from './mind'
import { detectTilt, type TiltKind } from './psych'
import { computeStats, isClosed, mean, rOf, sum } from './stats'
import type { Trade } from './types'

type T = (en: string, fr: string) => string
/** A habit is named by a prefix: m: mistake tag, r: plan rule, t: sign of tilt, p: market, off: outside the plan. */
export const leakName = (id: string, t: T) => {
  const k = id.slice(2)
  if (id === 'off') return t('Trades outside the plan', 'Trades hors plan')
  if (id.startsWith('m:')) return k
  if (id.startsWith('r:')) return ruleName(k as RuleId, t)
  if (id.startsWith('p:')) return t(`Trades on ${k}`, `Trades sur ${k}`)
  return { revenge: t('Back in within 30 min of a loss', 'Reprise moins de 30 min après une perte'), 'size-up': t('Bigger risk after a loss', 'Risque augmenté après une perte'), overload: t('Five trades or more in a day', 'Cinq trades ou plus dans la journée') }[k as TiltKind] ?? k
}
export const leakTip = (id: string, t: T) => {
  const k = id.slice(2)
  if (id === 'off') return t('Write the plan first. No plan, no trade.', 'Écris d’abord le plan. Pas de plan, pas de trade.')
  if (id.startsWith('m:')) return mistakeTip(k, t)
  if (id.startsWith('r:')) return ruleTip(k as RuleId, t)
  if (id.startsWith('p:')) return t(`Leave ${k} aside for 20 trades, then compare.`, `Laisse ${k} de côté pendant 20 trades, puis compare.`)
  return { revenge: t('After a loss, leave the screen for 30 minutes.', 'Après une perte, quitte l’écran pendant 30 minutes.'), 'size-up': t('Keep the same risk, whatever the last result.', 'Garde le même risque, quel que soit le dernier résultat.'), overload: t('Set a number of trades per day in your plan, and stop there.', 'Fixe un nombre de trades par jour dans ton plan, et arrête-toi là.') }[k as TiltKind] ?? ''
}
/** Every closed decision, sorted by the habits it shows. */
export function habitsOf(ts: Trade[], c: Ctx) {
  const own = decisions(ts).filter(isClosed), day = byOpenDay(c.trades), m = new Map<string, Set<Trade>>(), add = (id: string, x: Trade) => { const s = m.get(id); if (s) s.add(x); else m.set(id, new Set([x])) }
  for (const x of own) {
    x.mistakes.forEach(k => add(`m:${k}`, x)); if (x.followedPlan === false) add('off', x); add(`p:${x.pair}`, x)
    if (c.plan) checkTrade(x, c, day).forEach(b => add(`r:${b.rule}`, x))
  }
  detectTilt(own).forEach(x => add(`t:${x.kind}`, x.trade))
  return { own, habits: m }
}
export interface Leak { id: string; n: number; avgR: number; restR: number; lostR: number; money: number; total: number; share: number }
/** Habits whose trades do worse than all the others, the most expensive first. `money` counts every copied account. */
export function leaks(ts: Trade[], c: Ctx, min = 4): Leak[] {
  const { own, habits } = habitsOf(ts, c), group = new Map<string, number>(); for (const x of ts) if (x.copyGroup && isClosed(x)) group.set(x.copyGroup, (group.get(x.copyGroup) ?? 0) + x.pnl)
  const cash = (x: Trade) => x.copyGroup ? group.get(x.copyGroup) ?? 0 : x.pnl!, total = sum(own.map(cash)), avg = (l: Trade[]) => mean(l.map(rOf).filter((n): n is number => n !== undefined)), out: Leak[] = []
  for (const [id, set] of habits) {
    const l = [...set], rest = own.filter(x => !set.has(x)); if (l.length < min || rest.length < min) continue
    const avgR = avg(l), restR = avg(rest); if (avgR >= restR || -avgR * l.length < .5) continue
    out.push({ id, n: l.length, avgR, restR, lostR: -avgR * l.length, money: sum(l.map(cash)), total, share: l.length / own.length })
  }
  return out.sort((a, b) => b.lostR - a.lostR)
}
export const GAINED = 20
/** Progress on the habit chosen: trades opened since, repeats, and how often it came up before. */
export function progress(id: string, since: string, ts: Trade[], c: Ctx) {
  const { own, habits } = habitsOf(ts, c), hit = habits.get(id) ?? new Set<Trade>(), l = own.sort((a, b) => a.openedAt.localeCompare(b.openedAt)), after = l.filter(x => x.openedAt >= since), before = l.filter(x => x.openedAt < since).slice(-50)
  let clean = 0; for (const x of [...after].reverse()) { if (hit.has(x)) break; clean++ }
  const count = (a: Trade[]) => a.filter(x => hit.has(x)).length
  return { n: after.length, hits: count(after), clean, done: clean >= GAINED, before: before.length ? count(before) / before.length : 0, now: after.length ? count(after) / after.length : 0, last: after.slice(-GAINED).map(x => hit.has(x)) }
}
/** Share of trades without a tagged mistake and inside the plan, for each group of ten trades. */
export function cleanRate(ts: Trade[], size = 10, last = 8) {
  const own = decisions(ts).filter(isClosed).sort((a, b) => a.openedAt.localeCompare(b.openedAt)), out: { from: string; to: string; clean: number; avgR: number }[] = []
  for (let i = own.length; i >= size && out.length < last; i -= size) { const l = own.slice(i - size, i); out.unshift({ from: l[0].openedAt.slice(0, 10), to: l.at(-1)!.openedAt.slice(0, 10), clean: l.filter(x => !x.mistakes.length && x.followedPlan !== false).length / size, avgR: computeStats(l).avgR }) }
  return out
}
