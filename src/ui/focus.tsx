import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { Target } from 'lucide-react'
import type { Ctx } from '../lib/advisor'
import { useApp } from '../lib/app'
import { GAINED, leakName, leaks, leakTip, progress } from '../lib/leaks'
import { useNews } from '../lib/news'
import { activePlan } from '../lib/plans'
import { fx, nowLocal } from '../lib/stats'
import { Btn, Card, cx, Meter } from './kit'

export function useCtx(): Ctx {
  const { data, settings, t } = useApp(), { events } = useNews(), plan = activePlan(data.tplan)
  return useMemo(() => ({ plan, settings, accounts: data.accounts, trades: data.trades, payouts: data.payouts, events, t }), [plan, settings, data.accounts, data.trades, data.payouts, events, t])
}
/** The habit being worked on, or the most expensive one with a button to start. */
export function FocusCard({ short }: { short?: boolean }) {
  const { t, trades, settings, update, ask, fmtDate, toast } = useApp(), ctx = useCtx(), f = settings.focus, list = useMemo(() => leaks(trades, ctx), [trades, ctx]), p = useMemo(() => f && progress(f.id, f.since, trades, ctx), [f, trades, ctx]), top = list.find(x => !settings.gained?.includes(x.id)) ?? list[0]
  const tip = (id: string) => settings.mistakes.find(m => `m:${m.tag}` === id)?.fix || leakTip(id, t)
  const start = (id: string) => { update({ focus: { id, since: nowLocal() } }); toast(t('Your priority is set', 'Ta priorité est fixée')) }
  const more = short && <Link to="/coach">{t('See the coach', 'Voir le coach')}</Link>
  if (!f || !p) return <Card title={t('My priority with the coach', 'Ma priorité avec le coach')} action={more}>{top ? <div className="stack"><p><strong>{leakName(top.id, t)}</strong> {t(`cost you ${fx(top.lostR, 1)}R over ${top.n} trades. It is the most expensive habit in your journal.`, `t’a coûté ${fx(top.lostR, 1)}R sur ${top.n} trades. C’est l’habitude la plus chère de ton journal.`)}</p><p className="muted">{tip(top.id)}</p><Btn kind="primary" icon={Target} style={{ justifySelf: 'start' }} onClick={() => start(top.id)}>{t('Work on it', 'J’y travaille')}</Btn></div> : <p className="muted">{t('No habit stands out as expensive. The coach needs at least 4 trades showing the same one.', 'Aucune habitude ne ressort comme coûteuse. Le coach a besoin d’au moins 4 trades qui montrent la même.')}</p>}</Card>
  const end = async (won: boolean) => { if (won || await ask(t('Stop working on this habit?', 'Arrêter de travailler cette habitude ?'), t('Its progress starts again from zero if you choose it later.', 'Les progrès repartent de zéro si tu la choisis de nouveau.'), t('Stop', 'Arrêter'))) { update({ focus: undefined, ...(won ? { gained: [...new Set([...(settings.gained ?? []), f.id])] } : {}) }); if (won) toast(t('Well done. Pick the next one.', 'Bravo. Choisis la suivante.')) } }
  return <Card title={t('My priority with the coach', 'Ma priorité avec le coach')} action={more}><div className="stack">
    <div><strong style={{ fontSize: '1.15rem' }}>{leakName(f.id, t)}</strong><p className="muted">{tip(f.id)}</p></div>
    <div><div className="row between small" style={{ marginBottom: 6 }}><span>{t('Trades in a row without it', 'Trades de suite sans la répéter')}</span><strong>{Math.min(p.clean, GAINED)} / {GAINED}</strong></div><Meter value={p.clean / GAINED} tone={p.done ? 'gain' : undefined} label={t('Progress', 'Progrès')} /></div>
    {p.n > 0 && <div className="dots" role="img" aria-label={t(`${p.hits} repeats over ${p.n} trades`, `${p.hits} répétition${p.hits > 1 ? 's' : ''} sur ${p.n} trades`)}>{p.last.map((x, i) => <i key={i} className={cx(x && 'bad')} />)}</div>}
    <p className="small muted">{t(`Since ${fmtDate(f.since)}: `, `Depuis le ${fmtDate(f.since)} : `)}{p.n ? t(`${p.hits} repeats over ${p.n} trades. Before: ${Math.round(p.before * 100)}% of your trades.`, `${p.hits} répétition${p.hits > 1 ? 's' : ''} sur ${p.n} trade${p.n > 1 ? 's' : ''}. Avant : ${Math.round(p.before * 100)} % de tes trades.`) : t(`no closed trade yet. Before: ${Math.round(p.before * 100)}% of your trades.`, `aucun trade clôturé. Avant : ${Math.round(p.before * 100)} % de tes trades.`)}</p>
    {p.done ? <Btn kind="primary" style={{ justifySelf: 'start' }} onClick={() => end(true)}>{t('Habit gained, next one', 'Habitude acquise, suivante')}</Btn> : !short && <Btn style={{ justifySelf: 'start' }} onClick={() => end(false)}>{t('Change my priority', 'Changer de priorité')}</Btn>}
  </div></Card>
}
