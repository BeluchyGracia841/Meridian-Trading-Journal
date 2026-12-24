import { checkTrade, NEWS_DEFAULT, type Ctx, type Line } from './advisor'
import { decisions } from './mind'
import { currenciesOf } from './news'
import { sameMarket } from './plan'
import { INSTRUMENTS, isFuture, pipValue } from './risk'
import { computeStats, dayKey, fx, pad } from './stats'
import type { Plan, Strategy, Trade } from './types'

type T = (en: string, fr: string) => string
export const ratioOf = (p: Partial<Plan>) => p.entry && p.stop && p.target && p.entry !== p.stop ? Math.abs(p.target - p.entry) / Math.abs(p.entry - p.stop) : 0
/** Rules to tick for a plan: the trader's own, then those of the strategy. */
export const rulesOf = (p: Partial<Plan>, rules: string[], strategies: Strategy[]) => [...new Set([...rules, ...(strategies.find(s => s.id === p.strategyId)?.rules ?? [])])]
/** Size for a given loss, rounded down. Only for markets quoted in the account currency (dollars). */
export function planSize(p: Partial<Plan>, risk: number, currency: string) {
  const i = p.pair ? INSTRUMENTS.find(m => sameMarket(m.symbol, p.pair!)) : undefined; if (!i || currency !== 'USD' || i.quote !== 'USD' || !p.entry || !p.stop || p.entry === p.stop || !(risk > 0)) return undefined
  const step = isFuture(i.symbol) ? 1 : .01, per = Math.abs(p.entry - p.stop) / i.pip * pipValue(i), size = Math.floor(risk / per / step + 1e-6) * step
  return { size: Math.round(size * 100) / 100, unit: isFuture(i.symbol) ? 'contracts' as const : 'lots' as const, loss: Math.round(size * per * 100) / 100 }
}
/** What to correct before the market opens. */
export function planCheck(p: Partial<Plan>, c: Ctx, strategies: Strategy[] = []): Line[] {
  const { t } = c, out: Line[] = [], up = p.direction !== 'short', add = (tone: Line['tone'], en: string, fr: string, to?: string) => { out.push({ tone, text: t(en, fr), to }) }
  if (!p.pair?.trim()) return out
  if (p.entry && p.stop && (up ? p.stop >= p.entry : p.stop <= p.entry)) add('bad', `For a ${up ? 'long' : 'short'}, the stop goes ${up ? 'below' : 'above'} the entry.`, `Pour un ${up ? 'long' : 'short'}, le stop se place ${up ? 'sous' : 'au-dessus de'} l’entrée.`)
  if (p.entry && p.target && (up ? p.target <= p.entry : p.target >= p.entry)) add('bad', `For a ${up ? 'long' : 'short'}, the target goes ${up ? 'above' : 'below'} the entry.`, `Pour un ${up ? 'long' : 'short'}, l’objectif se place ${up ? 'au-dessus de' : 'sous'} l’entrée.`)
  const x = { id: '', pair: p.pair, direction: p.direction ?? 'long', entry: p.entry, stop: p.stop, target: p.target, accountId: p.accountId, risk: 0, mistakes: [], session: 'London', openedAt: `${p.date}T12:00` } as unknown as Trade
  for (const b of checkTrade(x, { ...c, events: [] })) if (['pair', 'rr', 'stop'].includes(b.rule)) out.push({ tone: 'bad', text: b.text })
  if (!p.entry || !p.stop || !p.target) { if (!out.some(l => l.tone === 'bad')) add('warn', 'Write entry, stop and target to see the ratio and the size.', 'Écris entrée, stop et objectif pour voir le ratio et la taille.') }
  if (p.bias && p.bias !== 'neutral' && (p.bias === 'bullish') !== up) add('warn', 'You plan a trade against your own view of the market. Say why.', 'Tu prévois un trade contre ton propre avis sur le marché. Dis pourquoi.')
  const s = strategies.find(s => s.id === p.strategyId); if (s?.state === 'paused') add('warn', `You paused “${s.name}”.`, `Tu as mis « ${s.name} » en pause.`, '/strategies')
  const cur = currenciesOf(p.pair), news = c.events.filter(e => e.impact === 'High' && dayKey(new Date(e.at)) === p.date && (e.currency === 'ALL' || cur.includes(e.currency))).slice(0, 3), hm = (n: number) => { const d = new Date(n); return `${pad(d.getHours())}:${pad(d.getMinutes())}` }
  if (news.length) { const m = c.plan?.rules.newsMinutes ?? NEWS_DEFAULT, l = news.map(e => `${hm(e.at)} ${e.currency} ${e.title}`).join(', '); add('warn', `Major news that day: ${l}. No entry within ${m} min.`, `Annonce majeure ce jour-là : ${l}. Pas d’entrée à moins de ${m} min.`, '/news') }
  if (!p.thesis?.trim()) add('warn', 'Write the reason in one sentence.', 'Écris la raison en une phrase.')
  return out
}
export const tradeOf = (p: Plan, trades: Trade[]) => { const l = trades.filter(x => x.planId === p.id); return l.find(x => !x.copyGroup || x.copyMaster) ?? l[0] }
/** Trades that came from a plan against the others, and what the ideas left aside became. */
export function planStats(plans: Plan[], trades: Trade[], day: string) {
  const own = decisions(trades), from = computeStats(own.filter(x => x.planId)), rest = computeStats(own.filter(x => !x.planId)), skipped = plans.filter(p => p.status === 'skipped'), judged = skipped.filter(p => p.missed), won = judged.filter(p => p.missed === 'target'), lost = judged.filter(p => p.missed === 'stop')
  return { total: plans.length, taken: plans.filter(p => p.status === 'taken').length, skipped: skipped.length, late: plans.filter(p => p.status === 'planned' && p.date < day).sort((a, b) => b.date.localeCompare(a.date)), from, rest, judged: judged.length, won: won.length, lost: lost.length, missedR: won.reduce((n, p) => n + ratioOf(p), 0) - lost.length }
}
export function planLines(s: ReturnType<typeof planStats>, t: T): Line[] {
  const out: Line[] = [], R = (n: number) => `${fx(n, 2)}R`
  const gap = s.from.avgR - s.rest.avgR
  if (s.from.n >= 5 && s.rest.n >= 5) out.push(Math.abs(gap) < .2 ? { tone: 'good', text: t(`Planned trades bring ${R(s.from.avgR)} on average, the others ${R(s.rest.avgR)}: about the same so far.`, `Tes trades prévus rapportent ${R(s.from.avgR)} en moyenne, les autres ${R(s.rest.avgR)} : à peu près pareil pour l’instant.`) } : gap > 0 ? { tone: 'good', text: t(`Planned trades bring ${R(s.from.avgR)} on average, the others ${R(s.rest.avgR)}. Planning pays.`, `Tes trades prévus rapportent ${R(s.from.avgR)} en moyenne, les autres ${R(s.rest.avgR)}. Prévoir paie.`) } : { tone: 'warn', text: t(`Planned trades bring ${R(s.from.avgR)} on average, the others ${R(s.rest.avgR)}. Are your levels too ambitious?`, `Tes trades prévus rapportent ${R(s.from.avgR)} en moyenne, les autres ${R(s.rest.avgR)}. Tes niveaux sont-ils trop ambitieux ?`) })
  else out.push({ tone: 'warn', text: t(`${Math.max(0, 5 - s.from.n)} more closed trades taken from a plan, and I can compare them with the others.`, `Encore ${Math.max(0, 5 - s.from.n)} trades clôturés issus d’un plan, et je pourrai les comparer aux autres.`) })
  if (s.judged >= 3) out.push(s.missedR > 0 ? { tone: 'warn', text: t(`The ideas you left aside would have brought ${R(s.missedR)}. Is it caution or hesitation?`, `Les idées que tu as écartées auraient rapporté ${R(s.missedR)}. Prudence ou hésitation ?`) } : { tone: 'good', text: t(`Leaving those ideas aside saved you ${R(-s.missedR)}.`, `Écarter ces idées t’a évité ${R(-s.missedR)} de perte.`) })
  return out
}
