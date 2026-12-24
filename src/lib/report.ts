import type { T } from './app'
import { breakdown, dimName, exitName, lengthText, minutes, months, type Dim, type DimCtx } from './perf'
import { EMOTIONS } from '../ui/emotions'
import { fx, byDay, isClosed, closedSorted, computeStats, equityCurve, groupBy, rOf } from './stats'
import { toCSV } from './csv'
import type { Account, Strategy, Trade } from './types'

export interface ReportInput { trades: Trade[]; accounts: Account[]; strategies: Strategy[]; title: string; period: string; owner: string; currency: string; t: T; money: (n: number) => string; prev?: Trade[]; comment?: string; parts?: ReportPart[]; weekdays?: string[] }
const names = (i: ReportInput) => Object.fromEntries([...i.accounts, ...i.strategies].map(x => [x.id, x.name]))
export function tradeRows(i: ReportInput): (string | number | undefined)[][] {
  const n = names(i), { t } = i
  return [[t('Market', 'Marché'), t('Direction', 'Direction'), t('Opened', 'Ouverture'), t('Closed', 'Clôture'), t('Account', 'Compte'), t('Session', 'Session'), t('Strategy', 'Stratégie'), t('Size', 'Taille'), t('Entry', 'Entrée'), 'Stop', t('Target', 'Objectif'), t('Exit', 'Sortie'), t('Risk', 'Risque'), 'P&L', 'R', t('Mistakes', 'Erreurs'), t('Notes', 'Notes')],
    ...[...i.trades].sort((a, b) => a.openedAt.localeCompare(b.openedAt)).map(x => [x.pair, x.direction === 'long' ? 'Long' : 'Short', x.openedAt.replace('T', ' '), x.closedAt?.replace('T', ' '), n[x.accountId], x.session, n[x.strategyId!], x.size, x.entry, x.stop, x.target, x.exit, x.risk, x.pnl, rOf(x) === undefined ? undefined : Math.round(rOf(x)! * 100) / 100, x.mistakes.join(', '), x.notes])]
}
export function summaryRows(i: ReportInput): [string, string | number][] {
  const s = computeStats(i.trades), { t } = i, r2 = (n: number) => Math.round(n * 100) / 100
  return [[t('Net result', 'Résultat net'), r2(s.net)], [t('Trades', 'Trades'), s.n], [t('Wins', 'Gagnés'), s.wins], [t('Losses', 'Perdus'), s.losses], ['Break-even', s.be], [t('Win rate (%)', 'Taux de réussite (%)'), r2(s.winRate * 100)], [t('Profit factor', 'Facteur de profit'), s.profitFactor === Infinity ? '∞' : r2(s.profitFactor)], [t('Average R', 'R moyen'), r2(s.avgR)], [t('Average win', 'Gain moyen'), r2(s.avgWin)], [t('Average loss', 'Perte moyenne'), r2(s.avgLoss)], [t('Max drawdown', 'Drawdown max'), r2(s.maxDD)], [t('Best day', 'Meilleur jour'), r2(s.bestDay)], [t('Worst day', 'Pire jour'), r2(s.worstDay)]]
}
export const csvReport = (i: ReportInput) => toCSV(tradeRows(i))

