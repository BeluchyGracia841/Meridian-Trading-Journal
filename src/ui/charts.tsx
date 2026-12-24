import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { useApp } from '../lib/app'
import { cx } from './kit'

function useWidth() {
  const ref = useRef<HTMLDivElement>(null), [w, setW] = useState(600)
  useEffect(() => { const o = new ResizeObserver(e => setW(Math.max(200, e[0].contentRect.width))); o.observe(ref.current!); return () => o.disconnect() }, [])
  return [ref, w] as const
}
function ticks(lo: number, hi: number, n = 4) {
  const raw = (hi - lo || 1) / n, p = 10 ** Math.floor(Math.log10(raw)), step = [1, 2, 2.5, 5, 10].map(x => x * p).find(x => x >= raw)!
  const out = []; for (let v = Math.ceil(lo / step) * step; v <= hi + step * 1e-6; v += step) out.push(Math.abs(v) < step * 1e-6 ? 0 : v)
  return out
}
interface P { x: string; y: number; note?: ReactNode }
/** One series, crosshair and tooltip. Arrow keys move the crosshair. */
export function LineChart({ points, fmt, label, height = 240, tone = 'accent', zero }: { points: P[]; fmt: (n: number) => string; label: string; height?: number; tone?: 'accent' | 'loss'; zero?: boolean }) {
  const [ref, w] = useWidth(), [hi, setHi] = useState<number | null>(null), id = useId()
  const ys = points.map(p => p.y), lo0 = Math.min(...ys, ...(zero ? [0] : [])), hi0 = Math.max(...ys, ...(zero ? [0] : [])), padY = (hi0 - lo0 || Math.abs(hi0) || 1) * 0.08
  const lo = lo0 - (zero && lo0 === 0 ? 0 : padY), top = hi0 + (zero && hi0 === 0 ? 0 : padY), L = 64, R = 12, T = 10, B = 26, H = height
  const X = (i: number) => L + (points.length < 2 ? 0.5 : i / (points.length - 1)) * (w - L - R), Y = (v: number) => T + (top - v) / (top - lo || 1) * (H - T - B)
  const path = points.map((p, i) => `${i ? 'L' : 'M'}${X(i).toFixed(1)},${Y(p.y).toFixed(1)}`).join(''), base = zero ? Y(0) : H - B
  const step = Math.max(1, Math.ceil(points.length / Math.max(2, Math.floor((w - L) / 90)))), cur = hi === null ? null : points[Math.min(hi, points.length - 1)], hx = hi === null ? 0 : X(Math.min(hi, points.length - 1))
  return <div className="chart" ref={ref}>
    <svg width={w} height={H} role="img" aria-label={label} tabIndex={0} onPointerLeave={() => setHi(null)} onBlur={() => setHi(null)}
      onPointerMove={e => { const x = e.clientX - e.currentTarget.getBoundingClientRect().left; setHi(Math.max(0, Math.min(points.length - 1, Math.round((x - L) / (w - L - R) * (points.length - 1))))) }}
      onKeyDown={e => { const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0; if (d) { e.preventDefault(); setHi(h => Math.max(0, Math.min(points.length - 1, (h ?? points.length - 1) + d))) } }}>
      <defs><linearGradient id={id} x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor={`var(--${tone})`} stopOpacity={tone === 'loss' ? .04 : .22} /><stop offset="1" stopColor={`var(--${tone})`} stopOpacity={tone === 'loss' ? .22 : 0} /></linearGradient></defs>
      {ticks(lo, top).map(v => <g key={v}><line className="grid" x1={L} x2={w - R} y1={Y(v)} y2={Y(v)} /><text className="axis" x={L - 8} y={Y(v) + 4} textAnchor="end">{fmt(v)}</text></g>)}
      {points.map((p, i) => i % step === 0 && <text key={i} className="axis" x={X(i)} y={H - 6} textAnchor={i === 0 && points.length > 1 ? 'start' : X(i) > w - 40 ? 'end' : 'middle'}>{p.x}</text>)}
      <path d={`${path}L${X(points.length - 1)},${base}L${X(0)},${base}Z`} fill={`url(#${id})`} /><path d={path} fill="none" stroke={`var(--${tone})`} strokeWidth={2} strokeLinejoin="round" />
      {points.length === 1 && <circle cx={X(0)} cy={Y(ys[0])} r={4} fill={`var(--${tone})`} />}
      {cur && <><line className="cross" x1={hx} x2={hx} y1={T} y2={H - B} /><circle cx={hx} cy={Y(cur.y)} r={5} fill={`var(--${tone})`} stroke="var(--surface)" strokeWidth={2} /></>}
    </svg>
    {cur && <div className="tip" style={{ left: Math.min(Math.max(hx, 80), w - 80), top: Math.max(4, Y(cur.y) - 60) }}><b>{fmt(cur.y)}</b><span>{cur.x}</span>{cur.note}</div>}
  </div>
}
export interface Bar { label: string; value: number; sub?: string }
/** Horizontal bars around a zero line: side and sign carry the result, colour only reinforces it. */
export function Bars({ data, fmt, neutral }: { data: Bar[]; fmt: (n: number) => string; neutral?: boolean }) {
  const pos = Math.max(0, ...data.map(d => d.value)), neg = Math.max(0, ...data.map(d => -d.value)), span = pos + neg || 1, zero = neg / span * 100
  return <ul className="bars">{data.map(d => <li key={d.label} title={`${d.label}: ${fmt(d.value)}${d.sub ? ` · ${d.sub}` : ''}`}>
    <span className="bar-l">{d.label}</span>
    <span className="bar-t"><i className={neutral ? '' : d.value >= 0 ? 'pos' : 'neg'} style={{ left: `${d.value >= 0 ? zero : zero - -d.value / span * 100}%`, width: `${Math.abs(d.value) / span * 100}%` }} /><u style={{ left: `${zero}%` }} /></span>
    <span className="bar-v num">{fmt(d.value)}{d.sub && <small>{d.sub}</small>}</span></li>)}</ul>
}
export function Columns({ data, fmt, label, height = 180, counts, show }: { counts?: boolean; /** Print each value above its label. */ show?: boolean; data: (Bar & { negative?: boolean })[]; fmt: (n: number) => string; label: string; height?: number }) {
  const max = Math.max(0, ...data.map(d => d.value)), min = Math.min(0, ...data.map(d => d.value)), span = max - min || 1
  return <div className="columns" role="img" aria-label={label} style={{ height }}>{data.map(d => <div key={d.label} title={`${d.label}: ${fmt(d.value)}${d.sub ? ` · ${d.sub}` : ''}`}>
    <span className="col-t"><i className={d.value < 0 || d.negative ? 'neg' : 'pos'} style={{ bottom: `${(d.value >= 0 ? -min : -min + d.value) / span * 100}%`, height: `${Math.abs(d.value) / span * 100}%` }} /></span><small>{counts ? <b>{d.value}<br /></b> : show && <b>{fmt(d.value)}<br /></b>}{d.label}</small></div>)}</div>
}
export function Heat({ rows, cols, cell, fmt }: { rows: string[]; cols: string[]; cell: (r: number, c: number) => { v: number; n: number } | undefined; fmt: (n: number) => string }) {
  const { t } = useApp(), max = Math.max(1e-9, ...rows.flatMap((_, r) => cols.map((_, c) => Math.abs(cell(r, c)?.v ?? 0))))
  return <div className="scroll"><table className="heat"><thead><tr><th />{cols.map(c => <th key={c} scope="col">{c}</th>)}</tr></thead><tbody>{rows.map((r, i) => <tr key={r}><th scope="row">{r}</th>{cols.map((c, j) => {
    const x = cell(i, j)
    return <td key={c} title={x ? `${r} · ${c}: ${fmt(x.v)} (${x.n} trades)` : undefined} className={cx(!x && 'none')} style={x ? { background: `color-mix(in oklab, var(--${x.v >= 0 ? 'gain' : 'loss'}) ${Math.round(8 + Math.abs(x.v) / max * 42)}%, var(--raised))` } : undefined}>{x ? <>{fmt(x.v)}<small>{x.n} {t('trades', 'trades')}</small></> : ''}</td>
  })}</tr>)}</tbody></table></div>
}
export function Spark({ values }: { values: number[] }) {
  if (values.length < 2) return <svg className="spark" viewBox="0 0 100 30" aria-hidden />
  const lo = Math.min(...values), hi = Math.max(...values)
  return <svg className="spark" viewBox="0 0 100 30" preserveAspectRatio="none" aria-hidden><polyline points={values.map((v, i) => `${i / (values.length - 1) * 100},${28 - (v - lo) / (hi - lo || 1) * 26}`).join(' ')} fill="none" stroke="var(--accent)" strokeWidth="2" vectorEffect="non-scaling-stroke" /></svg>
}

