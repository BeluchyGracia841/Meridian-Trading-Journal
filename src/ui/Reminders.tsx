import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Bell, X } from 'lucide-react'
import { useApp } from '../lib/app'
import { loadNews, relevant, useNews, useNow } from '../lib/news'
import { bookOf, reminders } from '../lib/routine'
import { dueAlerts, type Alert } from '../lib/reminders'
import { today, weekStart } from '../lib/stats'
import { Btn } from './kit'

export const canNotify = () => 'Notification' in window && Notification.permission === 'granted'
/** A system notification when allowed. The service worker shows it where it can, as phones require. */
export async function notify(a: Alert) {
  if (!canNotify()) return
  const o = { body: a.body, tag: a.id, icon: '/icon.svg', data: a.to }
  try { const w = await navigator.serviceWorker?.getRegistration(); if (w?.active) await w.showNotification(a.title, o); else new Notification(a.title, o) } catch (e) { console.warn('Notification not shown', e) }
}

/** Two short notes. Browsers stay silent until the page has been clicked once. */
export function beep() {
  try { const c = new AudioContext(), g = c.createGain(); g.connect(c.destination); g.gain.value = .08; [660, 880].forEach((f, i) => { const o = c.createOscillator(); o.frequency.value = f; o.connect(g); o.start(c.currentTime + i * .16); o.stop(c.currentTime + i * .16 + .12) }); setTimeout(() => void c.close(), 700) } catch { /* no sound here */ }
}
/** Checks every 20 seconds what is due, and keeps each reminder on screen until it is dismissed. */
export function ReminderHost() {
  const { settings, data, profile, t } = useApp(), { events } = useNews(), now = useNow(), nav = useNavigate(), [shown, setShown] = useState<Alert[]>([]), KEY = `meridian.fired.${profile.id}`
  const fired = useRef<Set<string> | null>(null)
  fired.current ??= new Set((() => { try { return JSON.parse(localStorage.getItem(KEY) ?? '[]') } catch { return [] } })())
  useEffect(() => { void loadNews(); const h = setInterval(loadNews, 30 * 60000); return () => clearInterval(h) }, [])
  useEffect(() => { const f = (e: MessageEvent) => { if (typeof e.data?.open === 'string' && e.data.open.startsWith('/')) nav(e.data.open) }; navigator.serviceWorker?.addEventListener('message', f); return () => navigator.serviceWorker?.removeEventListener('message', f) }, [])
  useEffect(() => {
    const list = dueAlerts(new Date(now), settings, { events, routines: reminders(bookOf({ ...data, settings })), reviewSaved: data.reviews.some(r => r.id === `week-${weekStart(today())}`), trades: profile.kind === 'demo' ? 0 : data.trades.length }, fired.current!)
    if (!list.length) return
    if (settings.sound) beep()
    list.forEach(a => { fired.current!.add(a.id); void notify(a) })
    try { localStorage.setItem(KEY, JSON.stringify([...fired.current!].slice(-80))) } catch { /* storage full */ }
    setShown(s => [...s, ...list].slice(-3))
  }, [now, events, settings, data.routines, data.rituals, data.reviews, data.trades.length])
  if (!shown.length) return null
  const drop = (id: string) => setShown(s => s.filter(x => x.id !== id))
  return <div className="alerts" role="status">{shown.map(a => <div key={a.id} className="alert"><Bell size={18} aria-hidden /><div><strong>{a.title}</strong><span>{a.body}</span><Link to={a.to} onClick={() => drop(a.id)}>{t('Open', 'Ouvrir')}</Link></div><Btn kind="quiet" icon={X} aria-label={t('Dismiss', 'Fermer')} onClick={() => drop(a.id)} /></div>)}</div>
}

/** The next event that matters, always visible in the top bar. */
export function NextNews() {
  const { settings, t, fmtDate, locale } = useApp(), { events } = useNews(), now = useNow(), e = events.find(x => x.at > now && relevant(x, settings))
  if (!e) return null
  const min = Math.round((e.at - now) / 60000), soon = min <= 30
  const when = min < 60 ? `${Math.max(1, min)} min` : min < 24 * 60 ? new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit' }).format(e.at) : fmtDate(new Date(e.at).toISOString(), { weekday: 'short', hour: '2-digit', minute: '2-digit' })
  return <Link to="/news" className={`next ${soon ? 'soon' : ''}`} title={t(`Next major news: ${e.title}`, `Prochaine annonce importante : ${e.title}`)}>{e.currency !== 'ALL' && <b>{e.currency}</b>}<span>{e.title}</span><em>{when}</em></Link>
}
