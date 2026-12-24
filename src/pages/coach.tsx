import { useEffect, useMemo, useState } from 'react'
import { ChevronLeft, ChevronRight, KeyRound, Sparkles } from 'lucide-react'
import { useApp } from '../lib/app'
import { askCoach, coachInput, coachReady, localReport, periodOf, shift, slices, within, type CoachError, type PeriodKind } from '../lib/coach'
import { save } from '../lib/db'
import { computeStats, fx, parseDay, today } from '../lib/stats'
import type { CoachReport } from '../lib/types'
import { Columns } from '../ui/charts'
import { Btn, Card, Check, Field, Page, Stat, Tabs, Tag } from '../ui/kit'
import { pf } from './workspace'

const CODE = 'meridian.coach'
export function ReportView({ r }: { r: CoachReport }) {
  const { t } = useApp(), L: [string, string[], string][] = [[t('What works', 'Ce qui marche'), r.strengths, 'good'], [t('What holds you back', 'Ce qui te freine'), r.weaknesses, 'bad'], [t('To do next', 'À faire maintenant'), r.actions, 'todo']]
  return <div className="stack coach"><p className="headline">{r.headline}</p><p>{r.summary}</p><div className="grid g3">{L.filter(x => x[1].length).map(([title, items, k]) => <div key={k} className={`verdict ${k}`}><h3>{title}</h3><ul>{items.map((x, i) => <li key={i}>{x}</li>)}</ul></div>)}</div>{r.question && <p className="ask">{r.question}</p>}</div>
}

