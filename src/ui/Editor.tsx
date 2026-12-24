import { activePlan } from '../lib/plans'
import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { AlertTriangle, Bot, Calculator, FileSpreadsheet, HelpCircle, ImagePlus, Trash2, X } from 'lucide-react'
import { useApp } from '../lib/app'
import { remove, removeTrades, save, uid } from '../lib/db'
import { priceMoney } from '../lib/journal'
import { lossOn } from '../lib/risk'
import { limitOf } from '../lib/guard'
import { balanceOf, propWarnings } from '../lib/prop'
import { checkTrade, newTradeHints, ruleTip, stampNews } from '../lib/advisor'
import { useNews } from '../lib/news'
import { fx, nowLocal, outcome, rOf, sessionAt, weekStart } from '../lib/stats'
import { EMOTIONS } from './emotions'
import { useTradeExport } from './exportTrade'
import type { Emotion, Session, Trade } from '../lib/types'
import { Btn, Check, Field, Modal, Num, Scale, Tabs, Tag } from './kit'

export { EMOTIONS }
export const SESSIONS: Session[] = ['Tokyo', 'London', 'New York', 'Off-hours']

/** Screenshots are resized and stored as WebP: about 100 to 250 KB each. */
export async function compress(f: File): Promise<string> {
  const bmp = await createImageBitmap(f), k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height)), c = document.createElement('canvas')
  c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k)
  c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height)
  return c.toDataURL('image/webp', 0.82)
}

const exits = (t: (en: string, fr: string) => string): [NonNullable<Trade['exitBy']>, string][] => [['target', t('Target hit', 'Objectif touché')], ['stop', t('Stop hit', 'Stop touché')], ['be', t('Break-even', 'Sorti à zéro')], ['manual', t('Closed by hand', 'Fermé à la main')]]
const Part = ({ n, title, children }: { n: number; title: string; children: ReactNode }) => <section className="part"><h3><i aria-hidden>{n}</i>{title}</h3>{children}</section>
function Guess({ text, onUse }: { text: string; onUse: () => void }) { const { t } = useApp(); return <div className="note"><Calculator size={17} aria-hidden /><span style={{ flex: 1 }}>{text} <span className="muted">{t('Check it on your platform.', 'À vérifier sur ta plateforme.')}</span></span><Btn className="mini" onClick={onUse}>{t('Use it', 'Utiliser')}</Btn></div> }

