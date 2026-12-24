import type { Account, Payout, PlanRules, Session, Settings, Trade, TradingPlan } from './types'
import { nameOf, targetsOf, type NewsEvent } from './news'
import { planCurrencies, sameMarket } from './plan'
import { dayScore, type Book } from './routine'
import { addDays, closeTime, fx, groupBy, isClosed, outcome, pad, sum, today, tradeDay } from './stats'

type T = (en: string, fr: string) => string
export type RuleId = 'pair' | 'session' | 'hours' | 'risk' | 'rr' | 'stop' | 'count' | 'losses' | 'dayloss' | 'news'
export interface Breach { rule: RuleId; text: string }
export interface Ctx { plan?: TradingPlan; settings: Settings; accounts: Account[]; trades: Trade[]; events: NewsEvent[]; t: T; payouts?: Payout[] }
export const isCopy = (x: Trade) => !!x.copyGroup && !x.copyMaster
export const NEWS_DEFAULT = 30, NEWS_MAX = 120

/** The major announcement closest to an entry, up to two hours away. Negative minutes: it came before the entry. */
export function nearNews(x: Pick<Trade, 'pair' | 'openedAt'>, events: NewsEvent[]): Trade['news'] {
  const at = Date.parse(x.openedAt), cur = targetsOf(x.pair ?? '')
  const e = events.filter(e => e.impact === 'High' && Math.abs(e.at - at) <= NEWS_MAX * 60000 && (e.currency === 'ALL' || cur.includes(e.currency))).sort((a, b) => Math.abs(a.at - at) - Math.abs(b.at - at))[0]
  return e && { title: nameOf(e), min: Math.round((e.at - at) / 60000) }
}
/** The feed only covers the current week, so the announcement is kept with the trade when it is saved. */
export function stampNews(x: Trade, old: Partial<Trade>, events: NewsEvent[]): Trade['news'] {
  const at = Date.parse(x.openedAt), feed = events.filter(e => !e.own), covered = feed.length > 0 && at >= Math.min(...feed.map(e => e.at)) && at <= Math.max(...feed.map(e => e.at)), mine = covered ? undefined : nearNews(x, events.filter(e => e.own))
  return covered ? nearNews(x, events) : mine ?? (old.openedAt === x.openedAt && old.pair === x.pair ? old.news : undefined)
}

export const byOpenDay = (ts: Trade[]) => { const m = new Map<string, Trade[]>(); for (const x of ts) if (!isCopy(x)) { const d = x.openedAt.slice(0, 10), l = m.get(d); if (l) l.push(x); else m.set(d, [x]) } return m }
const at = (n: number, t: T) => n > 0 ? t(`${n} min before`, `${n} min avant`) : n < 0 ? t(`${-n} min after`, `${-n} min après`) : t('at the same time as', 'en même temps que')

const steps = new WeakMap<Trade[], Map<string, [string, number][]>>()
/** The balance an account had when a trade was opened: risk is measured against it, not against the first deposit. A prop firm account never counts below its size. */
export function balanceBefore(a: Account, c: Pick<Ctx, 'trades' | 'payouts'>, when: string): number {
  let m = steps.get(c.trades); if (!m) { m = new Map(); for (const x of c.trades) if (isClosed(x)) { const l = m.get(x.accountId), s: [string, number] = [closeTime(x), x.pnl ?? 0]; if (l) l.push(s); else m.set(x.accountId, [s]) } steps.set(c.trades, m) }
  let b = a.balance; for (const [at, n] of m.get(a.id) ?? []) if (at < when) b += n
  const day = when.slice(0, 10); if (!a.prop) for (const v of a.moves ?? []) if (v.date <= day) b += v.amount
  for (const p of c.payouts ?? []) if (p.accountId === a.id && p.kind === 'payout' && p.date <= day && (a.prop || p.status === 'received')) b -= p.amount / ((a.prop?.splitPct || 100) / 100)
  return a.prop ? Math.max(a.balance, b) : b
}

