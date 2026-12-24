import type { T } from './app'
import { fx, closedSorted, computeStats, equityCurve, groupBy, rOf } from './stats'
import { toCSV } from './csv'
import type { Account, Strategy, Trade } from './types'

export interface ReportInput { trades: Trade[]; accounts: Account[]; strategies: Strategy[]; title: string; period: string; owner: string; currency: string; t: T; money: (n: number) => string }
const names = (i: ReportInput) => Object.fromEntries([...i.accounts, ...i.strategies].map(x => [x.id, x.name]))
export function tradeRows(i: ReportInput): (string | number | undefined)[][] {
  const n = names(i), { t } = i
  return [[t('Market', 'Marché'), 'Direction', t('Opened', 'Ouverture'), t('Closed', 'Clôture'), t('Account', 'Compte'), 'Session', t('Strategy', 'Stratégie'), t('Size', 'Taille'), t('Entry', 'Entrée'), 'Stop', t('Target', 'Objectif'), t('Exit', 'Sortie'), t('Risk', 'Risque'), 'P&L', 'R', t('Mistakes', 'Erreurs'), 'Notes'],
    ...[...i.trades].sort((a, b) => a.openedAt.localeCompare(b.openedAt)).map(x => [x.pair, x.direction === 'long' ? 'Long' : 'Short', x.openedAt.replace('T', ' '), x.closedAt?.replace('T', ' '), n[x.accountId], x.session, n[x.strategyId!], x.size, x.entry, x.stop, x.target, x.exit, x.risk, x.pnl, rOf(x) === undefined ? undefined : Math.round(rOf(x)! * 100) / 100, x.mistakes.join(', '), x.notes])]
}
export function summaryRows(i: ReportInput): [string, string | number][] {
  const s = computeStats(i.trades), { t } = i, r2 = (n: number) => Math.round(n * 100) / 100
  return [[t('Net result', 'Résultat net'), r2(s.net)], ['Trades', s.n], [t('Wins', 'Gagnés'), s.wins], [t('Losses', 'Perdus'), s.losses], ['Break-even', s.be], [t('Win rate (%)', 'Taux de réussite (%)'), r2(s.winRate * 100)], [t('Profit factor', 'Facteur de profit'), s.profitFactor === Infinity ? '∞' : r2(s.profitFactor)], [t('Average R', 'R moyen'), r2(s.avgR)], [t('Average win', 'Gain moyen'), r2(s.avgWin)], [t('Average loss', 'Perte moyenne'), r2(s.avgLoss)], [t('Max drawdown', 'Drawdown max'), r2(s.maxDD)], [t('Best day', 'Meilleur jour'), r2(s.bestDay)], [t('Worst day', 'Pire jour'), r2(s.worstDay)]]
}
export const csvReport = (i: ReportInput) => toCSV(tradeRows(i))

