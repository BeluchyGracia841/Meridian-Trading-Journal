import { decisions } from './mind'
import type { Line } from './advisor'
import { closedSorted, computeStats, fx, groupBy, mean, rOf, sum } from './stats'
import type { Strategy, Trade } from './types'

type T = (en: string, fr: string) => string
/** Trades needed before a strategy says anything reliable. */
export const PROOF = 30
export type Verdict = 'none' | 'young' | 'solid' | 'fragile' | 'losing'
/** Average R with the range it really lies in, 19 times out of 20. Copies count once. */
export function proof(trades: Trade[]) {
  const rs = closedSorted(decisions(trades)).map(rOf).filter((x): x is number => x !== undefined), n = rs.length, m = mean(rs), sd = n > 1 ? Math.sqrt(sum(rs.map(x => (x - m) ** 2)) / (n - 1)) : 0, half = n > 1 ? 1.96 * sd / Math.sqrt(n) : Infinity
  const verdict: Verdict = !n ? 'none' : n < PROOF ? 'young' : m - half > 0 ? 'solid' : m > 0 ? 'fragile' : 'losing'
  // Compares the latest trades with the earlier ones, once both sides hold enough.
  const recent = n >= 40 ? mean(rs.slice(-20)) : undefined, older = n >= 40 ? mean(rs.slice(0, -20)) : undefined
  return { n, avg: m, low: m - half, high: m + half, verdict, recent, older, fading: recent !== undefined && older! > .1 && recent < older! - .4 }
}
export const verdictName = (v: Verdict, t: T) => ({ none: t('No trade yet', 'Aucun trade'), young: t('Too early to tell', 'Trop tôt pour juger'), solid: t('Solid so far', 'Solide pour l’instant'), fragile: t('Positive, to confirm', 'Positive, à confirmer'), losing: t('Losing', 'Perdante') })[v]
export const verdictTone = (v: Verdict) => ({ none: undefined, young: undefined, solid: 'gain', fragile: 'warn', losing: 'loss' } as const)[v]

export function adviceFor(x: Strategy, trades: Trade[], t: T): Line[] {
  const own = decisions(trades), p = proof(own), out: Line[] = [], R = (n: number) => `${fx(n, 2)}R`
  if (p.verdict === 'none') out.push({ tone: 'warn', text: t('Link this strategy to your trades to measure it.', 'Associe cette stratégie à tes trades pour la mesurer.') })
  if (p.verdict === 'young') out.push({ tone: 'warn', text: t(`${PROOF - p.n} more trades before you can judge it. Keep the same rules until then.`, `Encore ${PROOF - p.n} trade${PROOF - p.n > 1 ? 's' : ''} avant de pouvoir la juger. Garde les mêmes règles jusque-là.`) })
  if (p.verdict === 'solid') out.push({ tone: 'good', text: t(`Your results hold up: ${R(p.avg)} on average, and above zero even in the cautious estimate.`, `Tes résultats tiennent : ${R(p.avg)} en moyenne, et au-dessus de zéro même dans l’estimation prudente.`) })
  if (p.verdict === 'fragile') out.push({ tone: 'warn', text: t(`${R(p.avg)} on average, but luck could explain it. The true value lies between ${R(p.low)} and ${R(p.high)}.`, `${R(p.avg)} en moyenne, mais la chance pourrait l’expliquer. La vraie valeur est entre ${R(p.low)} et ${R(p.high)}.`) })
  if (p.verdict === 'losing') out.push({ tone: 'bad', text: x.state === 'paused' ? t(`It loses ${R(-p.avg)} per trade. Pausing it was the right call.`, `Elle perd ${R(-p.avg)} par trade. La mettre en pause était le bon choix.`) : t(`It loses ${R(-p.avg)} per trade over ${p.n} trades. Pause it, or go back to testing.`, `Elle perd ${R(-p.avg)} par trade sur ${p.n} trades. Mets-la en pause, ou repasse-la en test.`) })
  if (p.fading) out.push({ tone: 'bad', text: t(`It is fading: ${R(p.recent!)} on the last 20 trades, ${R(p.older!)} before.`, `Elle s’essouffle : ${R(p.recent!)} sur les 20 derniers trades, ${R(p.older!)} avant.`) })
  const on = computeStats(own.filter(o => o.followedPlan === true)), off = computeStats(own.filter(o => o.followedPlan === false))
  if (on.n >= 5 && off.n >= 5 && on.avgR > off.avgR + .15) out.push({ tone: 'warn', text: t(`Followed to the letter it gives ${R(on.avgR)}, otherwise ${R(off.avgR)}. The rules are not the problem.`, `Suivie à la lettre, elle donne ${R(on.avgR)}, sinon ${R(off.avgR)}. Le problème ne vient pas des règles.`) })
  const bad = groupBy(own, o => o.pair).filter(g => g.n >= 5 && g.avgR < -.1).sort((a, b) => a.avgR - b.avgR)[0], good = groupBy(own, o => o.pair).filter(g => g.n >= 5 && g.avgR > .1).sort((a, b) => b.avgR - a.avgR)[0]
  if (good) out.push({ tone: 'good', text: t(`It works best on ${good.key}: ${R(good.avgR)} over ${good.n} trades.`, `Elle marche le mieux sur ${good.key} : ${R(good.avgR)} sur ${good.n} trades.`) })
  if (bad) out.push({ tone: 'bad', text: t(`It does not suit ${bad.key}: ${R(bad.avgR)} over ${bad.n} trades.`, `Elle ne convient pas à ${bad.key} : ${R(bad.avgR)} sur ${bad.n} trades.`) })
  return out
}

