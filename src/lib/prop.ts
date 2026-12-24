import type { Account, Payout, PropRules, Settings, Trade } from './types'
import { nearNews } from './advisor'
import type { NewsEvent } from './news'
import { monteCarlo } from './risk'
import { addDays, closedSorted, closeTime, computeStats, isClosed, parseDay, sum, tradeDay } from './stats'

type T = (en: string, fr: string) => string
type Fmt = (n: number) => string
export const RULE0: PropRules = { firm: '', phase: 'evaluation', targetPct: 8, dailyLossPct: 5, maxLossPct: 10, trailing: false, minDays: 4, consistencyPct: 0, splitPct: 80 }

/** What leaves the account when a payout is made. The journal records the trader's share, the firm takes the rest. */
export const gross = (a: Account, p: Payout) => p.amount / ((a.prop?.splitPct || 100) / 100)
/** Current balance: start, results, less what was withdrawn. */
export const balanceOf = (a: Account, ts: Trade[], ps: Payout[]) => a.balance + sum((a.prop ? [] : a.moves ?? []).map(m => m.amount)) + computeStats(ts.filter(t => t.accountId === a.id)).net - ps.filter(p => p.accountId === a.id && p.kind === 'payout' && (a.prop || p.status === 'received')).reduce((x, p) => x + gross(a, p), 0)
const payoutsOf = (a: Account, ps: Payout[]) => ps.filter(p => p.accountId === a.id && p.kind === 'payout').sort((x, y) => x.date.localeCompare(y.date))

/** Evaluates rules on closed trades only: floating losses are not visible to the journal. */
export function propStatus(a: Account, trades: Trade[], day: string, payouts: Payout[] = []) {
  const r = a.prop!, start = a.balance, mine = trades.filter(t => t.accountId === a.id), ts = closedSorted(mine), out = payoutsOf(a, payouts)
  const maxLoss = start * r.maxLossPct / 100, dailyLimit = start * r.dailyLossPct / 100, target = start * r.targetPct / 100
  const floorAt = (peak: number) => { const f = (r.trailing ? peak : start) - maxLoss; return r.trailing && r.lock ? Math.min(f, start) : f }
  let eq = start, peak = start, paid = 0, breach: null | { rule: 'daily' | 'max'; day: string } = null
  const dayPnl = new Map<string, number>()
  // A payout lowers the balance without being a loss. It counts after the trades of its day.
  const pay = (before: string) => { while (out.length && out[0].date < before) { const g = gross(a, out.shift()!); eq -= g; paid += g } }
  for (const t of ts) {
    const d = tradeDay(t); pay(d)
    const p = (dayPnl.get(d) ?? 0) + t.pnl!
    dayPnl.set(d, p); eq += t.pnl!
    if (!breach && maxLoss > 0 && eq <= floorAt(peak)) breach = { rule: 'max', day: d }
    if (!breach && dailyLimit > 0 && p <= -dailyLimit) breach = { rule: 'daily', day: d }
    peak = Math.max(peak, eq)
  }
  pay('9999')
  const profit = eq - start, earned = profit + paid, floor = floorAt(peak), todayPnl = dayPnl.get(day) ?? 0
  const best = Math.max(0, ...dayPnl.values()), share = earned > 0 ? best / earned * 100 : 0
  const consistent = !r.consistencyPct || (earned > 0 && share <= r.consistencyPct)
  const targetHit = target > 0 && earned >= target - 1e-9, daysOk = dayPnl.size >= r.minDays
  return {
    equity: eq, profit, earned, target, floor, room: Math.max(0, eq - floor), maxLoss, dailyLimit, todayPnl, best,
    dailyRoom: dailyLimit ? Math.max(0, dailyLimit + todayPnl) : Infinity,
    openRisk: sum(mine.filter(t => !isClosed(t)).map(t => t.risk)),
    days: dayPnl.size, share, consistent, targetHit, daysOk, breach,
    state: breach ? 'breached' as const : targetHit && daysOk && consistent ? 'passed' as const : 'active' as const,
  }
}
export type PropStatus = ReturnType<typeof propStatus>
const between = (a: string, b: string) => Math.round((parseDay(b).getTime() - parseDay(a).getTime()) / 86400000)