export async function excelReport(i: ReportInput): Promise<Blob> {
  const { default: write } = await import('write-excel-file/browser')
  const head = (r: (string | number | undefined)[]) => r.map(v => ({ value: String(v ?? ''), fontWeight: 'bold' as const, backgroundColor: '#E4EAE9' })), body = (r: (string | number | undefined)[]) => r.map(v => v === undefined || v === '' ? null : typeof v === 'number' ? { value: v, type: Number } : { value: String(v), type: String })
  const rows = tradeRows(i), group = (l: string, g: ReturnType<typeof groupBy>) => [head([l, 'Trades', i.t('Win rate (%)', 'Réussite (%)'), i.t('Average R', 'R moyen'), 'P&L']), ...g.map(x => body([x.key, x.n, Math.round(x.winRate * 1000) / 10, Math.round(x.avgR * 100) / 100, Math.round(x.net * 100) / 100])), []], n = names(i)
  return write([
    { sheet: i.t('Summary', 'Résumé'), columns: [{ width: 28 }, { width: 18 }], data: [head([i.title, i.period]), ...summaryRows(i).map(body)] },
    { sheet: 'Trades', columns: rows[0].map((_, k) => ({ width: k === 16 ? 40 : 16 })), stickyRowsCount: 1, data: [head(rows[0]), ...rows.slice(1).map(body)] },
    { sheet: i.t('Breakdown', 'Détail'), columns: [{ width: 26 }, { width: 12 }, { width: 14 }, { width: 14 }, { width: 14 }], data: [...group(i.t('Market', 'Marché'), groupBy(i.trades, x => x.pair)), ...group('Session', groupBy(i.trades, x => x.session)), ...group(i.t('Strategy', 'Stratégie'), groupBy(i.trades, x => n[x.strategyId!]))] },
  ] as any).toBlob()
}
/** The built-in PDF fonts are Latin-1: swap the few characters they lack. */
export const latin = (s: string) => s.replace(/[\u202F\u00A0\u2009]/g, ' ').replace(/−/g, '-').replace(/’/g, "'").replace(/∞/g, 'inf.').replace(/[^\x20-\x7E\u00A1-\u00FF€–]/g, '')
export async function pdfReport(i: ReportInput): Promise<Blob> {
  const [{ jsPDF }, { default: table }] = await Promise.all([import('jspdf'), import('jspdf-autotable')])
  const doc = new jsPDF({ unit: 'pt', format: 'a4' }), W = doc.internal.pageSize.getWidth(), M = 42, { t } = i, s = computeStats(i.trades), L = (x: string) => latin(x), ink = (c: [number, number, number]) => doc.setTextColor(...c)
  doc.setFillColor(15, 21, 23); doc.rect(0, 0, W, 96, 'F'); doc.setFont('helvetica', 'bold'); doc.setFontSize(20); ink([233, 238, 237]); doc.text(L(i.title), M, 46); doc.setFont('helvetica', 'normal'); doc.setFontSize(10); ink([170, 185, 186]); doc.text(L(`${i.owner}  |  ${i.period}`), M, 66); doc.text('Meridian', W - M, 46, { align: 'right' })
  const k: [string, string][] = [[t('Net result', 'Résultat net'), i.money(s.net)], [t('Win rate', 'Taux de réussite'), `${Math.round(s.winRate * 100)} %`], [t('Profit factor', 'Facteur de profit'), s.profitFactor === Infinity ? 'inf.' : fx(s.profitFactor, 2)], [t('Average R', 'R moyen'), `${fx(s.avgR, 2)}R`], ['Trades', String(s.n)], [t('Max drawdown', 'Drawdown max'), i.money(-s.maxDD)]]
  k.forEach(([l, v], n) => { const x = M + (n % 3) * ((W - 2 * M) / 3), y = 128 + Math.floor(n / 3) * 46; doc.setFontSize(9); ink([86, 102, 105]); doc.text(L(l), x, y); doc.setFontSize(15); doc.setFont('helvetica', 'bold'); ink([21, 32, 35]); doc.text(L(v), x, y + 18); doc.setFont('helvetica', 'normal') })
  const c = equityCurve(i.trades), top = 236, H = 130
  if (c.length > 1) {
    const ys = [0, ...c.map(p => p.equity)], lo = Math.min(...ys), hi = Math.max(...ys), Y = (v: number) => top + H - (v - lo) / (hi - lo || 1) * H, X = (n: number) => M + n / (ys.length - 1) * (W - 2 * M)
    doc.setFontSize(10); doc.setFont('helvetica', 'bold'); doc.text(L(t('Cumulative result', 'Résultat cumulé')), M, top - 10); doc.setFont('helvetica', 'normal')
    doc.setDrawColor(211, 220, 218); doc.line(M, Y(0), W - M, Y(0)); doc.setDrawColor(150, 101, 10); doc.setLineWidth(1.4); ys.forEach((v, n) => { if (n) doc.line(X(n - 1), Y(ys[n - 1]), X(n), Y(v)) }); doc.setFontSize(8); ink([86, 102, 105]); doc.text(L(i.money(hi)), W - M, Y(hi) - 4, { align: 'right' })
  }
  const style = { styles: { fontSize: 8, cellPadding: 4, textColor: [21, 32, 35] as [number, number, number] }, headStyles: { fillColor: [228, 234, 233] as [number, number, number], textColor: [21, 32, 35] as [number, number, number] }, margin: { left: M, right: M } }
  table(doc, { ...style, startY: top + H + 26, head: [[t('Market', 'Marché'), 'Trades', t('Win rate', 'Réussite'), t('Average R', 'R moyen'), 'P&L'].map(L)], body: groupBy(i.trades, x => x.pair).map(g => [g.key, String(g.n), `${Math.round(g.winRate * 100)} %`, fx(g.avgR, 2), i.money(g.net)].map(L)) })
  const n = names(i)
  table(doc, { ...style, startY: (doc as any).lastAutoTable.finalY + 22, head: [['Date', t('Market', 'Marché'), 'Direction', t('Account', 'Compte'), t('Strategy', 'Stratégie'), 'R', 'P&L'].map(L)], body: closedSorted(i.trades).map(x => [x.openedAt.replace('T', ' '), x.pair, x.direction === 'long' ? 'Long' : 'Short', n[x.accountId] ?? '-', n[x.strategyId!] ?? '-', (rOf(x) === undefined ? undefined : fx(rOf(x)!, 2)) ?? '-', i.money(x.pnl!)].map(L)) })
  for (let p = 1, N = doc.getNumberOfPages(); p <= N; p++) { doc.setPage(p); doc.setFontSize(8); ink([86, 102, 105]); doc.text(`${p} / ${N}`, W - M, doc.internal.pageSize.getHeight() - 20, { align: 'right' }) }
  return doc.output('blob')
}
