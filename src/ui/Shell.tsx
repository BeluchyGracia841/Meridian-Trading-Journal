import { LangSelect } from './LangSelect'
import { Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { NavLink, Link, useLocation, useNavigate } from 'react-router-dom'
import { AlertTriangle, Bell, BookOpen, Bot, Brain, Calculator, CalendarDays, CalendarRange, ChartNoAxesCombined, ChevronDown, CircleUser, ClipboardList, Copy, Crosshair, ExternalLink, Eye, EyeOff, FileText, FlaskConical, GraduationCap, HandCoins, HardDrive, Images, LayoutDashboard, ListChecks, LogOut, Menu, Newspaper, NotebookPen, Plus, ScrollText, Search, Settings, ShieldCheck, Trophy, Wallet, type LucideIcon } from 'lucide-react'
import { useApp, type T } from '../lib/app'
import { Avatar } from './Avatar'
import { asUrl } from '../lib/infos'
import { firstVisit, idle, touch } from '../lib/lock'
import { lossOn } from '../lib/risk'
import { today } from '../lib/stats'
import { Btn, Modal } from './kit'
import { Backdrop } from './Backdrop'
import { Pause } from './Pause'
import { NextNews, ReminderHost } from './Reminders'
import { switchTheme, ThemeBtn } from './Theme'
import { TradeEditor } from './Editor'

type Item = [path: string, label: string, icon: LucideIcon]
export const families = (t: T): { name: string; items: Item[] }[] => [
  { name: t('Trading workspace', 'Espace de trading'), items: [['/', t('Dashboard', 'Tableau de bord'), LayoutDashboard], ['/journal', t('Journal', 'Journal'), NotebookPen], ['/planner', t('Trade planner', 'Plan de trade'), ClipboardList], ['/calendar', t('Calendar', 'Calendrier'), CalendarDays], ['/news', t('Economic calendar', 'Annonces économiques'), Newspaper], ['/analytics', t('Analytics', 'Analyses'), ChartNoAxesCombined]] },
  { name: t('Risk & capital', 'Risque et capital'), items: [['/calculator', t('Position calculator', 'Calcul de position'), Calculator], ['/risk', t('Risk management', 'Gestion du risque'), ShieldCheck], ['/accounts', t('Accounts', 'Comptes'), Wallet], ['/copier', t('Copier tracker', 'Suivi de copie'), Copy], ['/prop', 'Prop firms', Trophy], ['/payouts', t('Payouts', 'Retraits'), HandCoins]] },
  { name: t('Trader development', 'Développement du trader'), items: [['/plan', t('My trading plan', 'Mon plan de trading'), ScrollText], ['/coach', 'Coach', Bot], ['/psychology', t('Psychology', 'Psychologie'), Brain], ['/mistakes', t('Mistake tracker', 'Suivi des erreurs'), Crosshair], ['/routine', t('Routine', 'Routine'), ListChecks], ['/reminders', t('Reminders', 'Rappels'), Bell], ['/weekly', t('Weekly review', 'Bilan de semaine'), CalendarRange], ['/monthly', t('Monthly review', 'Bilan du mois'), CalendarDays]] },
  { name: t('Trading laboratory', 'Laboratoire'), items: [['/backtesting', 'Backtesting', FlaskConical], ['/strategies', t('Strategies', 'Stratégies'), BookOpen], ['/education', t('Education', 'Formation'), GraduationCap], ['/gallery', t('Screenshot gallery', 'Galerie de captures'), Images]] },
  { name: t('Reports & insights', 'Rapports'), items: [['/reports', t('Reports and exports', 'Rapports et exports'), FileText]] },
  { name: t('User & system', 'Utilisateur et système'), items: [['/profile', t('Profile', 'Profil'), CircleUser], ['/sync', t('Backup', 'Sauvegarde'), HardDrive], ['/settings', t('Settings', 'Réglages'), Settings]] },
]
export const Logo = ({ size = 24 }: { size?: number }) => <svg width={size} height={size} viewBox="0 0 64 64" fill="none" stroke="currentColor" strokeWidth="6" strokeLinecap="round" aria-hidden><circle cx="32" cy="32" r="25" /><path d="M32 2v60M32 7c-17 13-17 37 0 50" /></svg>

function Palette({ close }: { close: () => void }) {
  const { t, trades, editTrade, update, settings, fmtDate, money, dark, toggleTheme, setPausing } = useApp(), nav = useNavigate(), [q, setQ] = useState(''), [i, setI] = useState(0), ref = useRef<HTMLDialogElement>(null)
  useEffect(() => { ref.current!.showModal() }, [])
  const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/\p{M}/gu, ''), k = norm(q)
  const items = [
    { label: t('Add a trade', 'Ajouter un trade'), sub: 'N', run: () => editTrade() },
    { label: settings.privacy ? t('Show amounts', 'Afficher les montants') : t('Hide amounts', 'Masquer les montants'), sub: '', run: () => update({ privacy: !settings.privacy }) },
    { label: dark ? t('Light mode', 'Mode clair') : t('Dark mode', 'Mode sombre'), sub: '', run: () => switchTheme(toggleTheme) },
    { label: t('Take a minute to breathe', 'Prendre une minute pour respirer'), sub: '', run: () => setPausing(true) },
    ...families(t).flatMap(f => f.items.map(([p, label]) => ({ label, sub: f.name, run: () => nav(p) }))),
    ...(k ? [...trades].sort((a, b) => b.openedAt.localeCompare(a.openedAt)).map(x => ({ label: `${x.pair} · ${fmtDate(x.openedAt)}`, sub: x.pnl === undefined ? t('Open', 'Ouvert') : money(x.pnl), run: () => editTrade(x) })) : []),
  ].filter(x => norm(x.label + ' ' + x.sub).includes(k)).slice(0, 30)
  const go = (n: number) => { const x = items[n]; if (x) { close(); x.run() } }
  return <dialog ref={ref} className="modal palette" aria-label={t('Search', 'Rechercher')} onCancel={close} onClick={e => e.target === ref.current && close()}>
    <input autoFocus value={q} placeholder={t('Search a page, a market, an action', 'Cherche une page, un marché, une action')} aria-label={t('Search', 'Rechercher')} onChange={e => { setQ(e.target.value); setI(0) }} onKeyDown={e => { if (e.key === 'ArrowDown') { e.preventDefault(); setI(x => Math.min(items.length - 1, x + 1)) } if (e.key === 'ArrowUp') { e.preventDefault(); setI(x => Math.max(0, x - 1)) } if (e.key === 'Enter') { e.preventDefault(); go(i) } }} />
    <ul>{items.map((x, n) => <li key={n}><button className={n === i ? 'on' : ''} onClick={() => go(n)}>{x.label}<small>{x.sub}</small></button></li>)}{!items.length && <li className="muted" style={{ padding: 12 }}>{t('Nothing matches.', 'Aucun résultat.')}</li>}</ul>
  </dialog>
}

