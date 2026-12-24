import { isCopy } from './advisor'
import { uid } from './db'
import { isClosed, sum, tradeDay } from './stats'
import type { Account, Trade } from './types'

/** ok: seen or real; check: still the computed result; gap: too far from it; late: the main trade is closed, not the copy; early: the reverse; live: both open; missing: no copy. */
export type CopyState = 'ok' | 'check' | 'gap' | 'late' | 'early' | 'live' | 'missing'
export type Cause = 'size' | 'entry' | 'exit' | 'time' | 'cost'
export interface CopyRow { id: string; master: Trade; copy?: Trade; account: Account; ratio: number; want?: number; gap?: number; pct?: number; state: CopyState; causes: Cause[] }
export const COPY_GAP = 10
const cents = (n: number) => Math.round(n * 100) / 100
const far = (a?: number, b?: number) => a !== undefined && b !== undefined && Math.abs(a - b) > Math.abs(b) * 1e-6

function causes(m: Trade, c: Trade, k: number): Cause[] {
  const out: Cause[] = []
  if (m.size && c.size && Math.abs(c.size / (m.size * k) - 1) > .05) out.push('size')
  if (far(c.entry, m.entry)) out.push('entry'); if (far(c.exit, m.exit)) out.push('exit')
  if (m.closedAt && c.closedAt && Math.abs(Date.parse(c.closedAt) - Date.parse(m.closedAt)) > 60000) out.push('time')
  return out.length ? out : ['cost']
}
/** Every copy next to its main trade, and the trades a follower should have copied since its first copy. */
export function copyRows(trades: Trade[], accounts: Account[], tolerance = COPY_GAP): CopyRow[] {
  const by = new Map(accounts.map(a => [a.id, a])), masters = new Map(trades.filter(x => x.copyGroup && x.copyMaster).map(x => [x.copyGroup!, x])), out: CopyRow[] = [], have = new Set<string>(), first = new Map<string, string>()
  for (const c of trades) {
    const m = isCopy(c) ? masters.get(c.copyGroup!) : undefined, a = by.get(c.accountId); if (!m || !a) continue
    have.add(`${m.id}|${a.id}`); const f = first.get(a.id); if (!f || m.openedAt < f) first.set(a.id, m.openedAt)
    const k = a.copyRatio ?? 1, want = isClosed(m) ? cents(m.pnl * k) : undefined, row = { id: c.id, master: m, copy: c, account: a, ratio: k, want, causes: [] as Cause[] }
    if (want === undefined || !isClosed(c)) { out.push({ ...row, state: want !== undefined ? 'late' : isClosed(c) ? 'early' : 'live' }); continue }
    // A trade closed near zero is compared with its risk: a percentage of nothing means nothing.
    const gap = cents(c.pnl - want), pct = Math.abs(gap) / Math.max(Math.abs(want), m.risk * k, 1) * 100
    out.push({ ...row, gap, pct, causes: Math.abs(gap) < .005 ? [] : causes(m, c, k), state: c.copyOk ? 'ok' : pct > tolerance ? 'gap' : Math.abs(gap) < .005 ? 'check' : 'ok' })
  }
  for (const a of accounts) {
    if (!a.copyFrom || a.archived) continue; const since = first.get(a.id)
    for (const m of trades) if (m.accountId === a.copyFrom && !isCopy(m) && !have.has(`${m.id}|${a.id}`) && !m.noCopy?.includes(a.id) && since && m.openedAt >= since) out.push({ id: `${m.id}|${a.id}`, master: m, account: a, ratio: a.copyRatio ?? 1, want: isClosed(m) ? cents(m.pnl * (a.copyRatio ?? 1)) : undefined, state: 'missing', causes: [] })
  }
  return out.sort((x, y) => y.master.openedAt.localeCompare(x.master.openedAt) || x.account.name.localeCompare(y.account.name))
}
export const TODO: CopyState[] = ['missing', 'late', 'early', 'gap', 'check']
const median = (l: number[]) => { const s = [...l].sort((a, b) => a - b), i = s.length >> 1; return !s.length ? undefined : s.length % 2 ? s[i] : (s[i - 1] + s[i]) / 2 }
export function copySummary(rows: CopyRow[]) {
  const done = rows.filter(r => r.gap !== undefined), want = sum(done.map(r => r.want!)), got = sum(done.map(r => r.copy!.pnl!)), sizes = done.flatMap(r => r.master.size && r.copy!.size ? [r.copy!.size / r.master.size] : [])
  return { n: done.length, want, got, gap: cents(got - want), per: done.length ? (got - want) / done.length : 0, share: want > 0 ? got / want : undefined, real: median(sizes), todo: rows.filter(r => TODO.includes(r.state)).length, missing: rows.filter(r => r.state === 'missing').length }
}
export function gapsByMonth(rows: CopyRow[], n = 6) { const m = new Map<string, number>(); for (const r of rows) if (r.gap !== undefined) { const k = tradeDay(r.copy!).slice(0, 7); m.set(k, (m.get(k) ?? 0) + r.gap) } return [...m].sort(([a], [b]) => a.localeCompare(b)).slice(-n).map(([key, gap]) => ({ key, gap: cents(gap) })) }
export function gapsByMarket(rows: CopyRow[]) { const m = new Map<string, { n: number; gap: number }>(); for (const r of rows) if (r.gap !== undefined) { const g = m.get(r.master.pair) ?? { n: 0, gap: 0 }; g.n++; g.gap += r.gap; m.set(r.master.pair, g) } return [...m].map(([key, g]) => ({ key, n: g.n, gap: cents(g.gap) })).sort((a, b) => a.gap - b.gap) }

/** The rows to save so that a trade forgotten on a follower exists there, with the computed result. */
export function addCopy(m: Trade, a: Account): Trade[] {
  const k = a.copyRatio ?? 1, group = m.copyGroup ?? uid(), { planId: _p, ignored: _i, star: _s, noCopy: _n, copyMaster: _m, ...rest } = m
  return [...(m.copyGroup && m.copyMaster ? [] : [{ ...m, copyGroup: group, copyMaster: true }]), { ...rest, id: uid(), accountId: a.id, copyGroup: group, risk: m.risk * k, size: m.size && cents(m.size * k), pnl: m.pnl === undefined ? undefined : cents(m.pnl * k) }]
}
export const closeCopy = (r: CopyRow): Trade => ({ ...r.copy!, pnl: r.want, closedAt: r.master.closedAt ?? r.copy!.closedAt, exit: r.master.exit, exitBy: r.master.exitBy })
