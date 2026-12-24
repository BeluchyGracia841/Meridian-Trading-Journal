import type { T } from './app'
import type { PropReport, RuleState } from './propCoach'
import { latin } from './report'
import { fx, rOf } from './stats'

export interface FileCtx { t: T; money: (n: number) => string; currency: string; owner: string; phase: string; period: string }
const r2 = (n: number) => Math.round(n * 100) / 100, when = (s?: string) => (s ?? '').replace('T', ' ')
const STATE = (s: RuleState, t: T) => s === 'ok' ? t('Respected', 'Respecté') : s === 'bad' ? t('Broken', 'Enfreint') : t('In progress', 'En cours')
const pf = (n: number) => n === Infinity ? '∞' : fx(n, 2)
const kind = (k: 'payout' | 'fee', t: T) => k === 'fee' ? t('Fee', 'Frais') : t('Payout', 'Retrait')

export async function propPdf(r: PropReport, c: FileCtx): Promise<Blob> {
  const [{ jsPDF }, { default: table }] = await Promise.all([import('jspdf'), import('jspdf-autotable')])
  const { t, money } = c, a = r.account, doc = new jsPDF({ unit: 'pt', format: 'a4' }), W = doc.internal.pageSize.getWidth(), PH = doc.internal.pageSize.getHeight(), M = 42, L = latin, s = r.stats, ink = (x: [number, number, number]) => doc.setTextColor(...x), dark: [number, number, number] = [21, 32, 35], grey: [number, number, number] = [86, 102, 105]
  doc.setFillColor(15, 21, 23); doc.rect(0, 0, W, 96, 'F'); doc.setFont('helvetica', 'bold'); doc.setFontSize(18); ink([233, 238, 237]); doc.text(L(`${t('Financial report', 'Rapport financier')} - ${a.name}`), M, 44, { maxWidth: W - 2 * M - 70 }); doc.setFont('helvetica', 'normal'); doc.setFontSize(10); ink([170, 185, 186]); doc.text(L([a.prop!.firm, c.phase, c.period].filter(Boolean).join('  |  ')), M, 68); doc.text(L(c.owner), M, 83); doc.text('Meridian', W - M, 44, { align: 'right' })
  const k: [string, string][] = [[t('Opening balance', 'Solde de départ'), money(r.opening)], [t('Trading result', 'Résultat du trading'), money(s.net)], [t('Closing balance', 'Solde de fin'), money(r.closing)], ['Trades', String(s.n)], [t('Win rate', 'Taux de réussite'), s.n ? `${Math.round(s.winRate * 100)} %` : '-'], [t('Profit factor', 'Facteur de profit'), s.n ? pf(s.profitFactor) : '-'], [t('Withdrawn from the account', 'Retiré du compte'), money(r.withdrawn)], [t('Fees', 'Frais'), money(r.fees)], [t('Max drawdown', 'Drawdown max'), money(-s.maxDD)]]
  k.forEach(([l, v], n) => { const x = M + (n % 3) * ((W - 2 * M) / 3), y = 124 + Math.floor(n / 3) * 42; doc.setFontSize(9); ink(grey); doc.text(L(l), x, y); doc.setFontSize(14); doc.setFont('helvetica', 'bold'); ink(dark); doc.text(L(v), x, y + 17); doc.setFont('helvetica', 'normal') })
  let y = 262
  if (r.days.length > 1) {
    const ys = [r.opening, ...r.days.map(d => d.balance)], lo = Math.min(...ys), hi = Math.max(...ys), H = 90, Y = (v: number) => y + 12 + H - (v - lo) / (hi - lo || 1) * H, X = (n: number) => M + n / (ys.length - 1) * (W - 2 * M)
    doc.setFontSize(10); doc.setFont('helvetica', 'bold'); ink(dark); doc.text(L(t('Balance', 'Solde')), M, y); doc.setFont('helvetica', 'normal'); doc.setDrawColor(211, 220, 218); doc.line(M, Y(r.opening), W - M, Y(r.opening)); doc.setDrawColor(150, 101, 10); doc.setLineWidth(1.4); ys.forEach((v, n) => { if (n) doc.line(X(n - 1), Y(ys[n - 1]), X(n), Y(v)) }); doc.setLineWidth(.5)
    y += H + 36
  }
  const style = { styles: { fontSize: 8.5, cellPadding: 4, textColor: dark }, headStyles: { fillColor: [228, 234, 233] as [number, number, number], textColor: dark }, margin: { left: M, right: M, bottom: 40 } }
  const section = (title: string, head: string[], body: string[][], right: number[] = []) => {
    if (!body.length) return
    if (y > PH - 120) { doc.addPage(); y = 54 }
    doc.setFontSize(11); doc.setFont('helvetica', 'bold'); ink(dark); doc.text(L(title), M, y); doc.setFont('helvetica', 'normal')
    table(doc, { ...style, startY: y + 8, head: head.length ? [head.map(L)] : undefined, body: body.map(b => b.map(L)), columnStyles: Object.fromEntries(right.map(n => [n, { halign: 'right' as const }])), didParseCell: d => { if (d.section === 'head' && right.includes(d.column.index)) d.cell.styles.halign = 'right' } })
    y = (doc as any).lastAutoTable.finalY + 26
  }
  section(t('Firm rules', 'Règles de la firme'), [t('Rule', 'Règle'), t('Now', 'Réalisé'), t('Limit', 'Limite'), t('Status', 'Statut')], r.rules.map(x => [x.label, x.value, x.limit, STATE(x.state, t)]))
  section(t('The coach', 'Le coach'), [], r.coach.map(x => [x.text]))
  section(t('Day by day', 'Jour par jour'), [t('Day', 'Jour'), 'Trades', t('Result', 'Résultat'), t('Daily limit used', 'Limite du jour utilisée'), t('Balance', 'Solde')], r.days.map(d => [d.day, String(d.n), money(d.pnl), `${Math.round(d.used * 100)} %`, money(d.balance)]), [1, 2, 3, 4])
  section('Trades', [t('Closed', 'Clôture'), t('Market', 'Marché'), 'Direction', t('Risk', 'Risque'), 'R', 'P&L', t('Balance after', 'Solde après')], r.trades.map(({ x, balance }) => [when(x.closedAt ?? x.openedAt), x.pair, x.direction === 'long' ? 'Long' : 'Short', money(x.risk), rOf(x) === undefined ? '-' : fx(rOf(x)!, 2), money(x.pnl), money(balance)]), [3, 4, 5, 6])
  section(t('Payouts and fees', 'Retraits et frais'), ['Date', 'Type', t('Status', 'Statut'), t('Amount', 'Montant')], r.payouts.map(p => [p.date, kind(p.kind, t), p.status === 'pending' ? t('Pending', 'En attente') : t('Settled', 'Réglé'), money(p.kind === 'fee' ? -p.amount : p.amount)]), [3])
  const foot = L(t('Calculated from closed trades. The firm’s dashboard has the last word.', 'Calculé sur les trades clôturés. Le tableau de bord de la firme fait foi.'))
  for (let p = 1, N = doc.getNumberOfPages(); p <= N; p++) { doc.setPage(p); doc.setFontSize(8); ink(grey); doc.text(foot, M, PH - 20); doc.text(`${p} / ${N}`, W - M, PH - 20, { align: 'right' }) }
  return doc.output('blob')
}

