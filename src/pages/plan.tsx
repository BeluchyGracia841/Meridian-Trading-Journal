import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Download, FileUp, ScanSearch, Trash2 } from 'lucide-react'
import { useApp } from '../lib/app'
import { name } from '../lib/advisor'
import { remove, save } from '../lib/db'
import { emptyRules, findRules, readPlanFile, template, type PlanFileError } from '../lib/plan'
import { fx } from '../lib/stats'
import type { PlanRules } from '../lib/types'
import { SESSIONS } from '../ui/Editor'
import { Btn, Card, Field, Num, Page, Tag, download } from '../ui/kit'

const short = (n: number) => fx(n, 2).replace(/[.,]?0+$/, '')
const toDataUrl = (f: File) => new Promise<string>((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result as string); r.onerror = () => no(r.error); r.readAsDataURL(f) })
export default function TradingPlanPage() {
  const { t, data, db, settings, update, toast, ask, locale } = useApp(), saved = data.tplan.find(p => p.id === 'main')
  const [text, setText] = useState(saved?.text ?? ''), [rules, setRules] = useState<PlanRules>(() => ({ ...emptyRules(), ...saved?.rules })), [risk, setRisk] = useState<number | undefined>(settings.riskPct), [daily, setDaily] = useState<number | undefined>(settings.dailyLossPct)
  const [file, setFile] = useState(saved?.file), [fileData, setFileData] = useState<string>(), [found, setFound] = useState<string[]>(), [err, setErr] = useState<PlanFileError>(), [busy, setBusy] = useState(false), [dirty, setDirty] = useState(false), [pair, setPair] = useState('')
  const set = (p: Partial<PlanRules>) => { setRules(r => ({ ...r, ...p })); setDirty(true) }, toggle = <X,>(l: X[], x: X) => l.includes(x) ? l.filter(y => y !== x) : [...l, x]
  const E: Record<PlanFileError, string> = {
    'too-big': t('This file is over 4 MB. Remove its images, or paste the text below.', 'Ce fichier dépasse 4 Mo. Retire ses images, ou colle le texte ci-dessous.'), 'old-word': t('This is an old Word file (.doc). Save it as .docx or PDF, then try again.', 'C’est un ancien fichier Word (.doc). Enregistre-le en .docx ou en PDF, puis réessaie.'),
    password: t('This PDF is protected by a password. Save a copy without one.', 'Ce PDF est protégé par un mot de passe. Enregistre une copie sans mot de passe.'), 'no-text': t('No text was found: the file is probably a scan or a photo. Type or paste your plan below.', 'Aucun texte trouvé : le fichier est sans doute un scan ou une photo. Écris ou colle ton plan ci-dessous.'),
    unsupported: t('Choose a Word (.docx), PDF or text file.', 'Choisis un fichier Word (.docx), PDF ou texte.'), unreadable: t('This file could not be read. It may be damaged.', 'Ce fichier est illisible. Il est peut-être endommagé.'),
  }
  const scan = (s: string) => {
    const { riskPct, dailyLossPct, ...f } = findRules(s), L: string[] = []
    if (riskPct) { setRisk(riskPct); L.push(t(`risk ${short(riskPct)}% per trade`, `risque ${short(riskPct)} % par trade`)) }
    if (dailyLossPct) { setDaily(dailyLossPct); L.push(t(`daily loss ${short(dailyLossPct)}%`, `perte du jour ${short(dailyLossPct)} %`)) }
    if (f.maxTrades) L.push(t(`${f.maxTrades} trades per day`, `${f.maxTrades} trades par jour`))
    if (f.maxLosses) L.push(t(`stop after ${f.maxLosses} loss${f.maxLosses > 1 ? 'es' : ''}`, `arrêt après ${f.maxLosses} perte${f.maxLosses > 1 ? 's' : ''}`))
    if (f.minRR) L.push(`ratio 1:${short(f.minRR)}`)
    if (f.newsMinutes) L.push(t(`${f.newsMinutes} min around news`, `${f.newsMinutes} min autour des annonces`))
    if (f.from) L.push(`${f.from} – ${f.to}`)
    if (f.sessions) L.push(f.sessions.join(', '))
    if (f.pairs) L.push(f.pairs.join(', '))
    setRules(r => ({ ...r, ...f })); setFound(L); setDirty(true)
  }
  const load = async (f?: File) => {
    if (!f || busy) return
    setErr(undefined); setBusy(true)
    try {
      const s = await readPlanFile(f)
      if (text.trim() && text.trim() !== s && !await ask(t('Replace the text of your plan?', 'Remplacer le texte de ton plan ?'), t('The text on this page is replaced by the text of the file.', 'Le texte de cette page est remplacé par celui du fichier.'), t('Replace', 'Remplacer'))) return
      setFileData(await toDataUrl(f)); setFile({ name: f.name, size: f.size }); setText(s); scan(s)
    } catch (e) { setErr(typeof e === 'string' ? e as PlanFileError : 'unreadable') } finally { setBusy(false) }
  }
  const submit = async () => {
    try {
      await save(db, 'tplan', { id: 'main', text: text.trim(), rules, file })
      if (fileData && file) await save(db, 'files', { id: 'plan', name: file.name, data: fileData }); else if (!file && saved?.file) await remove(db, 'files', 'plan')
      update({ riskPct: risk ?? settings.riskPct, dailyLossPct: daily ?? settings.dailyLossPct })
      setFileData(undefined); setDirty(false); toast(t('Plan saved. The coach now checks your trades against it.', 'Plan enregistré. Le coach compare maintenant tes trades à ce plan.'))
    } catch { toast(t('Not saved: this browser’s storage is full or blocked.', 'Non enregistré : le stockage du navigateur est plein ou bloqué.')) }
  }
  const get = async () => { const d = fileData ?? (await db.of('files').get('plan'))?.data; if (d && file) download(file.name, await (await fetch(d)).blob()); else toast(t('The original file is not on this device.', 'Le fichier d’origine n’est pas sur cet appareil.')) }
  const saveBtn = <Btn kind="primary" disabled={busy || (!dirty && !!saved)} onClick={submit}>{t('Save my plan', 'Enregistrer mon plan')}</Btn>
  return <Page title={t('My trading plan', 'Mon plan de trading')} lead={t('Your rules in one place. The coach checks each trade against them.', 'Tes règles au même endroit. Le coach y compare chaque trade.')} actions={saveBtn}>
    <div className="grid g2">
      <Card title={t('Your plan', 'Ton plan')} action={dirty ? <Tag tone="warn">{t('Not saved', 'Non enregistré')}</Tag> : saved ? <Tag tone="gain">{t('Saved', 'Enregistré')} {new Intl.DateTimeFormat(locale, { dateStyle: 'medium' }).format(saved.updatedAt)}</Tag> : undefined}><div className="stack">
        <label className="drop" onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); void load(e.dataTransfer.files[0]) }}><FileUp size={18} aria-hidden /> {busy ? t('Reading the file…', 'Lecture du fichier…') : t('Choose or drop a Word (.docx) or PDF file', 'Choisis ou dépose un fichier Word (.docx) ou PDF')}<input type="file" accept=".docx,.pdf,.txt,.md" hidden onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; void load(f) }} /></label>
        <p className="muted small">{t('The file is read on your device.', 'Le fichier est lu sur ton appareil.')}</p>
        {err && <p className="note bad" role="alert">{E[err]}</p>}
        {file && <div className="row between"><span style={{ overflowWrap: 'anywhere' }}>{file.name}</span><span className="row"><Btn icon={Download} onClick={get}>{t('Download', 'Télécharger')}</Btn><Btn kind="quiet" icon={Trash2} aria-label={t('Remove the file, keep the text', 'Retirer le fichier, garder le texte')} onClick={() => { setFile(undefined); setFileData(undefined); setDirty(true) }} /></span></div>}
        <Field label={t('Write or describe your plan', 'Écris ou décris ton plan')}><textarea className="plan-text" value={text} maxLength={100000} onChange={e => { setText(e.target.value); setDirty(true) }} /></Field>
        <div className="row">{!text.trim() && <Btn onClick={() => { setText(template(settings.lang === 'fr')); setDirty(true) }}>{t('Start from a template', 'Partir d’un modèle')}</Btn>}{text.trim() && <Btn icon={ScanSearch} onClick={() => scan(text)}>{t('Find the rules in my text', 'Repérer les règles dans mon texte')}</Btn>}</div>
      </div></Card>
      <Card title={t('Rules the coach checks', 'Règles vérifiées par le coach')}><div className="stack">
        {found && <p className={`note ${found.length ? 'good' : 'warn'}`} role="status"><span>{found.length ? <><strong>{t('Found in your text:', 'Trouvé dans ton texte :')}</strong> {found.join(' · ')}. {t('Check them, then save.', 'Vérifie, puis enregistre.')}</> : t('No rule was recognised. Fill in the fields yourself.', 'Aucune règle reconnue. Remplis les champs toi-même.')}</span></p>}
        <div className="form">
          <Field label={t('Risk per trade', 'Risque par trade')}><Num min={0.01} max={100} unit="%" value={risk} onChange={v => { setRisk(v); setDirty(true) }} /></Field>
          <Field label={t('Maximum loss per day', 'Perte maximale par jour')}><Num min={0.1} max={100} unit="%" value={daily} onChange={v => { setDaily(v); setDirty(true) }} /></Field>
          <Field label={t('Trades per day, at most', 'Trades par jour, au plus')}><Num min={1} step={1} value={rules.maxTrades} onChange={maxTrades => set({ maxTrades })} /></Field>
          <Field label={t('Stop after losses in a day', 'Arrêt après pertes dans la journée')}><Num min={1} step={1} value={rules.maxLosses} onChange={maxLosses => set({ maxLosses })} /></Field>
          <Field label={t('Minimum ratio', 'Ratio minimum')} hint={t('2 means 1:2', '2 veut dire 1:2')}><Num min={0.1} value={rules.minRR} onChange={minRR => set({ minRR })} /></Field>
          <Field label={t('Away from major news', 'Distance des annonces majeures')} hint={t('Before and after, up to 120', 'Avant et après, 120 au plus')}><Num min={0} max={120} unit="min" value={rules.newsMinutes} onChange={v => set({ newsMinutes: v === undefined ? v : Math.min(120, Math.max(0, v)) })} /></Field>
          <Field label={t('Trading from', 'Trading à partir de')}><input type="time" value={rules.from ?? ''} onChange={e => set({ from: e.target.value || undefined })} /></Field>
          <Field label={t('Until', 'Jusqu’à')}><input type="time" value={rules.to ?? ''} onChange={e => set({ to: e.target.value || undefined })} /></Field>
        </div>
        <div className="field"><span>Sessions</span><div className="chips">{SESSIONS.map(s => <button key={s} type="button" aria-pressed={rules.sessions.includes(s)} onClick={() => set({ sessions: toggle(rules.sessions, s) })}>{name(s, t)}</button>)}</div></div>
        <div className="field"><span>{t('Markets', 'Marchés')}</span><div className="chips">{[...new Set([...settings.pairs, ...rules.pairs])].map(p => <button key={p} type="button" aria-pressed={rules.pairs.includes(p)} onClick={() => set({ pairs: toggle(rules.pairs, p) })}>{p}</button>)}</div></div>
        <form className="row" onSubmit={e => { e.preventDefault(); const p = pair.trim().toUpperCase(); if (p && !rules.pairs.includes(p)) set({ pairs: [...rules.pairs, p] }); setPair('') }}><input style={{ maxWidth: 170 }} aria-label={t('Another market', 'Autre marché')} placeholder={t('Another market', 'Autre marché')} value={pair} onChange={e => setPair(e.target.value)} /><Btn type="submit">{t('Add', 'Ajouter')}</Btn></form>
        <p className="muted small">{t('An empty field, or no chip selected, means no limit.', 'Un champ vide, ou aucun choix sélectionné, veut dire aucune limite.')}</p>
        <div className="row">{saveBtn}{saved && <Link className="btn" to="/coach">{t('See the coach', 'Voir le coach')}</Link>}</div>
      </div></Card>
    </div>
  </Page>
}
