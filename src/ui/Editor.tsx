import { activePlan } from '../lib/plans'
import { useEffect, useState, type FormEvent } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { AlertTriangle, Bot, FileSpreadsheet, ImagePlus, Trash2, X } from 'lucide-react'
import { useApp } from '../lib/app'
import { remove, removeTrades, save, uid } from '../lib/db'
import { lossOn } from '../lib/risk'
import { propWarnings } from '../lib/prop'
import { checkTrade, newTradeHints, ruleTip, stampNews } from '../lib/advisor'
import { useNews } from '../lib/news'
import { fx, nowLocal, outcome, rOf, sessionAt } from '../lib/stats'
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

export function TradeEditor({ initial }: { initial: Partial<Trade> }) {
  const { t, data, db, settings, closeEditor, toast, ask, money, accountId } = useApp()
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

  // The coach reads the trade while it is typed, and asks once before saving one that breaks a rule. It never blocks.
  const plan = activePlan(data.tplan), ctx = { plan, settings, accounts: data.accounts, trades: data.trades, events, t }
  const typed = { ...d, id: d.id ?? '', pair: (d.pair ?? '').trim(), risk: d.risk ?? 0 } as Trade, ready = !!typed.pair && !!d.openedAt
  const breaches = ready ? checkTrade(typed, ctx) : [], hints = ready && !d.id ? newTradeHints(typed, ctx, n => money(n)) : [], firm = (x: Trade) => accounts.filter(a => a.prop && (a.id === x.accountId || (!d.id && copies.includes(a.id)))).flatMap(a => { const k = a.id === x.accountId ? 1 : a.copyRatio ?? 1; return propWarnings({ ...x, accountId: a.id, risk: x.risk * k, size: x.size && x.size * k }, a, data.trades, data.payouts, events, t, n => money(n)) })
  const reasons: { text: string; tip?: string }[] = !ready ? [] : [...breaches.map(b => ({ text: b.text, tip: ruleTip(b.rule, t) })), ...firm(typed).map(text => ({ text })),
    ...(badStop ? [{ text: t('The stop is on the wrong side of the entry.', 'Le stop est du mauvais côté de l’entrée.') }] : []),
    ...(typed.risk > room && !breaches.some(b => b.rule === 'dayloss') ? [{ text: t(`This risk is above what you can still lose today on this account (${money(room)}).`, `Ce risque dépasse ce que tu peux encore perdre aujourd’hui sur ce compte (${money(room)}).`) }] : [])]
  const advice = [...reasons.map(r => r.text), ...hints], over = typed.pnl !== undefined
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
      <div className="form">
        <Field label={t('Account', 'Compte')}><select value={d.accountId} onChange={e => { const id = e.target.value; /* The suggested risk follows the account; a typed one stays. */ set({ accountId: id, ...(!d.id && d.risk === usual(d.accountId) ? { risk: usual(id) } : {}) }); setCopyTo(null) }}>{accounts.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}</select></Field>
        <Field label={t('Market', 'Marché')}><input required list="pairs" value={d.pair ?? ''} placeholder="XAUUSD" onChange={e => set({ pair: e.target.value })} /><datalist id="pairs">{settings.pairs.map(p => <option key={p} value={p} />)}</datalist></Field>
        <div className="field"><span>Direction</span><Tabs label="Direction" value={d.direction!} onChange={direction => set({ direction })} items={[['long', 'Long'], ['short', 'Short']]} /></div>
        <Field label={t('Strategy', 'Stratégie')}><select value={d.strategyId ?? ''} onChange={e => set({ strategyId: e.target.value || undefined })}><option value="">{t('None', 'Aucune')}</option>{data.strategies.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select></Field>
        <Field label={t('Opened', 'Ouverture')}><input required type="datetime-local" value={d.openedAt} onChange={e => set({ openedAt: e.target.value, ...(e.target.value ? { session: sessionAt(new Date(e.target.value)) } : {}) })} /></Field>
        <Field label={t('Closed', 'Clôture')}><input type="datetime-local" value={d.closedAt ?? ''} onChange={e => set({ closedAt: e.target.value || undefined })} /></Field>
        <Field label="Session"><select value={d.session} onChange={e => set({ session: e.target.value as Session })}>{SESSIONS.map(s => <option key={s} value={s}>{s === 'Off-hours' ? t('Off-hours', 'Hors session') : s}</option>)}</select></Field>
        <Field label={t('Size (lots)', 'Taille (lots)')}><Num min={0} value={d.size} onChange={size => set({ size })} /></Field>
        <Field label={t('Entry', 'Entrée')}><Num value={d.entry} onChange={entry => set({ entry })} /></Field>
        <Field label="Stop" hint={badStop && <span className="loss">{t('Wrong side of the entry', 'Du mauvais côté de l’entrée')}</span>}><Num value={d.stop} onChange={stop => set({ stop })} /></Field>
        <Field label={t('Target', 'Objectif')} hint={rr && t(`Planned ratio 1:${fx(rr, 1)}`, `Ratio prévu 1:${fx(rr, 1)}`)}><Num value={d.target} onChange={target => set({ target })} /></Field>
        <Field label={t('Exit', 'Sortie')}><Num value={d.exit} onChange={exit => set({ exit })} /></Field>
        <Field label={t('Risk', 'Risque')}><Num required min={0} value={d.risk} unit={settings.currency} onChange={risk => set({ risk })} /></Field>
        <Field label={t('Net result', 'Résultat net')} hint={R === undefined ? t('Leave empty while the trade is open', 'Laisse vide si le trade est ouvert') : `${fx(R, 2)}R`}><Num value={d.pnl} unit={settings.currency} onChange={pnl => set({ pnl })} /></Field>
      </div>
      {!d.id && followers.length > 0 && <div className="field"><span>{t('Also record on copied accounts', 'Enregistrer aussi sur les comptes copiés')}</span><div className="row">{followers.map(a => <Check key={a.id} checked={copies.includes(a.id)} onChange={v => setCopyTo(v ? [...copies, a.id] : copies.filter(x => x !== a.id))}>{a.name} ×{a.copyRatio ?? 1}</Check>)}</div></div>}
      {ready && (advice.length > 0 || plan) && <div className={`note ${reasons.length ? 'warn' : hints.length ? '' : 'good'} advice`} role="status"><Bot size={18} aria-hidden /><div><strong>{reasons.length ? t('The coach: this trade is outside your rules', 'Le coach : ce trade sort de tes règles') : hints.length ? t('The coach', 'Le coach') : t('The coach: in line with your plan', 'Le coach : conforme à ton plan')}</strong>{advice.length > 0 && <ul className="why">{advice.map((x, i) => <li key={i}>{x}</li>)}</ul>}</div></div>}
      <div className="field"><span>{t('Did you follow your plan?', 'As-tu suivi ton plan ?')}</span><div className="chips"><button type="button" aria-pressed={d.followedPlan === true} onClick={() => set({ followedPlan: true })}>{t('Yes', 'Oui')}</button><button type="button" aria-pressed={d.followedPlan === false} onClick={() => set({ followedPlan: false })}>{t('No', 'Non')}</button></div></div>
      <div className="field"><span>{t('Mistakes', 'Erreurs')}</span><div className="chips">{[...new Set([...settings.mistakes.map(m => m.tag), ...d.mistakes!])].map(m => <button key={m} type="button" aria-pressed={d.mistakes!.includes(m)} onClick={() => set({ mistakes: d.mistakes!.includes(m) ? d.mistakes!.filter(x => x !== m) : [...d.mistakes!, m] })}>{m}</button>)}</div></div>
      <div className="grid g2">
        <div className="field"><span>{t('Main emotion', 'Émotion dominante')}</span><div className="chips">{(Object.keys(EMOTIONS) as Emotion[]).map(k => <button key={k} type="button" aria-pressed={d.emotion === k} onClick={() => set({ emotion: d.emotion === k ? undefined : k })}>{t(...EMOTIONS[k])}</button>)}</div></div>
        <Scale label={t('Confidence', 'Confiance')} value={d.confidence ?? 0} onChange={confidence => set({ confidence })} />
      </div>
      <div className="grid g3">{([['before', t('Before the trade', 'Avant le trade')], ['during', t('During the trade', 'Pendant le trade')], ['after', t('After the trade', 'Après le trade')]] as const).map(([k, l]) => <Field key={k} label={l}><textarea value={d[k] ?? ''} onChange={e => set({ [k]: e.target.value })} /></Field>)}</div>
      <Field label="Notes"><textarea value={d.notes ?? ''} onChange={e => set({ notes: e.target.value })} /></Field>
      <div className="field"><span>{t('Screenshots', 'Captures')}</span>
        {(shots.length > 0 || added.length > 0) && <div className="thumbs">{shots.map(s => <figure key={s.id}><img src={s.data} alt={s.caption ?? t('Trade screenshot', 'Capture du trade')} /><Btn icon={X} aria-label={t('Delete screenshot', 'Supprimer la capture')} onClick={async () => { if (await ask(t('Delete this screenshot?', 'Supprimer cette capture ?'), t('This cannot be undone.', 'C’est irréversible.'), t('Delete screenshot', 'Supprimer la capture'))) void remove(db, 'shots', s.id) }} /></figure>)}{added.map((a, i) => <figure key={i}><img src={a} alt={t('New screenshot', 'Nouvelle capture')} /><Btn icon={X} aria-label={t('Remove', 'Retirer')} onClick={() => setAdded(x => x.filter((_, j) => j !== i))} /></figure>)}</div>}
        <label className="drop" onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); void addFiles(e.dataTransfer.files) }}><ImagePlus size={18} aria-hidden /> {t('Choose, drop or paste an image (Ctrl+V)', 'Choisis, dépose ou colle une image (Ctrl+V)')}<input type="file" accept="image/*" multiple hidden onChange={e => { void addFiles([...e.target.files!]); e.target.value = '' }} /></label>
      </div>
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