export async function propExcel(r: PropReport, c: FileCtx): Promise<Blob> {
  const { default: write } = await import('write-excel-file/browser'), { t } = c, a = r.account, s = r.stats
  const head = (v: string[], width = v.length) => Array.from({ length: width }, (_, i) => ({ value: v[i] ?? '', fontWeight: 'bold' as const, backgroundColor: '#E4EAE9' }))
  const cell = (v: string | number | undefined, format?: string) => v === undefined || v === '' ? null : typeof v === 'number' ? { value: v, type: Number, ...(format ? { format } : {}) } : { value: v, type: String, wrap: true, alignVertical: 'top' as const }
  const cash = (v?: number) => cell(v === undefined ? undefined : r2(v), '#,##0.00'), pct = (v: number) => cell(v, '0%'), cur = ` (${c.currency})`
  const summary: any[][] = [
    [{ value: `${t('Financial report', 'Rapport financier')} · ${a.name}`, fontWeight: 'bold', fontSize: 16, height: 28 }], [cell([a.prop!.firm, c.phase, c.period].filter(Boolean).join(' · '))], [],
    head([t('Summary', 'Résumé')], 4),
    [cell(t('Opening balance', 'Solde de départ') + cur), cash(r.opening)], [cell(t('Trading result', 'Résultat du trading') + cur), cash(s.net)], [cell(t('Withdrawn from the account', 'Retiré du compte') + cur), cash(r.withdrawn)], [cell(t('Closing balance', 'Solde de fin') + cur), cash(r.closing)], [cell(t('Payouts received', 'Retraits reçus') + cur), cash(r.received)], [cell(t('Fees', 'Frais') + cur), cash(r.fees)],
    [cell('Trades'), cell(s.n)], ...(s.n ? [[cell(t('Win rate', 'Taux de réussite')), pct(s.winRate)], [cell(t('Profit factor', 'Facteur de profit')), s.profitFactor === Infinity ? cell('∞') : cell(r2(s.profitFactor), '0.00')], [cell(t('Average R', 'R moyen')), cell(r2(s.avgR), '0.00')], [cell(t('Average win', 'Gain moyen') + cur), cash(s.avgWin)], [cell(t('Average loss', 'Perte moyenne') + cur), cash(s.avgLoss)], [cell(t('Max drawdown', 'Drawdown max') + cur), cash(s.maxDD)]] : []), [],
    head([t('Firm rules', 'Règles de la firme'), t('Now', 'Réalisé'), t('Limit', 'Limite'), t('Status', 'Statut')]), ...r.rules.map(x => [cell(x.label), cell(x.value), cell(x.limit), cell(STATE(x.state, t))]),
    ...(r.coach.length ? [[], head([t('The coach', 'Le coach')], 4), ...r.coach.map(x => [{ value: x.text, type: String, wrap: true, span: 4, height: x.text.length > 85 ? 36 : 20, alignVertical: 'top' }, null, null, null])] : []),
  ]
  const tradeHead = [t('Market', 'Marché'), 'Direction', t('Opened', 'Ouverture'), t('Closed', 'Clôture'), 'Session', t('Size', 'Taille'), t('Entry', 'Entrée'), 'Stop', t('Target', 'Objectif'), t('Exit', 'Sortie'), t('Risk', 'Risque') + cur, 'R', 'P&L' + cur, t('Balance after', 'Solde après') + cur], dayHead = [t('Day', 'Jour'), 'Trades', t('Result', 'Résultat') + cur, t('Daily limit used', 'Limite du jour utilisée'), t('Balance', 'Solde') + cur], payHead = ['Date', 'Type', t('Status', 'Statut'), t('Amount', 'Montant') + cur, 'Note']
  const sheet = (name: string, h: string[], rows: any[][], width = 17) => ({ sheet: name, columns: h.map(() => ({ width })), stickyRowsCount: 1, data: [head(h), ...rows] })
  return write([
    { sheet: t('Summary', 'Résumé'), columns: [{ width: 36 }, { width: 20 }, { width: 24 }, { width: 16 }], data: summary },
    sheet('Trades', tradeHead, r.trades.map(({ x, balance }) => [cell(x.pair), cell(x.direction === 'long' ? 'Long' : 'Short'), cell(when(x.openedAt)), cell(when(x.closedAt)), cell(x.session === 'Off-hours' ? t('Off-hours', 'Hors session') : x.session), cell(x.size), cell(x.entry), cell(x.stop), cell(x.target), cell(x.exit), cash(x.risk), rOf(x) === undefined ? null : cell(r2(rOf(x)!), '0.00'), cash(x.pnl), cash(balance)])),
    sheet(t('Days', 'Jours'), dayHead, r.days.map(d => [cell(d.day), cell(d.n), cash(d.pnl), pct(d.used), cash(d.balance)]), 22),
    ...(r.payouts.length ? [sheet(t('Payouts', 'Retraits'), payHead, r.payouts.map(p => [cell(p.date), cell(kind(p.kind, t)), cell(p.status === 'pending' ? t('Pending', 'En attente') : t('Settled', 'Réglé')), cash(p.kind === 'fee' ? -p.amount : p.amount), cell(p.note)]), 20)] : []),
  ] as any).toBlob()
}
