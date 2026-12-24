import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { COLLECTIONS, type Settings, type Tables, type Trade } from './types'
import { defaultSettings, JournalDB, onLocalChange, save, type Profile } from './db'
import { AccountError, accountRemote } from './account'
import { syncOnce } from './sync'

type Data = { [K in Exclude<keyof Tables, 'settings' | 'shots' | 'files'>]: Tables[K][] }
export type T = (en: string, fr: string) => string
export type SyncState = 'local' | 'idle' | 'syncing' | 'offline' | 'error' | 'signed-out'
interface Ctx {
  db: JournalDB; profile: Profile; data: Data; settings: Settings; t: T; locale: string
  /** Trades for the account chosen in the top bar. */
  trades: Trade[]; accountId: string; setAccountId: (id: string) => void
  money: (n: number, o?: { sign?: boolean; digits?: number }) => string
  fmtDate: (s: string, o?: Intl.DateTimeFormatOptions) => string
  update: (p: Partial<Settings>) => void
  toast: (m: string) => void; toastMsg: string
  ask: (title: string, body: string, action: string) => Promise<boolean>
  editTrade: (t?: Partial<Trade>) => void; editing: Partial<Trade> | null; closeEditor: () => void
  pausing: boolean; setPausing: (v: boolean) => void; dark: boolean; toggleTheme: () => void
  sync: SyncState; syncNow: () => Promise<void>; signOut: () => void
  prompt: { title: string; body: string; action: string; done: (v: boolean) => void } | null
}
const C = createContext<Ctx>(null!)
export const useApp = () => useContext(C)

export const ACCENTS: Record<string, { dark: string; light: string; en: string; fr: string }> = {
  amber: { dark: '#E2A63B', light: '#96650A', en: 'Amber', fr: 'Ambre' },
  sea: { dark: '#4CC2C4', light: '#0B7276', en: 'Sea', fr: 'Océan' },
  iris: { dark: '#A79BF5', light: '#5B4BC4', en: 'Iris', fr: 'Iris' },
  rose: { dark: '#F08FA8', light: '#B0325A', en: 'Rose', fr: 'Rose' },
  sky: { dark: '#7DB4F0', light: '#2368B5', en: 'Sky', fr: 'Ciel' },
}
export function applyTheme(s: Pick<Settings, 'theme' | 'accent' | 'pnlColors' | 'density' | 'lang'>) {
  const dark = s.theme === 'dark' || (s.theme === 'system' && matchMedia('(prefers-color-scheme: dark)').matches)
  const r = document.documentElement
  r.lang = s.lang; r.dataset.theme = dark ? 'dark' : 'light'; r.dataset.pnl = s.pnlColors; r.dataset.density = s.density
  const a = ACCENTS[s.accent] ?? ACCENTS.amber
  r.style.setProperty('--accent', a[dark ? 'dark' : 'light']); r.style.setProperty('--accent-3d', a.dark)
  try { localStorage.setItem('meridian.theme', s.theme); localStorage.setItem('meridian.lang', s.lang) } catch { /* private mode */ }
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', dark ? '#0F1517' : '#EEF2F1')
}
/** The theme last used on this device, for the welcome screen and new journals. */
export const lastTheme = (): Settings['theme'] => { const v = localStorage.getItem('meridian.theme'); return v === 'light' || v === 'system' ? v : 'dark' }
/** The language last used on this device, else the browser's. */
export const guessLang = (): 'fr' | 'en' => { const v = localStorage.getItem('meridian.lang'); return v === 'fr' || v === 'en' ? v : navigator.language.toLowerCase().startsWith('fr') ? 'fr' : 'en' }

