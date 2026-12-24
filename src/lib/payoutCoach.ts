import { dateFmt } from './i18n'
import type { Line } from './advisor'
import { CATEGORIES, categoryName, expensesOf } from './expenses'
import { gross, propPlan, propStatus } from './prop'
import { addDays, computeStats, isClosed, parseDay, sum } from './stats'
import type { Account, Budget, Expense, ExpenseCategory, Payout, Settings, Trade } from './types'

type T = (en: string, fr: string) => string
type Fmt = (n: number) => string
export const BUDGET0: Budget = { income: 0, tax: 0, save: 50, trade: 30 }
export interface PayoutCtx { accounts: Account[]; trades: Trade[]; payouts: Payout[]; expenses: Expense[]; settings: Pick<Settings, 'riskPct' | 'budget'>; day: string; t: T; money: Fmt }

/** What one account can pay out. Amounts named "share" and "safe" are what the trader receives. */
export interface Source { a: Account; kind: 'funded' | 'challenge' | 'own'; profit: number; share: number; safe: number; splitPct: number; day: string | null; ready: boolean; why?: 'breach' | 'consistency' | 'date'; openRisk: number }
export function payoutSource(a: Account, c: Pick<PayoutCtx, 'trades' | 'payouts' | 'settings' | 'day'>): Source {
  if (a.prop) {
    const r = a.prop, s = propStatus(a, c.trades, c.day, c.payouts), p = propPlan(a, s, c.settings, c.day, c.payouts), k = (r.splitPct || 100) / 100, base = { a, splitPct: r.splitPct || 100, openRisk: s.openRisk }
    if (r.phase !== 'funded') return { ...base, kind: 'challenge', profit: s.profit, share: 0, safe: 0, day: null, ready: false }
    // With a trailing limit a payout eats the room itself, so half of the maximum loss stays as a cushion.
    const free = Math.max(0, s.profit) - s.openRisk, safe = s.breach ? 0 : Math.max(0, r.trailing ? Math.min(free, s.room - s.openRisk - s.maxLoss * .5) : free), late = !!p.payoutDay && p.payoutDay > c.day
    const why = s.breach ? 'breach' as const : late ? 'date' as const : s.profit > 0 && !s.consistent ? 'consistency' as const : undefined
    return { ...base, kind: 'funded', profit: s.profit, share: s.breach ? 0 : Math.max(0, s.profit) * k, safe: Math.floor(safe * k), day: p.payoutDay, ready: !why, why }
  }
  const mine = c.trades.filter(x => x.accountId === a.id), profit = computeStats(mine).net - sum(c.payouts.filter(p => p.accountId === a.id && p.kind === 'payout').map(p => p.amount)), openRisk = sum(mine.filter(x => !isClosed(x)).map(x => x.risk))
  // On an own account half of the profit stays, so the capital keeps growing.
  return { a, kind: 'own', profit, share: Math.max(0, profit), safe: Math.floor(Math.max(0, Math.min(profit * .5, profit - openRisk))), splitPct: 100, day: null, ready: true, openRisk }
}
export const payoutSources = (c: PayoutCtx) => c.accounts.filter(a => !a.archived && a.kind !== 'demo').map(a => payoutSource(a, c)).sort((x, y) => Number(y.ready) - Number(x.ready) || y.safe - x.safe)

export interface MonthMoney { month: string; expenses: number; income: number; received: number; pending: number; need: number }
export function monthMoney(c: PayoutCtx, month = c.day.slice(0, 7)): MonthMoney {
  const expenses = sum(expensesOf(c.expenses, month).map(e => e.amount)), income = c.settings.budget?.income ?? 0, of = (s: Payout['status']) => sum(c.payouts.filter(p => p.kind === 'payout' && p.status === s && p.date.startsWith(month)).map(p => p.amount)), received = of('received'), pending = sum(c.payouts.filter(p => p.kind === 'payout' && p.status === 'pending' && p.date.slice(0, 7) <= month).map(p => p.amount)), tax = (c.settings.budget?.tax ?? 0) / 100
  // Money set aside for taxes cannot pay the bills, so the payout has to be larger.
  const net = Math.max(0, expenses - income)
  return { month, expenses, income, received, pending, need: Math.max(0, Math.ceil(tax < 1 ? net / (1 - tax) : net) - received - pending) }
}
/** Funded accounts first: that profit is lost if the account is. Own accounts only fill what is missing. */
export function advisedPayouts(list: Source[], need: number) {
  const out = new Map<string, number>(); let left = need
  for (const s of list.filter(s => s.kind === 'funded' && s.ready)) if (s.safe > 0) { out.set(s.a.id, s.safe); left -= s.safe }
  for (const s of list.filter(s => s.kind === 'own').sort((x, y) => y.safe - x.safe)) { const n = Math.floor(Math.min(Math.ceil(left), s.safe)); if (n > 0) { out.set(s.a.id, n); left -= n } }
  return { amounts: out, total: sum([...out.values()]), missing: Math.max(0, left) }
}

