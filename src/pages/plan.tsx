import { dateFmt } from '../lib/i18n'
import { useEffect, useMemo, useRef, useState, type RefObject } from 'react'
import { Link } from 'react-router-dom'
import { BookOpenCheck, Check as Tick, CheckCircle2, CircleAlert, Copy, Download, FileText, FileUp, History, Pencil, Plus, ScanSearch, Trash2 } from 'lucide-react'
import { useApp } from '../lib/app'
import { adherence, name, ruleName } from '../lib/advisor'
import { emptyRules, findRules, readPlanFile, template, type PlanFileError } from '../lib/plan'
import { activePlan, conflicts, deletePlan, emptyLabels, fileId, follow, gaps, heir, markRead, planName, planPdf, planSections, riskOf, ruleRows, savedAt, savePlan } from '../lib/plans'
import { addDays, fx, parseDay, today } from '../lib/stats'
import type { PlanRules, PlanVersion, Session, TradingPlan } from '../lib/types'
import { SESSIONS } from '../ui/Editor'
import { Btn, Card, Check, cx, Field, Meter, Num, Page, Stat, Tag, download } from '../ui/kit'

const short = (n: number) => fx(n, 2).replace(/[.,]?0+$/, '')
const toDataUrl = (f: File) => new Promise<string>((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result as string); r.onerror = () => no(r.error); r.readAsDataURL(f) })
export default function TradingPlanPage() {
  const { t, data, ask } = useApp(), lead = activePlan(data.tplan), list = [...data.tplan].sort((a, b) => Number(b.id === lead?.id) - Number(a.id === lead?.id) || savedAt(b) - savedAt(a)), [pick, setPick] = useState<string>(), shown = list.find(p => p.id === pick) ?? list[0]
  const [edit, setEdit] = useState<string>(), [round, setRound] = useState(0), [dirty, setDirty] = useState(false), editing = list.find(p => p.id === edit), top = useRef<HTMLDivElement>(null), form = useRef<HTMLDivElement>(null)
  const show = (r: RefObject<HTMLDivElement | null>) => setTimeout(() => r.current?.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }), 60)
  /** A fresh, empty form, or the form filled with a plan. */
  const reset = (id?: string) => { setEdit(id); setDirty(false); setRound(n => n + 1) }
  const leave = async () => !dirty || ask(t('Leave without saving?', 'Quitter sans enregistrer ?'), t('What you wrote in the form is lost.', 'Ce que tu as écrit dans le formulaire est perdu.'), t('Leave', 'Quitter'))
  const start = async (id?: string) => { if (await leave()) { reset(id); show(form) } }
  return <Page title={t('My trading plan', 'Mon plan de trading')} lead={t('Your rules in one place. The coach checks each trade against them.', 'Tes règles au même endroit. Le coach y compare chaque trade.')} actions={list.length > 0 && <Btn kind="primary" icon={Plus} onClick={() => editing ? void start() : show(form)}>{t('Add a plan', 'Ajouter un plan')}</Btn>}>
    {shown && <div className="stack anchor" ref={top}>
      {list.length > 1 && <div className="mist" role="group" aria-label={t('My plans', 'Mes plans')}>{list.map(p => <div key={p.id} className={cx(p.id === shown.id && 'on')}><button aria-pressed={p.id === shown.id} onClick={() => setPick(p.id)}><strong>{planName(p, t)}</strong><br /><span className="muted small">{p.id === lead?.id ? t('Followed by the coach', 'Suivi par le coach') : t('In reserve', 'En réserve')}</span></button></div>)}</div>}
      <PlanView key={shown.id} plan={shown} lead={shown.id === lead?.id} onEdit={() => void start(shown.id)} onCopy={id => { setPick(id); show(top) }} onGone={() => { setPick(undefined); if (edit === shown.id) reset() }} />
    </div>}
    <div className="stack anchor" ref={form}>
      {list.length > 0 && <div><h2>{editing ? t(`Edit “${planName(editing, t)}”`, `Modifier « ${planName(editing, t)} »`) : t('Add another plan', 'Ajouter un autre plan')}</h2>{!editing && <p className="muted">{t('For another account, another market or another style.', 'Pour un autre compte, un autre marché ou un autre style.')}</p>}</div>}
      <PlanForm key={round} plan={editing} onDirty={setDirty} onDone={id => { setPick(id); reset(); show(top) }} onCancel={editing || dirty ? async () => { if (await leave()) { reset(); show(top) } } : undefined} />
    </div>
  </Page>
}