/** Practical figures for today: how much to risk, what is missing, and which dates matter. */
export function propPlan(a: Account, s: PropStatus, settings: Pick<Settings, 'riskPct'>, day: string, payouts: Payout[] = []) {
  const r = a.prop!, left = Math.max(0, Math.min(s.dailyRoom, s.room) - s.openRisk)
  const missing = Math.max(0, s.target - s.earned)
  // Small enough to survive three losses today and eight in all, and never more than what is left to earn.
  const cap = s.target <= 0 ? Infinity : missing > 0 ? missing : a.balance * .001
  const risk = s.breach ? 0 : Math.floor(Math.max(0, Math.min(a.balance * settings.riskPct / 100, (s.dailyRoom - s.openRisk) / 3, (s.room - s.openRisk) / 8, cap)))
  const pace = s.days ? s.earned / s.days : 0, c = r.consistencyPct / 100
  const last = payoutsOf(a, payouts).at(-1)?.date, base = last ?? r.start
  return {
    left, risk, missing,
    paceDays: missing > 0 && pace > 0 ? Math.ceil(missing / pace) : null,
    deadline: r.maxDays && r.start ? between(day, addDays(r.start, r.maxDays)) : null,
    /** Total profit that brings the best day back under the consistency limit. */
    needTotal: c > 0 && !s.consistent && s.best > 0 ? s.best / c : null,
    /** Most that can be earned today without breaking the consistency rule. */
    dayCap: c > 0 && c < 1 && s.earned - s.todayPnl > 0 ? Math.floor(c * (s.earned - s.todayPnl) / (1 - c)) : null,
    payoutDay: r.phase === 'funded' && r.payoutDays && base ? addDays(base, r.payoutDays) : null,
    available: r.phase === 'funded' && !s.breach ? Math.max(0, s.profit) * r.splitPct / 100 : 0,
  }
}

export interface Alert { tone: 'bad' | 'warn' | 'good'; text: string }
export function propAlerts(a: Account, s: PropStatus, p: ReturnType<typeof propPlan>, trades: Trade[], now: string, t: T, money: Fmt): Alert[] {
  const r = a.prop!, day = now.slice(0, 10), out: Alert[] = [], add = (tone: Alert['tone'], en: string, fr: string) => { out.push({ tone, text: t(en, fr) }) }
  if (s.breach) { add('bad', 'A rule was broken. Check with your firm, then close this phase.', 'Une règle a été enfreinte. Vérifie avec ta firme, puis clôture cette phase.'); return out }
  if (s.dailyLimit && s.dailyRoom <= s.dailyLimit * .4) add('bad', `Only ${money(s.dailyRoom)} left before the daily limit. Stop for today.`, `Plus que ${money(s.dailyRoom)} avant la limite du jour. Arrête pour aujourd’hui.`)
  if (s.maxLoss && s.room <= s.maxLoss * .4) add('bad', `Only ${money(s.room)} left before losing the account. Cut your size.`, `Plus que ${money(s.room)} avant de perdre le compte. Réduis ta taille.`)
  if (s.state === 'passed') add('good', 'Target and conditions met. Stop trading and move to the next phase.', 'Objectif et conditions atteints. Arrête de trader et passe à la phase suivante.')
  else if (s.targetHit && !s.daysOk) { const n = r.minDays - s.days; add('good', `Target reached: ${n} more trading day${n > 1 ? 's' : ''} needed. Trade very small.`, `Objectif atteint : encore ${n} jour${n > 1 ? 's' : ''} de trading. Trade très petit.`) }
  if (p.needTotal !== null && s.earned > 0) add('warn', `Your best day weighs ${Math.round(s.share)}% of profit, above ${r.consistencyPct}%. Bring total profit to ${money(p.needTotal)}.`, `Ton meilleur jour pèse ${Math.round(s.share)} % du profit, au-dessus de ${r.consistencyPct} %. Monte le profit total à ${money(p.needTotal)}.`)
  if (p.deadline !== null && s.state !== 'passed' && p.deadline <= 7) { if (p.deadline < 0) add('bad', 'The time limit has passed.', 'Le délai est dépassé.'); else add('warn', `${p.deadline} day${p.deadline === 1 ? '' : 's'} left before the deadline.`, `Il reste ${p.deadline} jour${p.deadline > 1 ? 's' : ''} avant la fin du délai.`) }
  if (p.payoutDay && p.payoutDay <= day && p.available > 0) add('good', `You can ask for a payout: about ${money(p.available)}.`, `Tu peux demander un retrait : environ ${money(p.available)}.`)
  const idle = trades.filter(x => x.accountId === a.id).map(closeTime).sort().at(-1)?.slice(0, 10) ?? r.start
  if (idle && between(idle, day) >= 20) add('warn', `No trade for ${between(idle, day)} days. Many firms close inactive accounts after 30.`, `Aucun trade depuis ${between(idle, day)} jours. Beaucoup de firmes ferment un compte inactif après 30.`)
  if (r.noWeekend && parseDay(day).getDay() === 5 && s.openRisk > 0) add('warn', 'Close your positions before the weekend: this firm forbids holding them.', 'Ferme tes positions avant le week-end : cette firme interdit de les garder.')
  return out
}

