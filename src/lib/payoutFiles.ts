import type { T } from './app'
import { categoryName } from './expenses'
import { pdfDoc, xls } from './fileKit'
import type { PayoutReport } from './payoutCoach'
import type { Payout } from './types'

export interface PayoutFileCtx { t: T; money: (n: number) => string; currency: string; owner: string; period: string }
const status = (p: Payout, t: T) => p.status === 'pending' ? t('Pending', 'En attente') : t('Settled', 'Réglé'), kind = (p: Payout, t: T) => p.kind === 'fee' ? t('Fee', 'Frais') : t('Payout', 'Retrait'), type = (prop: boolean, t: T) => prop ? 'Prop firm' : t('Own account', 'Compte propre')
const scope = (r: PayoutReport, t: T) => ({ all: t('All accounts', 'Tous les comptes'), prop: 'Prop firms', own: t('Own accounts', 'Comptes propres') })[r.scope]
/** The example split as rows: what is needed, and what the money covers. */
export function splitRows(s: NonNullable<PayoutReport['month']>['split'], t: T): [string, number | undefined, number][] {
  return [...(s.tax ? [[t('Taxes set aside', 'Impôts mis de côté'), undefined, s.tax] as [string, undefined, number]] : []), ...s.parts.map(p => [categoryName(p.category, t), p.need, p.got] as [string, number, number]), [t('Savings', 'Épargne'), undefined, s.save], [t('Trading and challenges', 'Trading et challenges'), undefined, s.trade], [t('Free to spend', 'Libre'), undefined, s.free]]
}
export async function payoutPdf(r: PayoutReport, c: PayoutFileCtx): Promise<Blob> {
  const { t, money } = c, d = await pdfDoc(t('Payout report', 'Rapport de retraits'), [`${c.period}  |  ${scope(r, t)}`, c.owner])
  d.figures([[t('Received', 'Reçu'), money(r.received)], [t('Pending', 'En attente'), money(r.pending)], [t('Net after fees', 'Net après frais'), money(r.net)], [t('Taken from the accounts', 'Retiré des comptes'), money(r.taken)], [t('Kept by the firms', 'Gardé par les firmes'), money(r.firm)], [t('Fees paid', 'Frais payés'), money(r.fees)]])
  d.section(t('By account', 'Par compte'), [t('Account', 'Compte'), t('Type', 'Type'), t('Payouts', 'Retraits'), t('Received', 'Reçu'), t('Pending', 'En attente'), t('Fees', 'Frais'), t('Net', 'Net')], r.accounts.map(a => [a.name, type(a.prop, t), String(a.count), money(a.received), money(a.pending), money(a.fees), money(a.net)]), [2, 3, 4, 5, 6])
  d.section(t('Requests', 'Demandes'), [t('Date', 'Date'), t('Account', 'Compte'), t('Type', 'Type'), t('From the account', 'Retiré du compte'), t('Firm’s share', 'Part de la firme'), t('For you', 'Pour toi'), t('Status', 'Statut')], r.rows.map(x => [x.p.date, x.account, kind(x.p, t), x.p.kind === 'fee' ? '-' : money(x.gross), x.p.kind === 'fee' ? '-' : money(x.firm), money(x.p.kind === 'fee' ? -x.p.amount : x.p.amount), status(x.p, t)]), [3, 4, 5])
  if (r.month) {
    const s = r.month.split
    d.section(t('Expenses of the month', 'Dépenses du mois'), [t('Expense', 'Dépense'), t('Category', 'Catégorie'), t('Amount', 'Montant')], [...r.month.expenses.map(e => [e.label, categoryName(e.category, t), money(e.amount)]), [t('Total', 'Total'), '', money(r.month.money.expenses)]], [2])
    d.section(t('Example split of the money received', 'Exemple de répartition de l’argent reçu') + (r.month.money.income ? t(' and other income', ' et des autres revenus') : ''), [t('Use', 'Usage'), t('Needed', 'Besoin'), t('Set aside', 'Attribué')], splitRows(s, t).map(([l, need, got]) => [l, need === undefined ? '-' : money(need), money(got)]), [1, 2])
  }
  d.section(t('The coach', 'Le coach'), [], r.coach.map(x => [x.text]))
  return d.done(t('Based on the entries of the journal. The coach’s advice is general, not financial advice.', 'Basé sur les données du journal. Les conseils du coach sont généraux, pas un conseil financier.'))
}
export async function payoutExcel(r: PayoutReport, c: PayoutFileCtx): Promise<Blob> {
  const { t } = c, { head, cell, cash } = xls, cur = ` (${c.currency})`, line = (l: string, v: number) => [cell(l + cur), cash(v)]
  return xls.write([
    { sheet: t('Summary', 'Résumé'), columns: [{ width: 34 }, { width: 18 }, { width: 14 }, { width: 16 }, { width: 16 }, { width: 14 }, { width: 14 }], data: [
      xls.title(t('Payout report', 'Rapport de retraits')), [cell(`${c.period} · ${scope(r, t)}`)], [], head([t('Summary', 'Résumé')], 7),
      line(t('Received', 'Reçu'), r.received), line(t('Pending', 'En attente'), r.pending), line(t('Fees paid', 'Frais payés'), r.fees), line(t('Net after fees', 'Net après frais'), r.net), line(t('Taken from the accounts', 'Retiré des comptes'), r.taken), line(t('Kept by the firms', 'Gardé par les firmes'), r.firm), [],
      head([t('By account', 'Par compte'), t('Type', 'Type'), t('Payouts', 'Retraits'), t('Received', 'Reçu'), t('Pending', 'En attente'), t('Fees', 'Frais'), t('Net', 'Net')]), ...r.accounts.map(a => [cell(a.name), cell(type(a.prop, t)), cell(a.count), cash(a.received), cash(a.pending), cash(a.fees), cash(a.net)]),
      ...(r.coach.length ? [[], head([t('The coach', 'Le coach')], 7), ...xls.notes(r.coach.map(x => x.text), 7)] : []),
    ] },
    xls.sheet(t('Requests', 'Demandes'), [t('Date', 'Date'), t('Account', 'Compte'), t('Account type', 'Type de compte'), t('Type', 'Type'), t('From the account', 'Retiré du compte') + cur, t('Firm’s share', 'Part de la firme') + cur, t('For you', 'Pour toi') + cur, t('Status', 'Statut'), t('Note', 'Note')], r.rows.map(x => [cell(x.p.date), cell(x.account), cell(type(x.prop, t)), cell(kind(x.p, t)), x.p.kind === 'fee' ? null : cash(x.gross), x.p.kind === 'fee' ? null : cash(x.firm), cash(x.p.kind === 'fee' ? -x.p.amount : x.p.amount), cell(status(x.p, t)), cell(x.p.note)]), 23),
    ...(r.month ? [
      xls.sheet(t('Expenses', 'Dépenses'), [t('Expense', 'Dépense'), t('Category', 'Catégorie'), t('Amount', 'Montant') + cur, t('Repeats', 'Répétition')], r.month.expenses.map(e => [cell(e.label), cell(categoryName(e.category, t)), cash(e.amount), cell(e.month ? t('This month only', 'Ce mois seulement') : t('Every month', 'Chaque mois'))]), 26),
      xls.sheet(t('Example split', 'Répartition'), [t('Use', 'Usage'), t('Needed', 'Besoin') + cur, t('Set aside', 'Attribué') + cur], splitRows(r.month.split, t).map(([l, need, got]) => [cell(l), cash(need), cash(got)]), 28)] : []),
  ])
}
