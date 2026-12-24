import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { AlertTriangle, CheckCircle2, ChevronLeft, ChevronRight, CircleAlert } from 'lucide-react'
import { useApp } from '../lib/app'
import { activePlan } from '../lib/plans'
import { bookOf } from '../lib/routine'
import { adherence, checkTrade, commonMistakes, dayBrief, isCopy, mistakeTip, ruleName, tradeVerdict, type Line } from '../lib/advisor'
import { coachInput, localReport, periodOf, shift, slices, within, type PeriodKind } from '../lib/coach'
import { useNews, useNow } from '../lib/news'
import { computeStats, fx, parseDay, today } from '../lib/stats'
import type { CoachReport } from '../lib/types'
import { Columns } from '../ui/charts'
import { OutcomeTag } from '../ui/Editor'
import { Btn, Card, Empty, Meter, Money, Page, Stat, Tabs, Tag } from '../ui/kit'
import { pf } from './workspace'

export function ReportView({ r }: { r: CoachReport }) {
  const { t } = useApp(), L: [string, string[], string][] = [[t('What works', 'Ce qui marche'), r.strengths, 'good'], [t('What holds you back', 'Ce qui te freine'), r.weaknesses, 'bad'], [t('To do next', 'À faire maintenant'), r.actions, 'todo']]
  return <div className="stack coach"><p className="headline">{r.headline}</p><p>{r.summary}</p><div className="grid g3">{L.filter(x => x[1].length).map(([title, items, k]) => <div key={k} className={`verdict ${k}`}><h3>{title}</h3><ul>{items.map((x, i) => <li key={i}>{x}</li>)}</ul></div>)}</div>{r.question && <p className="ask">{r.question}</p>}</div>
}
const ICON = { good: CheckCircle2, warn: CircleAlert, bad: AlertTriangle }
export function Lines({ list }: { list: Line[] }) { const { t } = useApp(); return <div className="stack tight">{list.map((l, i) => { const I = ICON[l.tone]; return <div key={i} className={`note ${l.tone}`}><I size={17} aria-hidden /><span>{l.text} {l.to && <Link to={l.to}>{t('Open', 'Ouvrir')}</Link>}</span></div> })}</div> }