/** Common setups to start from. The trader adapts, tests and measures them. */
export const templates = (t: T): (Pick<Strategy, 'name' | 'description' | 'rules' | 'timeframe' | 'exit' | 'avoid'>)[] => [
  { name: t('Range breakout', 'Cassure de range'), timeframe: 'M15', description: t('Price leaves a calm zone and comes back to test its edge.', 'Le prix sort d’une zone calme, puis revient tester son bord.'), rules: [t('A clear range, touched at least twice on each side', 'Un range net, touché au moins deux fois de chaque côté'), t('A candle closes outside the range', 'Une bougie clôture hors du range'), t('Entry on the retest of the edge', 'Entrée au retest du bord')], exit: t('Stop back inside the range. Target: height of the range.', 'Stop de retour dans le range. Objectif : la hauteur du range.'), avoid: t('Major news within 30 minutes, or a range that is already very wide.', 'Annonce majeure à moins de 30 minutes, ou range déjà très large.') },
  { name: t('Trend pullback', 'Repli de tendance'), timeframe: 'H1', description: t('Joining a clear trend after a pause.', 'Rejoindre une tendance claire après une pause.'), rules: [t('Higher highs and higher lows on H4, or the opposite', 'Sommets et creux de plus en plus hauts en H4, ou l’inverse'), t('Price returns to a moving average or an old level', 'Le prix revient sur une moyenne mobile ou un ancien niveau'), t('A candle shows the trend resuming', 'Une bougie montre la reprise de la tendance')], exit: t('Stop behind the pullback. Target: the last extreme or beyond.', 'Stop derrière le repli. Objectif : le dernier extrême ou au-delà.'), avoid: t('A trend that has already run for a long time, or a flat average.', 'Une tendance déjà très avancée, ou une moyenne plate.') },
  { name: t('Liquidity sweep', 'Prise de liquidité'), timeframe: 'M5', description: t('Price takes out an obvious high or low, then turns back.', 'Le prix dépasse un sommet ou un creux évident, puis se retourne.'), rules: [t('An H1 high or low that everyone can see', 'Un sommet ou un creux H1 visible par tous'), t('Price goes past it, then closes back inside', 'Le prix le dépasse, puis clôture de retour'), t('A break in structure in the new direction', 'Une cassure de structure dans le nouveau sens')], exit: t('Stop beyond the sweep. Target: the opposite side.', 'Stop au-delà du balayage. Objectif : le côté opposé.'), avoid: t('A strong trend that keeps closing beyond the level.', 'Une forte tendance qui continue de clôturer au-delà du niveau.') },
  { name: t('Return to the middle', 'Retour à la moyenne'), timeframe: 'M15', description: t('In a market without a trend, trading back from the edges.', 'Dans un marché sans tendance, trader le retour depuis les bords.'), rules: [t('No trend on H1', 'Aucune tendance en H1'), t('Price reaches the edge of the zone', 'Le prix atteint le bord de la zone'), t('A rejection candle', 'Une bougie de rejet')], exit: t('Stop outside the zone. Target: the middle.', 'Stop hors de la zone. Objectif : le milieu.'), avoid: t('Session openings and major news.', 'Ouvertures de session et annonces majeures.') },
]