export interface Split { pool: number; tax: number; parts: { category: ExpenseCategory; need: number; got: number }[]; save: number; trade: number; free: number; missing: number }
/** An example of how to use the money of the month: taxes, then needs in order of importance, then the rest. */
export function splitMoney(trading: number, b: Budget, expenses: Expense[]): Split {
  const tax = Math.round(trading * Math.min(100, Math.max(0, b.tax)) / 100); let left = trading - tax + b.income
  const parts = CATEGORIES.map(category => { const need = sum(expenses.filter(e => e.category === category).map(e => e.amount)), got = Math.min(left, need); left -= got; return { category, need, got } }).filter(p => p.need > 0)
  const savePct = Math.min(100, Math.max(0, b.save)), save = Math.round(left * savePct / 100), trade = Math.min(left - save, Math.round(left * Math.min(100 - savePct, Math.max(0, b.trade)) / 100))
  return { pool: trading + b.income, tax, parts, save, trade, free: left - save - trade, missing: sum(parts.map(p => p.need - p.got)) }
}

const longDay = (d: string, t: T) => dateFmt(t('en-US', 'fr-FR'), { day: 'numeric', month: 'long' }).format(parseDay(d)), between = (a: string, b: string) => Math.round((parseDay(b).getTime() - parseDay(a).getTime()) / 86400000)
export function payoutAdvice(c: PayoutCtx, list = payoutSources(c), m = monthMoney(c), plan = advisedPayouts(list, m.need)): Line[] {
  const { t, money } = c, out: Line[] = [], add = (tone: Line['tone'], en: string, fr: string) => { out.push({ tone, text: t(en, fr) }) }, funded = list.filter(s => s.kind === 'funded'), b = { ...BUDGET0, ...c.settings.budget }
  if (!m.expenses) add('warn', 'Add your expenses for the month: the advice will then follow your real needs.', 'Ajoute tes dépenses du mois : les conseils suivront alors tes vrais besoins.')
  else if (m.need > 0) add('warn', `Your needs this month: ${money(m.expenses)}. You still have to take out ${money(m.need)}${b.tax ? ', taxes included' : ''}.`, `Tes besoins du mois : ${money(m.expenses)}. Il te reste ${money(m.need)} à retirer${b.tax ? ', impôts compris' : ''}.`)
  else add('good', `Your ${money(m.expenses)} of expenses are covered${m.pending > 0 ? ', counting the pending payouts' : ''}.`, `Tes ${money(m.expenses)} de dépenses sont couverts${m.pending > 0 ? ', en comptant les retraits en attente' : ''}.`)
  let n = 0
  for (const s of [...funded, ...list.filter(s => s.kind === 'own')]) {
    const x = plan.amounts.get(s.a.id); if (!x) continue; n++
    const first = n === 1 ? t('Start with', 'Commence par') : t('Then', 'Ensuite')
    if (s.kind === 'funded') add('good', `${first} ${s.a.name}: ${money(x)} for you, which takes ${money(x / s.splitPct * 100)} from the account (your share is ${s.splitPct}%).`, `${first} ${s.a.name} : ${money(x)} pour toi, soit ${money(x / s.splitPct * 100)} retirés du compte (ta part est de ${s.splitPct} %).`)
    else add('good', `${first} ${s.a.name}: ${money(x)}. ${money(s.profit - x)} of profit stays on the account to grow it.`, `${first} ${s.a.name} : ${money(x)}. ${money(s.profit - x)} de profit restent sur le compte pour le faire grandir.`)
  }
  if (!n) add(m.need > 0 ? 'bad' : 'good', m.need > 0 ? 'No account can pay you safely right now.' : 'No payout is needed now. Leaving the profit on your accounts is a sound choice.', m.need > 0 ? 'Aucun compte ne peut te payer sans danger pour l’instant.' : 'Aucun retrait nécessaire maintenant. Laisser le profit sur tes comptes est un bon choix.')
  if (m.need > 0 && plan.missing >= 1) add('bad', `${money(plan.missing)} would still be missing. Do not raise your risk to find it: pay the essentials first and postpone the rest.`, `Il manquerait encore ${money(plan.missing)}. N’augmente pas ton risque pour les trouver : paie d’abord l’essentiel et reporte le reste.`)
  if (n && m.need <= 0) add('good', 'You do not need this money now, but profit left on a funded account is lost if the account is. Set it aside.', 'Tu n’as pas besoin de cet argent maintenant, mais le profit laissé sur un compte financé est perdu si le compte l’est. Mets-le de côté.')
  for (const s of funded) {
    if (s.why === 'breach') add('bad', `${s.a.name}: a rule was broken, a payout is unlikely. Check with your firm.`, `${s.a.name} : une règle a été enfreinte, un retrait est peu probable. Vérifie avec ta firme.`)
    else if (s.why === 'date' && s.share > 0) add('warn', `${s.a.name}: wait until ${longDay(s.day!, t)}. About ${money(s.safe)} could then be paid. Protect it until that day.`, `${s.a.name} : attends le ${longDay(s.day!, t)}. Environ ${money(s.safe)} pourraient alors être versés. Protège-les d’ici là.`)
    else if (s.why === 'consistency') add('warn', `${s.a.name}: your best day weighs too much, the firm may refuse the payout.`, `${s.a.name} : ton meilleur jour pèse trop lourd, la firme peut refuser le retrait.`)
    else if (s.ready && s.a.prop!.trailing && s.share - s.safe > 1) add('warn', `${s.a.name}: do not take the full ${money(s.share)}. With a trailing loss, a payout brings you closer to losing the account.`, `${s.a.name} : ne prends pas les ${money(s.share)} en entier. Avec une perte trailing, un retrait te rapproche de la perte du compte.`)
  }
  for (const s of list) if (s.kind !== 'challenge' && s.openRisk > 0) add('warn', `${s.a.name}: close your open trades before asking for a payout.`, `${s.a.name} : clôture tes trades ouverts avant de demander un retrait.`)
  const virtual = list.filter(s => s.kind === 'challenge' && s.profit > 0)
  if (virtual.length) add('warn', `${virtual.map(s => s.a.name).join(', ')}: this profit is virtual until the account is funded. Do not count on it.`, `${virtual.map(s => s.a.name).join(', ')} : ce profit est virtuel tant que le compte n’est pas financé. Ne compte pas dessus.`)
  for (const s of list) if (s.kind === 'own' && s.profit < 0) add('warn', `${s.a.name} is below its starting balance: take nothing out, a payout would eat your capital.`, `${s.a.name} est sous son solde de départ : n’y retire rien, tu entamerais ton capital.`)
  for (const p of c.payouts) if (p.kind === 'payout' && p.status === 'pending' && between(p.date, c.day) >= 7) add('warn', `A payout of ${money(p.amount)} has been pending for ${between(p.date, c.day)} days. Ask for news.`, `Un retrait de ${money(p.amount)} est en attente depuis ${between(p.date, c.day)} jours. Demande des nouvelles.`)
  // Three full months before this one, so a month in progress does not blur the average.
  const months = [1, 2, 3].map(i => shiftMonth(c.day.slice(0, 7), -i)), avg = sum(c.payouts.filter(p => p.kind === 'payout' && p.status === 'received' && months.includes(p.date.slice(0, 7))).map(p => p.amount)) / 3, net = Math.max(0, m.expenses - m.income)
  if (net > 0 && avg > 0) add(avg >= net ? 'good' : 'warn', `Over the last 3 months your payouts averaged ${money(Math.round(avg))}, ${Math.round(avg / net * 100)}% of what you need.`, `Sur les 3 derniers mois, tes retraits font ${money(Math.round(avg))} en moyenne, soit ${Math.round(avg / net * 100)} % de tes besoins.`)
  return out
}
export const shiftMonth = (m: string, by: number) => { const [y, n] = m.split('-').map(Number), d = new Date(y, n - 1 + by, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}` }

/** Said while a payout is typed. It never blocks. */
export function payoutWarning(amount: number, s: Source, t: T, money: Fmt): string | null {
  if (!(amount > 0)) return null
  if (s.kind === 'challenge') return t('This account is not funded yet: its profit is virtual and cannot be withdrawn.', 'Ce compte n’est pas encore financé : son profit est virtuel et ne peut pas être retiré.')
  if (s.why === 'breach') return t('A rule of this account was broken: the firm may refuse.', 'Une règle de ce compte a été enfreinte : la firme peut refuser.')
  if (amount > s.share + .005) return s.kind === 'own' ? t(`This is more than the profit (${money(s.share)}): you would take from your capital.`, `C’est plus que le profit (${money(s.share)}) : tu entamerais ton capital.`) : t(`This is more than your share available (${money(s.share)}).`, `C’est plus que ta part disponible (${money(s.share)}).`)
  if (s.why === 'date') return t(`The next payout is planned for ${longDay(s.day!, t)}.`, `Le prochain retrait est prévu le ${longDay(s.day!, t)}.`)
  if (amount > s.safe) return t(`Above the ${money(s.safe)} advised: the account would keep less room for the next trades.`, `Au-dessus des ${money(s.safe)} conseillés : le compte garderait moins de marge pour la suite.`)
  return null
}

export type Scope = 'all' | 'prop' | 'own'
export interface PayoutReport {
  from: string; to: string; scope: Scope; rows: { p: Payout; account: string; prop: boolean; gross: number; firm: number }[]
  received: number; pending: number; fees: number; net: number; taken: number; firm: number
  accounts: { name: string; prop: boolean; count: number; received: number; pending: number; fees: number; net: number }[]
  /** Only for a whole month: a week has no monthly expenses. */
  month: null | { money: MonthMoney; expenses: Expense[]; split: Split }; coach: Line[]
}
export function payoutReport(from: string, to: string, scope: Scope, c: PayoutCtx): PayoutReport {
  const by = new Map(c.accounts.map(a => [a.id, a])), rows = c.payouts.filter(p => p.date >= from && p.date <= to).map(p => { const a = by.get(p.accountId), g = p.kind === 'payout' && a ? gross(a, p) : p.amount; return { p, account: a?.name ?? '–', prop: !!a?.prop, gross: g, firm: g - p.amount } }).filter(r => scope === 'all' || r.prop === (scope === 'prop')).sort((x, y) => x.p.date.localeCompare(y.p.date))
  const add = (rs: typeof rows, f: (r: typeof rows[number]) => boolean, v = (r: typeof rows[number]) => r.p.amount) => sum(rs.filter(f).map(v)), pay = (r: typeof rows[number]) => r.p.kind === 'payout', got = (r: typeof rows[number]) => pay(r) && r.p.status === 'received', wait = (r: typeof rows[number]) => pay(r) && r.p.status === 'pending', fee = (r: typeof rows[number]) => !pay(r)
  const ids = [...new Set(rows.map(r => r.p.accountId))], month = from.slice(0, 7), whole = from.endsWith('-01') && to.slice(0, 7) === month && addDays(to, 1).endsWith('-01'), exps = expensesOf(c.expenses, month), budget = { ...BUDGET0, ...c.settings.budget }
  return {
    from, to, scope, rows, received: add(rows, got), pending: add(rows, wait), fees: add(rows, fee), net: add(rows, got) - add(rows, fee), taken: add(rows, pay, r => r.gross), firm: add(rows, pay, r => r.firm),
    accounts: ids.map(id => { const rs = rows.filter(r => r.p.accountId === id); return { name: rs[0].account, prop: rs[0].prop, count: rs.filter(pay).length, received: add(rs, got), pending: add(rs, wait), fees: add(rs, fee), net: add(rs, got) - add(rs, fee) } }).sort((x, y) => y.net - x.net),
    // The needs concern the whole household budget, so they are left out of a partial report.
    month: whole && scope === 'all' && exps.length ? { money: monthMoney(c, month), expenses: exps, split: splitMoney(add(rows, got), budget, exps) } : null,
    coach: scope === 'all' && from <= c.day && to >= c.day ? payoutAdvice(c) : [],
  }
}
export const monthlyPayouts = (ps: Payout[], day: string, n = 6) => Array.from({ length: n }, (_, i) => shiftMonth(day.slice(0, 7), i - n + 1)).map(month => ({ month, value: sum(ps.filter(p => p.kind === 'payout' && p.status === 'received' && p.date.startsWith(month)).map(p => p.amount)) }))
export { categoryName }
