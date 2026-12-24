import { dateFmt } from './i18n'
import type { Account, Payout, Settings, Trade } from './types'
import { NEWS_DEFAULT, type Line } from './advisor'
import { currenciesOf, type NewsEvent } from './news'
import { propAlerts, propPlan, propStatus } from './prop'
import { byDay, closedSorted, closeTime, computeStats, fx, groupBy, isClosed, mean, outcome, pad, parseDay, rOf, sum, tradeDay, weekStart } from './stats'

type T = (en: string, fr: string) => string
type Fmt = (n: number) => string
export interface CoachCtx { trades: Trade[]; payouts: Payout[]; settings: Pick<Settings, 'riskPct' | 'pairs'>; events: NewsEvent[]; now: string; t: T; money: Fmt }

/** What to do next on one account, read from its phase and its rules. */
export function propAdvice(a: Account, c: CoachCtx): Line[] {
  const { t, money } = c, r = a.prop!, day = c.now.slice(0, 10), mine = c.trades.filter(x => x.accountId === a.id), s = propStatus(a, mine, day, c.payouts), p = propPlan(a, s, c.settings, day, c.payouts)
  const out: Line[] = propAlerts(a, s, p, mine, c.now, t, money), add = (tone: Line['tone'], en: string, fr: string, to?: string) => { out.push({ tone, text: t(en, fr), to }) }
  if (s.breach) return out
  if (s.state !== 'passed' && p.risk > 0) {
    const after = p.left - 2 * p.risk
    if (after > 0) add('good', `Risk ${money(p.risk)} at most per trade and stop after 2 losses today: you would still have ${money(after)} before the limit.`, `Risque ${money(p.risk)} au plus par trade et arrête après 2 pertes aujourd’hui : il te resterait ${money(after)} avant la limite.`)
  }
  const last = closedSorted(mine).at(-1)
  if (last && last.pnl) {
    const n = money(Math.abs(last.pnl)), pc = (x: number) => Math.round(x * 100)
    if (last.pnl > 0) add('good', `Last trade (${last.pair}): ${n} earned${s.target ? `, ${pc(last.pnl / s.target)}% of the target` : ''}. Do not raise your risk after a win.`, `Dernier trade (${last.pair}) : ${n} gagnés${s.target ? `, soit ${pc(last.pnl / s.target)} % de l’objectif` : ''}. N’augmente pas ton risque après un gain.`)
    else add('warn', `Last trade (${last.pair}): ${n} lost${s.maxLoss ? `, ${pc(-last.pnl / s.maxLoss)}% of your max loss` : ''}. Keep the same size, do not try to win it back.`, `Dernier trade (${last.pair}) : ${n} perdus${s.maxLoss ? `, soit ${pc(-last.pnl / s.maxLoss)} % de ta perte max` : ''}. Garde la même taille, ne cherche pas à te refaire.`)
  }
  if (r.phase === 'funded') {
    add('good', 'Funded account: there is no target to reach. Keeping the account comes before earning fast.', 'Compte financé : aucun objectif à atteindre. Garder le compte passe avant gagner vite.')
    if (s.profit > 0) {
      const after = s.room - s.profit
      if (after <= Math.max(0, p.risk * 3)) add('bad', `Do not withdraw everything: only ${money(Math.max(0, after))} would separate you from losing the account. Leave a cushion.`, `Ne retire pas tout : il ne resterait que ${money(Math.max(0, after))} avant de perdre le compte. Laisse un coussin.`)
      else add('good', `If you withdraw all the profit, you keep ${money(after)} of room before losing the account.`, `Si tu retires tout le profit, tu gardes ${money(after)} de marge avant de perdre le compte.`)
    }
    if (p.payoutDay && p.payoutDay > day && p.available > 0) add('warn', `Next payout on ${dateFmt(t('en-US', 'fr-FR'), { day: 'numeric', month: 'long' }).format(parseDay(p.payoutDay))}. Protect what you have earned until then.`, `Prochain retrait le ${dateFmt(t('en-US', 'fr-FR'), { day: 'numeric', month: 'long' }).format(parseDay(p.payoutDay))}. Protège ce que tu as gagné d’ici là.`)
  } else if (s.state !== 'passed' && !s.targetHit && p.risk > 0) {
    const wins = mine.map(rOf).filter((x): x is number => (x ?? 0) > 0), w = wins.length >= 3 ? mean(wins) : 2, n = Math.ceil(p.missing / (p.risk * w))
    add('good', `${money(p.missing)} to go: about ${n} winning trade${n > 1 ? 's' : ''} at ${fx(w, 1)}R${wins.length >= 3 ? ', your average win' : ''}, beyond your losses.`, `Il manque ${money(p.missing)} : environ ${n} trade${n > 1 ? 's' : ''} gagnant${n > 1 ? 's' : ''} à ${fx(w, 1)}R${wins.length >= 3 ? ', ton gain moyen' : ''}, en plus de compenser tes pertes.`)
    if (r.phase === 'verification') add('good', 'Verification: keep the setups and the risk that passed the first phase. There is no need to speed up.', 'Vérification : garde les setups et le risque qui ont réussi la première phase. Inutile d’accélérer.')
    if (!r.maxDays) add('good', 'No time limit here: a day without a clean setup costs you nothing.', 'Aucun délai ici : une journée sans bon setup ne te coûte rien.')
  }
  if (r.trailing) add('warn', `Trailing loss: your limit follows your highest balance and now sits at ${money(s.floor)}.${r.lock ? ` It stops at ${money(a.balance)}.` : ''}`, `Perte trailing : ta limite suit ton plus haut solde, elle est maintenant à ${money(s.floor)}.${r.lock ? ` Elle s’arrêtera à ${money(a.balance)}.` : ''}`)
  if (p.dayCap !== null && s.state !== 'passed') add('warn', `Consistency rule: stop for the day once you have earned ${money(p.dayCap)}.`, `Règle de régularité : arrête ta journée dès que tu as gagné ${money(p.dayCap)}.`)
  const from = Date.parse(c.now), cur = new Set(c.settings.pairs.flatMap(currenciesOf)), e = c.events.filter(e => !e.own && e.impact === 'High' && e.at > from && e.at < from + 12 * 3600000 && (e.currency === 'ALL' || cur.has(e.currency))).sort((x, y) => x.at - y.at)[0]
  if (e) { const d = new Date(e.at), hm = `${pad(d.getHours())}:${pad(d.getMinutes())}`, m = r.newsMinutes || NEWS_DEFAULT; add('warn', `Major news at ${hm} (${e.currency} ${e.title}): no trade ${m} min either side${r.newsMinutes ? ', your firm forbids it' : ''}.`, `Annonce majeure à ${hm} (${e.currency} ${e.title}) : aucun trade ${m} min avant et après${r.newsMinutes ? ', ta firme l’interdit' : ''}.`, '/news') }
  return out
}