export default function Coach() {
  const { t, trades, data, settings, money, fmtDate, locale, editTrade } = useApp(), { events } = useNews(), now = useNow(60000)
  const [p, setP] = useState(() => periodOf('week', today())), plan = activePlan(data.tplan)
  const ctx = useMemo(() => ({ plan, settings, accounts: data.accounts, trades: data.trades, events, t }), [plan, settings, data.accounts, data.trades, events, t])
  const ts = useMemo(() => within(trades, p), [trades, p]), s = computeStats(ts), prev = computeStats(within(trades, shift(p, -1)))
  const kept = useMemo(() => plan && adherence(ts, ctx), [ts, ctx, plan]), report = useMemo(() => localReport(coachInput({ ...data, trades, settings, plan: kept }, p), n => money(n)), [data, trades, settings, p, kept, money])
  const mistakes = useMemo(() => commonMistakes(trades, p.from, p.to, shift(p, -1).from), [trades, p]), brief = dayBrief(ctx, bookOf({ ...data, settings }), new Date(now))
  const last = useMemo(() => [...trades].filter(x => !isCopy(x)).sort((a, b) => b.openedAt.localeCompare(a.openedAt)).slice(0, 5).map(x => { const b = checkTrade(x, ctx); return { x, b, v: tradeVerdict(x, b, !!plan, t) } }), [trades, ctx, plan, t])
  const label = p.kind === 'year' ? p.key : p.kind === 'month' ? fmtDate(p.from, { month: 'long', year: 'numeric' }) : `${fmtDate(p.from)} – ${fmtDate(p.to, { dateStyle: 'medium' })}`, okPct = kept?.checked ? kept.ok / kept.checked : 0
  const bars = slices(p).map(x => ({ label: p.kind === 'year' ? new Intl.DateTimeFormat(locale, { month: 'short' }).format(parseDay(x.from)) : p.kind === 'week' ? new Intl.DateTimeFormat(locale, { weekday: 'short' }).format(parseDay(x.from)) : fmtDate(x.from), value: computeStats(within(trades, { ...p, ...x })).net }))
  return <Page title="Coach" lead={t('Advice drawn from your trades, your plan and the economic calendar.', 'Des conseils tirés de tes trades, de ton plan et des annonces économiques.')} actions={<Tabs<PeriodKind> label={t('Period', 'Période')} value={p.kind} onChange={k => setP(periodOf(k, p.to < today() ? p.to : today()))} items={[['week', t('Week', 'Semaine')], ['month', t('Month', 'Mois')], ['year', t('Year', 'Année')]]} />}>
    {!plan && <Empty title={t('Give the coach your trading plan', 'Donne ton plan de trading au coach')} body={t('Write it or import a Word or PDF file. The coach then tells you which trades follow it.', 'Écris-le ou importe un fichier Word ou PDF. Le coach te dira ensuite quels trades le respectent.')} action={<Link className="btn primary" to="/plan">{t('Add my plan', 'Ajouter mon plan')}</Link>} />}
    <Card className="lift" title={t('Today, before you trade', 'Aujourd’hui, avant de trader')}>{brief.length ? <Lines list={brief} /> : <p className="muted">{t('Nothing special today.', 'Rien de particulier aujourd’hui.')}</p>}</Card>
    <div className="row"><Btn icon={ChevronLeft} aria-label={t('Previous period', 'Période précédente')} onClick={() => setP(shift(p, -1))} /><h2 className="cap" style={{ fontSize: '1.2rem' }}>{label}</h2><Btn icon={ChevronRight} aria-label={t('Next period', 'Période suivante')} disabled={p.to >= today()} onClick={() => setP(shift(p, 1))} /></div>
    <Card title={t('The coach’s comment', 'Commentaire du coach')}><ReportView r={report} /></Card>
    <div className="grid g2">
      <Card title={t('Your plan, rule by rule', 'Ton plan, règle par règle')} action={<Link to="/plan">{t('My plan', 'Mon plan')}</Link>}>{!kept ? <p className="muted">{t('Add your plan to see this.', 'Ajoute ton plan pour voir cette partie.')}</p> : !kept.checked ? <p className="muted">{t('No trades in this period.', 'Aucun trade sur cette période.')}</p> : <div className="stack"><div className="row between"><strong style={{ fontSize: '2rem' }}>{Math.round(okPct * 100)} %</strong><span className="muted">{t(`${kept.ok} of ${kept.checked} trades in line`, `${kept.ok} trades conformes sur ${kept.checked}`)}{ts.some(isCopy) && t(' (copies counted once)', ' (copies comptées une fois)')}</span></div><Meter value={okPct} tone={okPct >= .8 ? 'gain' : okPct >= .5 ? 'warn' : 'loss'} label={t('Trades in line with the plan', 'Trades conformes au plan')} />{kept.rules.length > 0 && <div className="scroll"><table><thead><tr><th>{t('Rule broken', 'Règle non respectée')}</th><th className="r">Trades</th><th className="r">{t('Their result', 'Leur résultat')}</th></tr></thead><tbody>{kept.rules.map(r => <tr key={r.rule}><td>{ruleName(r.rule, t)}</td><td className="r">{r.n}</td><td className="r"><Money n={r.net} /></td></tr>)}</tbody></table></div>}</div>}</Card>
      <Card title={t('Your common mistakes', 'Tes erreurs courantes')} action={<Link to="/mistakes">{t('Mistake tracker', 'Suivi des erreurs')}</Link>}>{mistakes.length ? <div className="stack">{mistakes.map(m => <div key={m.tag} className="mistake"><div className="row between"><strong>{m.tag}</strong><span className="row"><Tag tone={m.n > m.before ? 'loss' : m.n < m.before ? 'gain' : undefined}>{m.n} × ({t('before:', 'avant :')} {m.before})</Tag><Money n={m.net} /></span></div><p className="muted">{mistakeTip(m.tag, t)}</p></div>)}</div> : <p className="muted">{t('No mistake tagged on the trades of this period.', 'Aucune erreur notée sur les trades de cette période.')}</p>}</Card>
    </div>
    <Card title={t('Your latest trades', 'Tes derniers trades')}>{last.length ? <div className="list">{last.map(({ x, b, v }) => <div key={x.id} className="stack tight"><div className="row between"><span className="row"><button className="link" onClick={() => editTrade(x)}>{x.pair}</button><span className="muted">{fmtDate(x.openedAt)}</span><OutcomeTag trade={x} /></span>{x.pnl !== undefined && <Money n={x.pnl} />}</div><p className={v.tone === 'good' ? 'gain' : v.tone === 'bad' ? 'loss' : ''}>{v.text}</p>{b.length > 0 && <ul className="why">{b.map(y => <li key={y.rule}>{y.text}</li>)}</ul>}</div>)}</div> : <p className="muted">{t('Your trades will be commented here.', 'Tes trades seront commentés ici.')}</p>}</Card>
    <div className="grid g21"><Card title={t('Result over the period', 'Résultat sur la période')}><Columns label={t('Result over the period', 'Résultat sur la période')} data={bars} fmt={n => money(n, { sign: true, digits: 0 })} /></Card>
      <Card><div className="stats"><Stat label={t('Result', 'Résultat')} value={money(s.net, { sign: true })} tone={s.net} sub={`${t('before:', 'avant :')} ${money(prev.net, { sign: true })}`} /><Stat label="Trades" value={s.n} sub={`${t('before:', 'avant :')} ${prev.n}`} /><Stat label={t('Win rate', 'Taux de réussite')} value={`${Math.round(s.winRate * 100)} %`} /><Stat label={t('Average R', 'R moyen')} value={`${fx(s.avgR, 2)}R`} tone={s.avgR} /><Stat label={t('Profit factor', 'Facteur de profit')} value={pf(s.profitFactor)} /><Stat label={t('Max drawdown', 'Drawdown max')} value={money(-s.maxDD)} /></div></Card></div>
    <p className="muted small">{t('The coach applies fixed rules to your data, on this device: free, and nothing is sent. It gives no trade idea and no financial advice.', 'Le coach applique des règles fixes à tes données, sur cet appareil : c’est gratuit et rien n’est envoyé. Il ne donne ni idée de trade, ni conseil financier.')}</p>
  </Page>
}