const DAYS = 90
function PlanView({ plan: p, lead, onEdit, onCopy, onGone }: { plan: TradingPlan; lead: boolean; onEdit: () => void; onCopy: (id: string) => void; onGone: () => void }) {
  const { t, data, db, settings, update, toast, ask, locale, money, profile } = useApp(), risk = riskOf(p, data.tplan, settings), sections = useMemo(() => planSections(p.text), [p.text]), missing = gaps(p, t), blank = emptyLabels(sections), clash = conflicts(p, risk, t), day = today(), session = (s: Session) => name(s, t)
  const date = (n: number, time?: boolean) => dateFmt(locale, { dateStyle: 'medium', ...(time ? { timeStyle: 'short' as const } : {}) }).format(n), failed = (e: unknown) => { console.error(e); toast(t('That did not work. Try again.', 'Cela n’a pas marché. Réessaie.')) }
  const kept = useMemo(() => adherence(data.trades.filter(x => x.openedAt.slice(0, 10) >= addDays(day, -DAYS)), { plan: p, settings: { ...settings, ...risk }, accounts: data.accounts, trades: data.trades, events: [], t }), [p, data.trades, data.accounts, settings, day]), ok = kept.checked ? kept.ok / kept.checked : 0
  const original = async () => { try { const d = (await db.of('files').get(fileId(p.id)))?.data; if (d && p.file) download(p.file.name, await (await fetch(d)).blob()); else toast(t('The original file is not on this device.', 'Le fichier d’origine n’est pas sur cet appareil.')) } catch (e) { failed(e) } }
  const pdf = async () => { try { download(`${planName(p, t).replace(/[\\/:*?"<>|]/g, '-')}.pdf`, await planPdf(p, risk, { t, owner: profile.name, date: date(savedAt(p)), session })) } catch (e) { failed(e) } }
  const copy = async () => { try { const x = await savePlan(db, { name: `${planName(p, t)} (${t('copy', 'copie')})`.slice(0, 60), text: p.text, rules: p.rules, ...risk }, settings); toast(t('Copy created', 'Copie créée')); onCopy(x.id) } catch (e) { failed(e) } }
  const gone = async () => {
    const next = heir(data.tplan, p.id), what = next ? t(`The coach will then follow “${planName(next, t)}”.`, `Le coach suivra alors « ${planName(next, t)} ».`) : lead ? t('The coach will have no plan to compare your trades with.', 'Le coach n’aura plus de plan auquel comparer tes trades.') : t('Your other plans do not change.', 'Tes autres plans ne changent pas.')
    if (!await ask(t(`Delete “${planName(p, t)}”?`, `Supprimer « ${planName(p, t)} » ?`), `${what} ${t('This cannot be undone.', 'C’est définitif.')}`, t('Delete plan', 'Supprimer le plan'))) return
    try { const r = await deletePlan(db, p.id, settings); if (next) update(r); onGone(); toast(t('Plan deleted', 'Plan supprimé')) } catch (e) { failed(e) }
  }
  const restore = async (v: PlanVersion) => {
    if (!await ask(t('Go back to this version?', 'Revenir à cette version ?'), t('The current version stays in the list, so you can come back to it.', 'La version actuelle reste dans la liste : tu pourras y revenir.'), t('Go back', 'Revenir'))) return
    try { await savePlan(db, { id: p.id, name: p.name ?? '', text: v.text, rules: v.rules, riskPct: v.riskPct, dailyLossPct: v.dailyLossPct, file: p.file }, settings); if (lead) update({ riskPct: v.riskPct, dailyLossPct: v.dailyLossPct }); toast(t('Version restored', 'Version rétablie')) } catch (e) { failed(e) }
  }
  return <>
    <Card className={cx(lead && 'lift')} title={<>{planName(p, t)} <Tag tone={lead ? 'gain' : undefined}>{lead ? t('Followed by the coach', 'Suivi par le coach') : t('In reserve', 'En réserve')}</Tag></>} action={<div className="row" style={{ flexWrap: 'nowrap' }}><Btn icon={Pencil} onClick={onEdit}>{t('Edit', 'Modifier')}</Btn><Btn kind="quiet" icon={Trash2} aria-label={t('Delete this plan', 'Supprimer ce plan')} onClick={gone} /></div>}><div className="stack">
      <p className="muted small">{t('Saved on', 'Enregistré le')} {date(savedAt(p))}{p.readOn && ` · ${p.readOn === day ? t('read today', 'relu aujourd’hui') : `${t('last read on', 'relu le')} ${date(parseDay(p.readOn).getTime())}`}`}</p>
      <dl className="rules">{ruleRows(p.rules, risk, t, session).map(([l, v]) => <div key={l} className={cx(v.length > 22 && 'wide')}><dt>{l}</dt><dd>{v}</dd></div>)}</dl>
      <div className="row">{!lead && <Btn kind="primary" icon={Tick} onClick={async () => { try { update(await follow(db, p.id, settings)); toast(t('The coach now follows this plan', 'Le coach suit maintenant ce plan')) } catch (e) { failed(e) } }}>{t('Follow this plan', 'Suivre ce plan')}</Btn>}{lead && p.readOn !== day && <Btn icon={BookOpenCheck} onClick={() => void markRead(db, p, day)}>{t('I have read it today', 'Je l’ai relu aujourd’hui')}</Btn>}<Btn icon={FileText} onClick={pdf}>PDF</Btn><Btn icon={Copy} onClick={copy}>{t('Duplicate', 'Dupliquer')}</Btn>{p.file && <Btn icon={Download} onClick={original}>{t('Original file', 'Fichier d’origine')}</Btn>}</div>
    </div></Card>
    {sections.length > 0 && <div className="plan-doc">{sections.map((s, i) => <Card key={i} title={s.title || t('My plan', 'Mon plan')}>{s.items.length ? <ul className="plan-items">{s.items.map((x, k) => <li key={k} className={cx(x.bullet && 'dot')}>{x.label && <strong>{x.label}</strong>}{x.text ? <span className="prose">{x.text}</span> : <span className="muted">{t('To fill in', 'À compléter')}</span>}</li>)}</ul> : <p className="muted">{t('To fill in', 'À compléter')}</p>}</Card>)}</div>}
    <div className="grid g2">
      <Card title={t(`Your trades against this plan, ${DAYS} days`, `Tes trades face à ce plan, ${DAYS} jours`)} action={lead && <Link to="/coach">{t('See the coach', 'Voir le coach')}</Link>}>{!kept.checked ? <p className="muted">{t('Add trades to see how well you follow it.', 'Ajoute des trades pour voir si tu le respectes.')}</p> : <div className="stack"><div className="stats"><Stat label={t('Trades that respect it', 'Trades qui le respectent')} value={`${kept.ok} / ${kept.checked}`} /><Stat label={t('Result outside the plan', 'Résultat hors du plan')} value={money(kept.brokenNet, { sign: true })} tone={kept.brokenNet} /></div><Meter value={ok} tone={ok >= .8 ? 'gain' : ok >= .5 ? 'warn' : 'loss'} label={t('Trades that respect it', 'Trades qui le respectent')} />{kept.rules.length > 0 && <p className="muted">{t('Most often broken: ', 'Le plus souvent enfreint : ')}{kept.rules.slice(0, 2).map(r => `${ruleName(r.rule, t)} (${r.n})`).join(', ')}.</p>}</div>}</Card>
      <Card title={t('Is your plan complete?', 'Ton plan est-il complet ?')}>{clash.length > 0 && <div className="note warn" style={{ marginBottom: 12 }}><CircleAlert size={17} aria-hidden /><span>{t('The coach uses the rules, not the text. ', 'Le coach suit les règles, pas le texte. ')}{clash.join(' ; ')}.</span></div>}{!missing.length && !blank.length ? <div className="note good"><CheckCircle2 size={17} aria-hidden /><span>{t('Yes. It answers the essential questions.', 'Oui. Il répond aux questions essentielles.')}</span></div> : <div className="stack"><p>{t('These points are still missing:', 'Il manque encore ces points :')}</p><ul className="why" style={{ margin: 0 }}>{missing.map(x => <li key={x}>{x}</li>)}{blank.map((x, i) => <li key={`b${i}`}>{t(`“${x}” is empty`, `« ${x} » est vide`)}</li>)}</ul><Btn icon={Pencil} style={{ justifySelf: 'start' }} onClick={onEdit}>{t('Complete it', 'Le compléter')}</Btn></div>}</Card>
    </div>
    {!!p.history?.length && <Card><details className="more"><summary>{t(`Earlier versions (${p.history.length})`, `Versions précédentes (${p.history.length})`)}</summary><div className="list">{p.history.map(v => <div key={v.at} className="row between"><div style={{ minWidth: 0, flex: 1 }}><strong>{date(v.at, true)}</strong><p className="muted small">{ruleRows(v.rules, v, t, session).slice(0, 5).map(([l, x]) => `${l} : ${x}`).join(' · ')}</p></div><Btn icon={History} onClick={() => void restore(v)}>{t('Go back to it', 'Y revenir')}</Btn></div>)}</div></details></Card>}
  </>
}

