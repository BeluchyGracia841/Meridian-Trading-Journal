import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useApp } from '../lib/app'
import { before, between } from '../lib/perf'
import { addDays, isClosed, today } from '../lib/stats'
import { Btn, Card, Empty, Page, Tabs } from '../ui/kit'
import { AccountLines, AccountTable, By, Confidence, Curves, Explorer, Extremes, Figures, Monthly, PlanLines, Rolling, ScoreCard, SessionHeat, Spread } from '../ui/perfviews'
import { Insights, NoTrades } from './workspace'

type View = 'all' | 'accounts' | 'when' | 'mind'
export default function Analytics() {
  const { t, trades, data } = useApp(), [span, setSpan] = useState<'30' | '90' | '365' | 'all'>('all'), [view, setView] = useState<View>('all'), [pair, setPair] = useState(''), [strat, setStrat] = useState(''), now = today()
  const keep = useMemo(() => (l: typeof trades) => l.filter(x => (!pair || x.pair === pair) && (!strat || x.strategyId === strat)), [pair, strat]), from = span === 'all' ? '' : addDays(now, 1 - Number(span))
  const mine = useMemo(() => keep(trades), [trades, keep]), ts = useMemo(() => from ? mine.filter(x => x.openedAt && (x.closedAt || x.openedAt).slice(0, 10) >= from) : mine, [mine, from]), prev = useMemo(() => from ? between(mine, ...before(from, now)) : undefined, [mine, from, now])
  const every = useMemo(() => { const l = keep(data.trades); return from ? between(l, from, now) : l }, [data.trades, keep, from, now]), pairs = useMemo(() => [...new Set(trades.map(x => x.pair))].sort(), [trades]), any = trades.some(isClosed)
  return <Page title={t('Analytics', 'Analyses')} lead={t('Find what works, then do more of it.', 'Trouve ce qui marche, puis répète-le.')} actions={<Tabs label={t('Period', 'Période')} value={span} onChange={setSpan} items={[['30', t('30 days', '30 jours')], ['90', t('90 days', '90 jours')], ['365', t('1 year', '1 an')], ['all', t('All', 'Tout')]]} />}>{!any ? <NoTrades /> : <>
    <div className="row"><Tabs label={t('Topic', 'Sujet')} value={view} onChange={setView} items={[['all', t('Performance', 'Performance')], ['accounts', t('Accounts', 'Comptes')], ['when', t('Timing', 'Moments')], ['mind', t('Behaviour', 'Comportement')]]} />
      <select style={{ width: 'auto' }} aria-label={t('Market', 'Marché')} value={pair} onChange={e => setPair(e.target.value)}><option value="">{t('Any market', 'Tout marché')}</option>{pairs.map(p => <option key={p}>{p}</option>)}</select>
      <select style={{ width: 'auto' }} aria-label={t('Strategy', 'Stratégie')} value={strat} onChange={e => setStrat(e.target.value)}><option value="">{t('Any strategy', 'Toute stratégie')}</option>{data.strategies.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select></div>
    {!(view === 'accounts' ? every : ts).some(isClosed) ? <Empty title={t('No closed trade here', 'Aucun trade clôturé ici')} body={t('Choose a longer period or remove a filter.', 'Choisis une période plus longue ou enlève un filtre.')} action={<Btn onClick={() => { setSpan('all'); setPair(''); setStrat('') }}>{t('Show everything', 'Tout afficher')}</Btn>} />
      : view === 'all' ? <><Figures ts={ts} prev={prev} /><ScoreCard ts={ts} /><Curves ts={ts} /><Monthly ts={ts} /><Rolling ts={ts} /><Explorer ts={ts} /><div className="grid g2"><Spread ts={ts} /><By ts={ts} dim="direction" /></div><Extremes ts={ts} /><Card title={t('What your trades say', 'Ce que disent tes trades')}><Insights trades={ts} /></Card></>
      : view === 'accounts' ? <><AccountLines ts={every} /><AccountTable ts={every} /><By ts={every} dim="account" /><p className="muted">{t('All your accounts are shown here, whatever the account chosen at the top. ', 'Tous tes comptes sont affichés ici, quel que soit le compte choisi en haut. ')}<Link to="/accounts">{t('Manage my accounts', 'Gérer mes comptes')}</Link></p></>
      : view === 'when' ? <><SessionHeat ts={ts} /><div className="grid g2"><By ts={ts} dim="hour" max={24} hint={t('Hour of entry, in your local time.', 'Heure d’entrée, à ton heure locale.')} /><By ts={ts} dim="weekday" /></div><div className="grid g2"><By ts={ts} dim="length" hint={t('Shows whether you leave too soon or hold too long.', 'Montre si tu sors trop tôt ou si tu gardes trop longtemps.')} /><By ts={ts} dim="rank" hint={t('If later trades lose, fewer trades per day would help you.', 'Si les trades suivants perdent, moins de trades par jour t’aiderait.')} /></div></>
      : <><PlanLines ts={ts} /><div className="grid g2"><By ts={ts} dim="emotion" /><By ts={ts} dim="mistake" /></div><div className="grid g2"><By ts={ts} dim="grade" /><By ts={ts} dim="exit" /></div><Confidence ts={ts} /></>}
  </>}</Page>
}
