import type { Ctx, Line } from './advisor'
import { drawdown, sizeAudit } from './guard'
import { leakName, leaks } from './leaks'
import { decisions } from './mind'
import { ranks } from './perf'
import { proof } from './playbook'
import { computeStats, fx, groupBy, isClosed, mean, rOf, sum, type Group } from './stats'
import type { Strategy, Trade } from './types'

type T = (en: string, fr: string) => string
export type Ask = 'why' | 'best' | 'drop' | 'stop' | 'exit' | 'size' | 'luck'
export const questions = (t: T): [Ask, string][] => [
  ['why', t('Why am I losing lately?', 'Pourquoi je perds en ce moment ?')], ['best', t('When do I trade best?', 'Quand est-ce que je trade le mieux ?')], ['drop', t('What should I stop trading?', 'Que devrais-je arrêter de trader ?')],
  ['stop', t('How many trades per day suit me?', 'Combien de trades par jour me conviennent ?')], ['exit', t('Do I cut my winners too early?', 'Est-ce que je coupe mes gains trop tôt ?')], ['size', t('Am I ready for a bigger size?', 'Suis-je prêt à augmenter ma taille ?')], ['luck', t('Is it skill or luck?', 'Est-ce du talent ou de la chance ?')]]
export interface Answer { short: string; lines: Line[]; to?: string }
const MIN = 5
export interface AskIn { trades: Trade[]; strategies: Strategy[]; ctx: Ctx; money: (n: number) => string; start: number; riskPct: number; hasOne: boolean }

