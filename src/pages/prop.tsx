import { useMemo, useState } from 'react'
import { AlertTriangle, CheckCircle2, Pencil, Plus, RotateCcw, Wallet } from 'lucide-react'
import { useApp } from '../lib/app'
import { save } from '../lib/db'
import { bestRisk, nextPhase, propAlerts, propPlan, propStatus, propTotals, RULE0 } from '../lib/prop'
import { closedSorted, equityCurve, fx, nowLocal, rOf, sum, today } from '../lib/stats'
import type { Account, Payout } from '../lib/types'
import { LineChart } from '../ui/charts'
import { AccountForm, PayoutForm, usePhases } from '../ui/forms'
import { Btn, Card, Empty, Meter, Money, Page, Stat, Tabs, Tag } from '../ui/kit'

type Form = { initial: Partial<Account>; title: string; from?: Account }
type View = 'challenge' | 'funded' | 'ended'
const roomTone = (left: number, all: number) => left <= all * .2 ? 'loss' as const : left <= all * .5 ? 'warn' as const : 'gain' as const

export function Prop() {
  const { t, data, db, money, fmtDate, toast } = useApp(), day = today(), PHASE = usePhases()
  const [form, setForm] = useState<Form | null>(null), [pay, setPay] = useState<Partial<Payout> | null>(null), [pick, setPick] = useState<View | null>(null)
  const all = data.accounts.filter(a => a.prop), live = all.filter(a => !a.archived), ended = all.filter(a => a.archived), tot = propTotals(all, data.payouts)
  const groups: Record<View, Account[]> = { challenge: live.filter(a => a.prop!.phase !== 'funded'), funded: live.filter(a => a.prop!.phase === 'funded'), ended }
  const view: View = pick ?? (groups.challenge.length || !groups.funded.length ? 'challenge' : 'funded'), funded = groups.funded
  const add = () => setForm({ initial: { kind: 'prop', name: '', balance: 100000, prop: { ...RULE0, start: day } }, title: t('Add a challenge', 'Ajouter un challenge') })
  const close = async (a: Account, result: 'passed' | 'failed') => save(db, 'accounts', { ...a, archived: true, ended: { result, day } })
  const again = (a: Account) => {
    // A new attempt starts from the first phase of the same challenge.
    let r = a; for (let i = 0; i < 9 && r.fromId; i++) r = all.find(x => x.id === r.fromId) ?? { ...r, fromId: undefined }
    setForm({ initial: { kind: 'prop', name: r.name, broker: r.broker, balance: r.balance, prop: { ...r.prop!, start: day } }, title: t('New attempt', 'Nouvelle tentative') })
  }
  const saved = async (a: Account, from?: Account) => {
    if (from) {
      await close(from, 'passed')
      const followers = data.accounts.filter(x => x.copyFrom === from.id && x.id !== a.id)
      if (followers.length) await save(db, 'accounts', followers.map(x => ({ ...x, copyFrom: a.id })))
    }
    setPick(a.prop?.phase === 'funded' ? 'funded' : 'challenge')
  }
  const cards = groups[view]
  return <Page title={t('Prop firm manager', 'Gestion des prop firms')} lead={t('How far from the target, and how close to the line.', 'À quelle distance de l’objectif, et de la limite.')} actions={<Btn kind="primary" icon={Plus} onClick={add}>{t('Add a challenge', 'Ajouter un challenge')}</Btn>}>
    {!all.length ? <Empty title={t('No challenge yet', 'Aucun challenge')} body={t('Add your first challenge with the rules of your firm. Meridian then tells you how much you can risk each day.', 'Ajoute ton premier challenge avec les règles de ta firme. Meridian te dira ensuite combien tu peux risquer chaque jour.')} action={<Btn kind="primary" icon={Plus} onClick={add}>{t('Add a challenge', 'Ajouter un challenge')}</Btn>} /> : <>
      <Card title={t('All your challenges', 'Tous tes challenges')}><div className="stats">
        <Stat label={t('Challenges bought', 'Challenges achetés')} value={tot.bought} sub={t(`${groups.challenge.length} in progress`, `${groups.challenge.length} en cours`)} />
        <Stat label={t('Funded capital', 'Capital financé')} value={money(sum(funded.map(a => a.balance)))} sub={t(`${funded.length} account${funded.length === 1 ? '' : 's'}`, `${funded.length} compte${funded.length > 1 ? 's' : ''}`)} />
        <Stat label={t('Success rate', 'Taux de réussite')} value={tot.rate === null ? '–' : `${Math.round(tot.rate * 100)} %`} sub={tot.rate === null ? t('no finished challenge', 'aucun challenge terminé') : t('funded, out of finished', 'financés, sur les terminés')} />
        <Stat label={t('Fees paid', 'Frais payés')} value={money(tot.fees)} />
        <Stat label={t('Payouts received', 'Retraits reçus')} value={money(tot.paid)} />
        <Stat label={t('Net', 'Bilan net')} value={money(tot.paid - tot.fees, { sign: true })} tone={tot.paid - tot.fees} />
      </div>
        {tot.firms.length > 1 && <div className="scroll" style={{ marginTop: 18 }}><table><thead><tr><th>{t('Firm', 'Firme')}</th><th className="r">Challenges</th><th className="r">{t('Funded', 'Financés')}</th><th className="r">{t('Lost', 'Perdus')}</th><th className="r">{t('Fees', 'Frais')}</th><th className="r">{t('Payouts', 'Retraits')}</th><th className="r">{t('Net', 'Bilan net')}</th></tr></thead><tbody>{tot.firms.map(f => <tr key={f.firm}><td><strong>{f.firm}</strong></td><td className="r">{f.bought}</td><td className="r">{f.funded}</td><td className="r">{f.lost}</td><td className="r">{money(f.fees)}</td><td className="r">{money(f.paid)}</td><td className="r"><Money n={f.paid - f.fees} /></td></tr>)}</tbody></table></div>}
      </Card>
      {live.length > 1 && <Today accounts={live} />}
      <div className="row"><Tabs<View> label={t('Show', 'Afficher')} value={view} onChange={setPick} items={[['challenge', `Challenges (${groups.challenge.length})`], ['funded', `${t('Funded', 'Financés')} (${funded.length})`], ['ended', `${t('Finished', 'Terminés')} (${ended.length})`]]} /></div>
      {view !== 'ended' ? cards.length ? cards.map(a => <PropCard key={a.id} a={a} onEdit={() => setForm({ initial: a, title: t('Edit the account', 'Modifier le compte') })} onNext={() => setForm({ initial: nextPhase(a, day, t)!, title: t('Move to the next phase', 'Passer à la phase suivante'), from: a })} onLost={async () => { await close(a, 'failed'); toast(t('Moved to Finished', 'Déplacé dans Terminés')) }} onPay={amount => setPay({ date: day, kind: 'payout', status: 'pending', accountId: a.id, amount: amount || undefined })} />) : <Empty title={view === 'funded' ? t('No funded account yet', 'Aucun compte financé') : t('No challenge in progress', 'Aucun challenge en cours')} body={view === 'funded' ? t('When a challenge is passed, move it to the next phase from its card.', 'Quand un challenge est réussi, passe-le à la phase suivante depuis sa fiche.') : t('Add a challenge to follow its rules here.', 'Ajoute un challenge pour suivre ses règles ici.')} />
        : !ended.length ? <Empty title={t('Nothing finished', 'Rien de terminé')} body={t('Passed and lost phases are kept here.', 'Les phases réussies et perdues sont gardées ici.')} /> : <Card><div className="scroll"><table><thead><tr><th>{t('Account', 'Compte')}</th><th>Phase</th><th>{t('Result', 'Résultat')}</th><th>{t('Ended', 'Fin')}</th><th className="r">Trades</th><th className="r">Profit</th><th /></tr></thead><tbody>{[...ended].sort((a, b) => (b.ended?.day ?? '').localeCompare(a.ended?.day ?? '')).map(a => { const s = propStatus(a, data.trades, day, data.payouts); return <tr key={a.id}><td><strong>{a.name}</strong><div className="muted small">{a.prop!.firm}</div></td><td>{PHASE[a.prop!.phase]}</td><td><Tag tone={a.ended?.result === 'passed' ? 'gain' : a.ended?.result === 'failed' ? 'loss' : undefined}>{a.ended?.result === 'passed' ? t('Passed', 'Réussi') : a.ended?.result === 'failed' ? t('Lost', 'Perdu') : t('Archived', 'Archivé')}</Tag></td><td>{a.ended ? fmtDate(a.ended.day, { dateStyle: 'medium' }) : '–'}</td><td className="r">{data.trades.filter(x => x.accountId === a.id).length}</td><td className="r"><Money n={s.earned} /></td><td className="r"><div className="row" style={{ justifyContent: 'flex-end', flexWrap: 'nowrap' }}>{a.ended?.result !== 'passed' && <Btn icon={RotateCcw} onClick={() => again(a)}>{t('Try again', 'Recommencer')}</Btn>}<Btn kind="quiet" onClick={() => { const { ended: _e, ...rest } = a; void save(db, 'accounts', { ...rest, archived: false }) }}>{t('Reopen', 'Rouvrir')}</Btn></div></td></tr> })}</tbody></table></div></Card>}
      <p className="muted small">{t('Calculated from closed trades and your local calendar day. Your firm may count floating losses and use another reset time, so its dashboard always has the last word.', 'Calculé sur les trades clôturés et ton jour local. Ta firme peut compter les pertes flottantes et changer de jour à une autre heure : son tableau de bord fait toujours foi.')}</p>
    </>}
    {form && <AccountForm initial={form.initial} title={form.title} onClose={() => setForm(null)} onSaved={a => saved(a, form.from)} />}
    {pay && <PayoutForm initial={pay} onClose={() => setPay(null)} />}
  </Page>
}