/** What a set of closed trades shows, measured against the rules of the account. */
export function propReview(a: Account, trades: Trade[], c: Pick<CoachCtx, 't' | 'money'>): Line[] {
  const { t, money } = c, r = a.prop!, ts = closedSorted(trades).filter(x => x.accountId === a.id), out: Line[] = [], add = (tone: Line['tone'], en: string, fr: string) => { out.push({ tone, text: t(en, fr) }) }
  if (!ts.length) return out
  const s = computeStats(ts), daily = a.balance * r.dailyLossPct / 100, many = (n: number) => n > 1 ? 's' : ''
  const news = ts.filter(x => r.newsMinutes && x.news && Math.abs(x.news.min) <= r.newsMinutes).length, lots = ts.filter(x => r.maxLots && (x.size ?? 0) > r.maxLots).length, held = ts.filter(x => r.noWeekend && weekStart(x.openedAt) !== weekStart(closeTime(x))).length
  if (news) add('bad', `${news} trade${many(news)} taken too close to major news for this firm.`, `${news} trade${many(news)} pris trop près d’une annonce majeure pour cette firme.`)
  if (lots) add('bad', `${lots} trade${many(lots)} above the ${r.maxLots} lots allowed.`, `${lots} trade${many(lots)} au-dessus des ${r.maxLots} lots autorisés.`)
  if (held) add('bad', `${held} trade${many(held)} held over a weekend, which this firm forbids.`, `${held} trade${many(held)} gardé${many(held)} pendant un week-end, ce que cette firme interdit.`)
  const days = byDay(ts), hit = [...days].filter(([, d]) => daily > 0 && d.pnl <= -daily).length
  if (hit) add('bad', `Daily loss limit reached on ${hit} day${many(hit)}.`, `Perte max du jour atteinte sur ${hit} journée${many(hit)}.`)
  else if (daily > 0 && -s.worstDay >= daily * .6) add('warn', `Your worst day used ${Math.round(-s.worstDay / daily * 100)}% of the daily limit. Stop earlier.`, `Ta pire journée a consommé ${Math.round(-s.worstDay / daily * 100)} % de la limite du jour. Arrête-toi plus tôt.`)
  const big = daily > 0 ? ts.filter(x => x.risk > daily / 3 + 1e-6).length : 0
  if (big) add('warn', `${big} trade${many(big)} risked more than a third of the daily limit (${money(daily / 3)}). Three losses in a row would end the account.`, `${big} trade${many(big)} ont risqué plus d’un tiers de la limite du jour (${money(daily / 3)}). Trois pertes de suite suffiraient à perdre le compte.`.replace(/^1 trade ont/, '1 trade a'))
  // Trades opened once two losses were already closed that day.
  const late = ts.filter(x => ts.filter(o => outcome(o) === 'loss' && tradeDay(o) === x.openedAt.slice(0, 10) && closeTime(o) <= x.openedAt && o.id !== x.id).length >= 2), lateNet = sum(late.map(x => x.pnl!))
  if (late.length && lateNet < 0) add('warn', `Trading on after 2 losses in a day cost you ${money(-lateNet)}.`, `Continuer après 2 pertes dans la journée t’a coûté ${money(-lateNet)}.`)
  const ign = ts.filter(x => x.ignored?.length), ignNet = sum(ign.map(x => x.pnl!))
  if (ign.length) add(ignNet < 0 ? 'bad' : 'warn', `${ign.length} trade${many(ign.length)} taken against the coach’s advice: ${money(ignNet)} in all.`, `${ign.length} trade${many(ign.length)} pris malgré l’avis du coach : ${money(ignNet)} au total.`)
  const mk = groupBy(ts, x => x.pair).filter(g => g.n >= 3), worst = mk.at(-1), best = mk[0], ses = groupBy(ts, x => x.session).filter(g => g.n >= 4).at(-1)
  if (worst && worst.net < 0) add('warn', `${worst.key} is losing on this account: ${money(worst.net)} over ${worst.n} trades. Drop it until the phase is over.`, `${worst.key} perd sur ce compte : ${money(worst.net)} sur ${worst.n} trades. Laisse-le de côté pendant cette phase.`)
  if (ses && ses.net < 0) { const n = ses.key === 'Off-hours' ? t('off-hours', 'hors session') : ses.key; add('warn', `Your weakest session is ${n}: ${money(ses.net)} over ${ses.n} trades.`, `Ta session la plus faible est ${n} : ${money(ses.net)} sur ${ses.n} trades.`) }
  const wd = groupBy(ts, x => String(parseDay(x.openedAt).getDay())).filter(g => g.n >= 4).at(-1)
  // 4 January 2026 is a Sunday.
  if (wd && wd.net < 0) { const n = dateFmt(t('en-US', 'fr-FR'), { weekday: 'long' }).format(new Date(2026, 0, 4 + Number(wd.key))); add('warn', `${n} is your weakest day: ${money(wd.net)} over ${wd.n} trades. Cut your size that day.`, `Le ${n} est ton jour le plus faible : ${money(wd.net)} sur ${wd.n} trades. Réduis ta taille ce jour-là.`) }
  if (s.wins >= 3 && s.losses >= 3 && s.avgWin < -s.avgLoss) add('warn', `Your average win (${money(s.avgWin)}) is smaller than your average loss (${money(-s.avgLoss)}).`, `Ton gain moyen (${money(s.avgWin)}) est plus petit que ta perte moyenne (${money(-s.avgLoss)}).`)
  if (best && best.net > 0) add('good', `${best.key} works best here: ${money(best.net)} over ${best.n} trades.`, `${best.key} te réussit le mieux ici : ${money(best.net)} sur ${best.n} trades.`)
  if (!news && !lots && !held && !hit && s.n >= 3) add('good', `No breach of the firm’s rules found over ${s.n} trades.`, `Aucune infraction aux règles de la firme repérée sur ${s.n} trades.`)
  return out
}

