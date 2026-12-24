import { useEffect, useId, useRef, useState, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode } from 'react'
import { X, type LucideIcon } from 'lucide-react'
import { useApp } from '../lib/app'

export const cx = (...a: (string | false | undefined | null)[]) => a.filter(Boolean).join(' ')
export function Btn({ kind = 'ghost', icon: I, children, className, ...p }: { kind?: 'primary' | 'ghost' | 'quiet' | 'danger'; icon?: LucideIcon } & ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button type="button" {...p} className={cx('btn', kind, !children && 'icon', className)}>{I && <I size={16} aria-hidden />}{children}</button>
}
export function Page({ title, lead, actions, children }: { title: string; lead?: string; actions?: ReactNode; children: ReactNode }) {
  useEffect(() => { document.title = `${title} · Meridian` }, [title])
  return <div className="page"><header className="page-head"><div><h1>{title}</h1>{lead && <p>{lead}</p>}</div>{actions && <div className="row">{actions}</div>}</header>{children}</div>
}
export function Card({ title, action, children, className }: { title?: ReactNode; action?: ReactNode; children: ReactNode; className?: string }) {
  return <section className={cx('card', className)}>{(title || action) && <header className="card-head"><h2>{title}</h2>{action}</header>}{children}</section>
}
export function Stat({ label, value, tone, sub }: { label: string; value: ReactNode; tone?: number | null; sub?: ReactNode }) {
  return <div className="stat"><span>{label}</span><strong className={tone ? (tone > 0 ? 'gain' : 'loss') : ''}>{value}</strong>{sub && <small>{sub}</small>}</div>
}
export function Money({ n, sign = true }: { n: number; sign?: boolean }) { const { money } = useApp(); return <span className={cx('num', n > 0 && 'gain', n < 0 && 'loss')}>{money(n, { sign })}</span> }
export function Tag({ tone, children }: { tone?: 'gain' | 'loss' | 'accent' | 'warn'; children: ReactNode }) { return <span className={cx('tag', tone)}>{children}</span> }
export function Empty({ title, body, action }: { title: string; body: string; action?: ReactNode }) { return <div className="empty"><strong>{title}</strong><p>{body}</p>{action}</div> }
export function Meter({ value, tone, label }: { value: number; tone?: 'gain' | 'loss' | 'warn'; label: string }) {
  const v = Math.max(0, Math.min(1, value))
  return <div className={cx('meter', tone)} role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(v * 100)}><i style={{ width: `${v * 100}%` }} /></div>
}
export function Tabs<V extends string>({ value, onChange, items, label }: { value: V; onChange: (v: V) => void; items: [V, string][]; label: string }) {
  return <div className="tabs" role="group" aria-label={label}>{items.map(([v, l]) => <button key={v} type="button" aria-pressed={v === value} onClick={() => onChange(v)}>{l}</button>)}</div>
}
export function Field({ label, hint, children, wide }: { label: string; hint?: ReactNode; children: ReactNode; wide?: boolean }) { return <label className={cx('field', wide && 'wide')}><span>{label}</span>{children}{hint && <small>{hint}</small>}</label> }
type NumProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'> & { value?: number; onChange: (n: number | undefined) => void; unit?: string }
export function Num({ value, onChange, unit, ...p }: NumProps) {
  return <span className="affix"><input type="number" step="any" inputMode="decimal" {...p} value={value ?? ''} onChange={e => onChange(e.target.value === '' ? undefined : Number(e.target.value))} />{unit && <em>{unit}</em>}</span>
}
/** For a value saved at each key: what is typed stays on screen while it is being stored. */
export function KeptNum({ value, onChange, ...p }: NumProps) { const [v, set] = useState(value); return <Num {...p} value={v} onChange={n => { set(n); onChange(n) }} /> }
export function Check({ checked, onChange, children }: { checked: boolean; onChange: (v: boolean) => void; children: ReactNode }) { return <label className="check"><input type="checkbox" checked={checked} onChange={e => onChange(e.target.checked)} /><span>{children}</span></label> }
export function Scale({ value, onChange, label, hint }: { value: number; onChange: (n: number) => void; label: string; hint?: ReactNode }) {
  return <div className="field"><span>{label}</span><div className="scale" role="group" aria-label={label}>{[1, 2, 3, 4, 5].map(n => <button key={n} type="button" aria-pressed={n === value} onClick={() => onChange(n)}>{n}</button>)}</div>{hint}</div>
}
export function Modal({ title, onClose, children, footer, wide }: { title: string; onClose: () => void; children: ReactNode; footer?: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null), id = useId(), { t } = useApp()
  useEffect(() => { const d = ref.current!; d.showModal(); return () => d.close() }, [])
  return <dialog ref={ref} className={cx('modal', wide && 'wide')} aria-labelledby={id} onCancel={e => { e.preventDefault(); onClose() }}>
    <header><h2 id={id}>{title}</h2><Btn kind="quiet" icon={X} aria-label={t('Close', 'Fermer')} onClick={onClose} /></header>
    <div className="modal-body">{children}</div>{footer && <footer>{footer}</footer>}
  </dialog>
}
export function download(name: string, data: Blob | string, type = 'text/plain') {
  const a = document.createElement('a'), u = URL.createObjectURL(typeof data === 'string' ? new Blob([data], { type }) : data)
  a.href = u; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(u), 2000)
}
export function FileBtn({ accept, onFile, children, icon }: { accept: string; onFile: (f: File) => void; children: ReactNode; icon?: LucideIcon }) {
  const r = useRef<HTMLInputElement>(null)
  return <><Btn icon={icon} onClick={() => r.current!.click()}>{children}</Btn><input ref={r} type="file" accept={accept} hidden onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) onFile(f) }} /></>
}
export const safeUrl = (u?: string) => { try { const x = new URL(u ?? ''); return /^https?:$/.test(x.protocol) ? x.href : undefined } catch { return undefined } }
