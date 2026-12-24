import type { Line } from './advisor'
import { addDays, byDay, fx, mean, parseDay, sum } from './stats'
import type { Trade } from './types'

type T = (en: string, fr: string) => string
type Days = ReturnType<typeof byDay>
const wd = (d: string) => (parseDay(d).getDay() + 6) % 7
export const monthDays = (ym: string) => { const out: string[] = []; for (let d = `${ym}-01`; d.startsWith(ym); d = addDays(d, 1)) out.push(d); return out }
/** Weekdays of the month: still to come (today included when free), and past ones without a trade. */
export function pace(ym: string, now: string, traded: Set<string>) {
  const l = monthDays(ym).filter(d => wd(d) < 5)
  return { left: l.filter(d => d > now || (d === now && !traded.has(d))).length, off: l.filter(d => d < now && !traded.has(d)).length }
}
/** Winning or losing days in a row, up to the last day traded. */
export function run(days: Days): number {
  let n = 0; for (const v of [...days.values()].reverse()) { const s = Math.sign(v.pnl); if (!s || (n && Math.sign(n) !== s)) break; n += s } return n
}
export const byWeekday = (days: Days) => Array.from({ length: 7 }, (_, i) => { const l = [...days].filter(([d]) => wd(d) === i).map(([, v]) => v.pnl); return { i, n: l.length, net: sum(l), avg: mean(l) } })
/** What the days say about the trader. Each remark needs enough days on both sides. */
export function habits(days: Days, dayName: (i: number) => string, money: (n: number) => string, t: T): Line[] {
  const out: Line[] = [], list = [...days], w = byWeekday(days).filter(x => x.n >= 3).sort((a, b) => a.avg - b.avg), worst = w[0], best = w.at(-1), streak = run(days)
  if (streak <= -3) out.push({ tone: 'bad', text: t(`${-streak} losing days in a row. A day off costs nothing, and often saves the next one.`, `${-streak} jours perdants d’affilée. Un jour de repos ne coûte rien, et sauve souvent le suivant.`) })
  if (best && best.avg > 0) out.push({ tone: 'good', text: t(`Your best day is ${dayName(best.i)}: ${money(best.avg)} on average over ${best.n} days.`, `Ton meilleur jour est le ${dayName(best.i)} : ${money(best.avg)} en moyenne sur ${best.n} jours.`) })
  if (worst && worst.avg < 0) out.push({ tone: 'bad', text: t(`${dayName(worst.i)} costs you ${money(-worst.avg)} on average over ${worst.n} days. Trade smaller, or not at all.`, `Le ${dayName(worst.i)} te coûte ${money(-worst.avg)} en moyenne sur ${worst.n} jours. Trade plus petit, ou pas du tout.`) })
  const after = { red: [] as number[], green: [] as number[] }; list.forEach(([, v], i) => { const p = list[i - 1]?.[1].pnl; if (p) after[p < 0 ? 'red' : 'green'].push(v.pnl) })
  if (after.red.length >= 5 && after.green.length >= 5) { const r = mean(after.red), g = mean(after.green); if (r < 0 && r < g) out.push({ tone: 'warn', text: t(`The day after a losing day, you lose ${money(-r)} on average. Start those days with half your size.`, `Le lendemain d’un jour perdant, tu perds ${money(-r)} en moyenne. Commence ces jours-là avec la moitié de ta taille.`) }) }
  const own = (v: { trades: Trade[] }) => v.trades.filter(x => !x.copyGroup || x.copyMaster).length, avgR = (l: typeof list) => { const x = l.flatMap(([, v]) => v.trades).filter(x => (!x.copyGroup || x.copyMaster) && x.risk > 0).map(x => x.pnl! / x.risk); return mean(x) }
  const busy = list.filter(([, v]) => own(v) >= 3), calm = list.filter(([, v]) => own(v) && own(v) < 3)
  if (busy.length >= 4 && calm.length >= 4) { const b = avgR(busy), c = avgR(calm); if (b < c) out.push({ tone: 'warn', text: t(`On days with 3 trades or more, each trade brings ${fx(b, 2)}R, against ${fx(c, 2)}R on calmer days.`, `Les jours à 3 trades ou plus, chaque trade rapporte ${fx(b, 2)}R, contre ${fx(c, 2)}R les jours plus calmes.`) }) }
  return out
}