export function Shell({ children }: { children: React.ReactNode }) {
  const app = useApp(), { t, data, settings, update, accountId, setAccountId, editTrade, editing, prompt, toastMsg, profile, money } = app
  const [open, setOpen] = useState(false), [pal, setPal] = useState(false), [keys, setKeys] = useState(false), loc = useLocation(), nav = useNavigate()
  const fam = useMemo(() => { const all = families(t), off = new Set(settings.hidden), favs = (settings.favs ?? []).flatMap(p => all.flatMap(f => f.items).filter(i => i[0] === p)); return [...(favs.length ? [{ name: t('Favourites', 'Favoris'), items: favs }] : []), ...all.map(f => ({ ...f, items: f.items.filter(i => i[0] === '/settings' || !off.has(i[0])) })).filter(f => f.items.length)] }, [t, settings.favs, settings.hidden])
  useEffect(() => { if (firstVisit(profile.id) && loc.pathname === '/' && settings.startPage && settings.startPage !== '/') nav(settings.startPage, { replace: true }) }, [])
  useLock()
  useEffect(() => { setOpen(false); scrollTo(0, 0); app.closeEditor() }, [loc.pathname])
  useEffect(() => {
    const f = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setPal(true); return }
      if (settings.noKeys || e.ctrlKey || e.metaKey || e.altKey || document.querySelector('dialog[open]') || (e.target as HTMLElement).closest('input,textarea,select')) return
      const run = { n: () => editTrade(), m: () => update({ privacy: !settings.privacy }), t: () => switchTheme(app.toggleTheme), '?': () => setKeys(true) }[e.key.toLowerCase()]
      if (run) { e.preventDefault(); run() }
    }
    addEventListener('keydown', f); return () => removeEventListener('keydown', f)
  }, [settings.noKeys, settings.privacy, app.toggleTheme])
  // Cards in a gallery lean towards the pointer.
  const lean = (e: React.PointerEvent) => { const c = (e.target as HTMLElement).closest<HTMLElement>('.auto>.card,.shot'); if (!c || e.pointerType !== 'mouse') return; const b = c.getBoundingClientRect(); c.style.setProperty('--rx', String((e.clientX - b.left) / b.width - .5)); c.style.setProperty('--ry', String((e.clientY - b.top) / b.height - .5)) }
  const stop = data.accounts.filter(a => !a.archived && (accountId === 'all' || a.id === accountId)).map(a => ({ a, lost: lossOn(data.trades.filter(x => x.accountId === a.id), today()), limit: a.balance * (a.prop?.dailyLossPct || settings.dailyLossPct) / 100 })).find(x => x.limit > 0 && x.lost >= x.limit)
  return <div className="shell">
    {open && <button className="scrim" aria-label={t('Close menu', 'Fermer le menu')} onClick={() => setOpen(false)} />}
    <aside className={`side ${open ? 'open' : ''}`}><Link to="/" className="brand"><Logo />Meridian</Link><Btn kind="primary" icon={Plus} onClick={() => editTrade()}>{t('Add a trade', 'Ajouter un trade')}</Btn>
      <nav aria-label={t('Main', 'Principale')}>{fam.map(f => <details key={f.name} open><summary>{f.name}<ChevronDown size={14} aria-hidden /></summary>{f.items.map(([p, l, I]) => <NavLink key={p} to={p} end className="nav"><I size={17} aria-hidden />{l}</NavLink>)}</details>)}
        <details open><summary>{t('Links', 'Liens')}<ChevronDown size={14} aria-hidden /></summary><a className="nav" href="https://www.tradingview.com/chart/" target="_blank" rel="noreferrer"><ExternalLink size={17} aria-hidden />TradingView</a>{settings.links?.map((l, i) => asUrl(l.url) && <a key={i} className="nav" href={asUrl(l.url)} target="_blank" rel="noreferrer"><ExternalLink size={17} aria-hidden />{l.name}</a>)}</details></nav>
      <div className="whoami"><Link to="/profile" title={profile.name}><Avatar name={profile.name} me={settings.me} size={28} /><span>{profile.name}</span></Link><Btn icon={LogOut} onClick={app.signOut}>{profile.pass ? t('Sign out', 'Me déconnecter') : t('Switch journal', 'Changer de journal')}</Btn></div></aside>
    <div className="main"><div className="top"><Btn className="menu" kind="quiet" icon={Menu} aria-label={t('Menu', 'Menu')} onClick={() => setOpen(true)} />
      <button className="search" onClick={() => setPal(true)} aria-label={t('Search', 'Rechercher')}><Search size={16} aria-hidden /><span>{t('Search', 'Rechercher')}</span><kbd>Ctrl K</kbd></button><NextNews /><span className="grow" />
      <select aria-label={t('Account shown', 'Compte affiché')} value={accountId} onChange={e => setAccountId(e.target.value)}><option value="all">{t('All accounts', 'Tous les comptes')}</option>{data.accounts.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}</select>
      <ThemeBtn dark={app.dark} label={app.dark ? t('Switch to light mode', 'Passer en mode clair') : t('Switch to dark mode', 'Passer en mode sombre')} onToggle={app.toggleTheme} />
      <Btn kind="quiet" icon={settings.privacy ? EyeOff : Eye} aria-pressed={settings.privacy} aria-label={t('Hide amounts', 'Masquer les montants')} title={t('Hide amounts', 'Masquer les montants')} onClick={() => update({ privacy: !settings.privacy })} />
      <LangSelect short value={settings.lang} label={t('Language', 'Langue')} onChange={lang => update({ lang })} /></div>
      {profile.kind === 'demo' && <div className="banner info">{t('This demo uses invented trades.', 'Cette démo utilise des trades inventés.')}<Btn onClick={app.signOut}>{t('Start my own journal', 'Créer mon journal')}</Btn></div>}
      {stop && <div className="banner" role="alert"><AlertTriangle size={18} aria-hidden /><span><strong>{t('Stop trading for today.', 'Arrête de trader pour aujourd’hui.')}</strong> {t(`${stop.a.name} has lost ${money(stop.lost)}; its daily limit is ${money(stop.limit)}.`, `${stop.a.name} a perdu ${money(stop.lost)}, pour une limite de ${money(stop.limit)} par jour.`)}</span><Btn onClick={() => app.setPausing(true)}>{t('Breathe for a minute', 'Respirer une minute')}</Btn></div>}
      <div className="body"><Backdrop route={loc.pathname} look={`${app.dark}${settings.accent}${settings.pnlColors}`} motion={settings.motion} /><main key={loc.pathname} onPointerMove={lean}><Suspense fallback={<div className="page" aria-busy="true" />}>{children}</Suspense></main></div></div>
    {editing && <TradeEditor key={editing.id ?? 'new'} initial={editing} />}{pal && <Palette close={() => setPal(false)} />}
    {prompt && <Modal title={prompt.title} onClose={() => prompt.done(false)} footer={<><Btn onClick={() => prompt.done(false)}>{t('Cancel', 'Annuler')}</Btn><Btn kind="primary" onClick={() => prompt.done(true)}>{prompt.action}</Btn></>}><p>{prompt.body}</p></Modal>}
    {keys && <Modal title={t('Keyboard shortcuts', 'Raccourcis clavier')} onClose={() => setKeys(false)}><Shortcuts /></Modal>}
    {app.pausing && <Pause onClose={() => app.setPausing(false)} />}<ReminderHost />
    <Toast text={toastMsg} />
  </div>
}