/** One priority per live account, the most urgent first. */
export function propBrief(accounts: Account[], c: CoachCtx, lost: { n: number; fees: number }): Line[] {
  const rank = { bad: 0, warn: 1, good: 2 }, out = accounts.map(a => { const all = propAdvice(a, c), l = all.find(x => x.tone === 'bad') ?? all[0]; return l && { ...l, text: `${a.name} : ${l.text}` } }).filter((x): x is Line => !!x).sort((x, y) => rank[x.tone] - rank[y.tone])
  if (lost.n >= 2) out.push({ tone: 'warn', text: c.t(`${lost.n} challenges lost so far, ${c.money(lost.fees)} in fees overall. Read their reports before buying another one.`, `${lost.n} challenges perdus jusqu’ici, ${c.money(lost.fees)} de frais au total. Lis leurs rapports avant d’en acheter un autre.`) })
  return out
}

export type RuleState = 'ok' | 'todo' | 'bad'
export interface PropReport {
  account: Account; from: string; to: string; opening: number; closing: number; withdrawn: number; received: number; fees: number
  trades: { x: Trade & { pnl: number }; balance: number }[]; stats: ReturnType<typeof computeStats>
  days: { day: string; n: number; pnl: number; balance: number; used: number }[]; payouts: Payout[]
  rules: { label: string; value: string; limit: string; state: RuleState }[]; coach: Line[]
}
/** The financial report of one account between two days, both included. */
export function propReport(a: Account, from: string, to: string, c: CoachCtx): PropReport {
  const { t, money } = c, r = a.prop!, now = c.now.slice(0, 10), split = (r.splitPct || 100) / 100, mine = closedSorted(c.trades.filter(x => x.accountId === a.id)).filter(x => tradeDay(x) <= to), pays = c.payouts.filter(p => p.accountId === a.id && p.date <= to), outs = pays.filter(p => p.kind === 'payout')
  // Same order as propStatus: a payout counts after the trades of its day.
  const paidBefore = (day: string) => sum(outs.filter(p => p.date < day).map(p => p.amount / split))
  let run = a.balance; const all = mine.map(x => { run += x.pnl!; return { x: x as Trade & { pnl: number }, balance: run - paidBefore(tradeDay(x)) } }), list = all.filter(y => tradeDay(y.x) >= from)
  const opening = a.balance + sum(all.filter(y => tradeDay(y.x) < from).map(y => y.x.pnl)) - paidBefore(from), stats = computeStats(list.map(y => y.x)), here = pays.filter(p => p.date >= from), withdrawn = sum(here.filter(p => p.kind === 'payout').map(p => p.amount / split))
  const s = propStatus(a, mine, to < now ? to : now, pays), daily = s.dailyLimit
  const days = [...byDay(list.map(y => y.x))].map(([day, d]) => ({ day, n: d.trades.length, pnl: d.pnl, balance: list.filter(y => tradeDay(y.x) === day).at(-1)!.balance, used: daily ? Math.max(0, -d.pnl) / daily : 0 }))
  const rules: PropReport['rules'] = [], rule = (label: string, value: string, limit: string, state: RuleState) => rules.push({ label, value, limit, state }), worst = Math.max(0, -stats.worstDay)
  if (s.target > 0) rule(t('Profit target', 'Objectif de profit'), money(s.earned), money(s.target), s.targetHit ? 'ok' : 'todo')
  if (r.minDays > 0) rule(t('Trading days', 'Jours de trading'), String(s.days), `${r.minDays} min`, s.daysOk ? 'ok' : 'todo')
  if (daily > 0) rule(t('Worst day of the period', 'Pire journée de la période'), money(worst), `${money(daily)} max`, worst >= daily ? 'bad' : 'ok')
  if (s.maxLoss > 0) rule(t('Room before losing the account', 'Marge avant de perdre le compte'), money(s.room), t(`lost below ${money(s.floor)}`, `perdu sous ${money(s.floor)}`), s.breach?.rule === 'max' || s.room <= 0 ? 'bad' : 'ok')
  if (r.consistencyPct > 0) rule(t('Best day, share of profit', 'Part du meilleur jour'), s.earned > 0 ? `${Math.round(s.share)} %` : '–', `${r.consistencyPct} % max`, s.consistent ? 'ok' : 'todo')
  return {
    account: a, from, to, opening, closing: opening + stats.net - withdrawn, withdrawn, received: sum(here.filter(p => p.kind === 'payout' && p.status === 'received').map(p => p.amount)), fees: sum(here.filter(p => p.kind === 'fee').map(p => p.amount)),
    trades: list, stats, days, payouts: here, rules, coach: [...propReview(a, list.map(y => y.x), c), ...(to >= now && !a.archived ? propAdvice(a, c) : [])],
  }
}
/** Results of every prop account, grouped by phase, finished ones included. */
export const phaseStats = (accounts: Account[], trades: Trade[]) => (['evaluation', 'verification', 'funded'] as const).map(phase => { const ids = new Set(accounts.filter(a => a.prop?.phase === phase).map(a => a.id)); return { phase, accounts: ids.size, s: computeStats(trades.filter(x => ids.has(x.accountId) && isClosed(x))) } }).filter(x => x.accounts > 0)
