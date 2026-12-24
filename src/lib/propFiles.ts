import type { T } from './app'
import type { PropReport, RuleState } from './propCoach'
import { pdfDoc, xls } from './fileKit'
import { fx, rOf } from './stats'

export interface FileCtx { t: T; money: (n: number) => string; currency: string; owner: string; phase: string; period: string }
const r2 = (n: number) => Math.round(n * 100) / 100, when = (s?: string) => (s ?? '').replace('T', ' ')
const STATE = (s: RuleState, t: T) => s === 'ok' ? t('Respected', 'Respecté') : s === 'bad' ? t('Broken', 'Enfreint') : t('In progress', 'En cours')
const pf = (n: number) => n === Infinity ? '∞' : fx(n, 2)
const kind = (k: 'payout' | 'fee', t: T) => k === 'fee' ? t('Fee', 'Frais') : t('Payout', 'Retrait')

export async function propPdf(r: PropReport, c: FileCtx): Promise<Blob> {
  const { t, money } = c, a = r.account, s = r.stats, d = await pdfDoc(`${t('Financial report', 'Rapport financier')} - ${a.name}`, [[a.prop!.firm, c.phase, c.period].filter(Boolean).join('  |  '), c.owner])
  d.figures([[t('Opening balance', 'Solde de départ'), money(r.opening)], [t('Trading result', 'Résultat du trading'), money(s.net)], [t('Closing balance', 'Solde de fin'), money(r.closing)], [t('Trades', 'Trades'), String(s.n)], [t('Win rate', 'Taux de réussite'), s.n ? `${Math.round(s.winRate * 100)} %` : '-'], [t('Profit factor', 'Facteur de profit'), s.n ? pf(s.profitFactor) : '-'], [t('Withdrawn from the account', 'Retiré du compte'), money(r.withdrawn)], [t('Fees', 'Frais'), money(r.fees)], [t('Max drawdown', 'Drawdown max'), money(-s.maxDD)]])
  if (r.days.length > 1) d.curve(t('Balance', 'Solde'), [r.opening, ...r.days.map(x => x.balance)])
  d.section(t('Firm rules', 'Règles de la firme'), [t('Rule', 'Règle'), t('Now', 'Réalisé'), t('Limit', 'Limite'), t('Status', 'Statut')], r.rules.map(x => [x.label, x.value, x.limit, STATE(x.state, t)]))
  d.section(t('The coach', 'Le coach'), [], r.coach.map(x => [x.text]))
  d.section(t('Day by day', 'Jour par jour'), [t('Day', 'Jour'), t('Trades', 'Trades'), t('Result', 'Résultat'), t('Daily limit used', 'Limite du jour utilisée'), t('Balance', 'Solde')], r.days.map(d => [d.day, String(d.n), money(d.pnl), `${Math.round(d.used * 100)} %`, money(d.balance)]), [1, 2, 3, 4])
  d.section(t('Trades', 'Trades'), [t('Closed', 'Clôture'), t('Market', 'Marché'), t('Direction', 'Direction'), t('Risk', 'Risque'), 'R', 'P&L', t('Balance after', 'Solde après')], r.trades.map(({ x, balance }) => [when(x.closedAt ?? x.openedAt), x.pair, x.direction === 'long' ? 'Long' : 'Short', money(x.risk), rOf(x) === undefined ? '-' : fx(rOf(x)!, 2), money(x.pnl), money(balance)]), [3, 4, 5, 6])
  d.section(t('Payouts and fees', 'Retraits et frais'), [t('Date', 'Date'), t('Type', 'Type'), t('Status', 'Statut'), t('Amount', 'Montant')], r.payouts.map(p => [p.date, kind(p.kind, t), p.status === 'pending' ? t('Pending', 'En attente') : t('Settled', 'Réglé'), money(p.kind === 'fee' ? -p.amount : p.amount)]), [3])
  return d.done(t('Calculated from closed trades. The firm’s dashboard has the last word.', 'Calculé sur les trades clôturés. Le tableau de bord de la firme fait foi.'))
}