export async function excelReport(i: ReportInput): Promise<Blob> {
  const { default: write } = await import('write-excel-file/browser')
  const head = (r: (string | number | undefined)[]) => r.map(v => ({ value: String(v ?? ''), fontWeight: 'bold' as const, backgroundColor: '#E4EAE9' })), body = (r: (string | number | undefined)[]) => r.map(v => v === undefined || v === '' ? null : typeof v === 'number' ? { value: v, type: Number } : { value: String(v), type: String })
  const rows = tradeRows(i), group = (l: string, g: ReturnType<typeof groupBy>) => [head([l, i.t('Trades', 'Trades'), i.t('Win rate (%)', 'Réussite (%)'), i.t('Average R', 'R moyen'), 'P&L']), ...g.map(x => body([x.key, x.n, Math.round(x.winRate * 1000) / 10, Math.round(x.avgR * 100) / 100, Math.round(x.net * 100) / 100])), []], days = byDay(i.trades), r2 = (n: number) => Math.round(n * 100) / 100, wide = [{ width: 30 }, { width: 12 }, { width: 14 }, { width: 14 }, { width: 14 }], by = (d: Dim) => { const g = breakdown(i.trades, d, { accounts: i.accounts, strategies: i.strategies, weekdays: i.weekdays ?? [], t: i.t }); return g.length ? group(dimName(d, i.t), g) : [] }
  return write([
    { sheet: i.t('Summary', 'Résumé'), columns: [{ width: 28 }, { width: 18 }], data: [head([i.title, i.period]), ...summaryRows(i).map(body)] },
    { sheet: 'Trades', columns: rows[0].map((_, k) => ({ width: k === 16 ? 40 : 16 })), stickyRowsCount: 1, data: [head(rows[0]), ...rows.slice(1).map(body)] },
    { sheet: i.t('Days', 'Jours'), columns: [{ width: 14 }, { width: 10 }, { width: 14 }, { width: 16 }, { width: 14 }], stickyRowsCount: 1, data: [head([i.t('Date', 'Date'), i.t('Trades', 'Trades'), 'P&L', i.t('Running total', 'Cumul'), i.t('Drawdown', 'Drawdown')]), ...equityCurve(i.trades).map(c => body([c.day, days.get(c.day)!.trades.length, r2(c.pnl), r2(c.equity), r2(c.dd)]))] },
    { sheet: i.t('Breakdown', 'Détail'), columns: wide, data: (['month', 'account', 'pair', 'strategy', 'direction', 'session', ...(i.weekdays ? ['weekday' as const] : []), 'hour', 'length'] as Dim[]).flatMap(by) },
    { sheet: i.t('Discipline', 'Discipline'), columns: wide, data: (['plan', 'grade', 'exit', 'emotion', 'mistake', 'rank'] as Dim[]).flatMap(by) },
  ].filter(x => x.data.length) as any).toBlob()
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
  row(t('Account', 'Compte'), n[x.accountId]); row(t('Strategy', 'Stratégie'), n[x.strategyId!]); row(t('Opened', 'Ouverture'), x.openedAt.replace('T', ' ')); row(t('Closed', 'Clôture'), x.closedAt?.replace('T', ' ')); row(t('Length (minutes)', 'Durée (minutes)'), mins); row(t('Session', 'Session'), x.session === 'Off-hours' ? t('Off-hours', 'Hors session') : x.session); row(t('Major news nearby', 'Annonce majeure proche'), x.news && `${x.news.title} (${x.news.min} min)`)
  if (x.followedPlan !== undefined || x.mistakes.length || more.emotion || x.confidence || x.grade || x.exitBy) {
    head(t('Discipline', 'Discipline'))
    row(t('Followed the plan', 'Plan suivi'), x.followedPlan === undefined ? undefined : x.followedPlan ? t('Yes', 'Oui') : t('No', 'Non')); row(t('Mistakes', 'Erreurs'), x.mistakes.join(', ')); row(t('Emotion', 'Émotion'), more.emotion); row(t('Confidence', 'Confiance'), x.confidence ? `${x.confidence} / 5` : undefined); row(t('Setup quality', 'Qualité du setup'), x.grade); row(t('How it ended', 'Fin du trade'), x.exitBy && { target: t('Target hit', 'Objectif touché'), stop: t('Stop hit', 'Stop touché'), be: t('Break-even', 'Sorti à zéro'), manual: t('Closed by hand', 'Fermé à la main') }[x.exitBy])
  }
  if (more.coach.length) { head('Coach'); more.coach.forEach((c, k) => row(k ? ' ' : x.ignored?.length ? t('Warned before saving', 'Prévenu avant d’enregistrer') : t('Remarks', 'Remarques'), c)) }
  if (x.before || x.during || x.after || x.notes) { head(t('Notes', 'Notes')); row(t('Before', 'Avant'), x.before); row(t('During', 'Pendant'), x.during); row(t('After', 'Après'), x.after); row(t('Notes', 'Notes'), x.notes) }
  if (more.images.length) head(t('Screenshots', 'Captures'))
  let at = data.length + 1
  const images = more.images.map(p => { const width = 620, height = Math.round(width * p.height / p.width), row = at; at += Math.ceil(height / 20) + 1; return { content: p.content, contentType: p.content.type, width, height, dpi: 96, anchor: { row, column: 1 } } })
  return write(data as any, { sheet: 'Trade', columns: [{ width: 30 }, { width: 64 }], showGridLines: false, ...(images.length ? { images } : {}) } as any).toBlob()
}
/** The built-in PDF fonts are Latin-1: swap the few characters they lack. */
export const latin = (s: string) => s.replace(/[\u202F\u00A0\u2009]/g, ' ').replace(/−/g, '-').replace(/’/g, "'").replace(/∞/g, 'inf.').replace(/[^\x20-\x7E\u00A1-\u00FF€–]/g, '')
export type ReportPart = 'charts' | 'groups' | 'discipline' | 'trades'
export const REPORT_PARTS: ReportPart[] = ['charts', 'groups', 'discipline', 'trades']
export async function pdfReport(i: ReportInput): Promise<Blob> {
  const { pdfDoc } = await import('./fileKit'), { t, money } = i, has = (p: ReportPart) => (i.parts ?? REPORT_PARTS).includes(p), s = computeStats(i.trades), d = await pdfDoc(i.title, [i.period, i.owner]), P = (n: number) => `${Math.round(n * 100)} %`, c: DimCtx = { accounts: i.accounts, strategies: i.strategies, weekdays: i.weekdays ?? [], t }
  d.figures([[t('Net result', 'Résultat net'), money(s.net)], [t('Win rate', 'Taux de réussite'), P(s.winRate)], [t('Profit factor', 'Facteur de profit'), s.profitFactor === Infinity ? 'inf.' : fx(s.profitFactor, 2)], [t('Average R', 'R moyen'), `${fx(s.avgR, 2)}R`], [t('Trades', 'Trades'), String(s.n)], [t('Max drawdown', 'Drawdown max'), money(-s.maxDD)], [t('Average win', 'Gain moyen'), money(s.avgWin)], [t('Average loss', 'Perte moyenne'), money(s.avgLoss)], [t('Winning days', 'Jours gagnants'), `${[...byDay(i.trades).values()].filter(x => x.pnl > 0).length} / ${s.days}`]])
  if (i.comment?.trim()) d.text(t('My comment', 'Mon commentaire'), i.comment)
  if (i.prev?.some(isClosed)) { const p = computeStats(i.prev); d.section(t('Against the period before', 'Face à la période précédente'), ['', t('This period', 'Cette période'), t('Before', 'Avant')], [[t('Net result', 'Résultat net'), money(s.net), money(p.net)], [t('Trades', 'Trades'), String(s.n), String(p.n)], [t('Win rate', 'Taux de réussite'), P(s.winRate), P(p.winRate)], [t('Average R', 'R moyen'), `${fx(s.avgR, 2)}R`, `${fx(p.avgR, 2)}R`], [t('Max drawdown', 'Drawdown max'), money(-s.maxDD), money(-p.maxDD)]], [1, 2]) }
  const bars = (k: Dim, top = 12) => d.bars(dimName(k, t), breakdown(i.trades, k, c).slice(0, top).map(g => [g.key, g.net]), money)
  if (has('charts') && s.n) { d.curve(t('Cumulative result', 'Résultat cumulé'), [0, ...equityCurve(i.trades).map(x => x.equity)]); if (months(i.trades).length > 1) bars('month', 24); if (c.weekdays.length) bars('weekday'); bars('session') }
  const groups = (k: Dim) => { const g = breakdown(i.trades, k, c); if (g.length) d.section(dimName(k, t), ['', t('Trades', 'Trades'), t('Win rate', 'Réussite'), t('Average R', 'R moyen'), 'P&L'], g.map(x => [x.key, String(x.n), P(x.winRate), fx(x.avgR, 2), money(x.net)]), [1, 2, 3, 4]) }
  if (has('groups')) (['account', 'pair', 'strategy', 'direction', 'length'] as const).forEach(groups)
  if (has('discipline')) (['plan', 'grade', 'exit', 'emotion', 'mistake'] as const).forEach(groups)
  const n = names(i)
  if (has('trades')) d.section(t('Trades', 'Trades'), [t('Date', 'Date'), t('Market', 'Marché'), t('Direction', 'Direction'), t('Account', 'Compte'), t('Strategy', 'Stratégie'), 'R', 'P&L'], closedSorted(i.trades).map(x => [x.openedAt.replace('T', ' '), x.pair, x.direction === 'long' ? 'Long' : 'Short', n[x.accountId] ?? '-', n[x.strategyId!] ?? '-', rOf(x) === undefined ? '-' : fx(rOf(x)!, 2), money(x.pnl!)]), [5, 6])
  return d.done(t('Results of closed trades.', 'Résultats des trades clôturés.'))
}
/** Label and value pairs that describe one trade, for the gallery and its PDF. */
export function tradeFacts(x: Trade, c: { accounts: Account[]; strategies: Strategy[]; t: T; money: (n: number) => string }): [string, string][] {
  const { t, money } = c, rr = x.entry && x.stop && x.target && x.entry !== x.stop ? Math.abs(x.target - x.entry) / Math.abs(x.entry - x.stop) : undefined, m = minutes(x), num = (n?: number) => n === undefined ? undefined : String(n), balance = c.accounts.find(a => a.id === x.accountId)?.balance
  return ([[t('Account', 'Compte'), c.accounts.find(a => a.id === x.accountId)?.name], [t('Strategy', 'Stratégie'), c.strategies.find(a => a.id === x.strategyId)?.name], [t('Direction', 'Direction'), x.direction === 'long' ? 'Long' : 'Short'], [t('Session', 'Session'), x.session === 'Off-hours' ? t('Off-hours', 'Hors session') : x.session], [t('Opened', 'Ouverture'), x.openedAt.replace('T', ' ')], [t('Time in the trade', 'Durée du trade'), m === undefined ? undefined : lengthText(m, t)],
    [t('Size (lots)', 'Taille (lots)'), num(x.size)], [t('Entry', 'Entrée'), num(x.entry)], ['Stop', num(x.stop)], [t('Target', 'Objectif'), num(x.target)], [t('Exit', 'Sortie'), num(x.exit)], [t('Risk', 'Risque'), `${money(x.risk)}${balance ? ` (${fx(x.risk / balance * 100, 2)} %)` : ''}`], [t('Planned ratio', 'Ratio prévu'), rr && `1:${fx(rr, 1)}`],
    [t('How it ended', 'Fin du trade'), x.exitBy && exitName(x.exitBy, t)], [t('Setup quality', 'Qualité du setup'), x.grade], [t('Plan followed', 'Plan suivi'), x.followedPlan === undefined ? undefined : x.followedPlan ? t('Yes', 'Oui') : t('No', 'Non')], [t('Emotion', 'Émotion'), x.emotion && t(...EMOTIONS[x.emotion])], [t('Mistakes', 'Erreurs'), x.mistakes.join(', ')], [t('Major news nearby', 'Annonce majeure proche'), x.news && `${x.news.title} (${x.news.min} min)`]] as [string, string | undefined][]).filter((r): r is [string, string] => !!r[1])
}
export async function tradePdf(x: Trade, c: Parameters<typeof tradeFacts>[1] & { coach: string[]; images: { bytes: Uint8Array; width: number; height: number; caption?: string }[]; date: string }): Promise<Blob> {
  const { pdfDoc } = await import('./fileKit'), { t, money } = c, d = await pdfDoc(`${x.pair} ${x.direction === 'long' ? 'Long' : 'Short'}`, [c.date]), r = rOf(x)
  d.figures([[t('Net result', 'Résultat net'), x.pnl === undefined ? t('Open', 'Ouvert') : money(x.pnl)], ['R', r === undefined ? '-' : `${fx(r, 2)}R`], [t('Risk', 'Risque'), money(x.risk)]])
  c.images.forEach(i => d.image(i.bytes, i.width, i.height, i.caption)); d.section(t('The trade', 'Le trade'), [], tradeFacts(x, c)); d.section(t('What the coach says', 'Ce que dit le coach'), [], c.coach.map(l => [l]))
  d.section(t('Notes', 'Notes'), [], ([[t('Before', 'Avant'), x.before], [t('During', 'Pendant'), x.during], [t('After', 'Après'), x.after], [t('Notes', 'Notes'), x.notes]] as [string, string | undefined][]).filter((n): n is [string, string] => !!n[1]?.trim()))
  return d.done('Meridian')
}
