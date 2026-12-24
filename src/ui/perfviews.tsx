import { useMemo, useState } from 'react'
import { useApp } from '../lib/app'
import { breakdown, dimName, months, rolling, running, score, type Dim, type DimCtx, type ScorePart } from '../lib/perf'
import { closedSorted, computeStats, equityCurve, fx, groupBy, isClosed, mean, rBuckets, rOf, weekday, type Group } from '../lib/stats'
import type { Trade } from '../lib/types'
import { GroupTable, pf, useWeekdays } from '../pages/workspace'
import { Bars, Columns, Heat, LineChart, MultiLine } from './charts'
import { OutcomeTag, SESSIONS } from './Editor'
import { Card, Meter, Money, Stat, Tabs, Tag } from './kit'

/* Blocks shared by the analytics and report pages. */
export function useDims(): DimCtx { const { data, t } = useApp(), weekdays = useWeekdays('long'); return useMemo(() => ({ accounts: data.accounts, strategies: data.strategies, weekdays, t }), [data.accounts, data.strategies, weekdays, t]) }
const few = (g: Group[], n: number) => g.length > n ? [...g.slice(0, Math.ceil(n / 2)), ...g.slice(-Math.floor(n / 2))] : g
export function Figures({ ts, prev }: { ts: Trade[]; prev?: Trade[] }) {
  const { t, money } = useApp(), s = computeStats(ts), p = prev?.some(isClosed) ? computeStats(prev) : null
  const was = (now: number, old: number | undefined, f: (n: number) => string, flat = 0) => old === undefined ? undefined : `${Math.abs(now - old) <= flat ? '=' : now > old ? '▲' : '▼'} ${t('before', 'avant')} ${f(old)}`, P = (n: number) => `${Math.round(n * 100)} %`, R = (n: number) => `${fx(n, 2)}R`
  return <Card><div className="stats">
    <Stat label={t('Net result', 'Résultat net')} value={money(s.net, { sign: true })} tone={s.net} sub={was(s.net, p?.net, n => money(n, { sign: true }))} /><Stat label={t('Expectancy per trade', 'Espérance par trade')} value={money(s.expectancy, { sign: true })} tone={s.expectancy} sub={p ? was(s.avgR, p.avgR, R) : R(s.avgR)} />
    <Stat label={t('Win rate', 'Taux de réussite')} value={P(s.winRate)} sub={p ? was(s.winRate, p.winRate, P) : `${s.n} trades`} /><Stat label={t('Profit factor', 'Facteur de profit')} value={pf(s.profitFactor)} sub={was(s.profitFactor, p?.profitFactor, pf)} />
    <Stat label={t('Trades', 'Trades')} value={s.n} sub={p ? was(s.n, p.n, String) : t(`${s.days} days traded`, `${s.days} jours tradés`)} /><Stat label={t('Average win', 'Gain moyen')} value={money(s.avgWin)} sub={was(s.avgWin, p?.avgWin, n => money(n))} /><Stat label={t('Average loss', 'Perte moyenne')} value={money(s.avgLoss)} sub={was(s.avgLoss, p?.avgLoss, n => money(n))} />
    <Stat label={t('Max drawdown', 'Drawdown max')} value={money(-s.maxDD)} sub={was(-s.maxDD, p ? -p.maxDD : undefined, n => money(n))} /><Stat label={t('Longest streaks', 'Plus longues séries')} value={`${s.winStreak} / ${s.lossStreak}`} sub={t('wins / losses', 'gains / pertes')} /><Stat label={t('Sharpe, annualised', 'Sharpe annualisé')} value={s.days < 20 ? '–' : fx(s.sharpe, 2)} sub={s.days < 20 ? t('needs 20 trading days', 'dès 20 jours de trading') : t('on trading days', 'sur jours tradés')} />
  </div>{p && <p className="muted small" style={{ marginTop: 14 }}>{t('▲ ▼ compare with the period of the same length just before.', '▲ ▼ comparent avec la période de même durée juste avant.')}</p>}</Card>
}
export function Curves({ ts }: { ts: Trade[] }) {
  const { t, money, fmtDate } = useApp(), c = useMemo(() => equityCurve(ts), [ts])
  return <div className="grid g2"><Card title={t('Cumulative result', 'Résultat cumulé')}><LineChart zero label={t('Cumulative result', 'Résultat cumulé')} fmt={n => money(n, { digits: 0 })} points={c.map(x => ({ x: fmtDate(x.day), y: x.equity, note: <span>{t('Day', 'Jour')} {money(x.pnl, { sign: true })}</span> }))} /></Card><Card title={t('Drawdown: distance from the peak', 'Drawdown : distance au plus haut')}><LineChart zero tone="loss" label={t('Drawdown', 'Drawdown')} fmt={n => money(n, { digits: 0 })} points={c.map(x => ({ x: fmtDate(x.day), y: x.dd }))} /></Card></div>
}
export function Monthly({ ts }: { ts: Trade[] }) {
  const { t, money, fmtDate } = useApp(), m = months(ts).slice(-12), good = m.filter(x => x.net > 0).length
  return <Card title={t('Result by month', 'Résultat par mois')} action={<span className="muted small">{t(`${good} winning out of ${m.length}`, `${good} gagnant${good > 1 ? 's' : ''} sur ${m.length}`)}</span>}><Columns show height={230} label={t('Result by month', 'Résultat par mois')} fmt={n => money(n, { sign: true, digits: 0 })} data={m.map(x => ({ label: fmtDate(`${x.key}-01`, { month: 'short', year: '2-digit' }), value: x.net, sub: `${x.n} trades` }))} /></Card>
}
/** One aspect, as bars. Nothing is drawn when the trades do not say it. */
export function By({ ts, dim, max = 12, hint }: { ts: Trade[]; dim: Dim; max?: number; hint?: string }) {
  const { t, money } = useApp(), c = useDims(), all = useMemo(() => breakdown(ts, dim, c), [ts, dim, c]), g = few(all, max)
  return <Card title={dimName(dim, t)}>{!g.length ? <p className="muted">{t('Fill this in on your trades to see the chart.', 'Remplis cette case dans tes trades pour voir le graphique.')}</p> : <div className="stack"><Bars data={g.map(x => ({ label: x.key, value: x.net, sub: `${x.n} trade${x.n > 1 ? 's' : ''} · ${Math.round(x.winRate * 100)} % · ${fx(x.avgR, 2)}R` }))} fmt={n => money(n, { sign: true, digits: 0 })} />{all.length > g.length && <p className="muted small">{t(`The ${g.length} strongest and weakest of ${all.length}.`, `Les ${g.length} plus forts et plus faibles sur ${all.length}.`)}</p>}{hint && <p className="muted small">{hint}</p>}</div>}</Card>
}
export function Explorer({ ts }: { ts: Trade[] }) {
  const { t, money } = useApp(), c = useDims(), [dim, setDim] = useState<Dim>('pair'), [mode, setMode] = useState<'chart' | 'table'>('chart'), g = useMemo(() => breakdown(ts, dim, c), [ts, dim, c])
  const all: Dim[] = ['pair', 'strategy', 'account', 'session', 'direction', 'weekday', 'hour', 'month', 'length', 'rank', 'plan', 'grade', 'exit', 'emotion', 'mistake']
  return <Card title={t('Where the result comes from', 'D’où vient le résultat')} action={<div className="row"><select style={{ width: 'auto' }} aria-label={t('Group by', 'Grouper par')} value={dim} onChange={e => setDim(e.target.value as Dim)}>{all.map(d => <option key={d} value={d}>{dimName(d, t)}</option>)}</select><Tabs label={t('View', 'Vue')} value={mode} onChange={setMode} items={[['chart', t('Chart', 'Graphique')], ['table', t('Table', 'Tableau')]]} /></div>}>{!g.length ? <p className="muted">{t('Your trades do not hold this information yet.', 'Tes trades ne contiennent pas encore cette information.')}</p> : mode === 'chart' ? <Bars data={g.map(x => ({ label: x.key, value: x.net, sub: `${x.n} trades · ${Math.round(x.winRate * 100)} %` }))} fmt={n => money(n, { sign: true })} /> : <GroupTable groups={g} label={dimName(dim, t)} />}</Card>
}
export function SessionHeat({ ts }: { ts: Trade[] }) {
  const { t, money } = useApp(), wd = useWeekdays(), cells = useMemo(() => { const m = new Map<string, { v: number; n: number }>(); for (const x of closedSorted(ts)) { const k = `${SESSIONS.indexOf(x.session)}-${weekday(x)}`, c = m.get(k) ?? { v: 0, n: 0 }; c.v += x.pnl!; c.n++; m.set(k, c) } return m }, [ts])
  return <Card title={t('Result by session and day', 'Résultat par session et par jour')}><Heat rows={SESSIONS.slice(0, ts.some(x => x.session === 'Off-hours') ? 4 : 3).map(x => x === 'Off-hours' ? t('Off-hours', 'Hors session') : x)} cols={wd.slice(0, ts.some(x => weekday(x) > 4) ? 7 : 5)} cell={(r, c) => cells.get(`${r}-${c}`)} fmt={n => money(n, { digits: 0 })} /></Card>
}
export function Spread({ ts }: { ts: Trade[] }) { const { t } = useApp(); return <Card title={t('Distribution in R', 'Répartition en R')}><Columns counts height={230} label={t('Number of trades by R multiple', 'Nombre de trades par multiple de R')} fmt={n => `${n} trades`} data={rBuckets(ts).map(b => ({ label: b.label, value: b.n, negative: b.negative }))} /></Card> }
export function Extremes({ ts, n = 5 }: { ts: Trade[]; n?: number }) {
  const { t, editTrade, fmtDate } = useApp(), l = ts.filter(isClosed).sort((a, b) => b.pnl - a.pnl), list = (title: string, x: Trade[]) => <Card title={title}>{x.length ? <div className="list">{x.map(o => <div key={o.id} className="row between"><span><button type="button" className="link" onClick={() => editTrade(o)}>{o.pair}</button> <span className="muted small">{fmtDate(o.openedAt)}{rOf(o) !== undefined && `, ${fx(rOf(o)!, 2)}R`}</span></span><span className="row"><OutcomeTag trade={o} /><Money n={o.pnl!} /></span></div>)}</div> : <p className="muted">{t('None in this period.', 'Aucun sur cette période.')}</p>}</Card>
  return <div className="grid g2">{list(t('Best trades', 'Meilleurs trades'), l.filter(x => x.pnl > 0).slice(0, n))}{list(t('Worst trades', 'Pires trades'), l.filter(x => x.pnl < 0).slice(-n).reverse())}</div>
}
const WINDOW = 20
export function Rolling({ ts }: { ts: Trade[] }) {
  const { t, fmtDate } = useApp(), l = useMemo(() => rolling(ts, WINDOW), [ts])
  const chart = (title: string, pts: number[], fmt: (n: number) => string) => <Card title={title}>{l.length < 2 ? <p className="muted">{t(`Appears after ${WINDOW + 1} closed trades.`, `Apparaît après ${WINDOW + 1} trades clôturés.`)}</p> : <LineChart zero label={title} fmt={fmt} points={l.map((x, i) => ({ x: fmtDate(x.day), y: pts[i] }))} />}</Card>
  return <div className="grid g2">{chart(t(`Win rate over your last ${WINDOW} trades`, `Taux de réussite sur tes ${WINDOW} derniers trades`), l.map(x => x.win * 100), n => `${Math.round(n)} %`)}{chart(t(`Average R over your last ${WINDOW} trades`, `R moyen sur tes ${WINDOW} derniers trades`), l.map(x => x.r), n => `${fx(n, 1)}R`)}</div>
}
export function PlanLines({ ts }: { ts: Trade[] }) {
  const { t, fmtDate } = useApp(), series = useMemo(() => ([[t('In the plan', 'Dans le plan'), true], [t('Outside the plan', 'Hors plan'), false]] as const).map(([name, v]) => ({ name, points: running(ts.filter(x => x.followedPlan === v), x => rOf(x) ?? 0) })).filter(s => s.points.length), [ts, t])
  return <Card title={t('Your plan, or your impulses?', 'Ton plan, ou tes impulsions ?')}>{!series.length ? <p className="muted">{t('Answer “Did you follow your plan?” on your trades to see this chart.', 'Réponds à « As-tu suivi ton plan ? » dans tes trades pour voir ce graphique.')}</p> : <div className="stack"><MultiLine series={series} label={t('Cumulative R in and outside the plan', 'R cumulé dans le plan et hors plan')} fmt={n => `${fx(n, 1)}R`} date={fmtDate} /><p className="muted small">{t('Cumulative result in R, so that account sizes do not matter.', 'Résultat cumulé en R, pour que la taille des comptes ne compte pas.')}</p></div>}</Card>
}
export function ScoreCard({ ts }: { ts: Trade[] }) {
  const { t } = useApp(), s = useMemo(() => score(ts), [ts]), P = (n: number) => `${Math.round(n * 100)} %`
  const text = (p: ScorePart): [string, string, string] => ({
    profit: [t('Profitability', 'Rentabilité'), t(`${fx(p.raw, 2)} earned for 1 lost`, `${fx(p.raw, 2)} gagné pour 1 perdu`), t('Cut the market or strategy that costs you the most.', 'Écarte le marché ou la stratégie qui te coûte le plus.')], ratio: [t('Size of the wins', 'Taille des gains'), t(`average win ${fx(p.raw, 2)}× the average loss`, `gain moyen ${fx(p.raw, 2)}× la perte moyenne`), t('Let your winners reach the target.', 'Laisse tes gagnants aller jusqu’à l’objectif.')],
    win: [t('Accuracy', 'Précision'), t(`${P(p.raw)} of winners`, `${P(p.raw)} de gagnants`), t('Keep only your A setups for two weeks.', 'Garde seulement tes setups A pendant deux semaines.')], steady: [t('Consistency', 'Régularité'), t(`best day: ${P(Math.min(p.raw, 1))} of the profit`, `meilleur jour : ${P(Math.min(p.raw, 1))} du profit`), t('Aim for the same risk every day, not for one big day.', 'Vise le même risque chaque jour, pas une grosse journée.')],
    protect: [t('Protection', 'Protection'), t(`result worth ${fx(p.raw, 1)}× the worst fall`, `résultat égal à ${fx(p.raw, 1)}× la pire chute`), t('Cut your size as soon as you leave your peak.', 'Réduis ta taille dès que tu quittes ton plus haut.')], plan: [t('Discipline', 'Discipline'), t(`plan followed ${P(p.raw)} of the time`, `plan suivi ${P(p.raw)} du temps`), t('Read your plan before each session.', 'Relis ton plan avant chaque séance.')] })[p.id] as [string, string, string]
  if (!s) return <Card title={t('Your trader profile', 'Ton profil de trader')}><p className="muted">{t('Appears from 10 closed trades.', 'Apparaît à partir de 10 trades clôturés.')}</p></Card>
  const low = [...s.parts].sort((a, b) => a.value - b.value)[0], tone = (v: number) => v >= 65 ? 'gain' as const : v >= 40 ? 'warn' as const : 'loss' as const
  return <Card title={t('Your trader profile', 'Ton profil de trader')} action={<Tag tone={tone(s.total)}>{s.total} / 100</Tag>}><div className="stack"><div className="scores">{s.parts.map(p => { const [n, d] = text(p); return <div key={p.id}><div className="row between small"><strong>{n}</strong><span className="num">{p.value}</span></div><Meter value={p.value / 100} tone={tone(p.value)} label={n} /><small className="muted">{d}</small></div> })}</div>
    {low.value < 65 ? <p>{t('To work on first: ', 'À travailler en premier : ')}<strong>{text(low)[0].toLowerCase()}</strong>. {text(low)[2]}</p> : <p>{t('No weak point stands out. Keep doing the same thing.', 'Aucun point faible ne ressort. Continue pareil.')}</p>}<p className="muted small">{t('Marks from 0 to 100 on fixed scales, computed from your trades. A guide, not a judgement.', 'Notes de 0 à 100 sur des échelles fixes, calculées sur tes trades. Un repère, pas un jugement.')}</p></div></Card>
}
/** Growth of each account in % of its starting balance, so that a small and a large one can be compared. */
export function AccountLines({ ts, ids }: { ts: Trade[]; ids?: string[] }) {
  const { t, data, fmtDate } = useApp(), all = useMemo(() => data.accounts.filter(a => !ids || ids.includes(a.id)).map(a => ({ a, n: ts.filter(x => x.accountId === a.id && isClosed(x)).length })).filter(x => x.n).sort((x, y) => y.n - x.n), [data.accounts, ts, ids]), shown = all.slice(0, 6)
  if (!shown.length) return null
  return <Card title={t('Growth of each account', 'Progression de chaque compte')}><div className="stack"><MultiLine label={t('Growth of each account in percent', 'Progression de chaque compte en pourcentage')} fmt={n => `${fx(n, 1)} %`} date={fmtDate} series={shown.map(({ a }) => ({ name: a.name, points: running(ts.filter(x => x.accountId === a.id), x => x.pnl! / a.balance * 100) }))} /><p className="muted small">{t('Trading result in % of the starting balance.', 'Résultat du trading en % du solde initial.')}{all.length > shown.length && t(` The ${shown.length} most active accounts out of ${all.length}.`, ` Les ${shown.length} comptes les plus actifs sur ${all.length}.`)}</p></div></Card>
}
export function AccountTable({ ts }: { ts: Trade[] }) {
  const { t, data, money } = useApp(), rows = data.accounts.map(a => ({ a, s: computeStats(ts.filter(x => x.accountId === a.id)) })).filter(x => x.s.n).sort((x, y) => y.s.net / y.a.balance - x.s.net / x.a.balance)
  return <Card title={t('Account by account', 'Compte par compte')}><div className="scroll"><table><thead><tr><th>{t('Account', 'Compte')}</th><th className="r">{t('Trades', 'Trades')}</th><th className="r">{t('Win rate', 'Réussite')}</th><th className="r">{t('Avg R', 'R moyen')}</th><th className="r">PF</th><th className="r">{t('Drawdown', 'Drawdown')}</th><th className="r">{t('Growth', 'Progression')}</th><th className="r">P&L</th></tr></thead><tbody>{rows.map(({ a, s }) => <tr key={a.id}><td>{a.name}</td><td className="r">{s.n}</td><td className="r">{Math.round(s.winRate * 100)} %</td><td className="r">{fx(s.avgR, 2)}</td><td className="r">{pf(s.profitFactor)}</td><td className="r">{money(-s.maxDD, { digits: 0 })}</td><td className="r">{fx(s.net / a.balance * 100, 1)} %</td><td className="r"><Money n={s.net} /></td></tr>)}</tbody></table></div></Card>
}
export function Confidence({ ts }: { ts: Trade[] }) {
  const { t } = useApp(), g = groupBy(ts, x => x.confidence ? String(x.confidence) : undefined).sort((a, b) => a.key.localeCompare(b.key)), r = (k: string) => mean(ts.filter(x => String(x.confidence) === k).map(rOf).filter((n): n is number => n !== undefined))
  return <Card title={t('Does your confidence help you?', 'Ta confiance t’aide-t-elle ?')}>{!g.length ? <p className="muted">{t('Rate your confidence from 1 to 5 on your trades to see it.', 'Note ta confiance de 1 à 5 dans tes trades pour le voir.')}</p> : <Bars data={g.map(x => ({ label: t(`Confidence ${x.key}`, `Confiance ${x.key}`), value: r(x.key), sub: `${x.n} trades` }))} fmt={n => `${fx(n, 2)}R`} />}</Card>
}