export function TradeEditor({ initial }: { initial: Partial<Trade> }) {
  const { t, data, db, settings, closeEditor, toast, ask, money, accountId, update } = useApp()
  const accounts = data.accounts.filter(a => !a.archived || a.id === initial.accountId)
  const usual = (id?: string) => Math.round((accounts.find(a => a.id === id)?.balance ?? 0) * settings.riskPct) / 100
  const [d, setD] = useState<Partial<Trade>>(() => {
    const acc = initial.accountId ?? (accountId !== 'all' ? accountId : accounts[0]?.id)
    const openedAt = initial.openedAt ?? nowLocal()
    return { direction: 'long', mistakes: [], risk: usual(acc), session: sessionAt(new Date(openedAt)), ...initial, accountId: acc, openedAt }
  })
  const { events } = useNews()
  const [added, setAdded] = useState<string[]>([]), [copyTo, setCopyTo] = useState<string[] | null>(null), [busy, setBusy] = useState(false), [warn, setWarn] = useState(false), toExcel = useTradeExport()
  const set = (p: Partial<Trade>) => setD(x => ({ ...x, ...p }))
  const shots = useLiveQuery(async () => initial.id ? (await db.of('shots').where('tradeId').equals(initial.id).toArray()).filter(s => !s.deleted) : [], [initial.id]) ?? []
  const addFiles = async (files: Iterable<File>) => {
    for (const f of files) if (f.type.startsWith('image/')) try { const x = await compress(f); setAdded(a => [...a, x]) } catch { toast(t('This image could not be read. Try a PNG or JPG.', 'Image illisible. Essaie un PNG ou un JPG.')) }
  }
  useEffect(() => {
    const f = (e: ClipboardEvent) => { const fs = [...(e.clipboardData?.files ?? [])]; if (fs.length) { e.preventDefault(); void addFiles(fs) } }
    addEventListener('paste', f); return () => removeEventListener('paste', f)
  })
  const followers = accounts.filter(a => a.copyFrom === d.accountId), copies = copyTo ?? followers.map(a => a.id)
  const acc = accounts.find(a => a.id === d.accountId), R = rOf(d as Trade), day = (d.openedAt ?? '').slice(0, 10)
  const room = !initial.id && acc ? (acc.prop ? Infinity : Math.max(0, acc.balance * settings.dailyLossPct / 100 - lossOn(data.trades.filter(x => x.accountId === acc.id), day))) : Infinity
  const rr = d.entry && d.stop && d.target && d.entry !== d.stop ? Math.abs(d.target - d.entry) / Math.abs(d.entry - d.stop) : null
  const badStop = !!d.entry && !!d.stop && (d.direction === 'long' ? d.stop >= d.entry : d.stop <= d.entry)

  const guessRisk = priceMoney(d, d.stop, settings.currency), risked = guessRisk === undefined ? undefined : -guessRisk, guessPnl = priceMoney(d, d.exit, settings.currency)
  const tip = (en: string, fr: string) => settings.noHelp ? null : <small className="help">{t(en, fr)}</small>, must = (en: string, fr: string) => <small className="help"><b>{t('Required.', 'Obligatoire.')}</b>{!settings.noHelp && ` ${t(en, fr)}`}</small>

  // The coach reads the trade while it is typed, and asks once before saving one that breaks a rule. It never blocks.
  const plan = activePlan(data.tplan), ctx = { plan, settings, accounts: data.accounts, trades: data.trades, payouts: data.payouts, events, t }
  const typed = { ...d, id: d.id ?? '', pair: (d.pair ?? '').trim(), risk: d.risk ?? 0 } as Trade, ready = !!typed.pair && !!d.openedAt
  const breaches = ready ? checkTrade(typed, ctx) : [], hints = ready && !d.id ? newTradeHints(typed, ctx, n => money(n)) : [], firm = (x: Trade) => accounts.filter(a => a.prop && (a.id === x.accountId || (!d.id && copies.includes(a.id)))).flatMap(a => { const k = a.id === x.accountId ? 1 : a.copyRatio ?? 1; return propWarnings({ ...x, accountId: a.id, risk: x.risk * k, size: x.size && x.size * k }, a, data.trades, data.payouts, events, t, n => money(n)) })
  const over = typed.pnl !== undefined
  const reasons: { text: string; tip?: string }[] = !ready ? [] : [...breaches.map(b => ({ text: b.text, tip: ruleTip(b.rule, t) })), ...firm(typed).map(text => ({ text })),
    ...(badStop ? [{ text: t('The stop is on the wrong side of the entry.', 'Le stop est du mauvais côté de l’entrée.') }] : []),
    ...(typed.risk > room && !breaches.some(b => b.rule === 'dayloss') ? [{ text: t(`This risk is above what you can still lose today on this account (${money(room)}).`, `Ce risque dépasse ce que tu peux encore perdre aujourd’hui sur ce compte (${money(room)}).`) }] : [])]
  if (ready && acc && !over) { const mine = data.trades.filter(x => x.accountId === acc.id), base = acc.prop ? acc.balance : balanceOf(acc, data.trades, data.payouts), w = limitOf(mine, weekStart(day), day, base, settings.limits?.week), m = limitOf(mine, `${day.slice(0, 7)}-01`, day, base, settings.limits?.month)
    if (w && w.room <= 0) reasons.push({ text: t('Your weekly loss limit is reached on this account.', 'Ta limite de perte de la semaine est atteinte sur ce compte.') })
    if (m && m.room <= 0) reasons.push({ text: t('Your monthly loss limit is reached on this account.', 'Ta limite de perte du mois est atteinte sur ce compte.') }) }
  const advice = [...reasons.map(r => r.text), ...hints]
  /** A saved trade is only questioned again while open, and only for something new. */
  const mustAsk = () => { if (!d.id) return reasons.length > 0; if (over) return false; const seen = new Set([...(d.ignored ?? []), ...checkTrade(initial as Trade, ctx).map(b => b.text), ...firm(initial as Trade)]); return reasons.some(r => !seen.has(r.text)) }

  const submit = (e: FormEvent) => {
    e.preventDefault(); if (busy || !d.accountId) return
    if (d.closedAt && d.closedAt < d.openedAt!) return toast(t('The exit time is before the entry time.', 'L’heure de sortie précède l’heure d’entrée.'))
    if (mustAsk()) setWarn(true); else void store()
  }
  const store = async (ignored = d.ignored) => {
    setWarn(false); setBusy(true)
    const id = d.id ?? uid(), group = !d.id && copies.length ? uid() : d.copyGroup
    const base = { ...d, id, pair: d.pair!.trim().toUpperCase(), risk: d.risk ?? 0, copyGroup: group, copyMaster: !d.id && group ? true : d.copyMaster, news: stampNews(typed, initial, events), ignored } as Trade
    const rows = [base]
    if (!d.id) for (const cid of copies) {
      const k = accounts.find(a => a.id === cid)?.copyRatio ?? 1
      rows.push({ ...base, id: uid(), accountId: cid, copyMaster: undefined, risk: base.risk * k, size: base.size && base.size * k, pnl: base.pnl === undefined ? undefined : Math.round(base.pnl * k * 100) / 100 })
    }
    try {
      await save(db, 'trades', rows)
      const from = !d.id && d.planId ? data.plans.find(p => p.id === d.planId) : undefined; if (from) await save(db, 'plans', { ...from, status: 'taken' })
      if (added.length) await save(db, 'shots', added.map(data => ({ tradeId: id, data })))
      toast(rows.length > 1 ? t(`Trade saved on ${rows.length} accounts`, `Trade enregistré sur ${rows.length} comptes`) : t('Trade saved', 'Trade enregistré')); closeEditor()
    } catch { setBusy(false); toast(t('Not saved: this browser’s storage is full or blocked.', 'Non enregistré : le stockage du navigateur est plein ou bloqué.')) }
  }
  if (!accounts.length) return <Modal title={t('New trade', 'Nouveau trade')} onClose={closeEditor}><p>{t('Create a trading account first. Every trade belongs to one.', 'Crée d’abord un compte de trading. Chaque trade y est rattaché.')}</p><a className="btn primary" href="/accounts" style={{ justifySelf: 'start' }}>{t('Create an account', 'Créer un compte')}</a></Modal>
  return <><Modal wide title={d.id ? `${d.pair}` : t('New trade', 'Nouveau trade')} onClose={closeEditor} footer={<>
    {d.id && <Btn kind="quiet" className="danger" icon={Trash2} style={{ marginRight: 'auto' }} onClick={async () => { if (await ask(t('Delete this trade?', 'Supprimer ce trade ?'), t('Its screenshots are deleted too. This cannot be undone.', 'Ses captures seront aussi supprimées. C’est irréversible.'), t('Delete trade', 'Supprimer le trade'))) { await removeTrades(db, [d.id!]); toast(t('Trade deleted', 'Trade supprimé')); closeEditor() } }}>{t('Delete', 'Supprimer')}</Btn>}
    {d.id && <Btn icon={FileSpreadsheet} onClick={() => toExcel(initial as Trade)}>{t('Export to Excel', 'Exporter en Excel')}</Btn>}<Btn onClick={closeEditor}>{t('Cancel', 'Annuler')}</Btn><Btn kind="primary" type="submit" form="trade-form" disabled={busy}>{t('Save trade', 'Enregistrer le trade')}</Btn></>}>
    <form id="trade-form" className="stack" onSubmit={submit}>
      {d.id && !!d.ignored?.length && <div className="note warn"><AlertTriangle size={18} aria-hidden /><div><strong>{t('Saved against the coach’s advice', 'Enregistré malgré l’avis du coach')}</strong><ul className="why">{d.ignored.map((x, i) => <li key={i}>{x}</li>)}</ul></div></div>}
      <div className="row between guide"><p className="muted small">{t('Fill in parts 1 and 2 before the trade. Complete the rest once it is closed: two minutes are enough.', 'Remplis les parties 1 et 2 avant le trade. Complète le reste une fois le trade fermé : deux minutes suffisent.')}</p><Btn className="mini" icon={HelpCircle} aria-pressed={!settings.noHelp} onClick={() => update({ noHelp: !settings.noHelp })}>{settings.noHelp ? t('Show the explanations', 'Afficher les explications') : t('Hide the explanations', 'Masquer les explications')}</Btn></div>
      <Part n={1} title={t('The trade', 'Le trade')}><div className="form">
        <Field label={t('Account', 'Compte')} hint={tip('The account where you place this trade.', 'Le compte sur lequel tu prends ce trade.')}><select value={d.accountId} onChange={e => { const id = e.target.value; /* The suggested risk follows the account; a typed one stays. */ set({ accountId: id, ...(!d.id && d.risk === usual(d.accountId) ? { risk: usual(id) } : {}) }); setCopyTo(null) }}>{accounts.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}</select></Field>
        <Field label={t('Market', 'Marché')} hint={must('What you trade, as your platform writes it: XAUUSD for gold, EURUSD, NAS100…', 'Ce que tu trades, écrit comme sur ta plateforme : XAUUSD pour l’or, EURUSD, NAS100…')}><input required list="pairs" value={d.pair ?? ''} placeholder="XAUUSD" onChange={e => set({ pair: e.target.value })} /><datalist id="pairs">{settings.pairs.map(p => <option key={p} value={p} />)}</datalist></Field>
        <div className="field"><span>{t('Direction', 'Direction')}</span><Tabs label={t('Direction', 'Direction')} value={d.direction!} onChange={direction => set({ direction })} items={[['long', 'Long'], ['short', 'Short']]} />{tip('Long: you buy and want the price to rise. Short: you sell and want it to fall.', 'Long : tu achètes, tu veux que le prix monte. Short : tu vends, tu veux qu’il baisse.')}</div>
        <Field label={t('Strategy', 'Stratégie')} hint={data.strategies.length ? tip('The method that gave you this entry. You will see which one earns the most.', 'La méthode qui t’a donné cette entrée. Tu verras laquelle rapporte le plus.') : tip('Create your strategies on the Strategies page, then choose one here.', 'Crée tes stratégies dans la page Stratégies, puis choisis-en une ici.')}><select value={d.strategyId ?? ''} onChange={e => set({ strategyId: e.target.value || undefined })}><option value="">{t('None', 'Aucune')}</option>{data.strategies.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select></Field>
        <Field label={t('Opened', 'Ouverture')} hint={must('Date and time of your entry, in your local time.', 'Date et heure de ton entrée, à ton heure locale.')}><input required type="datetime-local" value={d.openedAt} onChange={e => set({ openedAt: e.target.value, ...(e.target.value ? { session: sessionAt(new Date(e.target.value)) } : {}) })} /></Field>
        <Field label={t('Closed', 'Clôture')} hint={tip('Date and time you got out. Leave empty while the trade is open.', 'Date et heure de ta sortie. Laisse vide tant que le trade est ouvert.')}><input type="datetime-local" value={d.closedAt ?? ''} onChange={e => set({ closedAt: e.target.value || undefined })} /></Field>
        <Field label={t('Session', 'Session')} hint={tip('The market open at your entry. Filled in from the time, change it if needed.', 'Le marché ouvert à ton entrée. Rempli d’après l’heure, à corriger si besoin.')}><select value={d.session} onChange={e => set({ session: e.target.value as Session })}>{SESSIONS.map(s => <option key={s} value={s}>{s === 'Off-hours' ? t('Off-hours', 'Hors session') : s}</option>)}</select></Field>
        <div className="field"><span>{t('Setup quality', 'Qualité du setup')}</span><div className="chips">{(['A', 'B', 'C'] as const).map(g => <button key={g} type="button" aria-pressed={d.grade === g} onClick={() => set({ grade: d.grade === g ? undefined : g })}>{g}</button>)}</div>{tip('A: every condition is there. B: one is missing. C: weak, or taken on impulse. Judge it before you know the result.', 'A : toutes tes conditions sont là. B : il en manque une. C : faible, ou pris sur un coup de tête. Note-le avant de connaître le résultat.')}</div>
      </div></Part>
      <Part n={2} title={t('Prices and risk', 'Prix et risque')}><div className="form">
        <Field label={t('Size (lots)', 'Taille (lots)')} hint={tip('The volume of your order, for example 0.10. Not sure? Use the position calculator.', 'Le volume de ton ordre, par exemple 0,10. Tu hésites ? Utilise le calcul de position.')}><Num min={0} value={d.size} onChange={size => set({ size })} /></Field>
        <Field label={t('Entry', 'Entrée')} hint={tip('The price at which your order was filled.', 'Le prix auquel ton ordre a été exécuté.')}><Num value={d.entry} onChange={entry => set({ entry })} /></Field>
        <Field label="Stop" hint={badStop ? <span className="loss">{t('Wrong side of the entry', 'Du mauvais côté de l’entrée')}</span> : tip('The price that proves you wrong and closes the trade. Note the first one, even if you moved it later.', 'Le prix qui te donne tort et ferme le trade. Note celui du départ, même si tu l’as déplacé ensuite.')}><Num value={d.stop} onChange={stop => set({ stop })} /></Field>
        <Field label={t('Target', 'Objectif')} hint={<>{rr && <strong>{t(`Planned ratio 1:${fx(rr, 1)}. `, `Ratio prévu 1:${fx(rr, 1)}. `)}</strong>}{tip('The price where you plan to take your profit.', 'Le prix où tu comptes prendre ton gain.')}</>}><Num value={d.target} onChange={target => set({ target })} /></Field>
        <Field label={t('Risk', 'Risque')} hint={must('What you lose if the stop is hit, in money and not in pips.', 'Ce que tu perds si le stop est touché, en argent et non en pips.')}><Num required min={0} value={d.risk} unit={settings.currency} onChange={risk => set({ risk })} /></Field>
      </div>{risked !== undefined && risked > 0 && Math.abs(risked - (d.risk ?? 0)) > Math.max(1, risked * .02) && <Guess text={t(`With this size and this stop, the risk is about ${money(risked)}.`, `Avec cette taille et ce stop, le risque est d’environ ${money(risked)}.`)} onUse={() => set({ risk: risked })} />}</Part>
      {!d.id && followers.length > 0 && <div className="field"><span>{t('Also record on copied accounts', 'Enregistrer aussi sur les comptes copiés')}</span><div className="row">{followers.map(a => <Check key={a.id} checked={copies.includes(a.id)} onChange={v => setCopyTo(v ? [...copies, a.id] : copies.filter(x => x !== a.id))}>{a.name} ×{a.copyRatio ?? 1}</Check>)}</div></div>}
      {ready && (advice.length > 0 || plan) && <div className={`note ${reasons.length ? 'warn' : hints.length ? '' : 'good'} advice`} role="status"><Bot size={18} aria-hidden /><div><strong>{reasons.length ? t('The coach: this trade is outside your rules', 'Le coach : ce trade sort de tes règles') : hints.length ? t('The coach', 'Le coach') : t('The coach: in line with your plan', 'Le coach : conforme à ton plan')}</strong>{advice.length > 0 && <ul className="why">{advice.map((x, i) => <li key={i}>{x}</li>)}</ul>}</div></div>}
      <Part n={3} title={t('The result', 'Le résultat')}><div className="form">
        <Field label={t('Exit', 'Sortie')} hint={tip('The price at which you got out. Several exits? Write the average.', 'Le prix auquel tu es sorti. Plusieurs sorties ? Écris la moyenne.')}><Num value={d.exit} onChange={exit => set({ exit })} /></Field>
        <Field label={t('Net result', 'Résultat net')} hint={<>{R !== undefined && <strong>{fx(R, 2)}R. </strong>}{tip('What you really earned or lost, fees included. Put a minus sign for a loss: -50. Leave empty while the trade is open.', 'Ce que tu as vraiment gagné ou perdu, frais compris. Mets un moins pour une perte : -50. Laisse vide si le trade est ouvert.')}</>}><Num value={d.pnl} unit={settings.currency} onChange={pnl => set({ pnl })} /></Field>
        <div className="field wide"><span>{t('How did it end?', 'Comment s’est-il terminé ?')}</span><div className="chips">{exits(t).map(([k, l]) => <button key={k} type="button" aria-pressed={d.exitBy === k} onClick={() => set({ exitBy: d.exitBy === k ? undefined : k })}>{l}</button>)}</div>{tip('“Closed by hand” means you got out before the stop or the target. You will see whether that helps you.', '« Fermé à la main » : tu es sorti avant le stop ou l’objectif. Tu verras si cela t’aide ou te coûte.')}</div>
      </div>{guessPnl !== undefined && d.pnl === undefined && <Guess text={t(`From the prices, the result is about ${money(guessPnl, { sign: true })} before fees.`, `D’après les prix, le résultat est d’environ ${money(guessPnl, { sign: true })} avant frais.`)} onUse={() => set({ pnl: guessPnl })} />}</Part>
      <Part n={4} title={t('You and your discipline', 'Toi et ta discipline')}><div className="grid g2">
        <div className="field"><span>{t('Did you follow your plan?', 'As-tu suivi ton plan ?')}</span><div className="chips"><button type="button" aria-pressed={d.followedPlan === true} onClick={() => set({ followedPlan: true })}>{t('Yes', 'Oui')}</button><button type="button" aria-pressed={d.followedPlan === false} onClick={() => set({ followedPlan: false })}>{t('No', 'Non')}</button></div>{tip('Yes if your entry, size, stop and exit respected your rules, even if the trade lost.', 'Oui si ton entrée, ta taille, ton stop et ta sortie ont respecté tes règles, même si le trade a perdu.')}</div>
        <Scale label={t('Confidence', 'Confiance')} value={d.confidence ?? 0} onChange={confidence => set({ confidence })} hint={tip('How sure you were at the entry. 1: I had doubts. 5: very clear.', 'À quel point tu étais sûr à l’entrée. 1 : je doutais. 5 : très clair.')} />
      </div>
        <div className="field"><span>{t('Main emotion', 'Émotion dominante')}</span><div className="chips">{(Object.keys(EMOTIONS) as Emotion[]).map(k => <button key={k} type="button" aria-pressed={d.emotion === k} onClick={() => set({ emotion: d.emotion === k ? undefined : k })}>{t(...EMOTIONS[k])}</button>)}</div>{tip('What you felt most when you clicked. FOMO: the fear of missing the move.', 'Ce que tu ressentais le plus au moment de cliquer. FOMO : la peur de rater le mouvement.')}</div>
        <div className="field"><span>{t('Mistakes', 'Erreurs')}</span><div className="chips">{[...new Set([...settings.mistakes.map(m => m.tag), ...d.mistakes!])].map(m => <button key={m} type="button" aria-pressed={d.mistakes!.includes(m)} onClick={() => set({ mistakes: d.mistakes!.includes(m) ? d.mistakes!.filter(x => x !== m) : [...d.mistakes!, m] })}>{m}</button>)}</div>{tip('Tick everything that applies, or nothing if the trade was clean. The app then shows what each one costs you.', 'Coche tout ce qui s’applique, ou rien si le trade était propre. L’app te montre ensuite ce que chacune te coûte.')}</div>
      </Part>
      <Part n={5} title={t('Your notes', 'Tes notes')}><div className="grid g3">{([
        ['before', t('Before the trade', 'Avant le trade'), tip('Why you enter: what you see on the chart, and what would prove you wrong.', 'Pourquoi tu entres : ce que tu vois sur le graphique, et ce qui te donnerait tort.'), t('E.g. sweep of the Asian low, then M15 confirmation.', 'Ex. : balayage du plus bas asiatique, puis confirmation en M15.')],
        ['during', t('During the trade', 'Pendant le trade'), tip('What you did or wanted to do: moved the stop, closed a part, felt like getting out.', 'Ce que tu as fait ou voulu faire : stop déplacé, partie fermée, envie de sortir.'), t('E.g. wanted to close at +0.5R, I waited.', 'Ex. : envie de fermer à +0,5R, j’ai attendu.')],
        ['after', t('After the trade', 'Après le trade'), tip('The lesson: what you would do again, and what you would change.', 'La leçon : ce que tu referais, et ce que tu changerais.'), t('E.g. good entry, stop too tight.', 'Ex. : bonne entrée, stop trop serré.')]] as const).map(([k, l, h, p]) => <Field key={k} label={l} hint={h}><textarea value={d[k] ?? ''} placeholder={p} onChange={e => set({ [k]: e.target.value })} /></Field>)}</div>
      <Field label={t('Notes', 'Notes')} hint={tip('Anything else: market context, news, an idea to test.', 'Tout le reste : contexte du marché, annonce, idée à tester.')}><textarea value={d.notes ?? ''} onChange={e => set({ notes: e.target.value })} /></Field>
      <div className="field"><span>{t('Screenshots', 'Captures')}</span>{tip('Your chart at the entry, then at the exit. An image makes the trade easy to review weeks later.', 'Ton graphique à l’entrée, puis à la sortie. Une image rend le trade facile à relire des semaines après.')}
        {(shots.length > 0 || added.length > 0) && <div className="thumbs">{shots.map(s => <figure key={s.id}><img src={s.data} alt={s.caption ?? t('Trade screenshot', 'Capture du trade')} /><Btn icon={X} aria-label={t('Delete screenshot', 'Supprimer la capture')} onClick={async () => { if (await ask(t('Delete this screenshot?', 'Supprimer cette capture ?'), t('This cannot be undone.', 'C’est irréversible.'), t('Delete screenshot', 'Supprimer la capture'))) void remove(db, 'shots', s.id) }} /></figure>)}{added.map((a, i) => <figure key={i}><img src={a} alt={t('New screenshot', 'Nouvelle capture')} /><Btn icon={X} aria-label={t('Remove', 'Retirer')} onClick={() => setAdded(x => x.filter((_, j) => j !== i))} /></figure>)}</div>}
        <label className="drop" onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); void addFiles(e.dataTransfer.files) }}><ImagePlus size={18} aria-hidden /> {t('Choose, drop or paste an image (Ctrl+V)', 'Choisis, dépose ou colle une image (Ctrl+V)')}<input type="file" accept="image/*" multiple hidden onChange={e => { void addFiles([...e.target.files!]); e.target.value = '' }} /></label>
      </div>
      <div className="field"><Check checked={!!d.star} onChange={v => set({ star: v || undefined })}>{t('Review this trade later', 'À revoir plus tard')}</Check>{tip('Marks the trade so you can find it with the “To review” filter of the journal.', 'Marque le trade pour le retrouver avec le filtre « À revoir » du journal.')}</div></Part>
    </form>
  </Modal>
    {warn && <Modal title={over ? t('This trade is outside your rules', 'Ce trade sort de tes règles') : t('The coach advises against this trade', 'Le coach te déconseille ce trade')} onClose={() => setWarn(false)} footer={<><Btn kind="danger" onClick={() => store([...reasons.map(r => r.text), ...hints])}>{over ? t('Save it anyway', 'Enregistrer quand même') : t('Sure, I want to take this trade', 'Sûr, je veux prendre ce trade')}</Btn><Btn kind="primary" onClick={() => setWarn(false)}>{t('Review the trade', 'Revoir le trade')}</Btn></>}>
      <ul className="reasons">{reasons.map((r, i) => <li key={i}><AlertTriangle size={18} aria-hidden /><div><strong>{r.text}</strong>{r.tip && <p className="muted small">{r.tip}</p>}</div></li>)}{hints.map((h, i) => <li key={`h${i}`} className="hint"><Bot size={18} aria-hidden /><div>{h}</div></li>)}</ul>
      <p className="muted small">{t('The decision is yours. If you save it, this advice stays with the trade.', 'La décision t’appartient. Si tu l’enregistres, cet avis reste noté avec le trade.')}</p>
    </Modal>}
  </>
}
export function OutcomeTag({ trade }: { trade: Trade }) {
  const { t } = useApp(), o = outcome(trade)
  return <Tag tone={o === 'win' ? 'gain' : o === 'loss' ? 'loss' : o === 'open' ? 'accent' : undefined}>{{ win: t('Win', 'Gagné'), loss: t('Loss', 'Perdu'), be: 'BE', open: t('Open', 'Ouvert') }[o]}</Tag>
}
