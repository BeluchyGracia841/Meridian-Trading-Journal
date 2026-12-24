import { useState, type FormEvent } from 'react'
import { Cloud, HardDrive, Play } from 'lucide-react'
import { applyTheme, guessLang, lastTheme } from '../lib/app'
import { defaultSettings, getProfiles, isInvite, JournalDB, save, setCurrent, uid, upsertProfile, type Profile } from '../lib/db'
import { seedDemo } from '../lib/demo'
import { supabase } from '../lib/sync'
import { Btn, Field, Tabs } from '../ui/kit'
import { Logo } from '../ui/Shell'
import { Backdrop } from '../ui/Backdrop'
import { ThemeBtn } from '../ui/Theme'

export function Gate({ onEnter }: { onEnter: (p: Profile) => void }) {
  const [lang, setLang] = useState(guessLang), t = (en: string, fr: string) => lang === 'fr' ? fr : en
  const [mode, setMode] = useState<'local' | 'cloud'>('local'), [name, setName] = useState(''), [email, setEmail] = useState(''), [pw, setPw] = useState(''), [signup, setSignup] = useState(false), [msg, setMsg] = useState(''), [busy, setBusy] = useState(false)
  const [theme, setTheme] = useState(lastTheme), dark = theme === 'dark' || (theme === 'system' && matchMedia('(prefers-color-scheme: dark)').matches)
  useState(() => applyTheme({ ...defaultSettings(lang), lang, theme }))
  const toggle = () => { const n = dark ? 'light' as const : 'dark' as const; applyTheme({ ...defaultSettings(lang), lang, theme: n }); setTheme(n) }
  const [hidden, setHidden] = useState(isInvite)
  const locals = getProfiles().filter(p => p.kind !== 'demo')
  const enter = (p: Profile) => { upsertProfile(p); setCurrent(p.id); onEnter(p) }
  const local = async (e: FormEvent) => { e.preventDefault(); const p: Profile = { id: uid(), name: name.trim(), kind: 'local' }, db = new JournalDB(p.id); await save(db, 'settings', { ...defaultSettings(lang), theme }); db.close(); enter(p) }
  const demo = async () => {
    setBusy(true)
    const old = getProfiles().find(p => p.kind === 'demo'); if (old) return enter(old)
    const p: Profile = { id: 'demo', name: t('Demo', 'Démo'), kind: 'demo' }, db = new JournalDB(p.id); await seedDemo(db, lang); await db.of('settings').update('main', { theme }); db.close(); enter(p)
  }
  const cloud = async (e: FormEvent) => {
    e.preventDefault(); if (!supabase) return; setBusy(true); setMsg('')
    const { data, error } = signup ? await supabase.auth.signUp({ email, password: pw }) : await supabase.auth.signInWithPassword({ email, password: pw })
    setBusy(false)
    if (error) return setMsg(error.code === 'invalid_credentials' ? t('Wrong email or password.', 'E-mail ou mot de passe incorrect.') : error.message)
    if (!data.session) return setMsg(t('Check your inbox to confirm your address, then sign in.', 'Confirme ton adresse depuis ta boîte mail, puis connecte-toi.'))
    enter({ id: data.user!.id, name: email.split('@')[0], kind: 'cloud', email })
  }
  return <div className="gate"><section className="gate-art"><Backdrop route="gate" look={String(dark)} motion="full" centred /><div className="brand" style={{ padding: 0 }}><Logo size={30} />Meridian</div>
    <div><h1>{t('Trade the plan. Keep the proof.', 'Suis ton plan. Garde la preuve.')}</h1><p>{t('Your trades, your risk, your routine and your backtests in one private journal. It keeps working without internet.', 'Tes trades, ton risque, ta routine et tes backtests dans un seul journal privé. Il fonctionne aussi sans internet.')}</p></div>
    <Btn icon={Play} onClick={demo} disabled={busy} style={{ alignSelf: 'start' }}>{t('Explore the demo', 'Explorer la démo')}</Btn></section>
    <section className="gate-form"><div className="row between"><h2>{hidden ? t('Create your journal', 'Crée ton journal') : t('Open your journal', 'Ouvre ton journal')}</h2><div className="row"><ThemeBtn dark={dark} label={dark ? t('Switch to light mode', 'Passer en mode clair') : t('Switch to dark mode', 'Passer en mode sombre')} onToggle={toggle} /><Tabs label={t('Language', 'Langue')} value={lang} onChange={l => { setLang(l); document.documentElement.lang = l }} items={[['fr', 'Français'], ['en', 'English']]} /></div></div>
      {!hidden && locals.map(p => <button key={p.id} className="who" onClick={() => enter(p)}><span className="ava">{p.name.slice(0, 1).toUpperCase()}</span><span>{p.name}<small>{p.kind === 'cloud' ? p.email : t('On this device', 'Sur cet appareil')}</small></span></button>)}
      {supabase && <Tabs label={t('Journal type', 'Type de journal')} value={mode} onChange={setMode} items={[['local', t('On this device', 'Sur cet appareil')], ['cloud', t('Online account', 'Compte en ligne')]]} />}
      {mode === 'local' ? <form className="stack" onSubmit={local}><Field label={t('Your name', 'Ton nom')}><input required maxLength={40} value={name} onChange={e => setName(e.target.value)} autoComplete="nickname" /></Field><Btn kind="primary" type="submit" icon={HardDrive} style={{ justifySelf: 'start' }}>{t('Create my journal', 'Créer mon journal')}</Btn><p className="muted small">{t('No account needed. Your data stays in this browser, and anyone using this browser can open it.', 'Aucun compte requis. Tes données restent dans ce navigateur, et toute personne qui l’utilise peut les ouvrir.')}</p></form>
        : <form className="stack" onSubmit={cloud}><Field label="E-mail"><input required type="email" autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} /></Field><Field label={t('Password', 'Mot de passe')}><input required type="password" minLength={8} autoComplete={signup ? 'new-password' : 'current-password'} value={pw} onChange={e => setPw(e.target.value)} /></Field><div className="row"><Btn kind="primary" type="submit" icon={Cloud} disabled={busy}>{signup ? t('Create my account', 'Créer mon compte') : t('Sign in', 'Me connecter')}</Btn><Btn kind="quiet" onClick={() => setSignup(!signup)}>{signup ? t('I already have an account', 'J’ai déjà un compte') : t('Create an account', 'Créer un compte')}</Btn></div></form>}
      {hidden && locals.length > 0 && <Btn kind="quiet" style={{ justifySelf: 'start', alignSelf: 'start' }} onClick={() => setHidden(false)}>{t('I already have a journal here', 'J’ai déjà un journal ici')}</Btn>}
      {msg && <p role="alert" className="note">{msg}</p>}</section></div>
}
