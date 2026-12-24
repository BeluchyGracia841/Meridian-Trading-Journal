import { LangSelect } from '../ui/LangSelect'
import { makeT } from '../lib/i18n'
import { useState, type FormEvent } from 'react'
import { LogIn, Play } from 'lucide-react'
import { applyTheme, guessLang, lastTheme } from '../lib/app'
import { defaultSettings, getProfiles, isInvite, JournalDB, setCurrent, upsertProfile, type Profile } from '../lib/db'
import { seedDemo } from '../lib/demo'
import { accountMessage, resetPassword, signIn, signUp } from '../lib/account'
import { RecoveryCode } from '../ui/RecoveryCode'
import { Btn, Field, Tabs } from '../ui/kit'
import { Logo } from '../ui/Shell'
import { Backdrop } from '../ui/Backdrop'
import { ThemeBtn } from '../ui/Theme'

export function Gate({ onEnter }: { onEnter: (p: Profile) => void }) {
  const [lang, setLang] = useState(guessLang), t = makeT(lang)
  const [mode, setMode] = useState<'in' | 'up' | 'lost'>(() => isInvite() || !getProfiles().some(p => p.kind !== 'demo') ? 'up' : 'in'), [user, setUser] = useState(''), [pw, setPw] = useState(''), [code, setCode] = useState(''), [msg, setMsg] = useState(''), [busy, setBusy] = useState('')
  // After signing up or a reset: the recovery code, shown before the journal opens.
  const [fresh, setFresh] = useState<{ profile: Profile; code: string } | null>(null)
  const [theme, setTheme] = useState(lastTheme), dark = theme === 'dark' || (theme === 'system' && matchMedia('(prefers-color-scheme: dark)').matches)
  useState(() => applyTheme({ ...defaultSettings(lang), lang, theme }))
  const toggle = () => { const n = dark ? 'light' as const : 'dark' as const; applyTheme({ ...defaultSettings(lang), lang, theme: n }); setTheme(n) }
  const [hidden, setHidden] = useState(isInvite)
  const locals = getProfiles().filter(p => p.kind !== 'demo')
  const enter = (p: Profile) => { upsertProfile(p); setCurrent(p.id); onEnter(p) }
  const demo = async () => {
    setBusy('demo')
    const old = getProfiles().find(p => p.kind === 'demo'); if (old) return enter(old)
    const p: Profile = { id: 'demo', name: t('Demo', 'Démo'), kind: 'demo' }, db = new JournalDB(p.id); await seedDemo(db, lang); await db.of('settings').update('main', { theme }); db.close(); enter(p)
  }
  const sign = async (e: FormEvent) => {
    e.preventDefault(); if (busy) return; setMsg(''); setBusy(t('One moment…', 'Un instant…'))
    try { if (mode === 'in') enter(await signIn(user, pw)); else { setFresh(mode === 'up' ? await signUp(user, pw, { lang, theme }) : await resetPassword(user, code, pw)); setBusy('') } }
    catch (x) { setMsg(accountMessage(x, t)); setBusy('') }
  }
  const switchTo = (m: typeof mode) => { setMode(m); setMsg(''); setPw('') }
  return <div className="gate"><section className="gate-art"><Backdrop route="gate" look={String(dark)} motion="full" centred /><div className="brand" style={{ padding: 0 }}><Logo size={30} />Meridian</div>
    <div><h1>{t('Trade the plan. Keep the proof.', 'Suis ton plan. Garde la preuve.')}</h1><p>{t('Your trades, your risk, your routine and your backtests in one private journal. It keeps working without internet.', 'Tes trades, ton risque, ta routine et tes backtests dans un seul journal privé. Il fonctionne aussi sans internet.')}</p></div>
    <Btn icon={Play} onClick={demo} disabled={!!busy} style={{ alignSelf: 'start' }}>{t('Explore the demo', 'Explorer la démo')}</Btn></section>
    <section className="gate-form"><div className="row between"><h2>{fresh ? t('Your recovery code', 'Ton code de secours') : mode === 'up' ? t('Create your journal', 'Crée ton journal') : t('Open your journal', 'Ouvre ton journal')}</h2><div className="row"><ThemeBtn dark={dark} label={dark ? t('Switch to light mode', 'Passer en mode clair') : t('Switch to dark mode', 'Passer en mode sombre')} onToggle={toggle} /><LangSelect value={lang} label={t('Language', 'Langue')} onChange={l => { setLang(l); document.documentElement.lang = l }} /></div></div>
      {fresh ? <><RecoveryCode code={fresh.code} t={t} /><Btn kind="primary" style={{ justifySelf: 'start', alignSelf: 'start' }} onClick={() => enter(fresh.profile)}>{t('I saved my code, open my journal', 'J’ai noté mon code, ouvrir mon journal')}</Btn></>
      : <>{!hidden && locals.map(p => <button key={p.id} className="who" disabled={!!busy} onClick={() => { if (p.pass) { setUser(p.name); switchTo('in'); document.getElementById('pw')?.focus() } else enter(p) }}><span className="ava">{p.name.slice(0, 1).toUpperCase()}</span><span>{p.name}<small>{p.pass ? t('Password needed', 'Mot de passe demandé') : t('No password', 'Sans mot de passe')}</small></span></button>)}
        <Tabs label={t('Account', 'Compte')} value={mode === 'up' ? 'up' : 'in'} onChange={switchTo} items={[['in', t('Sign in', 'Se connecter')], ['up', t('Create an account', 'Créer un compte')]]} />
          <form className="stack" onSubmit={sign}>
            <Field label={t('Username', 'Nom d’utilisateur')}><input required minLength={2} maxLength={40} autoComplete="username" autoCapitalize="none" spellCheck={false} value={user} onChange={e => setUser(e.target.value)} /></Field>
            {mode === 'lost' && <Field label={t('Recovery code', 'Code de secours')}><input required autoComplete="off" placeholder="XXXXX-XXXXX-XXXXX-XXXXX" value={code} onChange={e => setCode(e.target.value)} /></Field>}
            <Field label={mode === 'lost' ? t('New password', 'Nouveau mot de passe') : t('Password', 'Mot de passe')} hint={mode === 'in' ? undefined : t('At least 8 characters', 'Au moins 8 caractères')}><input id="pw" required type="password" minLength={mode === 'in' ? undefined : 8} maxLength={200} autoComplete={mode === 'in' ? 'current-password' : 'new-password'} value={pw} onChange={e => setPw(e.target.value)} /></Field>
            <div className="row"><Btn kind="primary" type="submit" icon={LogIn} disabled={!!busy}>{busy || (mode === 'up' ? t('Create my account', 'Créer mon compte') : mode === 'lost' ? t('Set the new password', 'Changer le mot de passe') : t('Sign in', 'Me connecter'))}</Btn>{mode !== 'up' && <Btn kind="quiet" onClick={() => switchTo(mode === 'lost' ? 'in' : 'lost')}>{mode === 'lost' ? t('Back', 'Retour') : t('Forgot password?', 'Mot de passe oublié ?')}</Btn>}</div>
            <p className="muted small">{t('Your trades and results are saved in this browser. Sign in again here to find them.', 'Tes trades et tes résultats sont enregistrés dans ce navigateur. Reconnecte-toi ici pour les retrouver.')}</p></form>
        {hidden && locals.length > 0 && <Btn kind="quiet" style={{ justifySelf: 'start', alignSelf: 'start' }} onClick={() => { setHidden(false); switchTo('in') }}>{t('I already have a journal here', 'J’ai déjà un journal ici')}</Btn>}</>}
      {msg && <p role="alert" className="note">{msg}</p>}</section></div>
}
