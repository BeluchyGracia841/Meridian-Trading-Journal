import { detectTilt } from './psych'
import type { Line } from './advisor'
import { closeTime, computeStats, fx, isClosed, mean, outcome, rOf, type Stats } from './stats'
import type { CheckIn, Trade } from './types'

type T = (en: string, fr: string) => string
export const MIN = 5
/** One decision counts once: copies are dropped when their original is in the list. */
export function decisions(ts: Trade[]) { const m = new Set(ts.filter(x => x.copyMaster).map(x => x.copyGroup)); return ts.filter(x => !x.copyGroup || x.copyMaster || !m.has(x.copyGroup)) }
/** From 1 to 5. Stress counts the other way round. */
export const readiness = (c: Pick<CheckIn, 'sleep' | 'stress' | 'focus' | 'mood'>) => (c.sleep + c.focus + c.mood + 6 - c.stress) / 4

export type After = 'first' | 'win' | 'loss' | 'losses'
/** Trades sorted by what had just happened that day when they were opened. */
export function reactions(trades: Trade[]): Record<After, Stats> {
  const ts = decisions(trades).filter(isClosed), out: Record<After, Trade[]> = { first: [], win: [], loss: [], losses: [] }
  for (const x of ts) {
    const past = ts.filter(p => p !== x && closeTime(p).slice(0, 10) === x.openedAt.slice(0, 10) && closeTime(p) <= x.openedAt && p.openedAt < x.openedAt).sort((a, b) => closeTime(a).localeCompare(closeTime(b))), last = past.at(-1)
    if (!last) out.first.push(x)
    else if (outcome(last) === 'win') out.win.push(x)
    else if (outcome(last) === 'loss') (past.length > 1 && outcome(past.at(-2)!) === 'loss' ? out.losses : out.loss).push(x)
  }
  return { first: computeStats(out.first), win: computeStats(out.win), loss: computeStats(out.loss), losses: computeStats(out.losses) }
}
export const FACTORS = ['sleep', 'focus', 'mood', 'stress'] as const
export type Factor = typeof FACTORS[number]
/** Average R on days when one part of the check-in was high (4-5) or low (1-2). */
export function factors(trades: Trade[], checkins: CheckIn[]) {
  const by = new Map(checkins.map(c => [c.date, c])), ts = decisions(trades).filter(isClosed), pick = (k: Factor, f: (n: number) => boolean) => computeStats(ts.filter(x => { const c = by.get(x.openedAt.slice(0, 10)); return !!c && f(c[k]) }))
  return FACTORS.map(k => ({ k, high: pick(k, n => n >= 4), low: pick(k, n => n <= 2) }))
}
/** The factor that separates good days from bad ones the most, if both sides hold enough trades. */
export function keyFactor(trades: Trade[], checkins: CheckIn[]) {
  const l = factors(trades, checkins).filter(f => f.high.n >= MIN && f.low.n >= MIN).map(f => ({ ...f, gap: (f.k === 'stress' ? -1 : 1) * (f.high.avgR - f.low.avgR) })).filter(f => f.gap >= .15)
  return l.sort((a, b) => b.gap - a.gap)[0]
}
/** Warnings of the coach that were read, then ignored. */
export const ignored = (trades: Trade[]) => decisions(trades).filter(x => x.ignored?.length && isClosed(x))

export function mindLines(trades: Trade[], checkins: CheckIn[], money: (n: number) => string, t: T): Line[] {
  const own = decisions(trades), out: Line[] = [], r = reactions(own), k = keyFactor(own, checkins), tilt = new Set(detectTilt(own).map(x => x.trade)), rev = computeStats([...tilt]), R = (n: number) => `${fx(n, 2)}R`
  if (tilt.size >= 3) out.push(rev.net < 0 ? { tone: 'bad', text: t(`Your ${tilt.size} trades with a sign of tilt cost you ${money(-rev.net)}.`, `Tes ${tilt.size} trades avec un signe de tilt t’ont coûté ${money(-rev.net)}.`) } : { tone: 'warn', text: t(`You have ${tilt.size} trades with a sign of tilt. They earned ${money(rev.net)}, which can teach you a bad habit.`, `Tu as ${tilt.size} trades avec un signe de tilt. Ils ont rapporté ${money(rev.net)}, ce qui peut t’apprendre une mauvaise habitude.`) })
  if (r.loss.n + r.losses.n >= MIN && r.first.n >= MIN) { const n = r.loss.n + r.losses.n, a = (r.loss.avgR * r.loss.n + r.losses.avgR * r.losses.n) / n; if (a < r.first.avgR - .15) out.push({ tone: 'bad', text: t(`After a loss you average ${R(a)}, against ${R(r.first.avgR)} on the first trade of the day. A break after a loss would help you.`, `Après une perte, tu fais ${R(a)} en moyenne, contre ${R(r.first.avgR)} sur le premier trade du jour. Une pause après une perte t’aiderait.`) }); else out.push({ tone: 'good', text: t(`A loss does not throw you off: ${R(a)} on average on the next trade.`, `Une perte ne te déstabilise pas : ${R(a)} en moyenne au trade suivant.`) }) }
  if (r.win.n >= MIN && r.first.n >= MIN && r.win.avgR < r.first.avgR - .25) out.push({ tone: 'warn', text: t(`After a win you drop to ${R(r.win.avgR)}. Watch for overconfidence.`, `Après un gain, tu tombes à ${R(r.win.avgR)}. Attention à l’excès de confiance.`) })
  if (k) { const n = { sleep: t('good sleep', 'un bon sommeil'), focus: t('a clear mind', 'un esprit clair'), mood: t('a good mood', 'une bonne humeur'), stress: t('low stress', 'peu de stress') }[k.k], [a, b] = k.k === 'stress' ? [k.low, k.high] : [k.high, k.low]; out.push({ tone: 'good', text: t(`What seems to help you most: ${n}. ${R(a.avgR)} per trade on those days, ${R(b.avgR)} on the opposite days.`, `Ce qui semble t’aider le plus : ${n}. ${R(a.avgR)} par trade ces jours-là, ${R(b.avgR)} les jours contraires.`) }) }
  const ig = ignored(own), s = computeStats(ig); if (ig.length >= 3) out.push({ tone: s.net < 0 ? 'bad' : 'warn', text: t(`You ignored the coach on ${ig.length} trades. Their result: ${money(s.net)}.`, `Tu as ignoré le coach sur ${ig.length} trades. Leur résultat : ${money(s.net)}.`) })
  return out
}
/** Check-ins of the last days, oldest first, with the result in R of the same day. */
export function stateDays(trades: Trade[], checkins: CheckIn[], from: string) {
  const ts = decisions(trades).filter(isClosed)
  return checkins.filter(c => c.date >= from).sort((a, b) => a.date.localeCompare(b.date)).map(c => { const l = ts.filter(x => x.openedAt.slice(0, 10) === c.date); return { c, score: readiness(c), n: l.length, r: l.length ? mean(l.map(rOf).filter((n): n is number => n !== undefined)) : undefined } })
}