/** Compares one trade with the rules of the saved plan. Without a plan, only the missing stop and major news are looked at. */
export function checkTrade(x: Trade, c: Ctx, day = byOpenDay(c.trades)): Breach[] {
  const { t, settings: s } = c, r: PlanRules | undefined = c.plan?.rules, out: Breach[] = [], add = (rule: RuleId, en: string, fr: string) => { out.push({ rule, text: t(en, fr) }) }
  const acc = c.accounts.find(a => a.id === x.accountId), bal = acc && r && x.risk > 0 ? Math.max(balanceBefore(acc, c, x.openedAt), balanceBefore(acc, c, `${x.openedAt.slice(0, 10)}T00:00`)) : 0, time = x.openedAt.slice(11, 16)
  if (r?.pairs.length && x.pair && !r.pairs.some(p => sameMarket(p, x.pair))) add('pair', `${x.pair} is not in your plan’s markets.`, `${x.pair} n’est pas dans les marchés de ton plan.`)
  if (r?.sessions.length && !r.sessions.includes(x.session)) add('session', `Your plan does not include this session (${name(x.session, t)}).`, `Cette session (${name(x.session, t)}) n’est pas prévue dans ton plan.`)
  if (r?.from && r.to && (r.from <= r.to ? time < r.from || time > r.to : time < r.from && time > r.to)) add('hours', `Entry at ${time}, outside your hours (${r.from} to ${r.to}).`, `Entrée à ${time}, hors de tes horaires (${r.from} à ${r.to}).`)
  // The balance of the morning still counts after losses in the day. Five percent of tolerance, because lot sizes are rounded.
  if (r && bal > 0 && x.risk > bal * s.riskPct / 100 * 1.05) add('risk', `Risk of ${fx(x.risk / bal * 100, 2)}%, above your ${fx(s.riskPct, 2)}%.`, `Risque de ${fx(x.risk / bal * 100, 2)} %, au-dessus de tes ${fx(s.riskPct, 2)} %.`)
  if (x.entry && !x.stop) add('stop', 'No stop is recorded.', 'Aucun stop n’est renseigné.')
  if (r?.minRR && x.entry && x.stop && x.target && x.entry !== x.stop) { const v = Math.abs(x.target - x.entry) / Math.abs(x.entry - x.stop); if (v < r.minRR * .98) add('rr', `Ratio of 1:${fx(v, 1)}, below your 1:${fx(r.minRR, 1)}.`, `Ratio de 1:${fx(v, 1)}, sous ton minimum de 1:${fx(r.minRR, 1)}.`) }
  if (r) {
    const before = (day.get(x.openedAt.slice(0, 10)) ?? []).filter(o => o.id !== x.id && (o.openedAt < x.openedAt || (o.openedAt === x.openedAt && (!x.id || o.id < x.id))))
    const done = before.filter(o => isClosed(o) && closeTime(o) <= x.openedAt), lost = done.filter(o => outcome(o) === 'loss').length, net = sum(done.filter(o => o.accountId === x.accountId).map(o => o.pnl!))
    if (r.maxTrades && before.length >= r.maxTrades) add('count', `Trade number ${before.length + 1} of the day, your limit is ${r.maxTrades}.`, `Trade n° ${before.length + 1} de la journée, ta limite est de ${r.maxTrades}.`)
    if (r.maxLosses && lost >= r.maxLosses) add('losses', `Opened after ${lost} losses that day, your plan says stop at ${r.maxLosses}.`, `Ouvert après ${lost} perte${lost > 1 ? 's' : ''} ce jour-là, ton plan dit stop à ${r.maxLosses}.`)
    if (bal > 0 && s.dailyLossPct > 0 && net <= -bal * s.dailyLossPct / 100) add('dayloss', `Your daily loss limit (${fx(s.dailyLossPct, 1)}%) was already reached.`, `Ta perte maximale du jour (${fx(s.dailyLossPct, 1)} %) était déjà atteinte.`)
  }
  const n = nearNews(x, c.events) ?? x.news
  if (n && Math.abs(n.min) <= (r?.newsMinutes ?? NEWS_DEFAULT)) add('news', `Entry ${at(n.min, t)} ${n.title}. Spreads and slippage can widen.`, `Entrée ${at(n.min, t)} ${n.title}. Les spreads et le slippage peuvent augmenter.`)
  return out
}
export const name = (s: Session, t: T) => s === 'Off-hours' ? t('off-hours', 'hors session') : s
export const ruleName = (r: RuleId, t: T) => ({ pair: t('Markets of the plan', 'Marchés du plan'), session: t('Sessions', 'Sessions'), hours: t('Trading hours', 'Horaires'), risk: t('Risk per trade', 'Risque par trade'), rr: t('Minimum ratio', 'Ratio minimum'), stop: t('Stop recorded', 'Stop renseigné'), count: t('Trades per day', 'Trades par jour'), losses: t('Stop after losses', 'Arrêt après des pertes'), dayloss: t('Daily loss limit', 'Perte maximale du jour'), news: t('Distance from major news', 'Distance des annonces majeures') })[r]
const RULE_TIP: Record<RuleId, [string, string]> = {
  pair: ['Trade only the markets written in your plan, or update the plan first.', 'Trade seulement les marchés écrits dans ton plan, ou mets d’abord le plan à jour.'],
  session: ['Close the platform outside your sessions.', 'Ferme la plateforme en dehors de tes sessions.'],
  hours: ['Set an alarm at the end of your trading hours.', 'Mets une alarme à la fin de tes horaires de trading.'],
  risk: ['Work out the size with the position calculator before each entry.', 'Calcule ta taille avec le calculateur de position avant chaque entrée.'],
  rr: ['Skip the setup when the target is too close.', 'Laisse passer le setup quand l’objectif est trop proche.'],
  stop: ['Write the stop down before you enter.', 'Écris ton stop avant d’entrer.'],
  count: ['Once your limit is reached, close the platform until tomorrow.', 'Une fois ta limite atteinte, ferme la plateforme jusqu’à demain.'],
  losses: ['After your last allowed loss, stop for the day.', 'Après ta dernière perte autorisée, arrête pour la journée.'],
  dayloss: ['At the daily loss limit, stop. Tomorrow is another session.', 'À la perte maximale du jour, arrête. Demain est une autre séance.'],
  news: ['Check the economic calendar before each entry.', 'Regarde les annonces économiques avant chaque entrée.'],
}
export const ruleTip = (r: RuleId, t: T) => t(...RULE_TIP[r])