export function AppProvider({ profile, onExit, children }: { profile: Profile; onExit: () => void; children: ReactNode }) {
  const db = useMemo(() => new JournalDB(profile.id), [profile.id])
  useEffect(() => () => db.close(), [db])
  const all = useLiveQuery(async () => {
    const names = COLLECTIONS.filter(c => c !== 'shots' && c !== 'files')
    const rows = await Promise.all(names.map(async c => (await db.of(c).toArray()).filter(r => !r.deleted)))
    return Object.fromEntries(names.map((c, i) => [c, rows[i]])) as unknown as Data & { settings: Settings[] }
  }, [db])
  const settings = useMemo<Settings>(() => {
    const s = all?.settings[0], d = defaultSettings(s?.lang ?? guessLang())
    const merged = { ...d, ...s }
    return { ...merged, widgets: [...merged.widgets, ...d.widgets.filter(w => !merged.widgets.some(x => x.id === w.id))] }
  }, [all?.settings])
  const [sysDark, setSysDark] = useState(() => matchMedia('(prefers-color-scheme: dark)').matches), dark = settings.theme === 'dark' || (settings.theme === 'system' && sysDark)
  const latest = useRef(settings); latest.current = settings
  const [accountId, setAccountId] = useState('all'), [toastMsg, setToast] = useState(''), [editing, setEditing] = useState<Partial<Trade> | null>(null)
  const [pausing, setPausing] = useState(false), [prompt, setPrompt] = useState<Ctx['prompt']>(null), [sync, setSync] = useState<SyncState>(profile.kind === 'cloud' ? 'idle' : 'local')

  // Before paint, and before the 3D scene reads the colours.
  useLayoutEffect(() => {
    if (!all) return
    applyTheme(settings)
    const m = matchMedia('(prefers-color-scheme: dark)'), f = () => { applyTheme(settings); setSysDark(m.matches) }
    m.addEventListener('change', f); return () => m.removeEventListener('change', f)
  }, [settings, all])
  useEffect(() => { if (!toastMsg) return; const h = setTimeout(() => setToast(''), 3500); return () => clearTimeout(h) }, [toastMsg])

  const running = useRef<Promise<void>>(null), again = useRef(false)
  const syncNow = useCallback(async () => {
    if (profile.kind !== 'cloud') return
    if (!navigator.onLine) return setSync('offline')
    if (running.current) { again.current = true; return running.current }
    setSync('syncing')
    running.current = (async () => {
      try { do { again.current = false; await syncOnce(db, accountRemote(profile.id)) } while (again.current); setSync('idle') }
      catch (e) { const code = e instanceof AccountError ? e.code : ''; if (code !== 'signed-out' && code !== 'offline') console.error('Sync failed', e); setSync(code === 'signed-out' ? code : code === 'offline' || !navigator.onLine ? 'offline' : 'error') }
      finally { running.current = null }
    })()
    return running.current
  }, [db, profile])
  useEffect(() => {
    if (profile.kind !== 'cloud') return
    let h: ReturnType<typeof setTimeout>
    const soon = () => { clearTimeout(h); h = setTimeout(syncNow, 1500) }
    const off = () => setSync('offline')
    syncNow()
    const un = onLocalChange(soon), iv = setInterval(syncNow, 60000)
    addEventListener('online', syncNow); addEventListener('offline', off); addEventListener('focus', soon)
    return () => { un(); clearTimeout(h); clearInterval(iv); removeEventListener('online', syncNow); removeEventListener('offline', off); removeEventListener('focus', soon) }
  }, [profile.kind, syncNow])

  const update = useCallback((p: Partial<Settings>) => { const next = { ...latest.current, ...p }; latest.current = next; void save(db, 'settings', next) }, [db])
  const ask = useCallback((title: string, body: string, action: string) => new Promise<boolean>(res => setPrompt({ title, body, action, done: v => { setPrompt(null); res(v) } })), [])

  if (!all) return <div className="boot" aria-busy="true" />
  const fr = settings.lang === 'fr', locale = fr ? 'fr-FR' : 'en-US'
  const money: Ctx['money'] = (n, o) => {
    if (settings.privacy) return '••••'
    const d = o?.digits ?? (Math.abs(n) >= 10000 || Number.isInteger(n) ? 0 : 2)
    return new Intl.NumberFormat(locale, { style: 'currency', currency: settings.currency, currencyDisplay: 'narrowSymbol', minimumFractionDigits: d, maximumFractionDigits: d, signDisplay: o?.sign ? 'exceptZero' : 'negative' }).format(n)
  }
  const { settings: _s, ...data } = all
  const value: Ctx = {
    db, profile, data, settings, t: (en, f) => fr ? f : en, locale, accountId, setAccountId,
    trades: accountId === 'all' ? data.trades : data.trades.filter(x => x.accountId === accountId),
    money, fmtDate: (s, o) => new Intl.DateTimeFormat(locale, o ?? { day: 'numeric', month: 'short' }).format(new Date(s.length === 10 ? s + 'T00:00' : s)),
    update, toast: setToast, toastMsg, ask, editing, editTrade: x => setEditing(x ?? {}), closeEditor: () => setEditing(null),
    pausing, setPausing, dark, toggleTheme: () => { const theme = dark ? 'light' as const : 'dark' as const; applyTheme({ ...settings, theme }); update({ theme }) },
    sync, syncNow, signOut: onExit, prompt,
  }
  return <C.Provider value={value}>{children}</C.Provider>
}