/** Every live account on one screen, for the morning. */
function Today({ accounts }: { accounts: Account[] }) {
  const { t, data, money, settings } = useApp(), day = today(), PHASE = usePhases()
  const rows = accounts.map(a => { const s = propStatus(a, data.trades, day, data.payouts); return { a, s, p: propPlan(a, s, settings, day, data.payouts) } }).sort((x, y) => x.p.left / x.a.balance - y.p.left / y.a.balance)
  return <Card title={t('Today, account by account', 'Aujourd’hui, compte par compte')}><div className="scroll"><table><thead><tr><th>{t('Account', 'Compte')}</th><th>Phase</th><th className="r">{t('Today', 'Aujourd’hui')}</th><th className="r">{t('Can still lose', 'Perte encore possible')}</th><th className="r">{t('Advised risk', 'Risque conseillé')}</th><th className="r">{t('To the target', 'Reste à gagner')}</th></tr></thead><tbody>{rows.map(({ a, s, p }) => <tr key={a.id}><td><strong>{a.name}</strong><div className="muted small">{a.prop!.firm}</div></td><td>{PHASE[a.prop!.phase]}</td><td className="r"><Money n={s.todayPnl} /></td><td className="r">{s.breach ? <Tag tone="loss">{t('Rule broken', 'Règle enfreinte')}</Tag> : <Tag tone={roomTone(p.left, Math.min(s.dailyLimit || Infinity, s.maxLoss))}>{money(p.left)}</Tag>}</td><td className="r"><strong>{s.state === 'passed' ? t('Stop', 'Stop') : money(p.risk)}</strong></td><td className="r">{s.target ? s.targetHit ? t('Reached', 'Atteint') : money(p.missing) : '–'}</td></tr>)}</tbody></table></div></Card>
}