export interface Adherence { checked: number; ok: number; brokenNet: number; rules: { rule: RuleId; n: number; net: number }[] }
/** How a set of trades respected the plan. `c.trades` must hold every trade, so daily limits are counted in full. */
export function adherence(ts: Trade[], c: Ctx): Adherence {
  const day = byOpenDay(c.trades), m = new Map<RuleId, { n: number; net: number }>(), mine = ts.filter(x => !isCopy(x)); let ok = 0, brokenNet = 0
  for (const x of mine) {
    const b = checkTrade(x, c, day); if (!b.length) { ok++; continue }
    brokenNet += x.pnl ?? 0
    for (const { rule } of b) { const g = m.get(rule) ?? { n: 0, net: 0 }; g.n++; g.net += x.pnl ?? 0; m.set(rule, g) }
  }
  return { checked: mine.length, ok, brokenNet, rules: [...m].map(([rule, g]) => ({ rule, ...g })).sort((a, b) => b.n - a.n) }
}

/* ---------- Common mistakes ---------- */
const TIPS: [RegExp, [string, string]][] = [
  [/sans plan|no plan|sin plan|san plan/i, ['Write entry, stop and target in the planner first. If you cannot, there is no trade.', 'Écris d’abord entrée, stop et objectif dans le plan de trade. Si tu n’y arrives pas, il n’y a pas de trade.']],
  [/revenge/i, ['After a loss, step away for 30 minutes. The breathing exercise helps.', 'Après une perte, éloigne-toi 30 minutes. L’exercice de respiration aide.']],
  [/surtrad|overtrad|sobreoper|tw[oò]p trade/i, ['Set a number of trades per day in your plan, and stop when you reach it.', 'Fixe un nombre de trades par jour dans ton plan, et arrête quand tu l’atteins.']],
  [/sl d[ée]plac|moved sl|sl movido|sl deplase/i, ['Once the order is placed, the stop may only move towards profit.', 'Une fois l’ordre placé, le stop ne bouge que dans le sens du gain.']],
  [/trop gros|oversize|demasiado grande|tw[oò] gwo/i, ['Take the size from the position calculator, never by feel.', 'Prends la taille du calculateur de position, jamais au ressenti.']],
  [/fomo/i, ['If price left without you, wait for a retest or for the next setup.', 'Si le prix est parti sans toi, attends un retest ou le setup suivant.']],
  [/h[âa]tive|early exit|salida temprana|soti bon[eè]/i, ['Write down what would make you exit early. Without that signal, leave the trade alone.', 'Écris ce qui justifierait une sortie anticipée. Sans ce signal, laisse courir.']],
  [/tardive|late entry|entrada tard|antre an reta/i, ['Place a limit order on your level rather than chasing price.', 'Place un ordre limite sur ton niveau plutôt que de courir après le prix.']],
]
export const mistakeTip = (tag: string, t: T) => t(...(TIPS.find(([r]) => r.test(tag))?.[1] ?? ['Write one sentence on what triggers it, and read it before each session.', 'Écris en une phrase ce qui la déclenche, et relis-la avant chaque séance.']))
/** Mistakes tagged on trades, most frequent first, compared with the same length of time before. */
/** A copied trade is one decision: it counts once, but its money counts in full. */
export function commonMistakes(all: Trade[], from: string, to: string, prevFrom: string) {
  const day = (x: Trade) => tradeDay(x), ts = all.filter(x => !isCopy(x)), now = all.filter(x => day(x) >= from && day(x) <= to), old = ts.filter(x => day(x) >= prevFrom && day(x) < from)
  const count = (l: Trade[], k: string) => l.filter(x => x.mistakes.includes(k)).length
  return groupBy(now, x => x.mistakes).map(g => ({ tag: g.key, n: count(now.filter(x => !isCopy(x) && isClosed(x)), g.key), net: g.net, before: count(old, g.key) })).sort((a, b) => b.n - a.n || a.net - b.net).slice(0, 5)
}

