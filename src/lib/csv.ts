import type { Direction, Trade } from './types'
import { sessionAt } from './stats'

export function parseCSV(text: string): string[][] {
  text = text.replace(/^\uFEFF/, '')
  const first = text.slice(0, text.search(/\r?\n|$/))
  const delim = ['\t', ';', ','].reduce((a, b) => first.split(b).length > first.split(a).length ? b : a)
  const rows: string[][] = []
  let row: string[] = [], cell = '', q = false
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (q) { if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i++ } else q = false } else cell += ch }
    else if (ch === '"') q = true
    else if (ch === delim) { row.push(cell.trim()); cell = '' }
    else if (ch === '\n') { row.push(cell.trim()); if (row.some(Boolean)) rows.push(row); row = []; cell = '' }
    else if (ch !== '\r') cell += ch
  }
  row.push(cell.trim()); if (row.some(Boolean)) rows.push(row)
  return rows
}
/** Text starting with a formula character is quoted so spreadsheets do not execute it. */
export function toCSV(rows: (string | number | undefined)[][]) {
  const esc = (v: string | number | undefined) => {
    if (typeof v === 'number') return String(v)
    let s = v ?? ''
    if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
  }
  return '\uFEFF' + rows.map(r => r.map(esc).join(',')).join('\r\n')
}

const num = (s?: string) => {
  if (!s) return undefined
  let x = s.replace(/[^\d.,\-()]/g, '')
  if (/^\(.*\)$/.test(x)) x = '-' + x.slice(1, -1)
  if (x.includes(',') && x.includes('.')) x = x.lastIndexOf(',') > x.lastIndexOf('.') ? x.replace(/\./g, '').replace(',', '.') : x.replace(/,/g, '')
  else if (/,\d{3}$/.test(x) && !/^-?0,/.test(x)) x = x.replace(/,/g, '')
  else x = x.replace(',', '.')
  const n = Number(x); return x && Number.isFinite(n) ? n : undefined
}
const when = (s?: string) => {
  const m = s?.match(/^(\d{4})[.\-/](\d{1,2})[.\-/](\d{1,2})(?:[T ](\d{1,2}):(\d{2}))?/)
  return m ? `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}T${(m[4] ?? '00').padStart(2, '0')}:${m[5] ?? '00'}` : undefined
}
const ALIASES: Record<string, string[]> = {
  pair: ['symbol', 'market', 'marché', 'pair', 'item', 'instrument', 'paire', 'symbole', 'símbolo', 'mercado', 'senbòl', 'mache', 'ticker'], direction: ['type', 'direction', 'side', 'sens', 'dirección', 'tipo', 'direksyon'],
  opened: ['open time', 'opened', 'opentime', 'entry time', 'date', 'time', 'ouverture', 'opening time', 'apertura', 'fecha', 'ouvèti'], closed: ['close time', 'clôture', 'closed', 'closetime', 'exit time', 'closing time', 'fermeture', 'cierre', 'fèmti'],
  size: ['volume', 'size', 'lots', 'qty', 'quantity', 'taille', 'volumen', 'tamaño', 'gwosè'], entry: ['entry', 'entry price', 'open price', 'opening price', 'price', 'entrée', 'entrada', 'antre'], exit: ['exit', 'exit price', 'close price', 'closing price', 'sortie', 'salida', 'soti'],
  stop: ['s/l', 'sl', 'stop', 'stop loss'], target: ['t/p', 'tp', 'objectif', 'target', 'take profit'], pnl: ['profit', 'pnl', 'p&l', 'p/l', 'net p&l', 'net profit', 'résultat', 'resultado', 'beneficio', 'rezilta'],
  commission: ['commission', 'commissions', 'fees', 'frais', 'comisión', 'komisyon'], swap: ['swap'], risk: ['risk', 'risk ($)', 'risque', 'riesgo', 'risk'], notes: ['notes', 'comment', 'commentaire', 'comentario', 'notas', 'nòt'],
}
export type ImportedTrade = Omit<Trade, 'id' | 'updatedAt' | 'dirty' | 'accountId'>
export function parseTrades(text: string): { trades: ImportedTrade[]; skipped: number; missing: string[] } {
  const rows = parseCSV(text), head = (rows[0] ?? []).map(h => h.toLowerCase())
  // Price columns can repeat in MT5 reports (Time, Price … Time, Price): the second is the exit.
  const col = Object.fromEntries(Object.entries(ALIASES).map(([k, names]) => [k, names.map(n => head.indexOf(n)).find(i => i >= 0) ?? -1]))
  if (col.closed < 0 && head.lastIndexOf('time') > head.indexOf('time')) col.closed = head.lastIndexOf('time')
  if (col.exit < 0 && head.lastIndexOf('price') > head.indexOf('price')) col.exit = head.lastIndexOf('price')
  const missing = ['pair', 'direction', 'opened', 'pnl'].filter(k => col[k] < 0)
  if (missing.length) return { trades: [], skipped: 0, missing }
  const trades: ImportedTrade[] = []
  let skipped = 0
  for (const r of rows.slice(1)) {
    const g = (k: string) => col[k] >= 0 ? r[col[k]] : undefined
    const d = g('direction')?.toLowerCase() ?? '', openedAt = when(g('opened')), pnl = num(g('pnl'))
    const direction: Direction | null = /^(buy|long|achat)$/.test(d) ? 'long' : /^(sell|short|vente)$/.test(d) ? 'short' : null
    if (!direction || !openedAt || pnl === undefined || !g('pair')) { skipped++; continue }
    trades.push({
      pair: g('pair')!.toUpperCase(), direction, openedAt, closedAt: when(g('closed')), session: sessionAt(new Date(openedAt)), size: num(g('size')),
      entry: num(g('entry')), exit: num(g('exit')), stop: num(g('stop')) || undefined, target: num(g('target')) || undefined,
      risk: Math.abs(num(g('risk')) ?? 0), pnl: Math.round((pnl + (num(g('commission')) ?? 0) + (num(g('swap')) ?? 0)) * 100) / 100, mistakes: [], notes: g('notes'),
    })
  }
  return { trades, skipped, missing: [] }
}
