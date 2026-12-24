import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { CheckCircle2, CircleAlert, OctagonX } from 'lucide-react'
import { useApp } from '../lib/app'
import { activePlan } from '../lib/plans'
import { breakEven, forecast, guard, shared, sizeAudit, type Limit } from '../lib/guard'
import { propStatus } from '../lib/prop'
import { fx, rOf, today } from '../lib/stats'
import type { Account } from '../lib/types'
import { Btn, Card, cx, Field, KeptNum, Meter, Stat, Tag } from '../ui/kit'
import { Lines } from './coach'

/** Everything the page knows about one account, computed once. */
export function useGuard(a: Account | undefined, balance: number) {
  const { data, settings, money, t } = useApp(), day = today()
  return useMemo(() => {
    if (!a) return null
    const trades = data.trades.filter(x => x.accountId === a.id), base = a.prop ? a.balance : balance, p = a.prop && propStatus(a, data.trades, day, data.payouts)
    return { trades, base, g: guard({ trades, everything: data.trades, start: a.balance, balance: base, day, settings, rules: activePlan(data.tplan)?.rules, checkin: data.checkins.find(c => c.date === day), propRoom: p ? p.breach ? 0 : Math.min(p.dailyRoom, p.room) : undefined, money: n => money(n), t }) }
  }, [a, balance, data, settings, money, t, day])
}
type G = NonNullable<ReturnType<typeof useGuard>>
export function Light({ x, name }: { x: G; name: string }) {
  const { t, money, settings } = useApp(), { g } = x, I = { go: CheckCircle2, slow: CircleAlert, stop: OctagonX }[g.light]
  return <Card title={t('Can I trade now?', 'Puis-je trader maintenant ?')} action={<Tag>{name}</Tag>}><div className="stack">
    <div className={cx('light', g.light)} role="status"><I size={34} aria-hidden /><div><strong>{{ go: t('Yes, within your rules', 'Oui, dans tes règles'), slow: t('Yes, but carefully', 'Oui, mais avec prudence'), stop: t('No, stop for today', 'Non, arrête-toi') }[g.light]}</strong><p>{g.light === 'stop' ? t('Protecting your account today is the best trade.', 'Protéger ton compte aujourd’hui est le meilleur trade.') : t(`${money(g.risk)} at most on the next trade.`, `${money(g.risk)} au plus sur le prochain trade.`)}</p></div></div>
    {g.reasons.length > 0 && <Lines list={g.reasons} />}
    <div className="stats"><Stat label={t('Suggested risk', 'Risque conseillé')} value={money(g.risk)} sub={g.light === 'stop' ? undefined : g.factor < 1 ? t(`${fx(g.factor * 100, 0)}% of your usual ${fx(settings.riskPct, 2)}%`, `${fx(g.factor * 100, 0)} % de tes ${fx(settings.riskPct, 2)} % habituels`) : t(`Your usual ${fx(settings.riskPct, 2)}%, within what is left`, `Tes ${fx(settings.riskPct, 2)} % habituels, dans la marge restante`)} /><Stat label={t('Below your peak', 'Sous ton plus haut')} value={`${fx(g.dd.pct, 1)} %`} sub={money(g.dd.money)} /><Stat label={t('Losses in a row', 'Pertes d’affilée')} value={g.run} /><Stat label={t('Risk already open', 'Risque déjà ouvert')} value={money(g.openRisk)} sub={`${g.open.length} ${t('open', g.open.length > 1 ? 'ouverts' : 'ouvert')}`} /></div>
    <p className="muted small">{t('The suggested risk is halved after 3 losses in a row, a bad night, high stress, or 4% below your peak, and cut to a quarter from 8%.', 'Le risque conseillé est divisé par 2 après 3 pertes d’affilée, une mauvaise nuit, un stress élevé ou à 4 % sous ton plus haut, et par 4 à partir de 8 %.')}</p>
  </div></Card>
}
export function Guards({ x }: { x: G }) {
  const { t, money, settings, update } = useApp(), L = x.g.limits, set = (p: { week?: number; month?: number }) => update({ limits: { ...settings.limits, ...p } })
  const bar = (label: string, l?: Limit) => <div><div className="row between small" style={{ marginBottom: 6 }}><span>{label}</span><strong>{l ? `${money(l.lost)} / ${money(l.limit)}` : t('No limit', 'Aucune limite')}</strong></div>{l && <Meter value={l.used} label={label} tone={l.used >= .8 ? 'loss' : l.used >= .5 ? 'warn' : 'gain'} />}</div>
  return <Card title={t('My loss limits', 'Mes limites de perte')}><div className="stack">
    {bar(t('Today', 'Aujourd’hui'), L.day)}{bar(t('This week', 'Cette semaine'), L.week)}{bar(t('This month', 'Ce mois-ci'), L.month)}
    <div className="form"><Field label={t('Weekly limit', 'Limite de la semaine')} hint={t('Often about twice the daily limit. Empty: no limit.', 'Souvent environ 2 fois la limite du jour. Vide : aucune limite.')}><KeptNum min={0} max={100} unit="%" value={settings.limits?.week} onChange={week => set({ week })} /></Field><Field label={t('Monthly limit', 'Limite du mois')} hint={t('The loss after which you stop and review everything.', 'La perte à partir de laquelle tu arrêtes et tu fais le point.')}><KeptNum min={0} max={100} unit="%" value={settings.limits?.month} onChange={month => set({ month })} /></Field></div>
  </div></Card>
}
export function OpenRisk({ x }: { x: G }) {
  const { t, money, editTrade, fmtDate } = useApp(), { g } = x, both = shared(g.open)[0]
  return <Card title={t('Open positions', 'Positions ouvertes')}>{!g.open.length ? <p className="muted">{t('No open trade on this account. Add a trade without a result to follow its risk here.', 'Aucun trade ouvert sur ce compte. Ajoute un trade sans résultat pour suivre son risque ici.')}</p> : <div className="stack">
    <div className="list">{g.open.map(o => <div key={o.id} className="row between"><span><button type="button" className="link" onClick={() => editTrade(o)}>{o.pair}</button> <span className="muted small">{o.direction === 'long' ? 'Long' : 'Short'}, {fmtDate(o.openedAt)}</span></span><span>{!o.stop && <><Tag tone="warn">{t('No stop', 'Sans stop')}</Tag> </>}<strong className="num">{money(o.risk)}</strong></span></div>)}</div>
    <p>{t(`If every stop is hit: ${money(g.openRisk)}, or ${fx(g.openRisk / x.base * 100, 1)}% of the account.`, `Si tous les stops sont touchés : ${money(g.openRisk)}, soit ${fx(g.openRisk / x.base * 100, 1)} % du compte.`)}</p>
    {both && <div className="note warn"><CircleAlert size={17} aria-hidden /><span>{t(`${both.n} positions depend on ${both.currency} (${money(both.risk)} at risk). They can lose together.`, `${both.n} positions dépendent de ${both.currency} (${money(both.risk)} de risque). Elles peuvent perdre en même temps.`)}</span></div>}
  </div>}</Card>
}
export function Habits({ x }: { x: G }) {
  const { t, money, settings } = useApp(), a = sizeAudit(x.trades, x.base, settings.riskPct), e = breakEven(x.trades), P = (n: number) => `${Math.round(n * 100)} %`
  return <div className="grid g2">
    <Card title={t('Do you keep your size?', 'Respectes-tu ta taille ?')}>{!a ? <p className="muted">{t('Add closed trades to see it.', 'Ajoute des trades clôturés pour le voir.')}</p> : <div className="stack"><div className="stats"><Stat label={t('Average risk', 'Risque moyen')} value={`${fx(a.avg, 2)} %`} sub={t(`last ${a.n} trades`, `${a.n} derniers trades`)} /><Stat label={t('Largest risk', 'Plus gros risque')} value={`${fx(a.max, 2)} %`} /></div><Lines list={[
      a.over ? { tone: 'warn', text: t(`${a.over} trades out of ${a.n} were above your ${fx(settings.riskPct, 2)}% per trade.`, `${a.over} trade${a.over > 1 ? 's' : ''} sur ${a.n} au-dessus de tes ${fx(settings.riskPct, 2)} % par trade.`) } : { tone: 'good', text: t('No trade above your risk per trade.', 'Aucun trade au-dessus de ton risque par trade.') },
      a.beyond ? { tone: 'bad', text: t(`${a.beyond} losses went beyond the planned risk and cost ${money(a.extra)} more.`, `${a.beyond} perte${a.beyond > 1 ? 's ont' : ' a'} dépassé le risque prévu, pour ${money(a.extra)} de trop.`) } : { tone: 'good', text: t('Your stops were respected.', 'Tes stops ont été respectés.') }]} /><p className="muted small">{t('Measured against your current reference balance.', 'Mesuré par rapport à ton solde de référence actuel.')}</p></div>}</Card>
    <Card title={t('Win rate you need', 'Le taux de réussite qu’il te faut')}>{!e ? <p className="muted">{t('Needs at least one win and one loss.', 'Il faut au moins un gain et une perte.')}</p> : <div className="stack"><div className="stats"><Stat label={t('Average win ÷ average loss', 'Gain moyen ÷ perte moyenne')} value={fx(e.ratio, 2)} /><Stat label={t('Needed to break even', 'Requis pour être à zéro')} value={P(e.needed)} /><Stat label={t('Yours', 'Le tien')} value={P(e.actual)} tone={e.actual - e.needed} /></div><Lines list={[e.actual >= e.needed ? { tone: 'good', text: t(`You are above it over ${e.n} trades. Keep your winners as large as they are.`, `Tu es au-dessus sur ${e.n} trades. Garde des gains aussi grands.`) } : { tone: 'warn', text: t(`You are below it over ${e.n} trades. Let your winners run further, or be more selective.`, `Tu es en dessous sur ${e.n} trades. Laisse courir tes gains, ou sois plus sélectif.`) }]} /></div>}</Card>
  </div>
}
const LEVELS = [.25, .5, 1, 2, 3], NEED = 20
export function Forecast({ x }: { x: G }) {
  const { t, settings, money } = useApp(), rs = useMemo(() => x.trades.map(rOf).filter((n): n is number => n !== undefined), [x.trades]), mine = settings.riskPct
  const rows = useMemo(() => rs.length < NEED ? [] : [...new Set([...LEVELS, mine])].filter(p => p > 0).sort((a, b) => a - b).map(p => ({ p, f: forecast({ rs, riskPct: p })! })), [rs, mine]), S = (n: number) => `${n > 0 ? '+' : ''}${fx(n * 100, 0)} %`, P = (n: number) => `${Math.round(n * 100)} %`
  return <Card title={t('Your next 100 trades, by risk', 'Tes 100 prochains trades, selon le risque')}>{!rows.length ? <p className="muted">{t(`Available from ${NEED} closed trades on this account. You have ${rs.length}.`, `Disponible à partir de ${NEED} trades clôturés sur ce compte. Tu en as ${rs.length}.`)}</p> : <div className="stack"><p className="muted">{t(`1,000 random replays of your ${rs.length} own results. A simulation, not a promise: it assumes you keep trading the same way.`, `1 000 tirages au hasard parmi tes ${rs.length} propres résultats. C’est une simulation, pas une promesse : elle suppose que tu continues à trader de la même façon.`)}</p>
    <div className="scroll"><table><thead><tr><th>{t('Risk per trade', 'Risque par trade')}</th><th className="r">{t('Middle result', 'Résultat médian')}</th><th className="r">{t('1 in 10 does worse than', '1 fois sur 10, pire que')}</th><th className="r">{t('Falls 10% at some point', 'Chute de 10 % en route')}</th><th className="r">{t('Falls 20% at some point', 'Chute de 20 % en route')}</th></tr></thead><tbody>{rows.map(({ p, f }) => <tr key={p}><td>{fx(p, 2)} % <span className="muted small">{money(x.base * p / 100, { digits: 0 })}</span> {p === mine && <Tag tone="accent">{t('Yours', 'Le tien')}</Tag>}</td><td className="r">{S(f.mid)}</td><td className="r">{S(f.low)}</td><td className="r">{P(f.fall10)}</td><td className="r">{P(f.fall20)}</td></tr>)}</tbody></table></div></div>}</Card>
}
export function KeepRules({ risk, lim }: { risk?: number; lim?: number }) {
  const { t, settings, update, toast } = useApp(); if (!risk || !lim || (risk === settings.riskPct && lim === settings.dailyLossPct)) return null
  return <div className="note"><span style={{ flex: 1 }}>{t('This is a test. Your saved rules have not changed.', 'C’est un essai. Tes règles enregistrées n’ont pas changé.')}</span><Btn className="mini" onClick={() => { update({ riskPct: risk, dailyLossPct: lim }); toast(t('Rules saved for the whole app', 'Règles enregistrées pour toute l’app')) }}>{t('Keep these limits', 'Garder ces limites')}</Btn></div>
}
export const NoAccount = () => { const { t } = useApp(); return <div className="note warn"><CircleAlert size={17} aria-hidden /><span>{t('Create an account to follow your real limits. ', 'Crée un compte pour suivre tes vraies limites. ')}<Link to="/accounts">{t('Accounts', 'Comptes')}</Link></span></div> }