/* ---------- One trade, and the day ahead ---------- */
export interface Line { tone: 'good' | 'bad' | 'warn'; text: string; to?: string }
export function tradeVerdict(x: Trade, breaches: Breach[], planned: boolean, t: T): Line {
  const o = outcome(x), n = breaches.length
  if (n) return { tone: 'bad', text: o === 'win' ? t('It won, but outside your rules. Do not make it a habit.', 'Gagné, mais hors de tes règles. N’en fais pas une habitude.') : o === 'loss' ? t('An avoidable loss: your rules would have kept you out.', 'Perte évitable : tes règles t’auraient tenu à l’écart.') : t('Outside your rules.', 'Hors de tes règles.') }
  if (x.mistakes.length) return { tone: 'warn', text: mistakeTip(x.mistakes[0], t) }
  if (!planned) return { tone: 'good', text: t('Nothing to report.', 'Rien à signaler.') }
  return { tone: 'good', text: o === 'loss' ? t('A normal loss: your rules were respected.', 'Perte normale : tes règles ont été respectées.') : t('In line with your plan.', 'Conforme à ton plan.') }
}
/** What to know about a trade while it is being typed: past results on this market, and the last loss. */
export function newTradeHints(x: Trade, c: Ctx, money: (n: number) => string): string[] {
  const { t } = c, out: string[] = [], past = c.trades.filter(o => o.id !== x.id && !isCopy(o) && isClosed(o) && closeTime(o) <= x.openedAt)
  const g = groupBy(past.filter(o => sameMarket(o.pair, x.pair ?? '')), () => 'x')[0]
  if (g && g.n >= 5 && g.net < 0) out.push(t(`${x.pair} has cost you ${money(-g.net)} over ${g.n} trades.`, `${x.pair} t’a coûté ${money(-g.net)} sur ${g.n} trades.`))
  const last = past.filter(o => tradeDay(o) === x.openedAt.slice(0, 10)).sort((a, b) => closeTime(a).localeCompare(closeTime(b))).at(-1)
  if (last && outcome(last) === 'loss') { const m = Math.round((Date.parse(x.openedAt) - Date.parse(closeTime(last))) / 60000); if (m <= 30) out.push(t(`You closed a loss ${m} min earlier. Make sure this is not a revenge trade.`, `Tu as clôturé une perte ${m} min plus tôt. Vérifie que ce n’est pas un trade de revanche.`)) }
  return out
}
export function dayBrief(c: Ctx, book: Book, now = new Date(), day = today()): Line[] {
  const { t, plan, settings: s } = c, r = plan?.rules, out: Line[] = [], mine = c.trades.filter(x => !isCopy(x)), td = mine.filter(x => x.openedAt.startsWith(day)), lost = td.filter(x => outcome(x) === 'loss').length
  if (r?.maxLosses && lost >= r.maxLosses) out.push({ tone: 'bad', text: t(`${lost} losses today: your plan says stop.`, `${lost} perte${lost > 1 ? 's' : ''} aujourd’hui : ton plan dit stop.`) })
  else if (r?.maxTrades) { const left = r.maxTrades - td.length; out.push(left > 0 ? { tone: 'good', text: t(`You can still take ${left} of your ${r.maxTrades} trades today.`, `Il te reste ${left} trade${left > 1 ? 's' : ''} sur ${r.maxTrades} aujourd’hui.`) } : { tone: 'bad', text: t('You have reached your number of trades for today.', 'Tu as atteint ton nombre de trades pour aujourd’hui.') }) }
  const cur = planCurrencies(r?.pairs.length ? r.pairs : s.pairs), end = new Date(now); end.setHours(24, 0, 0, 0)
  const news = c.events.filter(e => e.impact === 'High' && e.at > now.getTime() && e.at < end.getTime() && (e.currency === 'ALL' || cur.has(e.currency))), hm = (n: number) => { const d = new Date(n); return `${pad(d.getHours())}:${pad(d.getMinutes())}` }
  if (news.length) out.push({ tone: 'warn', to: '/news', text: t(`Major news today: ${news.slice(0, 3).map(e => `${hm(e.at)} ${nameOf(e)}`).join(', ')}. Stay out ${r?.newsMinutes ?? NEWS_DEFAULT} min either side.`, `Annonces majeures aujourd’hui : ${news.slice(0, 3).map(e => `${hm(e.at)} ${nameOf(e)}`).join(', ')}. Reste à l’écart ${r?.newsMinutes ?? NEWS_DEFAULT} min avant et après.`) })
  else if (c.events.some(e => !e.own && e.at > now.getTime())) out.push({ tone: 'good', to: '/news', text: t('No major news left today for your markets.', 'Plus d’annonce majeure aujourd’hui pour tes marchés.') })
  const m = commonMistakes(c.trades, addDays(day, -29), day, addDays(day, -59))[0]
  if (m) out.push({ tone: 'warn', to: '/mistakes', text: t(`Watch out for “${m.tag}” (${m.n} time${m.n > 1 ? 's' : ''} in 30 days). ${mistakeTip(m.tag, t)}`, `Attention à « ${m.tag} » (${m.n} fois en 30 jours). ${mistakeTip(m.tag, t)}`) })
  const done = dayScore(book, day, day)
  if (done !== null && done < 1) out.push({ tone: 'warn', to: '/routine', text: t(`Your routine is ${Math.round(done * 100)}% done.`, `Ta routine est faite à ${Math.round(done * 100)} %.`) })
  return out
}
