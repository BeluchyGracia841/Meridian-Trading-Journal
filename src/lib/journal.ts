import { isCopy, type Line } from './advisor'
import { INSTRUMENTS } from './risk'
import { sameMarket } from './plan'
import { fx, isClosed, mean, rOf } from './stats'
import type { Trade } from './types'

type T = (en: string, fr: string) => string
export type Gap = 'result' | 'stop' | 'strategy' | 'plan' | 'emotion' | 'after'
export const gapName = (g: Gap, t: T) => ({ result: t('the result', 'le résultat'), stop: t('the stop', 'le stop'), strategy: t('the strategy', 'la stratégie'), plan: t('plan followed or not', 'plan suivi ou non'), emotion: t('the emotion', 'l’émotion'), after: t('the lesson after the trade', 'la leçon après le trade') })[g]
/** What a trade still needs to be useful later. An open trade only needs its stop. */
export function tradeGaps(x: Trade, strategies = true): Gap[] {
  const out: Gap[] = [], need = (ok: unknown, g: Gap) => { if (!ok) out.push(g) }
  need(x.stop, 'stop'); if (!isClosed(x)) { need(!x.closedAt, 'result'); return out }
  if (strategies) need(x.strategyId, 'strategy')
  need(x.followedPlan !== undefined, 'plan'); need(x.emotion, 'emotion'); need(x.after?.trim() || x.notes?.trim(), 'after')
  return out
}
/** Money won or lost between two prices, for markets quoted in dollars. An estimate: contract sizes vary by broker. */
export function priceMoney(x: Partial<Trade>, to: number | undefined, currency: string): number | undefined {
  const i = x.pair ? INSTRUMENTS.find(m => sameMarket(m.symbol, x.pair!)) : undefined
  if (!i || currency !== 'USD' || i.quote !== 'USD' || !x.size || !x.entry || !to) return undefined
  return Math.round((to - x.entry) * (x.direction === 'short' ? -1 : 1) * i.contract * x.size * 100) / 100
}
const MIN = 5
/** What the trades on screen teach. Speaks only when both sides hold enough trades. Copies are left out. */
export function learn(list: Trade[], money: (n: number) => string, t: T): Line[] {
  const ts = list.filter(x => isClosed(x) && !isCopy(x)), out: Line[] = [], r = (a: Trade[]) => mean(a.map(rOf).filter((n): n is number => n !== undefined)), f = (n: number) => `${n > 0 ? '+' : ''}${fx(n, 2)}R`
  const on = ts.filter(x => x.followedPlan), off = ts.filter(x => x.followedPlan === false)
  if (on.length >= MIN && off.length >= MIN) { const a = r(on), b = r(off); out.push(a > b ? { tone: 'good', text: t(`Following your plan pays: ${f(a)} per trade, against ${f(b)} when you leave it.`, `Suivre ton plan paie : ${f(a)} par trade, contre ${f(b)} quand tu en sors.`) } : { tone: 'warn', text: t(`Your trades outside the plan do better (${f(b)} against ${f(a)}). Check whether your plan needs an update.`, `Tes trades hors plan font mieux (${f(b)} contre ${f(a)}). Vérifie si ton plan est à mettre à jour.`) }) }
  const A = ts.filter(x => x.grade === 'A'), C = ts.filter(x => x.grade === 'C')
  if (A.length >= MIN && C.length >= MIN) { const a = r(A), c = r(C); out.push({ tone: a > c ? 'good' : 'warn', text: a > c ? t(`Your A setups bring ${f(a)} per trade, your C setups ${f(c)}.`, `Tes setups A rapportent ${f(a)} par trade, tes setups C ${f(c)}.`) + (c < 0 ? t(' Skipping the C ones would help.', ' Laisser passer les C t’aiderait.') : '') : t(`Your A setups do no better than your C ones (${f(a)} against ${f(c)}). Your grading criteria need work.`, `Tes setups A ne font pas mieux que tes C (${f(a)} contre ${f(c)}). Tes critères de note sont à revoir.`) }) }
  const wins = ts.filter(x => x.pnl! > 0), early = wins.filter(x => x.exitBy === 'manual'), full = wins.filter(x => x.exitBy === 'target')
  if (early.length >= MIN && full.length >= MIN && r(early) < r(full)) out.push({ tone: 'warn', text: t(`Winners you close by hand bring ${f(r(early))}, those left to the target ${f(r(full))}.`, `Tes gagnants fermés à la main rapportent ${f(r(early))}, ceux laissés jusqu’à l’objectif ${f(r(full))}.`) })
  const cost = new Map<string, { n: number; net: number }>(); for (const x of ts) for (const m of x.mistakes) { const g = cost.get(m) ?? { n: 0, net: 0 }; g.n++; g.net += x.pnl!; cost.set(m, g) }
  const worst = [...cost].sort((a, b) => a[1].net - b[1].net)[0]
  if (worst && worst[1].net < 0) out.push({ tone: 'bad', to: '/mistakes', text: t(`Your costliest mistake: ${worst[0]}, ${money(-worst[1].net)} lost over ${worst[1].n} trades.`, `Ton erreur la plus chère : ${worst[0]}, ${money(-worst[1].net)} perdus sur ${worst[1].n} trade${worst[1].n > 1 ? 's' : ''}.`) })
  return out
}