export default function Coach() {
  const app = useApp(), { t, trades, data, settings, money, accountId, db, fmtDate, locale, toast } = app
  const [p, setP] = useState(() => periodOf('week', today())), [notes, setNotes] = useState(false), [ready, setReady] = useState<boolean>(), [code, setCode] = useState(() => localStorage.getItem(CODE) ?? ''), [draft, setDraft] = useState(''), [busy, setBusy] = useState(false), [err, setErr] = useState<CoachError>()
  useEffect(() => { void coachReady().then(setReady) }, [])
  useEffect(() => setErr(undefined), [p.key])
  const ts = useMemo(() => within(trades, p), [trades, p]), s = computeStats(ts), prev = computeStats(within(trades, shift(p, -1)))
  const input = useMemo(() => coachInput({ ...data, trades, settings }, p, notes), [data, trades, settings, p, notes]), local = useMemo(() => localReport(input, n => money(n)), [input, money])
  const id = `${p.kind}-${p.key}-${accountId}`, saved = data.coach.find(c => c.id === id), stale = saved && (saved.n !== s.n || Math.abs(saved.net - s.net) > .005)
  const ask = async () => {
    setBusy(true); setErr(undefined)
    try { const report = await askCoach(input, code); await save(db, 'coach', { id, kind: p.kind, period: p.key, accountId, at: Date.now(), n: s.n, net: s.net, report }); toast(t('Comment saved', 'Commentaire enregistré')) }
    catch (e) { setErr(typeof e === 'string' ? e as CoachError : 'failed'); if (e === 'bad-code') { localStorage.removeItem(CODE); setCode('') } }
    finally { setBusy(false) }
  }
  const E: Record<CoachError, string> = { 'not-configured': t('The AI is not switched on for this site, or its key was refused.', 'L’IA n’est pas activée sur ce site, ou sa clé a été refusée.'), 'bad-code': t('This access code is not the right one.', 'Ce code d’accès n’est pas le bon.'), busy: t('Too many requests right now. Try again in a minute.', 'Trop de demandes en ce moment. Réessaie dans une minute.'), refused: t('The AI declined this request. Try without your notes.', 'L’IA a refusé cette demande. Essaie sans tes notes.'), failed: t('The AI did not answer. Nothing was saved; try again.', 'L’IA n’a pas répondu. Rien n’a été enregistré ; réessaie.'), offline: t('No connection. The built-in analysis still works.', 'Pas de connexion. L’analyse intégrée fonctionne toujours.') }
  const name = p.kind === 'year' ? p.key : p.kind === 'month' ? fmtDate(p.from, { month: 'long', year: 'numeric' }) : `${fmtDate(p.from)} – ${fmtDate(p.to, { dateStyle: 'medium' })}`
  const bars = slices(p).map(x => ({ label: p.kind === 'year' ? new Intl.DateTimeFormat(locale, { month: 'short' }).format(parseDay(x.from)) : p.kind === 'week' ? new Intl.DateTimeFormat(locale, { weekday: 'short' }).format(parseDay(x.from)) : fmtDate(x.from), value: computeStats(within(trades, { ...p, ...x })).net }))
  return <Page title={t('Coach', 'Coach')} lead={t('A clear comment on your week, your month and your year.', 'Un commentaire clair sur ta semaine, ton mois et ton année.')} actions={<Tabs<PeriodKind> label={t('Period', 'Période')} value={p.kind} onChange={k => setP(periodOf(k, p.to < today() ? p.to : today()))} items={[['week', t('Week', 'Semaine')], ['month', t('Month', 'Mois')], ['year', t('Year', 'Année')]]} />}>
    <div className="row"><Btn icon={ChevronLeft} aria-label={t('Previous period', 'Période précédente')} onClick={() => setP(shift(p, -1))} /><h2 className="cap" style={{ fontSize: '1.2rem' }}>{name}</h2><Btn icon={ChevronRight} aria-label={t('Next period', 'Période suivante')} disabled={p.to >= today()} onClick={() => setP(shift(p, 1))} /></div>
    <Card className="lift" title={saved ? t('AI comment', 'Commentaire de l’IA') : t('Built-in analysis', 'Analyse intégrée')} action={saved ? <Tag tone={stale ? 'warn' : 'accent'}>{stale ? t('Your trades changed since', 'Tes trades ont changé depuis') : new Intl.DateTimeFormat(locale, { dateStyle: 'medium' }).format(saved.at)}</Tag> : <Tag>{t('Computed on this device', 'Calculée sur cet appareil')}</Tag>}><ReportView r={settings.privacy && saved ? local : saved?.report ?? local} />{settings.privacy && saved && <p className="muted small" style={{ marginTop: 12 }}>{t('The AI comment contains amounts. Show amounts to read it.', 'Le commentaire de l’IA contient des montants. Affiche les montants pour le lire.')}</p>}</Card>
    <div className="grid g21"><Card title={t('Result over the period', 'Résultat sur la période')}><Columns label={t('Result over the period', 'Résultat sur la période')} data={bars} fmt={n => money(n, { sign: true, digits: 0 })} /></Card>
      <Card><div className="stats"><Stat label={t('Result', 'Résultat')} value={money(s.net, { sign: true })} tone={s.net} sub={`${t('before:', 'avant :')} ${money(prev.net, { sign: true })}`} /><Stat label="Trades" value={s.n} sub={`${t('before:', 'avant :')} ${prev.n}`} /><Stat label={t('Win rate', 'Taux de réussite')} value={`${Math.round(s.winRate * 100)} %`} /><Stat label={t('Average R', 'R moyen')} value={`${fx(s.avgR, 2)}R`} tone={s.avgR} /><Stat label={t('Profit factor', 'Facteur de profit')} value={pf(s.profitFactor)} /><Stat label={t('Max drawdown', 'Drawdown max')} value={money(-s.maxDD)} /></div></Card></div>
    {saved && <Card title={t('Built-in analysis', 'Analyse intégrée')}><ReportView r={local} /></Card>}
    <Card title={t('Ask the AI', 'Demander à l’IA')}>{ready === undefined ? <p className="muted">{t('Checking…', 'Vérification…')}</p> : !ready ? <p>{t('The AI is not available here: this site’s owner has not switched it on, or you are offline. The analysis above works without it.', 'L’IA n’est pas disponible ici : le propriétaire du site ne l’a pas activée, ou tu es hors ligne. L’analyse ci-dessus fonctionne sans elle.')}</p>
      : !code ? <form className="stack" onSubmit={e => { e.preventDefault(); const c = draft.trim(); if (!c) return; localStorage.setItem(CODE, c); setCode(c); setDraft('') }}>{err && <p role="alert" className="loss">{E[err]}</p>}<Field label={t('Access code', 'Code d’accès')} hint={t('Given by the owner of this site, who pays for each request.', 'Donné par le propriétaire de ce site, qui paie chaque demande.')}><input type="password" autoComplete="off" value={draft} onChange={e => setDraft(e.target.value)} /></Field><Btn type="submit" icon={KeyRound} style={{ justifySelf: 'start' }}>{t('Use this code', 'Utiliser ce code')}</Btn></form>
        : <div className="stack"><p>{t('Your figures for this period are sent to Anthropic, which runs the AI. Your name, your accounts’ names and your screenshots are never sent.', 'Tes chiffres de la période sont envoyés à Anthropic, qui fait tourner l’IA. Ton nom, le nom de tes comptes et tes captures ne sont jamais envoyés.')}</p><Check checked={notes} onChange={setNotes}>{t('Also send my trade notes and reviews, for a deeper comment', 'Envoyer aussi mes notes de trades et mes bilans, pour un commentaire plus précis')}</Check><details><summary>{t('See exactly what is sent', 'Voir exactement ce qui est envoyé')}</summary><pre className="sent">{settings.privacy ? '••••' : JSON.stringify(input, null, 2)}</pre></details>{err && <p role="alert" className="loss">{E[err]}</p>}<div className="row"><Btn kind="primary" icon={Sparkles} disabled={busy || !s.n} onClick={ask}>{busy ? t('The coach is reading your trades…', 'Le coach lit tes trades…') : saved ? t('Ask again', 'Redemander') : t('Get the AI comment', 'Obtenir le commentaire')}</Btn><Btn kind="quiet" onClick={() => { localStorage.removeItem(CODE); setCode('') }}>{t('Forget the code', 'Oublier le code')}</Btn></div></div>}</Card>
    <p className="muted small">{t('The coach comments on your habits. It gives no trade idea and no financial advice.', 'Le coach commente tes habitudes. Il ne donne ni idée de trade, ni conseil financier.')}</p>
  </Page>
}
