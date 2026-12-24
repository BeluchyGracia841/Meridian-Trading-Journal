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
export interface SheetImage { content: Blob; width: number; height: number }
/** One trade on one readable sheet, with its screenshots below. */
export async function excelTrade(x: Trade, i: Omit<ReportInput, 'trades' | 'title' | 'period' | 'owner' | 'money'>, more: { emotion?: string; coach: string[]; images: SheetImage[] }): Promise<Blob> {
  const { default: write } = await import('write-excel-file/browser'), { t } = i, n = names({ ...i, trades: [x] } as ReportInput), r = rOf(x), win = (x.pnl ?? 0) > 0, r2 = (v?: number) => v === undefined ? undefined : Math.round(v * 100) / 100
  const rr = x.entry && x.stop && x.target && x.entry !== x.stop ? Math.abs(x.target - x.entry) / Math.abs(x.entry - x.stop) : undefined, mins = x.closedAt ? Math.round((Date.parse(x.closedAt) - Date.parse(x.openedAt)) / 60000) : undefined
  const balance = i.accounts.find(a => a.id === x.accountId)?.balance, data: any[][] = []
  const head = (l: string) => { if (data.length > 1) data.push([]); data.push([{ value: l, fontWeight: 'bold', backgroundColor: '#E4EAE9', span: 2 }, null]) }
  const row = (l: string, v: string | number | undefined | null, style = {}) => { if (v === undefined || v === null || v === '') return; data.push([{ value: l, textColor: '#566669', alignVertical: 'top' }, typeof v === 'number' ? { value: v, type: Number, align: 'left', ...style } : { value: v, type: String, wrap: true, alignVertical: 'top', ...style }]) }
  data.push([{ value: `${x.pair} · ${x.direction === 'long' ? 'Long' : 'Short'}`, fontWeight: 'bold', fontSize: 16, span: 2, height: 28 }, null])
  head(t('Result', 'Résultat'))
  row(t('Status', 'Statut'), x.pnl === undefined ? t('Open', 'Ouvert') : win ? t('Win', 'Gagné') : x.pnl < 0 ? t('Loss', 'Perdu') : 'Break-even', { fontWeight: 'bold' })
  row(`P&L (${i.currency})`, r2(x.pnl), { fontWeight: 'bold', textColor: win ? '#1B7F5A' : (x.pnl ?? 0) < 0 ? '#B3392F' : '#152023', format: '#,##0.00' }); row('R', r2(r), { format: '0.00' })
  head(t('Position', 'Position'))
  row(t('Entry', 'Entrée'), x.entry); row('Stop', x.stop); row(t('Target', 'Objectif'), x.target); row(t('Exit', 'Sortie'), x.exit); row(t('Size (lots)', 'Taille (lots)'), x.size)
  row(`${t('Risk', 'Risque')} (${i.currency})`, r2(x.risk), { format: '#,##0.00' }); row(t('Risk (% of balance)', 'Risque (% du solde)'), balance ? r2(x.risk / balance * 100) : undefined); row(t('Planned ratio', 'Ratio prévu'), rr && `1:${fx(rr, 2)}`)
  head(t('Context', 'Contexte'))
  row(t('Account', 'Compte'), n[x.accountId]); row(t('Strategy', 'Stratégie'), n[x.strategyId!]); row(t('Opened', 'Ouverture'), x.openedAt.replace('T', ' ')); row(t('Closed', 'Clôture'), x.closedAt?.replace('T', ' ')); row(t('Length (minutes)', 'Durée (minutes)'), mins); row('Session', x.session === 'Off-hours' ? t('Off-hours', 'Hors session') : x.session); row(t('Major news nearby', 'Annonce majeure proche'), x.news && `${x.news.title} (${x.news.min} min)`)
  if (x.followedPlan !== undefined || x.mistakes.length || more.emotion || x.confidence || x.grade || x.exitBy) {
    head(t('Discipline', 'Discipline'))
    row(t('Followed the plan', 'Plan suivi'), x.followedPlan === undefined ? undefined : x.followedPlan ? t('Yes', 'Oui') : t('No', 'Non')); row(t('Mistakes', 'Erreurs'), x.mistakes.join(', ')); row(t('Emotion', 'Émotion'), more.emotion); row(t('Confidence', 'Confiance'), x.confidence ? `${x.confidence} / 5` : undefined); row(t('Setup quality', 'Qualité du setup'), x.grade); row(t('How it ended', 'Fin du trade'), x.exitBy && { target: t('Target hit', 'Objectif touché'), stop: t('Stop hit', 'Stop touché'), be: t('Break-even', 'Sorti à zéro'), manual: t('Closed by hand', 'Fermé à la main') }[x.exitBy])
  }
  if (more.coach.length) { head('Coach'); more.coach.forEach((c, k) => row(k ? ' ' : x.ignored?.length ? t('Warned before saving', 'Prévenu avant d’enregistrer') : t('Remarks', 'Remarques'), c)) }
  if (x.before || x.during || x.after || x.notes) { head('Notes'); row(t('Before', 'Avant'), x.before); row(t('During', 'Pendant'), x.during); row(t('After', 'Après'), x.after); row('Notes', x.notes) }
  if (more.images.length) head(t('Screenshots', 'Captures'))
  let at = data.length + 1
  const images = more.images.map(p => { const width = 620, height = Math.round(width * p.height / p.width), row = at; at += Math.ceil(height / 20) + 1; return { content: p.content, contentType: p.content.type, width, height, dpi: 96, anchor: { row, column: 1 } } })
  return write(data as any, { sheet: 'Trade', columns: [{ width: 30 }, { width: 64 }], showGridLines: false, ...(images.length ? { images } : {}) } as any).toBlob()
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