/** What the firm's rules say about a trade that is about to be saved. */
export function propWarnings(x: Trade, a: Account, trades: Trade[], payouts: Payout[], events: NewsEvent[], t: T, money: Fmt): string[] {
  const r = a.prop!, out: string[] = [], add = (en: string, fr: string) => { out.push(`${a.name} : ${t(en, fr)}`) }
  // Only what was known when the trade was opened.
  const day = x.openedAt.slice(0, 10), past = trades.filter(o => o.id !== x.id && o.openedAt <= x.openedAt && (!isClosed(o) || closeTime(o) <= x.openedAt)), s = propStatus(a, past, day, payouts.filter(p => p.date < day))
  if (s.breach) add('a rule of this account is already broken.', 'une règle de ce compte est déjà enfreinte.')
  else {
    const daily = s.dailyRoom - s.openRisk, room = s.room - s.openRisk
    if (x.risk >= room && s.maxLoss > 0) add(`this loss would cost you the account (${money(Math.max(0, room))} left).`, `cette perte te ferait perdre le compte (il reste ${money(Math.max(0, room))}).`)
    else if (x.risk >= daily) add(`this loss would break the daily limit (${money(Math.max(0, daily))} left today).`, `cette perte dépasserait la limite du jour (il reste ${money(Math.max(0, daily))} aujourd’hui).`)
    if (s.state === 'passed') add('the target is already reached. Every new trade puts it at risk.', 'l’objectif est déjà atteint. Chaque nouveau trade le met en danger.')
  }
  if (r.maxLots && (x.size ?? 0) > r.maxLots) add(`size above the ${r.maxLots} lots allowed.`, `taille au-dessus des ${r.maxLots} lots autorisés.`)
  const n = nearNews(x, events.filter(e => !e.own)) ?? x.news
  if (r.newsMinutes && n && Math.abs(n.min) <= r.newsMinutes) add(`the firm forbids trading ${r.newsMinutes} min around major news (${n.title}).`, `la firme interdit de trader ${r.newsMinutes} min autour d’une annonce majeure (${n.title}).`)
  if (r.noWeekend && [0, 5, 6].includes(parseDay(day).getDay()) && !isClosed(x)) add('close it before the weekend, the firm forbids holding positions.', 'ferme-le avant le week-end, la firme interdit de garder des positions.')
  return out
}

/** The next phase, as a new account with a fresh balance. The trader checks it before saving. */
export function nextPhase(a: Account, day: string, t: T): Partial<Account> | null {
  const r = a.prop!; if (r.phase === 'funded') return null
  const funded = r.phase === 'verification', name = a.name.replace(/ · [^·]*$/, '')
  return {
    kind: 'prop', broker: a.broker, balance: a.balance, copyFrom: a.copyFrom, copyRatio: a.copyRatio, fromId: a.id, name: `${name} · ${funded ? t('Funded', 'Financé') : t('Verification', 'Vérification')}`,
    prop: funded ? { ...r, phase: 'funded', targetPct: 0, minDays: 0, maxDays: undefined, payoutDays: r.payoutDays ?? 14, start: day } : { ...r, phase: 'verification', targetPct: Math.min(r.targetPct, 5), start: day },
  }
}

export interface FirmTotal { firm: string; bought: number; funded: number; lost: number; fees: number; paid: number }
/** Challenges, fees and payouts per firm. Phases of one challenge count once. */
export function propTotals(accounts: Account[], payouts: Payout[]) {
  const props = accounts.filter(a => a.prop), byId = new Map(props.map(a => [a.id, a])), m = new Map<string, FirmTotal>()
  const root = (a: Account) => { let x = a; for (let i = 0; i < 9 && x.fromId && byId.has(x.fromId); i++) x = byId.get(x.fromId)!; return x.id }
  const chains = new Map<string, Account[]>(); for (const a of props) chains.set(root(a), [...(chains.get(root(a)) ?? []), a])
  for (const [id, list] of chains) {
    const firm = byId.get(id)!.prop!.firm.trim() || byId.get(id)!.broker?.trim() || '–', g = m.get(firm) ?? { firm, bought: 0, funded: 0, lost: 0, fees: 0, paid: 0 }, ids = new Set(list.map(a => a.id))
    g.bought++; if (list.some(a => a.prop!.phase === 'funded')) g.funded++; else if (list.some(a => a.ended?.result === 'failed')) g.lost++
    for (const p of payouts) if (ids.has(p.accountId)) { if (p.kind === 'fee') g.fees += p.amount; else if (p.status === 'received') g.paid += p.amount }
    m.set(firm, g)
  }
  const firms = [...m.values()].sort((a, b) => (b.paid - b.fees) - (a.paid - a.fees)), all = (k: 'bought' | 'funded' | 'lost' | 'fees' | 'paid') => sum(firms.map(f => f[k])), done = all('funded') + all('lost')
  return { firms, bought: all('bought'), funded: all('funded'), fees: all('fees'), paid: all('paid'), rate: done ? all('funded') / done : null }
}

/** Compares several risk sizes on the same challenge. Among those that pass as often (within a point), the fastest wins. */
export function bestRisk(rs: number[], r: PropRules, perDay: number) {
  const rows = [0.25, 0.5, 0.75, 1, 1.5, 2].map(riskPct => ({ riskPct, m: monteCarlo({ rs, perDay, targetPct: r.targetPct, maxLossPct: r.maxLossPct, dailyLossPct: r.dailyLossPct, trailing: r.trailing, riskPct, runs: 1000 })! }))
  const top = Math.max(...rows.map(x => x.m.pass))
  return { rows, best: rows.filter(x => x.m.pass >= top - .01).reduce((a, b) => (b.m.median ?? Infinity) < (a.m.median ?? Infinity) ? b : a).riskPct }
}