/** Fixed answers computed from the trades. Every sentence carries its own figures. */
export function answer(q: Ask, i: AskIn): Answer {
  const { ctx, money } = i, t = ctx.t, own = decisions(i.trades).filter(isClosed).sort((a, b) => a.openedAt.localeCompare(b.openedAt)), s = computeStats(own), R = (n: number) => `${fx(n, 2)}R`, pc = (n: number) => t(`${Math.round(n * 100)}%`, `${Math.round(n * 100)} %`), L: Line[] = []
  const few = (n: number): Answer => ({ short: t(`Not enough trades yet: ${n - own.length} more to go.`, `Pas encore assez de trades : encore ${n - own.length}.`), lines: [] }), say = (tone: Line['tone'], en: string, fr: string, to?: string) => { L.push({ tone, text: t(en, fr), to }) }
  const names = new Map(i.strategies.map(x => [x.id, x.name])), solid = (g: Group[]) => g.filter(x => x.n >= MIN).sort((a, b) => b.avgR - a.avgR)
  if (q === 'why') {
    if (own.length < 20) return few(20)
    const now = own.slice(-10), old = own.slice(0, -10), a = computeStats(now), b = computeStats(old), wins = (l: Trade[]) => mean(l.filter(x => x.pnl! > 0).map(rOf).filter((n): n is number => n !== undefined)), lost = (l: Trade[]) => -mean(l.filter(x => x.pnl! < 0).map(rOf).filter((n): n is number => n !== undefined)), off = (l: Trade[]) => l.filter(x => x.followedPlan === false).length / l.length
    if (Math.abs(a.winRate - b.winRate) >= .1) say(a.winRate < b.winRate ? 'bad' : 'good', `Win rate: ${pc(a.winRate)} on the last 10 trades, ${pc(b.winRate)} before.`, `Taux de réussite : ${pc(a.winRate)} sur les 10 derniers trades, ${pc(b.winRate)} avant.`)
    if (a.wins && b.wins && Math.abs(wins(now) - wins(old)) >= .3) say(wins(now) < wins(old) ? 'bad' : 'good', `Average win: ${R(wins(now))}, against ${R(wins(old))} before.`, `Gain moyen : ${R(wins(now))}, contre ${R(wins(old))} avant.`)
    if (a.losses && b.losses && lost(now) > lost(old) + .15) say('bad', `Average loss: ${R(lost(now))}, against ${R(lost(old))} before. Your stops are less respected.`, `Perte moyenne : ${R(lost(now))}, contre ${R(lost(old))} avant. Tes stops sont moins respectés.`)
    if (off(now) > off(old) + .1) say('bad', `${pc(off(now))} of these trades were outside your plan, against ${pc(off(old))} before.`, `${pc(off(now))} de ces trades étaient hors plan, contre ${pc(off(old))} avant.`, '/planner')
    if (a.avgR < b.avgR && !L.some(l => l.tone === 'bad')) say('good', 'Nothing changed in your habits. This looks like an ordinary run of losses.', 'Rien n’a changé dans tes habitudes. Cela ressemble à une série normale.')
    return { short: a.avgR >= 0 ? t(`You are not losing: ${R(a.avgR)} on average over your last 10 trades, ${R(b.avgR)} before.`, `Tu ne perds pas : ${R(a.avgR)} en moyenne sur tes 10 derniers trades, ${R(b.avgR)} avant.`) : t(`Your last 10 trades average ${R(a.avgR)}, against ${R(b.avgR)} before.`, `Tes 10 derniers trades font ${R(a.avgR)} en moyenne, contre ${R(b.avgR)} avant.`), lines: L, to: '/journal' }
  }
  if (q === 'best' || q === 'drop') {
    if (own.length < 15) return few(15)
    const dims: [string, Group[]][] = [[t('Market', 'Marché'), groupBy(own, x => x.pair)], [t('Session', 'Session'), groupBy(own, x => x.session === 'Off-hours' ? t('Off-hours', 'Hors session') : x.session)], [t('Strategy', 'Stratégie'), groupBy(own, x => x.strategyId && names.get(x.strategyId))], [t('Direction', 'Direction'), groupBy(own, x => x.direction === 'long' ? 'Long' : 'Short')]]
    for (const [name, g] of dims) { const l = solid(g), x = q === 'best' ? l[0] : l.at(-1); if (!x || (q === 'best' ? x.avgR <= 0 || l.length < 2 : x.avgR >= 0)) continue; const line = t(`${name}: ${x.key}, ${R(x.avgR)} on average over ${x.n} trades.`, `${name} : ${x.key}, ${R(x.avgR)} en moyenne sur ${x.n} trades.`); L.push({ tone: q === 'best' ? 'good' : 'bad', text: line }) }
    if (q === 'best') return { short: L.length ? t('Your best results come together here:', 'Tes meilleurs résultats se trouvent ici :') : t('No condition stands out yet.', 'Aucune condition ne se détache encore.'), lines: L, to: '/analytics' }
    const k = leaks(i.trades, ctx).find(x => !x.id.startsWith('p:')); if (k) say('bad', `Habit: ${leakName(k.id, t)}, ${R(k.avgR)} on average over ${k.n} trades.`, `Habitude : ${leakName(k.id, t)}, ${R(k.avgR)} en moyenne sur ${k.n} trades.`)
    return { short: L.length ? t('These cost you money. Start with the first one.', 'Voici ce qui te coûte de l’argent. Commence par le premier.') : t('Nothing you trade often is losing.', 'Rien de ce que tu trades souvent ne perd.'), lines: L, to: '/analytics' }
  }
  if (q === 'stop') {
    if (own.length < 15) return few(15)
    const at = ranks(own), g = [0, 1, 2].map(k => computeStats(own.filter(x => k === 2 ? at(x) >= 2 : at(x) === k))), nm = [t('First trade of the day', 'Premier trade du jour'), t('Second', 'Deuxième'), t('Third and later', 'Troisième et suivants')]
    g.forEach((x, k) => { if (x.n) L.push({ tone: x.n < MIN ? 'warn' : x.avgR > 0 ? 'good' : 'bad', text: t(`${nm[k]}: ${R(x.avgR)} on average (${x.n} trades).`, `${nm[k]} : ${R(x.avgR)} en moyenne (${x.n} trades).`) + (x.n < MIN ? t(' Too few to conclude.', ' Trop peu pour conclure.') : '') }) })
    const cut = g.findIndex(x => x.n >= MIN && x.avgR < 0)
    return { short: cut === 0 ? t('Even your first trade loses on average. Work on the setup before the number.', 'Même ton premier trade perd en moyenne. Travaille le setup avant le nombre.') : cut > 0 ? t(`${cut} per day: beyond that, you lose on average.`, `${cut} par jour : au-delà, tu perds en moyenne.`) : t('Your extra trades are not losing so far.', 'Tes trades en plus ne perdent pas pour l’instant.'), lines: L, to: '/plan' }
  }
  if (q === 'exit') {
    const w = own.filter(x => x.pnl! > 0 && x.entry && x.stop && x.target && x.entry !== x.stop && x.risk > 0), goal = (x: Trade) => Math.abs(x.target! - x.entry!) / Math.abs(x.entry! - x.stop!)
    if (w.length < MIN) return { short: t('Fill in entry, stop and target on your trades: I need at least 5 winners with all three.', 'Renseigne entrée, stop et objectif sur tes trades : il me faut au moins 5 gagnants avec les trois.'), lines: [], to: '/journal' }
    const got = mean(w.map(x => rOf(x)!)), want = mean(w.map(goal)), early = w.filter(x => rOf(x)! < goal(x) * .8).length
    say(got < want * .8 ? 'bad' : 'good', `You aim for ${R(want)} and collect ${R(got)} on average, over ${w.length} winners.`, `Tu vises ${R(want)} et tu encaisses ${R(got)} en moyenne, sur ${w.length} gagnants.`); say(early > w.length / 2 ? 'warn' : 'good', `${early} of ${w.length} winners closed well before the target.`, `${early} gagnants sur ${w.length} fermés bien avant l’objectif.`)
    if (got < want * .8) say('warn', 'Before changing anything, note where price went after your exit on the next 10 winners.', 'Avant de changer, note où va le prix après ta sortie sur les 10 prochains gagnants.')
    return { short: got < want * .8 ? t(`Yes, often: you collect ${pc(got / want)} of what you aim for.`, `Oui, souvent : tu encaisses ${pc(got / want)} de ce que tu vises.`) : t('No, you collect about what you aim for.', 'Non, tu encaisses à peu près ce que tu vises.'), lines: L }
  }
  if (q === 'size') {
    if (own.length < 10) return few(10)
    const p = proof(own), judged = own.slice(-30).filter(x => x.followedPlan !== undefined), kept = judged.length ? judged.filter(x => x.followedPlan).length / judged.length : 0, ok: boolean[] = [], test = (b: boolean, en: string, fr: string) => { ok.push(b); say(b ? 'good' : 'bad', en, fr) }
    test(p.verdict === 'solid', `Results above zero even in the cautious estimate (${R(p.low)}, over ${p.n} trades).`, `Résultat au-dessus de zéro même dans l’estimation prudente (${R(p.low)}, sur ${p.n} trades).`)
    test(judged.length >= 10 && kept >= .9, `Plan followed on 9 trades out of 10 (you: ${pc(kept)} of the last ${judged.length}).`, `Plan suivi 9 fois sur 10 (toi : ${pc(kept)} des ${judged.length} derniers).`)
    if (i.hasOne) { const dd = drawdown(i.trades, i.start), a = sizeAudit(i.trades, i.start, i.riskPct); test(dd.pct < 4, `Less than 4% below your highest balance (you: ${fx(dd.pct, 1)}%).`, `Moins de 4 % sous ton plus haut solde (toi : ${fx(dd.pct, 1)} %).`); if (a) test(a.beyond <= a.n * .05, `Stops respected (${a.beyond} losses beyond the stop over ${a.n} trades).`, `Stops respectés (${a.beyond} perte${a.beyond > 1 ? 's' : ''} au-delà du stop sur ${a.n} trades).`) }
    else say('warn', 'Choose one account at the top to check its drawdown too.', 'Choisis un compte en haut pour vérifier aussi son drawdown.')
    const n = ok.filter(Boolean).length
    return { short: n === ok.length && !i.hasOne ? t('The first conditions are met. Choose one account at the top to check the rest.', 'Les premières conditions sont remplies. Choisis un compte en haut pour vérifier le reste.') : n === ok.length ? t('Your data meets every condition. The decision stays yours, and small steps are safer.', 'Tes données remplissent toutes les conditions. La décision t’appartient, et les petits paliers sont plus sûrs.') : t(`Not yet: ${n} of ${ok.length} conditions met.`, `Pas encore : ${n} condition${n > 1 ? 's' : ''} remplie${n > 1 ? 's' : ''} sur ${ok.length}.`), lines: L, to: '/risk' }
  }
  if (own.length < 10) return few(10)
  const p = proof(own), top = [...own].sort((a, b) => b.pnl! - a.pnl!).slice(0, 3), rest = s.net - sum(top.map(x => x.pnl!))
  say(p.low > 0 ? 'good' : 'warn', `Your true average probably lies between ${R(p.low)} and ${R(p.high)} per trade.`, `Ta vraie moyenne est sans doute entre ${R(p.low)} et ${R(p.high)} par trade.`)
  if (s.net > 0) say(rest > 0 ? 'good' : 'bad', `Without your 3 best trades: ${money(rest)} instead of ${money(s.net)}.`, `Sans tes 3 meilleurs trades : ${money(rest)} au lieu de ${money(s.net)}.`)
  return { short: p.verdict === 'young' ? t(`Too early to say: ${p.n} trades, and at least 30 are needed.`, `Trop tôt pour le dire : ${p.n} trades, et il en faut au moins 30.`) : p.verdict === 'solid' ? t('Luck alone would rarely give this result.', 'La chance seule donnerait rarement ce résultat.') : p.verdict === 'fragile' ? t('Positive, but luck could still explain it.', 'Positif, mais la chance peut encore l’expliquer.') : t('Your results are negative: look for the cause before trading more.', 'Tes résultats sont négatifs : cherche la cause avant de trader plus.'), lines: L, to: '/analytics' }
}