export function Shortcuts() {
  const { t } = useApp()
  return <ul className="list">{[['N', t('Add a trade', 'Ajouter un trade')], ['Ctrl K', t('Search a page, a trade or an action', 'Chercher une page, un trade ou une action')], ['M', t('Hide or show amounts', 'Masquer ou afficher les montants')], ['T', t('Light or dark mode', 'Mode clair ou sombre')], ['?', t('Show this list', 'Afficher cette liste')], [t('Esc', 'Échap'), t('Close a window', 'Fermer une fenêtre')]].map(([k, l]) => <li key={k} className="row between"><span>{l}</span><kbd>{k}</kbd></li>)}</ul>
}
/** Closes a journal protected by a password after a time without activity, even if the page was closed meanwhile. */
function useLock() {
  const { profile, settings, signOut } = useApp(), min = profile.pass ? settings.lockMin : undefined
  useEffect(() => {
    if (!min) return
    const check = () => { if (idle(profile.id) > min * 60000) { signOut(); return true } return false }
    if (check()) return
    let last = 0; const seen = () => { const n = Date.now(); if (n - last < 5000) return; if (!check()) { last = n; touch(profile.id) } }
    seen(); const ev = ['pointerdown', 'keydown', 'wheel', 'touchmove'] as const; ev.forEach(e => addEventListener(e, seen, { passive: true })); document.addEventListener('visibilitychange', check); const h = setInterval(check, 15000)
    return () => { ev.forEach(e => removeEventListener(e, seen)); document.removeEventListener('visibilitychange', check); clearInterval(h) }
  }, [min, profile.id])
}

/** A popover sits in the top layer, so messages stay visible above open dialogs. */
function Toast({ text }: { text: string }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => { const el = ref.current!; if (el.matches(':popover-open')) el.hidePopover(); if (text) el.showPopover() }, [text])
  return <div ref={ref} popover="manual" role="status" className="toast">{text}</div>
}
