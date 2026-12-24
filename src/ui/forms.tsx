import { Bot } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { useApp } from '../lib/app'
import { save, uid } from '../lib/db'
import { payoutSource, payoutWarning } from '../lib/payoutCoach'
import { RULE0 } from '../lib/prop'
import { PROP_TEMPLATES } from '../lib/risk'
import { today } from '../lib/stats'
import type { Account, Payout, PropRules } from '../lib/types'
import { Btn, Check, Field, Modal, Num } from './kit'

export const useKinds = () => { const { t } = useApp(); return { personal: t('Personal', 'Personnel'), prop: 'Prop firm', demo: t('Demo', 'Démo') } }
export const usePhases = () => { const { t } = useApp(); return { evaluation: t('Evaluation', 'Évaluation'), verification: t('Verification', 'Vérification'), funded: t('Funded', 'Financé') } }

export function AccountForm({ initial, title, onClose, onSaved }: { initial: Partial<Account>; title?: string; onClose: () => void; onSaved?: (a: Account) => Promise<unknown> | void }) {
  const { t, data, db, settings, toast } = useApp(), KIND = useKinds(), PHASE = usePhases(), [fee, setFee] = useState<number>()
  const [f, setF] = useState<Partial<Account>>(initial), set = (p: Partial<Account>) => setF(x => ({ ...x, ...p })), rule = (p: Partial<PropRules>) => set({ prop: { ...RULE0, ...f.prop, ...p } }), r = f.prop
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const a = { ...f, id: f.id ?? uid() } as Account
    if (a.kind !== 'prop') delete a.prop
    if (!a.copyFrom) { delete a.copyFrom; delete a.copyRatio }
    if (!a.archived) delete a.ended
    await save(db, 'accounts', a)
    if (fee && a.prop && !f.id) await save(db, 'payouts', { date: a.prop.start ?? today(), accountId: a.id, kind: 'fee', amount: fee, status: 'received', note: 'Challenge' })
    await onSaved?.(a); onClose(); toast(t('Account saved', 'Compte enregistré'))
  }
  const pct = ([['targetPct', t('Profit target', 'Objectif de profit')], ['dailyLossPct', t('Max daily loss', 'Perte max par jour')], ['maxLossPct', t('Max total loss', 'Perte max totale')], ['splitPct', t('Your profit share', 'Ta part des profits')]] as const).filter(([k]) => k !== 'targetPct' || r?.phase !== 'funded')
  return <Modal wide title={title ?? (f.id ? t('Edit the account', 'Modifier le compte') : t('Add an account', 'Ajouter un compte'))} onClose={onClose} footer={<><Btn onClick={onClose}>{t('Cancel', 'Annuler')}</Btn><Btn kind="primary" type="submit" form="acc">{t('Save account', 'Enregistrer le compte')}</Btn></>}><form id="acc" className="stack" onSubmit={submit}>
    <div className="form">
      <Field label={t('Name', 'Nom')}><input required value={f.name ?? ''} placeholder={f.kind === 'prop' ? 'Challenge 100K' : undefined} onChange={e => set({ name: e.target.value })} /></Field>
      <Field label={t('Type', 'Type')}><select value={f.kind} onChange={e => set({ kind: e.target.value as Account['kind'], ...(e.target.value === 'prop' && !r ? { prop: { ...RULE0, start: today() } } : {}) })}>{Object.entries(KIND).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
      <Field label={t('Starting balance', 'Solde initial')} hint={t('The amount before your first recorded trade.', 'Le montant avant ton premier trade noté.')}><Num required min={1} value={f.balance} unit={settings.currency} onChange={balance => set({ balance })} /></Field>
      <Field label="Broker" hint={t('Where the account is open.', 'Là où le compte est ouvert.')}><input value={f.broker ?? ''} onChange={e => set({ broker: e.target.value })} /></Field>
      <Field label={t('Copies trades from', 'Copie les trades de')}><select value={f.copyFrom ?? ''} onChange={e => set({ copyFrom: e.target.value || undefined, copyRatio: f.copyRatio ?? 1 })}><option value="">{t('No account', 'Aucun compte')}</option>{data.accounts.filter(a => a.id !== f.id && !a.copyFrom && (!a.archived || a.id === f.copyFrom)).map(a => <option key={a.id} value={a.id}>{a.name}</option>)}</select></Field>
      {f.kind !== 'prop' && <Field label={t('Balance to reach', 'Solde à atteindre')} hint={t('Optional. Shows your progress on the account.', 'Facultatif. Montre ta progression sur le compte.')}><Num min={0} value={f.goal} unit={settings.currency} onChange={goal => set({ goal })} /></Field>}
      {f.copyFrom && <Field label={t('Copy ratio', 'Ratio de copie')} hint={t('2 means twice the size', '2 = taille doublée')}><Num required min={0.01} value={f.copyRatio} onChange={copyRatio => set({ copyRatio })} unit="×" /></Field>}
    </div>
    {f.kind === 'prop' && r && <>
      <div className="field"><span>{t('Start from a common rule set', 'Partir d’un modèle courant')}</span><div className="chips">{([['two-step', t('2-step challenge', 'Challenge 2 étapes')], ['one-step', t('1-step challenge', 'Challenge 1 étape')], ['futures', 'Futures'], ['funded', t('Funded', 'Financé')]] as const).map(([k, l]) => <button type="button" key={k} onClick={() => rule({ lock: undefined, payoutDays: undefined, ...PROP_TEMPLATES[k] })}>{l}</button>)}</div><small className="muted">{t('Generic examples. Copy the exact rules from your firm’s contract.', 'Exemples génériques. Recopie les règles exactes du contrat de ta firme.')}</small></div>
      <div className="form">
        <Field label={t('Firm', 'Firme')}><input list="firms" value={r.firm} onChange={e => rule({ firm: e.target.value })} /><datalist id="firms">{[...new Set(data.accounts.map(a => a.prop?.firm).filter(Boolean))].map(x => <option key={x} value={x} />)}</datalist></Field>
        <Field label={t('Phase', 'Phase')}><select value={r.phase} onChange={e => rule({ phase: e.target.value as PropRules['phase'], ...(e.target.value === 'funded' ? { targetPct: 0, payoutDays: r.payoutDays ?? 14 } : {}) })}>{Object.entries(PHASE).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
        <Field label={t('Started on', 'Commencé le')}><input type="date" value={r.start ?? ''} onChange={e => rule({ start: e.target.value || undefined })} /></Field>
        {!f.id && <Field label={t('Fee paid', 'Prix payé')} hint={t('Added to Payouts', 'Ajouté dans Retraits')}><Num min={0} value={fee} unit={settings.currency} onChange={setFee} /></Field>}
        {pct.map(([k, l]) => <Field key={k} label={l}><Num required min={0} max={100} unit="%" value={r[k]} onChange={v => rule({ [k]: v ?? 0 })} /></Field>)}
        <Field label={t('Minimum trading days', 'Jours de trading minimum')}><Num required min={0} value={r.minDays} onChange={v => rule({ minDays: v ?? 0 })} /></Field>
      </div>
      <Check checked={r.trailing} onChange={trailing => rule({ trailing })}>{t('The max loss follows my highest balance (trailing)', 'La perte max suit mon plus haut solde (trailing)')}</Check>
      {r.trailing && <Check checked={!!r.lock} onChange={lock => rule({ lock })}>{t('It stops rising at the starting balance', 'Elle s’arrête de monter au solde initial')}</Check>}
      <details className="more"><summary>{t('More rules (optional)', 'Autres règles (facultatif)')}</summary><div className="stack"><div className="form">
        <Field label={t('Best day, max share', 'Part max du meilleur jour')} hint={t('0 = no rule', '0 = pas de règle')}><Num min={0} max={100} unit="%" value={r.consistencyPct} onChange={v => rule({ consistencyPct: v ?? 0 })} /></Field>
        <Field label={t('Time limit', 'Délai maximum')}><Num min={0} unit={t('days', 'jours')} value={r.maxDays} onChange={maxDays => rule({ maxDays })} /></Field>
        <Field label={t('Payout every', 'Retrait tous les')}><Num min={0} unit={t('days', 'jours')} value={r.payoutDays} onChange={payoutDays => rule({ payoutDays })} /></Field>
        <Field label={t('Max size', 'Taille maximum')}><Num min={0} unit="lots" value={r.maxLots} onChange={maxLots => rule({ maxLots })} /></Field>
        <Field label={t('No trade around major news', 'Pas de trade autour des annonces')}><Num min={0} max={60} unit="min" value={r.newsMinutes} onChange={newsMinutes => rule({ newsMinutes })} /></Field>
      </div><Check checked={!!r.noWeekend} onChange={noWeekend => rule({ noWeekend })}>{t('No open position over the weekend', 'Pas de position ouverte le week-end')}</Check></div></details>
    </>}
    <Field label={t('Notes', 'Notes')} hint={t('Leverage, server, what this account is for. Never write a password here.', 'Levier, serveur, à quoi sert ce compte. N’écris jamais de mot de passe ici.')}><textarea rows={2} maxLength={500} value={f.note ?? ''} onChange={e => set({ note: e.target.value })} /></Field>
    {f.id && <Check checked={!!f.archived} onChange={archived => set({ archived })}>{t('Archive this account', 'Archiver ce compte')}</Check>}
  </form></Modal>
}

export function PayoutForm({ initial, onClose }: { initial: Partial<Payout>; onClose: () => void }) {
  const { t, data, db, settings, toast, money } = useApp(), [f, setF] = useState<Partial<Payout>>(initial), set = (p: Partial<Payout>) => setF(x => ({ ...x, ...p }))
  const acc = data.accounts.find(a => a.id === f.accountId), warn = acc && f.kind === 'payout' && f.amount ? payoutWarning(f.amount, payoutSource(acc, { trades: data.trades, payouts: data.payouts.filter(p => p.id !== f.id), settings, day: today() }), t, n => money(n)) : null
  return <Modal title={t('Payout or fee', 'Retrait ou frais')} onClose={onClose} footer={<><Btn onClick={onClose}>{t('Cancel', 'Annuler')}</Btn><Btn kind="primary" type="submit" form="pay">{t('Save', 'Enregistrer')}</Btn></>}><form id="pay" className="form" onSubmit={async e => { e.preventDefault(); await save(db, 'payouts', f as Payout); onClose(); toast(t('Saved', 'Enregistré')) }}><Field label={t('Type', 'Type')}><select value={f.kind} onChange={e => set({ kind: e.target.value as Payout['kind'] })}><option value="payout">{t('Payout', 'Retrait')}</option><option value="fee">{t('Fee', 'Frais')}</option></select></Field><Field label={t('Account', 'Compte')}><select value={f.accountId} onChange={e => set({ accountId: e.target.value })}>{data.accounts.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}</select></Field><Field label={t('Amount', 'Montant')} hint={f.kind === 'payout' && t('What you receive, after the firm’s share', 'Ce que tu reçois, après la part de la firme')}><Num required min={0.01} unit={settings.currency} value={f.amount} onChange={amount => set({ amount })} /></Field><Field label={t('Date', 'Date')}><input required type="date" value={f.date} onChange={e => set({ date: e.target.value })} /></Field><Field label={t('Status', 'Statut')}><select value={f.status} onChange={e => set({ status: e.target.value as Payout['status'] })}><option value="received">{t('Settled', 'Réglé')}</option><option value="pending">{t('Pending', 'En attente')}</option></select></Field><Field wide label={t('Note', 'Note')}><input value={f.note ?? ''} onChange={e => set({ note: e.target.value })} /></Field>{warn && <div className="note warn wide" role="status"><Bot size={18} aria-hidden /><div>{warn} <span className="muted">{t('You can still save it.', 'Tu peux l’enregistrer quand même.')}</span></div></div>}</form></Modal>
}