export interface Serie { name: string; points: { day: string; y: number }[] }
/** Several series on one time axis. The legend names each line and gives its last value. At most six lines. */
export function MultiLine({ series, fmt, date, label, height = 270 }: { series: Serie[]; fmt: (n: number) => string; date: (day: string) => string; label: string; height?: number }) {
  const [ref, w] = useWidth(), [hi, setHi] = useState<number | null>(null), days = [...new Set(series.flatMap(s => s.points.map(p => p.day)))].sort(); if (!days.length) return null
  const ms = (d: string) => Date.parse(d + 'T12:00'), a = ms(days[0]), z = ms(days.at(-1)!), ys = series.flatMap(s => s.points.map(p => p.y)), lo0 = Math.min(0, ...ys), hi0 = Math.max(0, ...ys), pad = (hi0 - lo0 || 1) * .08, lo = lo0 ? lo0 - pad : 0, top = hi0 ? hi0 + pad : pad, L = 64, R = 14, T = 10, B = 26, H = height
  const X = (d: string) => L + (z === a ? .5 : (ms(d) - a) / (z - a)) * (w - L - R), Y = (v: number) => T + (top - v) / (top - lo || 1) * (H - T - B), at = (s: Serie, d: string) => { let v: number | undefined; for (const p of s.points) { if (p.day > d) break; v = p.y } return v }
  const cur = hi === null ? null : days[Math.min(hi, days.length - 1)], n = Math.max(2, Math.min(6, Math.floor((w - L) / 100))), marks = [...new Set(Array.from({ length: n }, (_, i) => days[Math.round(i / (n - 1) * (days.length - 1))]))].filter((d, i, l) => !i || X(d) - X(l[i - 1]) > 62), color = (i: number) => `var(--s${i % 6 + 1})`
  return <div className="chart" ref={ref}>
    <svg width={w} height={H} role="img" aria-label={label} tabIndex={0} onPointerLeave={() => setHi(null)} onBlur={() => setHi(null)}
      onPointerMove={e => { const x = e.clientX - e.currentTarget.getBoundingClientRect().left; let k = 0; days.forEach((d, i) => { if (Math.abs(X(d) - x) < Math.abs(X(days[k]) - x)) k = i }); setHi(k) }}
      onKeyDown={e => { const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0; if (d) { e.preventDefault(); setHi(h => Math.max(0, Math.min(days.length - 1, (h ?? days.length - 1) + d))) } }}>
      {ticks(lo, top).map(v => <g key={v}><line className="grid" x1={L} x2={w - R} y1={Y(v)} y2={Y(v)} style={v === 0 ? { stroke: 'var(--muted)' } : undefined} /><text className="axis" x={L - 8} y={Y(v) + 4} textAnchor="end">{fmt(v)}</text></g>)}
      {marks.map((d, i) => <text key={d} className="axis" x={X(d)} y={H - 6} textAnchor={X(d) > w - 40 ? 'end' : i ? 'middle' : 'start'}>{date(d)}</text>)}
      {series.map((s, i) => <path key={s.name} d={s.points.map((p, k) => `${k ? 'L' : 'M'}${X(p.day).toFixed(1)},${Y(p.y).toFixed(1)}`).join('')} fill="none" stroke={color(i)} strokeWidth={2} strokeLinejoin="round" />)}
      {cur && <><line className="cross" x1={X(cur)} x2={X(cur)} y1={T} y2={H - B} />{series.map((s, i) => { const v = at(s, cur); return v === undefined ? null : <circle key={s.name} cx={X(cur)} cy={Y(v)} r={5} fill={color(i)} stroke="var(--surface)" strokeWidth={2} /> })}</>}
    </svg>
    {cur && <div className="tip" style={{ left: Math.min(Math.max(X(cur), 100), w - 100), top: 4 }}><span>{date(cur)}</span>{series.map((s, i) => { const v = at(s, cur); return v === undefined ? null : <span key={s.name} className="key"><i style={{ background: color(i) }} />{s.name} <b>{fmt(v)}</b></span> })}</div>}
    <ul className="keys">{series.map((s, i) => <li key={s.name} className="key"><i style={{ background: color(i) }} />{s.name} <b className="num">{fmt(s.points.at(-1)?.y ?? 0)}</b></li>)}</ul>
  </div>
}
