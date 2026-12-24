import { isLang, langReady, loadLang, localeOf, makeT, type Lang } from './i18n'
import { Logo } from '../ui/Brand'
import { dateFmt } from './i18n'
import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { ownEvents } from './infos'
import { setOwn } from './news'
import { COLLECTIONS, type Settings, type Tables, type Trade } from './types'
import { defaultSettings, JournalDB, save, type Profile } from './db'

type Data = { [K in Exclude<keyof Tables, 'settings' | 'shots' | 'files'>]: Tables[K][] }
export type T = (en: string, fr: string) => string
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
  signOut: () => void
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
export function applyTheme(s: Pick<Settings, 'theme' | 'accent' | 'pnlColors' | 'density' | 'lang' | 'textSize'>) {
  const dark = s.theme === 'dark' || (s.theme === 'system' && matchMedia('(prefers-color-scheme: dark)').matches)
  const r = document.documentElement
  r.lang = s.lang; r.dataset.theme = dark ? 'dark' : 'light'; r.dataset.pnl = s.pnlColors; r.dataset.density = s.density
  r.style.fontSize = s.textSize && s.textSize !== 'normal' ? `${(s.density === 'compact' ? 14 : 15) + { small: -1, large: 2, huge: 4 }[s.textSize]}px` : ''
  const a = ACCENTS[s.accent] ?? ACCENTS.amber
  r.style.setProperty('--accent', a[dark ? 'dark' : 'light']); r.style.setProperty('--accent-3d', a.dark)
  try { localStorage.setItem('meridian.theme', s.theme); localStorage.setItem('meridian.lang', s.lang) } catch { /* private mode */ }
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', dark ? '#0F1517' : '#EEF2F1')
}
/** The theme last used on this device, for the welcome screen and new journals. */
export const lastTheme = (): Settings['theme'] => { const v = localStorage.getItem('meridian.theme'); return v === 'light' || v === 'system' ? v : 'dark' }
/** The language last used on this device, else the browser's. */
export const guessLang = (): Lang => { const v = localStorage.getItem('meridian.lang'), n = navigator.language.toLowerCase().slice(0, 2); return isLang(v) ? v : isLang(n) ? n : 'en' }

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
    // Blocks added since the settings were saved take their usual place, without moving the others.
    const widgets = [...merged.widgets]; d.widgets.forEach((w, i) => { if (!widgets.some(x => x.id === w.id)) widgets.splice(i, 0, w) })
    return { ...merged, widgets }
  }, [all?.settings])
  useEffect(() => setOwn(ownEvents(all?.infos ?? [])), [all?.infos])
  useEffect(() => () => setOwn([]), [])
  const [sysDark, setSysDark] = useState(() => matchMedia('(prefers-color-scheme: dark)').matches), dark = settings.theme === 'dark' || (settings.theme === 'system' && sysDark)
  const latest = useRef(settings); latest.current = settings
  const [accountId, setAccountId] = useState('all'), [toastMsg, setToast] = useState(''), [editing, setEditing] = useState<Partial<Trade> | null>(null)
  const [pausing, setPausing] = useState(false), [prompt, setPrompt] = useState<Ctx['prompt']>(null)

  // The account chosen in the settings, once, when the journal opens.
  const opened = useRef(false); useEffect(() => { if (!all || opened.current) return; opened.current = true; const id = settings.startAccount; if (id && all.accounts.some(a => a.id === id && !a.archived)) setAccountId(id) }, [all, settings.startAccount])

  // Before paint, and before the 3D scene reads the colours.
  useLayoutEffect(() => {
    if (!all) return
    applyTheme(settings)
    const m = matchMedia('(prefers-color-scheme: dark)'), f = () => { applyTheme(settings); setSysDark(m.matches) }
    m.addEventListener('change', f); return () => m.removeEventListener('change', f)
  }, [settings, all])
  useEffect(() => { if (!toastMsg) return; const h = setTimeout(() => setToast(''), 3500); return () => clearTimeout(h) }, [toastMsg])

  // The words of the language arrive before the journal is shown, or changes language.
  const [asked, setAsked] = useState<Lang>(), words = langReady(settings.lang) || asked === settings.lang ? settings.lang : undefined
  useEffect(() => { if (!all) return; let on = true; void loadLang(settings.lang).catch(e => console.error(e)).then(() => { if (on) setAsked(settings.lang) }); return () => { on = false } }, [all, settings.lang])

  const update = useCallback((p: Partial<Settings>) => { const next = { ...latest.current, ...p }; latest.current = next; void save(db, 'settings', next) }, [db])
  const ask = useCallback((title: string, body: string, action: string) => new Promise<boolean>(res => setPrompt({ title, body, action, done: v => { setPrompt(null); res(v) } })), [])

  if (!all || !words) return <div className="boot" aria-busy="true"><Logo size={64} /></div>
  const locale = localeOf(words) + (settings.clock ? `-u-hc-h${settings.clock === '24' ? 23 : 12}` : '')
  const money: Ctx['money'] = (n, o) => {
    if (settings.privacy) return '••••'
    const d = o?.digits ?? (settings.noCents || Math.abs(n) >= 10000 || Number.isInteger(n) ? 0 : 2)
    return new Intl.NumberFormat(locale, { style: 'currency', currency: settings.currency, currencyDisplay: 'narrowSymbol', minimumFractionDigits: d, maximumFractionDigits: d, signDisplay: o?.sign ? 'exceptZero' : 'negative' }).format(n)
  }
  const { settings: _s, ...data } = all
  const value: Ctx = {
    db, profile, data, settings, t: makeT(words), locale, accountId, setAccountId,
    trades: accountId === 'all' ? data.trades : data.trades.filter(x => x.accountId === accountId),
    money, fmtDate: (s, o) => dateFmt(locale, o ?? { day: 'numeric', month: 'short' }).format(new Date(s.length === 10 ? s + 'T00:00' : s)),
    update, toast: setToast, toastMsg, ask, editing, editTrade: x => setEditing(x ?? {}), closeEditor: () => setEditing(null),
    pausing, setPausing, dark, toggleTheme: () => { const theme = dark ? 'light' as const : 'dark' as const; applyTheme({ ...settings, theme }); update({ theme }) },
    signOut: onExit, prompt,
  }
  return <C.Provider value={value}>{children}</C.Provider>
}
