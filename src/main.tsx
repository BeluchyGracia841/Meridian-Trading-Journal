import { lazy, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Route, Routes } from 'react-router-dom'
import '@fontsource-variable/archivo/wdth.css'
import './styles.css'
import { AppProvider } from './lib/app'
import { getCurrent, isInvite, setCurrent, type Profile } from './lib/db'
import { Shell } from './ui/Shell'
import { keepOffer, signedIn } from './lib/lock'
import { Gate } from './pages/Gate'

const Home = lazy(() => import('./pages/dashboard'))
const w = () => import('./pages/workspace'), r = () => import('./pages/risk'), d = () => import('./pages/reviews'), s = () => import('./pages/system')
const pages = {
  '/': Home, '/journal': lazy(async () => ({ default: (await w()).Journal })), '/planner': lazy(() => import('./pages/planner')), '/calendar': lazy(() => import('./pages/calendar')), '/analytics': lazy(() => import('./pages/analytics')),
  '/calculator': lazy(() => import('./pages/calculator')), '/risk': lazy(async () => ({ default: (await r()).Risk })), '/accounts': lazy(() => import('./pages/accounts')), '/copier': lazy(async () => ({ default: (await import('./pages/copier')).Copier })), '/prop': lazy(async () => ({ default: (await import('./pages/prop')).Prop })), '/payouts': lazy(async () => ({ default: (await import('./pages/payouts')).Payouts })),
  '/psychology': lazy(() => import('./pages/psychology')), '/mistakes': lazy(async () => ({ default: (await import('./pages/mistakes')).Mistakes })), '/routine': lazy(async () => ({ default: (await import('./pages/routine')).Routine })), '/weekly': lazy(async () => ({ default: (await d()).Weekly })), '/monthly': lazy(async () => ({ default: (await d()).Monthly })),
  '/strategies': lazy(() => import('./pages/strategies')), '/education': lazy(() => import('./pages/education')), '/gallery': lazy(() => import('./pages/gallery')), '/backtesting': lazy(() => import('./pages/backtesting')),
  '/news': lazy(() => import('./pages/news')), '/reminders': lazy(async () => ({ default: (await import('./pages/reminders')).Reminders })), '/coach': lazy(() => import('./pages/coach')), '/plan': lazy(() => import('./pages/plan')),
  '/reports': lazy(() => import('./pages/reports')), '/profile': lazy(async () => ({ default: (await import('./pages/profile')).ProfilePage })), '/sync': lazy(async () => ({ default: (await s()).SyncPage })), '/settings': lazy(async () => ({ default: (await import('./pages/settings')).SettingsPage })),
}
function App() {
  const [profile, setProfile] = useState<Profile | undefined>(() => isInvite() ? undefined : getCurrent())
  if (!profile) return <Gate onEnter={p => { if (isInvite()) history.replaceState(null, '', '/'); signedIn(p.id); setProfile(p) }} />
  return <AppProvider key={profile.id} profile={profile} onExit={() => { setCurrent(null); setProfile(undefined) }}><Shell><Routes>{Object.entries(pages).map(([p, C]) => <Route key={p} path={p} element={<C />} />)}<Route path="*" element={<Home />} /></Routes></Shell></AppProvider>
}
keepOffer()
createRoot(document.getElementById('root')!).render(<BrowserRouter><App /></BrowserRouter>)

// A new deployment can replace a page chunk while the app is open: load the new version.
addEventListener('vite:preloadError', () => {
  const last = Number(sessionStorage.getItem('meridian.reload') ?? 0)
  // At most one reload per minute, so a file that stays missing cannot cause a loop.
  if (navigator.onLine && Date.now() - last > 60000) { sessionStorage.setItem('meridian.reload', String(Date.now())); location.reload() }
})
if (import.meta.env.PROD && 'serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js')