/* ---------- Writing a plan ---------- */
function PlanForm({ plan, onDone, onCancel, onDirty }: { plan?: TradingPlan; onDone: (id: string) => void; onCancel?: () => void; onDirty: (v: boolean) => void }) {
  const { t, data, db, settings, update, toast, ask } = useApp(), first = !data.tplan.length, own = plan && riskOf(plan, data.tplan, settings), isActive = !!plan && activePlan(data.tplan)?.id === plan.id
  const [title, setTitle] = useState(plan ? planName(plan, t) : ''), [text, setText] = useState(plan?.text ?? ''), [rules, setRules] = useState<PlanRules>(() => ({ ...emptyRules(), ...plan?.rules })), [risk, setRisk] = useState<number | undefined>(own?.riskPct), [daily, setDaily] = useState<number | undefined>(own?.dailyLossPct), [lead, setLead] = useState(isActive || first)
  const [file, setFile] = useState(plan?.file), [fileData, setFileData] = useState<string>(), [found, setFound] = useState<string[]>(), [err, setErr] = useState<PlanFileError>(), [busy, setBusy] = useState(false), [dirty, setDirty] = useState(false), [pair, setPair] = useState('')
  useEffect(() => onDirty(dirty), [dirty])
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
  const some = !!text.trim() || !!risk || !!daily || Object.values(rules).some(v => Array.isArray(v) ? v.length : v !== undefined)
  const submit = async () => {
    setBusy(true)
    try {
      const auto = file?.name.replace(/\.\w+$/, '') || t(`Trading plan ${data.tplan.length + 1}`, `Plan de trading ${data.tplan.length + 1}`), riskPct = risk || settings.riskPct, dailyLossPct = daily || settings.dailyLossPct
      const p = await savePlan(db, { id: plan?.id, name: title.trim() || auto, text, rules, riskPct, dailyLossPct, file }, settings, fileData)
      if (lead) { if (!isActive) await follow(db, p.id, settings); update({ riskPct, dailyLossPct }) }
      toast(lead ? t('Plan saved. The coach checks your trades against it.', 'Plan enregistré. Le coach compare tes trades à ce plan.') : t('Plan saved', 'Plan enregistré')); onDone(p.id)
    } catch (e) { console.error(e); setBusy(false); toast(t('Not saved: this browser’s storage is full or blocked.', 'Non enregistré : le stockage du navigateur est plein ou bloqué.')) }
  }
  const saveBtn = <Btn kind="primary" disabled={busy || !some || (!dirty && !!plan)} onClick={submit}>{plan ? t('Save changes', 'Enregistrer les changements') : t('Save my plan', 'Enregistrer mon plan')}</Btn>
  return <div className="stack">
    <div className="grid g2">
      <Card title={plan ? t('Text of the plan', 'Texte du plan') : t('Write or import a plan', 'Écris ou importe un plan')} action={dirty && <Tag tone="warn">{t('Not saved', 'Non enregistré')}</Tag>}><div className="stack">
        <Field label={t('Name of the plan', 'Nom du plan')}><input maxLength={60} value={title} onChange={e => { setTitle(e.target.value); setDirty(true) }} placeholder={t('London scalping, funded account…', 'Scalping Londres, compte financé…')} /></Field>
        <label className="drop" onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); void load(e.dataTransfer.files[0]) }}><FileUp size={18} aria-hidden /> {busy ? t('Reading the file…', 'Lecture du fichier…') : t('Choose or drop a Word (.docx) or PDF file', 'Choisis ou dépose un fichier Word (.docx) ou PDF')}<input type="file" accept=".docx,.pdf,.txt,.md" hidden onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; void load(f) }} /></label>
        <p className="muted small">{t('The file is read on your device.', 'Le fichier est lu sur ton appareil.')}</p>
        {err && <p className="note bad" role="alert">{E[err]}</p>}
        {file && <div className="row between"><span style={{ overflowWrap: 'anywhere' }}>{file.name}</span><span className="row"><Btn kind="quiet" icon={Trash2} aria-label={t('Remove the file, keep the text', 'Retirer le fichier, garder le texte')} onClick={() => { setFile(undefined); setFileData(undefined); setDirty(true) }} /></span></div>}
        <Field label={t('Write or describe your plan', 'Écris ou décris ton plan')}><textarea className="plan-text" value={text} maxLength={100000} onChange={e => { setText(e.target.value); setDirty(true) }} /></Field>
        <div className="row">{!text.trim() && <Btn onClick={() => { setText(template(t)); setDirty(true) }}>{t('Start from a template', 'Partir d’un modèle')}</Btn>}{text.trim() && <Btn icon={ScanSearch} onClick={() => scan(text)}>{t('Find the rules in my text', 'Repérer les règles dans mon texte')}</Btn>}</div>
      </div></Card>
      <Card title={t('Rules the coach checks', 'Règles vérifiées par le coach')}><div className="stack">
        {found && <p className={`note ${found.length ? 'good' : 'warn'}`} role="status"><span>{found.length ? <><strong>{t('Found in your text:', 'Trouvé dans ton texte :')}</strong> {found.join(' · ')}. {t('Check them, then save.', 'Vérifie, puis enregistre.')}</> : t('No rule was recognised. Fill in the fields yourself.', 'Aucune règle reconnue. Remplis les champs toi-même.')}</span></p>}
        <div className="form">
          <Field label={t('Risk per trade', 'Risque par trade')}><Num min={0.01} max={100} unit="%" placeholder={short(settings.riskPct)} value={risk} onChange={v => { setRisk(v); setDirty(true) }} /></Field>
          <Field label={t('Maximum loss per day', 'Perte maximale par jour')}><Num min={0.1} max={100} unit="%" placeholder={short(settings.dailyLossPct)} value={daily} onChange={v => { setDaily(v); setDirty(true) }} /></Field>
          <Field label={t('Trades per day, at most', 'Trades par jour, au plus')}><Num min={1} step={1} value={rules.maxTrades} onChange={maxTrades => set({ maxTrades })} /></Field>
          <Field label={t('Stop after losses in a day', 'Arrêt après pertes dans la journée')}><Num min={1} step={1} value={rules.maxLosses} onChange={maxLosses => set({ maxLosses })} /></Field>
          <Field label={t('Minimum ratio', 'Ratio minimum')} hint={t('2 means 1:2', '2 veut dire 1:2')}><Num min={0.1} value={rules.minRR} onChange={minRR => set({ minRR })} /></Field>
          <Field label={t('Away from major news', 'Distance des annonces majeures')} hint={t('Before and after, up to 120', 'Avant et après, 120 au plus')}><Num min={0} max={120} unit="min" value={rules.newsMinutes} onChange={v => set({ newsMinutes: v === undefined ? v : Math.min(120, Math.max(0, v)) })} /></Field>
          <Field label={t('Trading from', 'Trading à partir de')}><input type="time" value={rules.from ?? ''} onChange={e => set({ from: e.target.value || undefined })} /></Field>
          <Field label={t('Until', 'Jusqu’à')}><input type="time" value={rules.to ?? ''} onChange={e => set({ to: e.target.value || undefined })} /></Field>
        </div>
        <div className="field"><span>{t('Sessions', 'Sessions')}</span><div className="chips">{SESSIONS.map(s => <button key={s} type="button" aria-pressed={rules.sessions.includes(s)} onClick={() => set({ sessions: toggle(rules.sessions, s) })}>{name(s, t)}</button>)}</div></div>
        <div className="field"><span>{t('Markets', 'Marchés')}</span><div className="chips">{[...new Set([...settings.pairs, ...rules.pairs])].map(p => <button key={p} type="button" aria-pressed={rules.pairs.includes(p)} onClick={() => set({ pairs: toggle(rules.pairs, p) })}>{p}</button>)}</div></div>
        <form className="row" onSubmit={e => { e.preventDefault(); const p = pair.trim().toUpperCase(); if (p && !rules.pairs.includes(p)) set({ pairs: [...rules.pairs, p] }); setPair('') }}><input style={{ maxWidth: 170 }} aria-label={t('Another market', 'Autre marché')} placeholder={t('Another market', 'Autre marché')} value={pair} onChange={e => setPair(e.target.value)} /><Btn type="submit">{t('Add', 'Ajouter')}</Btn></form>
        <p className="muted small">{t('An empty field means no limit. For the risk and the daily loss, your current settings are used.', 'Un champ vide veut dire aucune limite. Pour le risque et la perte du jour, tes réglages actuels sont gardés.')}</p>
        {!isActive && !first && <Check checked={lead} onChange={v => { setLead(v); setDirty(true) }}>{t('The coach follows this plan', 'Le coach suit ce plan')}</Check>}<div className="row">{saveBtn}{onCancel && <Btn onClick={onCancel}>{t('Cancel', 'Annuler')}</Btn>}</div>
      </div></Card>
    </div>
  </div>
}
