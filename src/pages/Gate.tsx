import { useState, type FormEvent } from 'react'
import { HardDrive, LogIn, Play } from 'lucide-react'
import { applyTheme, guessLang, lastTheme } from '../lib/app'
import { defaultSettings, exportBackup, getProfiles, importBackup, isInvite, JournalDB, save, setCurrent, uid, upsertProfile, type Profile } from '../lib/db'
import { seedDemo } from '../lib/demo'
import { account, accountMessage, accountRemote, useOnline, type User } from '../lib/account'
import { syncOnce } from '../lib/sync'
import { RecoveryCode } from '../ui/RecoveryCode'
import { Btn, Field, Tabs } from '../ui/kit'
import { Logo } from '../ui/Shell'
import { Backdrop } from '../ui/Backdrop'
import { ThemeBtn } from '../ui/Theme'

export function Gate({ onEnter }: { onEnter: (p: Profile) => void }) {
  const [lang, setLang] = useState(guessLang), t = (en: string, fr: string) => lang === 'fr' ? fr : en
  const online = useOnline(), [mode, setMode] = useState<'in' | 'up' | 'lost' | 'local'>(() => isInvite() ? 'up' : 'in'), [name, setName] = useState(''), [user, setUser] = useState(''), [pw, setPw] = useState(''), [code, setCode] = useState(''), [msg, setMsg] = useState(''), [busy, setBusy] = useState('')
  // After signing up: the recovery code, shown before the journal opens.
  const [fresh, setFresh] = useState<{ profile: Profile; code: string; news: boolean } | null>(null), [taken, setTaken] = useState<string[]>([])
  const [theme, setTheme] = useState(lastTheme), dark = theme === 'dark' || (theme === 'system' && matchMedia('(prefers-color-scheme: dark)').matches)
  useState(() => applyTheme({ ...defaultSettings(lang), lang, theme }))
  const toggle = () => { const n = dark ? 'light' as const : 'dark' as const; applyTheme({ ...defaultSettings(lang), lang, theme: n }); setTheme(n) }
  const [hidden, setHidden] = useState(isInvite)
  const locals = getProfiles().filter(p => p.kind !== 'demo')
  const enter = (p: Profile) => { upsertProfile(p); setCurrent(p.id); onEnter(p) }
  const local = async (e: FormEvent) => { e.preventDefault(); const p: Profile = { id: uid(), name: name.trim(), kind: 'local' }, db = new JournalDB(p.id); await save(db, 'settings', { ...defaultSettings(lang), theme }); db.close(); enter(p) }
  const demo = async () => {
    setBusy('demo')
    const old = getProfiles().find(p => p.kind === 'demo'); if (old) return enter(old)
    const p: Profile = { id: 'demo', name: t('Demo', 'Démo'), kind: 'demo' }, db = new JournalDB(p.id); await seedDemo(db, lang); await db.of('settings').update('main', { theme }); db.close(); enter(p)
  }
  const sign = async (e: FormEvent) => {
    e.preventDefault(); if (busy) return; setMsg(''); setBusy(mode === 'up' ? t('Creating your account…', 'Création de ton compte…') : t('Signing in…', 'Connexion…'))
    try {
      const r = await account<{ user: User; code?: string }>(mode === 'up' ? 'signup' : mode === 'lost' ? 'reset' : 'login', { username: user, password: pw, code }), p: Profile = { ...r.user, kind: 'cloud' }, db = new JournalDB(p.id)
      if (mode === 'up') await save(db, 'settings', { ...defaultSettings(lang), theme })
      // Bring the journal back before opening it. If this fails, the app tries again once open.
      else { setBusy(t('Getting your journal back…', 'Récupération de ton journal…')); await syncOnce(db, accountRemote(p.id)).catch(x => console.error('First sync failed', x)) }
      db.close(); upsertProfile(p)
      if (r.code) { setFresh({ profile: p, code: r.code, news: mode === 'up' }); setBusy('') } else enter(p)
    } catch (x) { setMsg(accountMessage(x, t)); setBusy('') }
  }
  const take = async (from: Profile) => { const a = new JournalDB(from.id), b = new JournalDB(fresh!.profile.id); try { await importBackup(b, await exportBackup(a)); setTaken(x => [...x, from.id]) } catch { setMsg(t('This journal could not be copied.', 'Ce journal n’a pas pu être copié.')) } finally { a.close(); b.close() } }
  const switchTo = (m: typeof mode) => { setMode(m); setMsg(''); setPw('') }, offline = online === false || mode === 'local'
  return <div className="gate"><section className="gate-art"><Backdrop route="gate" look={String(dark)} motion="full" centred /><div className="brand" style={{ padding: 0 }}><Logo size={30} />Meridian</div>
    <div><h1>{t('Trade the plan. Keep the proof.', 'Suis ton plan. Garde la preuve.')}</h1><p>{t('Your trades, your risk, your routine and your backtests in one private journal. It keeps working without internet.', 'Tes trades, ton risque, ta routine et tes backtests dans un seul journal privé. Il fonctionne aussi sans internet.')}</p></div>
    <Btn icon={Play} onClick={demo} disabled={!!busy} style={{ alignSelf: 'start' }}>{t('Explore the demo', 'Explorer la démo')}</Btn></section>
    <section className="gate-form"><div className="row between"><h2>{fresh ? t('Your recovery code', 'Ton code de secours') : hidden && online === false ? t('Create your journal', 'Crée ton journal') : t('Open your journal', 'Ouvre ton journal')}</h2><div className="row"><ThemeBtn dark={dark} label={dark ? t('Switch to light mode', 'Passer en mode clair') : t('Switch to dark mode', 'Passer en mode sombre')} onToggle={toggle} /><Tabs label={t('Language', 'Langue')} value={lang} onChange={l => { setLang(l); document.documentElement.lang = l }} items={[['fr', 'Français'], ['en', 'English']]} /></div></div>
      {fresh ? <><RecoveryCode code={fresh.code} t={t} />{fresh.news && locals.filter(p => p.kind === 'local').map(p => <div key={p.id} className="row between"><span>{t(`Copy the journal “${p.name}” into my account?`, `Copier le journal « ${p.name} » dans mon compte ?`)}</span><Btn disabled={taken.includes(p.id)} onClick={() => take(p)}>{taken.includes(p.id) ? t('Copied', 'Copié') : t('Copy', 'Copier')}</Btn></div>)}<Btn kind="primary" style={{ justifySelf: 'start', alignSelf: 'start' }} onClick={() => enter(fresh.profile)}>{t('I saved my code, open my journal', 'J’ai noté mon code, ouvrir mon journal')}</Btn></>
      : online === undefined ? <p className="muted" aria-busy="true">{t('One moment…', 'Un instant…')}</p>
      : <>{!hidden && locals.map(p => <button key={p.id} className="who" disabled={!!busy} onClick={() => { if (p.kind === 'cloud') { setUser(p.name); switchTo('in'); document.getElementById('pw')?.focus() } else enter(p) }}><span className="ava">{p.name.slice(0, 1).toUpperCase()}</span><span>{p.name}<small>{p.kind === 'cloud' ? t('Account, password needed', 'Compte, mot de passe demandé') : t('On this device', 'Sur cet appareil')}</small></span></button>)}
        {offline ? <form className="stack" onSubmit={local}><Field label={t('Your name', 'Ton nom')}><input required maxLength={40} value={name} onChange={e => setName(e.target.value)} autoComplete="nickname" /></Field><Btn kind="primary" type="submit" icon={HardDrive} style={{ justifySelf: 'start' }}>{t('Create my journal', 'Créer mon journal')}</Btn><p className="muted small">{t('No account needed. Your data stays in this browser, and anyone using this browser can open it.', 'Aucun compte requis. Tes données restent dans ce navigateur, et toute personne qui l’utilise peut les ouvrir.')}</p></form>
        : <><Tabs label={t('Account', 'Compte')} value={mode === 'up' ? 'up' : 'in'} onChange={switchTo} items={[['in', t('Sign in', 'Se connecter')], ['up', t('Create an account', 'Créer un compte')]]} />
          <form className="stack" onSubmit={sign}>
            <Field label={t('Username', 'Nom d’utilisateur')}><input required minLength={3} maxLength={30} autoComplete="username" autoCapitalize="none" spellCheck={false} value={user} onChange={e => setUser(e.target.value)} /></Field>
            {mode === 'lost' && <Field label={t('Recovery code', 'Code de secours')}><input required autoComplete="off" placeholder="XXXXX-XXXXX-XXXXX-XXXXX" value={code} onChange={e => setCode(e.target.value)} /></Field>}
            <Field label={mode === 'lost' ? t('New password', 'Nouveau mot de passe') : t('Password', 'Mot de passe')} hint={mode === 'in' ? undefined : t('At least 8 characters. Use one you have nowhere else.', 'Au moins 8 caractères. Choisis-en un que tu n’utilises nulle part ailleurs.')}><input id="pw" required type="password" minLength={mode === 'in' ? undefined : 8} maxLength={200} autoComplete={mode === 'in' ? 'current-password' : 'new-password'} value={pw} onChange={e => setPw(e.target.value)} /></Field>
            <div className="row"><Btn kind="primary" type="submit" icon={LogIn} disabled={!!busy}>{busy || (mode === 'up' ? t('Create my account', 'Créer mon compte') : mode === 'lost' ? t('Set the new password', 'Changer le mot de passe') : t('Sign in', 'Me connecter'))}</Btn>{mode !== 'up' && <Btn kind="quiet" onClick={() => switchTo(mode === 'lost' ? 'in' : 'lost')}>{mode === 'lost' ? t('Back', 'Retour') : t('Forgot password?', 'Mot de passe oublié ?')}</Btn>}</div>
            <p className="muted small">{t('Your trades and results are saved in your account. Find them on any device by signing in.', 'Tes trades et tes résultats sont enregistrés dans ton compte. Retrouve-les sur n’importe quel appareil en te connectant.')}</p></form></>}
        {online && <Btn kind="quiet" style={{ justifySelf: 'start', alignSelf: 'start' }} onClick={() => switchTo(mode === 'local' ? 'in' : 'local')}>{mode === 'local' ? t('Use an account instead', 'Utiliser plutôt un compte') : t('Continue without an account', 'Continuer sans compte')}</Btn>}
        {hidden && locals.length > 0 && <Btn kind="quiet" style={{ justifySelf: 'start', alignSelf: 'start' }} onClick={() => setHidden(false)}>{t('I already have a journal here', 'J’ai déjà un journal ici')}</Btn>}</>}
      {msg && <p role="alert" className="note">{msg}</p>}</section></div>
}