export async function propExcel(r: PropReport, c: FileCtx): Promise<Blob> {
  const { t } = c, a = r.account, s = r.stats, { head, cell, cash, pct, sheet } = xls, cur = ` (${c.currency})`
  const summary: any[][] = [
    xls.title(`${t('Financial report', 'Rapport financier')} · ${a.name}`), [cell([a.prop!.firm, c.phase, c.period].filter(Boolean).join(' · '))], [],
    head([t('Summary', 'Résumé')], 4),
    [cell(t('Opening balance', 'Solde de départ') + cur), cash(r.opening)], [cell(t('Trading result', 'Résultat du trading') + cur), cash(s.net)], [cell(t('Withdrawn from the account', 'Retiré du compte') + cur), cash(r.withdrawn)], [cell(t('Closing balance', 'Solde de fin') + cur), cash(r.closing)], [cell(t('Payouts received', 'Retraits reçus') + cur), cash(r.received)], [cell(t('Fees', 'Frais') + cur), cash(r.fees)],
    [cell(t('Trades', 'Trades')), cell(s.n)], ...(s.n ? [[cell(t('Win rate', 'Taux de réussite')), pct(s.winRate)], [cell(t('Profit factor', 'Facteur de profit')), s.profitFactor === Infinity ? cell('∞') : cell(r2(s.profitFactor), '0.00')], [cell(t('Average R', 'R moyen')), cell(r2(s.avgR), '0.00')], [cell(t('Average win', 'Gain moyen') + cur), cash(s.avgWin)], [cell(t('Average loss', 'Perte moyenne') + cur), cash(s.avgLoss)], [cell(t('Max drawdown', 'Drawdown max') + cur), cash(s.maxDD)]] : []), [],
    head([t('Firm rules', 'Règles de la firme'), t('Now', 'Réalisé'), t('Limit', 'Limite'), t('Status', 'Statut')]), ...r.rules.map(x => [cell(x.label), cell(x.value), cell(x.limit), cell(STATE(x.state, t))]),
    ...(r.coach.length ? [[], head([t('The coach', 'Le coach')], 4), ...xls.notes(r.coach.map(x => x.text), 4)] : []),
  ]
  const tradeHead = [t('Market', 'Marché'), t('Direction', 'Direction'), t('Opened', 'Ouverture'), t('Closed', 'Clôture'), t('Session', 'Session'), t('Size', 'Taille'), t('Entry', 'Entrée'), 'Stop', t('Target', 'Objectif'), t('Exit', 'Sortie'), t('Risk', 'Risque') + cur, 'R', 'P&L' + cur, t('Balance after', 'Solde après') + cur], dayHead = [t('Day', 'Jour'), t('Trades', 'Trades'), t('Result', 'Résultat') + cur, t('Daily limit used', 'Limite du jour utilisée'), t('Balance', 'Solde') + cur], payHead = [t('Date', 'Date'), t('Type', 'Type'), t('Status', 'Statut'), t('Amount', 'Montant') + cur, t('Note', 'Note')]
  return xls.write([
    { sheet: t('Summary', 'Résumé'), columns: [{ width: 36 }, { width: 20 }, { width: 24 }, { width: 16 }], data: summary },
    sheet(t('Trades', 'Trades'), tradeHead, r.trades.map(({ x, balance }) => [cell(x.pair), cell(x.direction === 'long' ? 'Long' : 'Short'), cell(when(x.openedAt)), cell(when(x.closedAt)), cell(x.session === 'Off-hours' ? t('Off-hours', 'Hors session') : x.session), cell(x.size), cell(x.entry), cell(x.stop), cell(x.target), cell(x.exit), cash(x.risk), rOf(x) === undefined ? null : cell(r2(rOf(x)!), '0.00'), cash(x.pnl), cash(balance)])),
    sheet(t('Days', 'Jours'), dayHead, r.days.map(d => [cell(d.day), cell(d.n), cash(d.pnl), pct(d.used), cash(d.balance)]), 22),
    ...(r.payouts.length ? [sheet(t('Payouts', 'Retraits'), payHead, r.payouts.map(p => [cell(p.date), cell(kind(p.kind, t)), cell(p.status === 'pending' ? t('Pending', 'En attente') : t('Settled', 'Réglé')), cash(p.kind === 'fee' ? -p.amount : p.amount), cell(p.note)]), 20)] : []),
  ])
}
