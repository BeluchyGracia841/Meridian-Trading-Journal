import { lazy, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Route, Routes } from 'react-router-dom'
import '@fontsource-variable/archivo/wdth.css'
import './styles.css'
import { AppProvider } from './lib/app'
import { getCurrent, isInvite, setCurrent, type Profile } from './lib/db'
import { Shell } from './ui/Shell'
import { Gate } from './pages/Gate'

const Home = lazy(async () => ({ default: (await w()).Dashboard }))
const w = () => import('./pages/workspace'), r = () => import('./pages/risk'), d = () => import('./pages/discipline'), l = () => import('./pages/lab'), s = () => import('./pages/system'), n = () => import('./pages/news')
const pages = {
  '/': Home, '/journal': lazy(async () => ({ default: (await w()).Journal })), '/planner': lazy(async () => ({ default: (await w()).Planner })), '/calendar': lazy(async () => ({ default: (await w()).Calendar })), '/analytics': lazy(async () => ({ default: (await w()).Analytics })),
  '/calculator': lazy(async () => ({ default: (await r()).Calculator })), '/risk': lazy(async () => ({ default: (await r()).Risk })), '/accounts': lazy(async () => ({ default: (await r()).Accounts })), '/copier': lazy(async () => ({ default: (await r()).Copier })), '/prop': lazy(async () => ({ default: (await import('./pages/prop')).Prop })), '/payouts': lazy(async () => ({ default: (await import('./pages/payouts')).Payouts })),
  '/psychology': lazy(async () => ({ default: (await d()).Psychology })), '/mistakes': lazy(async () => ({ default: (await d()).Mistakes })), '/routine': lazy(async () => ({ default: (await import('./pages/routine')).Routine })), '/weekly': lazy(async () => ({ default: (await d()).Weekly })), '/monthly': lazy(async () => ({ default: (await d()).Monthly })),
  '/strategies': lazy(async () => ({ default: (await l()).Strategies })), '/education': lazy(async () => ({ default: (await l()).Education })), '/gallery': lazy(async () => ({ default: (await l()).Gallery })), '/backtesting': lazy(() => import('./pages/backtesting')),
  '/news': lazy(async () => ({ default: (await n()).News })), '/reminders': lazy(async () => ({ default: (await n()).Reminders })), '/coach': lazy(() => import('./pages/coach')), '/plan': lazy(() => import('./pages/plan')),
  '/reports': lazy(async () => ({ default: (await s()).Reports })), '/profile': lazy(async () => ({ default: (await s()).ProfilePage })), '/sync': lazy(async () => ({ default: (await s()).SyncPage })), '/settings': lazy(async () => ({ default: (await s()).SettingsPage })),
}
function App() {
  const [profile, setProfile] = useState<Profile | undefined>(() => isInvite() ? undefined : getCurrent())
  if (!profile) return <Gate onEnter={p => { if (isInvite()) history.replaceState(null, '', '/'); setProfile(p) }} />
  return <AppProvider key={profile.id} profile={profile} onExit={() => { setCurrent(null); setProfile(undefined) }}><Shell><Routes>{Object.entries(pages).map(([p, C]) => <Route key={p} path={p} element={<C />} />)}<Route path="*" element={<Home />} /></Routes></Shell></AppProvider>
}
createRoot(document.getElementById('root')!).render(<BrowserRouter><App /></BrowserRouter>)

// A new deployment can replace a page chunk while the app is open: load the new version.
addEventListener('vite:preloadError', () => {
  const last = Number(sessionStorage.getItem('meridian.reload') ?? 0)
  // At most one reload per minute, so a file that stays missing cannot cause a loop.
  if (navigator.onLine && Date.now() - last > 60000) { sessionStorage.setItem('meridian.reload', String(Date.now())); location.reload() }
})
if (import.meta.env.PROD && 'serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js')