function PropCard({ a, onEdit, onNext, onLost, onPay }: { a: Account; onEdit: () => void; onNext: () => void; onLost: () => void; onPay: (amount: number) => void }) {
  const { t, data, money, fmtDate, settings, ask } = useApp(), day = today(), PHASE = usePhases(), [open, setOpen] = useState(false)
  const s = propStatus(a, data.trades, day, data.payouts), r = a.prop!, p = propPlan(a, s, settings, day, data.payouts), alerts = propAlerts(a, s, p, data.trades, nowLocal(), t, n => money(n)), funded = r.phase === 'funded'
  const line = (label: string, used: number, text: string, tone: 'gain' | 'loss' | 'warn') => <div key={label}><div className="row between small" style={{ marginBottom: 5 }}><span>{label}</span><span className="num">{text}</span></div><Meter label={label} value={used} tone={tone} /></div>, danger = (u: number) => u >= .8 ? 'loss' as const : u >= .5 ? 'warn' as const : 'gain' as const
  const dayUsed = s.dailyLimit ? Math.max(0, -s.todayPnl) / s.dailyLimit : 0, ddUsed = s.maxLoss ? Math.max(0, 1 - s.room / s.maxLoss) : 0
  const rules = [r.trailing && (r.lock ? t('Trailing loss, stops at the start', 'Perte trailing, bloquée au départ') : t('Trailing loss', 'Perte trailing')), r.maxLots && `${r.maxLots} lots max`, r.newsMinutes && t(`No trade ${r.newsMinutes} min around news`, `Pas de trade à ${r.newsMinutes} min d’une annonce`), r.noWeekend && t('Flat over the weekend', 'Rien d’ouvert le week-end')].filter((x): x is string => !!x)
  const lost = async () => { if (await ask(t(`Close ${a.name} as lost?`, `Clôturer ${a.name} comme perdu ?`), t('Its trades stay in the journal. You can reopen it from Finished.', 'Ses trades restent dans le journal. Tu peux le rouvrir depuis Terminés.'), t('Close as lost', 'Clôturer comme perdu'))) onLost() }
  return <Card title={<>{a.name} <span className="muted">{r.firm}</span></>} action={<div className="row" style={{ flexWrap: 'nowrap' }}><Tag tone={s.state === 'breached' ? 'loss' : s.state === 'passed' ? 'gain' : 'accent'}>{s.state === 'breached' ? t('Rule broken', 'Règle enfreinte') : s.state === 'passed' ? t('Conditions met', 'Conditions remplies') : PHASE[r.phase]}</Tag><Btn kind="quiet" icon={Pencil} aria-label={t(`Edit ${a.name}`, `Modifier ${a.name}`)} onClick={onEdit} /></div>}><div className="stack">
    {s.breach && <div className="note bad"><AlertTriangle size={16} aria-hidden />{s.breach.rule === 'daily' ? t(`Daily loss limit reached on ${fmtDate(s.breach.day)}.`, `Perte max du jour atteinte le ${fmtDate(s.breach.day)}.`) : t(`Max total loss reached on ${fmtDate(s.breach.day)}.`, `Perte max totale atteinte le ${fmtDate(s.breach.day)}.`)}</div>}
    {alerts.map((x, i) => <div key={i} className={`note ${x.tone}`}>{x.tone === 'good' ? <CheckCircle2 size={16} aria-hidden /> : <AlertTriangle size={16} aria-hidden />}<span>{x.text}</span></div>)}
    <div className="stats">
      <Stat label={t('Equity', 'Capital')} value={money(s.equity)} sub={`${money(s.profit, { sign: true })}`} />
      {!s.breach && <Stat label={t('Can still lose today', 'Perte possible aujourd’hui')} value={money(p.left)} sub={s.openRisk > 0 ? t(`${money(s.openRisk)} already at risk`, `${money(s.openRisk)} déjà en jeu`) : undefined} />}
      {!s.breach && s.state !== 'passed' && <Stat label={t('Advised risk per trade', 'Risque conseillé par trade')} value={money(p.risk)} sub={`${fx(p.risk / a.balance * 100, 2)} %`} />}
      <Stat label={t('Account lost below', 'Compte perdu sous')} value={money(s.floor)} />
      {!funded && s.target > 0 && !s.breach && <Stat label={t('Still to earn', 'Reste à gagner')} value={money(p.missing)} sub={p.paceDays ? t(`about ${p.paceDays} trading day${p.paceDays > 1 ? 's' : ''} at your pace`, `environ ${p.paceDays} jour${p.paceDays > 1 ? 's' : ''} de trading à ton rythme`) : undefined} />}
      {funded && !s.breach && <Stat label={t('Available to withdraw', 'Disponible au retrait')} value={money(p.available)} sub={t(`your ${r.splitPct}% share`, `ta part de ${r.splitPct} %`)} />}
      {p.payoutDay && !s.breach && <Stat label={t('Next payout', 'Prochain retrait')} value={p.payoutDay <= day ? t('Now', 'Maintenant') : fmtDate(p.payoutDay)} />}
      {p.deadline !== null && <Stat label={t('Time left', 'Temps restant')} value={t(`${Math.max(0, p.deadline)} days`, `${Math.max(0, p.deadline)} jour${p.deadline > 1 ? 's' : ''}`)} />}
      {p.dayCap !== null && !s.breach && <Stat label={t('Max to earn today', 'Gain max aujourd’hui')} value={money(p.dayCap)} sub={t('to stay consistent', 'pour rester régulier')} />}
    </div>
    <div className="grid g2">
      {s.target > 0 && line(t('Profit target', 'Objectif de profit'), s.earned / s.target, `${money(Math.max(0, s.earned))} / ${money(s.target)}`, 'gain')}
      {r.minDays > 0 && line(t('Trading days', 'Jours de trading'), s.days / r.minDays, `${s.days} / ${r.minDays}`, 'gain')}
      {s.dailyLimit > 0 && line(t('Daily loss used', 'Perte du jour consommée'), dayUsed, `${money(Math.max(0, -s.todayPnl))} / ${money(s.dailyLimit)}`, danger(dayUsed))}
      {line(t('Max loss used', 'Perte max consommée'), ddUsed, `${money(Math.max(0, s.maxLoss - s.room))} / ${money(s.maxLoss)}`, danger(ddUsed))}
      {r.consistencyPct > 0 && line(t('Best day, share of profit', 'Part du meilleur jour'), s.share / 100, s.earned > 0 ? `${Math.round(s.share)} % / ${r.consistencyPct} % max` : '–', s.consistent ? 'gain' : 'warn')}
    </div>
    {rules.length > 0 && <div className="row">{rules.map(x => <Tag key={x}>{x}</Tag>)}</div>}
    <div className="row">
      {funded ? <Btn kind={p.available > 0 ? 'primary' : 'ghost'} icon={Wallet} onClick={() => onPay(Math.floor(p.available))}>{t('Record a payout', 'Noter un retrait')}</Btn> : <Btn kind={s.state === 'passed' ? 'primary' : 'ghost'} icon={CheckCircle2} disabled={!!s.breach} onClick={onNext}>{t('Phase passed', 'Phase réussie')}</Btn>}
      <Btn kind={s.breach ? 'danger' : 'quiet'} onClick={lost}>{t('Account lost', 'Compte perdu')}</Btn>
    </div>
    <details className="more" onToggle={e => setOpen(e.currentTarget.open)}><summary>{funded ? t('Balance curve', 'Courbe du solde') : t('Balance curve and odds of passing', 'Courbe du solde et chances de réussite')}</summary>{open && <div className="stack"><Curve a={a} /><Odds a={a} /></div>}</details>
  </div></Card>
}
function Curve({ a }: { a: Account }) {
  const { t, data, money, fmtDate } = useApp(), c = equityCurve(data.trades.filter(x => x.accountId === a.id), a.balance)
  return c.length > 1 ? <LineChart height={210} label={t('Balance from trades, before payouts', 'Solde issu des trades, avant retraits')} fmt={n => money(n)} points={c.map(p => ({ x: fmtDate(p.day), y: p.equity }))} /> : <p className="muted">{t('Visible after two trading days.', 'Visible après deux jours de trading.')}</p>
}
function Odds({ a }: { a: Account }) {
  const { t, data } = useApp(), [perDay, setPerDay] = useState(2), r = a.prop!, rs = useMemo(() => closedSorted(data.trades).filter(x => !x.copyGroup || x.copyMaster).map(rOf).filter((x): x is number => x !== undefined), [data.trades])
  const m = useMemo(() => rs.length >= 20 && r.targetPct > 0 ? bestRisk(rs, r, perDay) : null, [rs, r, perDay]), pct = (n: number) => n > .99 ? '> 99 %' : n < .01 ? '< 1 %' : `${Math.round(n * 100)} %`
  if (!r.targetPct) return null
  if (!m) return <p className="muted">{t(`The odds of passing appear after 20 closed trades. You have ${rs.length}.`, `Les chances de réussite s’affichent dès 20 trades clôturés. Tu en as ${rs.length}.`)}</p>
  return <div className="stack tight"><div className="row between"><h3>{t('Which risk passes a fresh challenge most often?', 'Quel risque réussit le plus souvent un nouveau challenge ?')}</h3><label className="row small">{t('Trades per day', 'Trades par jour')} <input type="range" min={1} max={6} value={perDay} onChange={e => setPerDay(+e.target.value)} /> <b>{perDay}</b></label></div>
    <div className="scroll"><table><thead><tr><th>{t('Risk per trade', 'Risque par trade')}</th><th className="r">{t('Passed', 'Réussi')}</th><th className="r">{t('Rule broken', 'Règle enfreinte')}</th><th className="r">{t('Typical length', 'Durée typique')}</th></tr></thead><tbody>{m.rows.map(x => <tr key={x.riskPct}><td><strong>{fx(x.riskPct, 2)} %</strong> {x.riskPct === m.best && x.m.pass > 0 && <Tag tone="gain">{t('Best', 'Le meilleur')}</Tag>}</td><td className="r">{pct(x.m.pass)}</td><td className="r">{pct(x.m.fail)}</td><td className="r">{x.m.median === null ? '–' : `${x.m.median} trades`}</td></tr>)}</tbody></table></div>
    <p className="muted small">{t(`1,000 simulated challenges per line, drawn from your ${rs.length} past results. It assumes you keep trading the same way.`, `1 000 challenges simulés par ligne à partir de tes ${rs.length} résultats passés. Suppose que tu continues à trader de la même façon.`)}</p></div>
}
