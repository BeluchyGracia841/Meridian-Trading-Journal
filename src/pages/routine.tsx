import { dateFmt } from '../lib/i18n'
import { useEffect, useState, type ClipboardEvent, type ReactNode } from 'react'
import { ArrowDown, ArrowUp, Check as Tick, ChevronLeft, ChevronRight, Coffee, Copy, Pause, Pencil, Play, Plus, Trash2 } from 'lucide-react'
import { isCopy } from '../lib/advisor'
import { useApp } from '../lib/app'
import { adoptOld, bookOf, byOrder, dayItems, dayScore, daysText, history, ideas, KEPT, minutesOf, moveRitual, newStep, oldTasks, readSteps, removeRitual, ritualStats, routineEdge, saveRitual, setDay, streaks, tick, WEEK, type Book, type DayItem, type RitualDraft } from '../lib/routine'
import { addDays, mean, pad, parseDay, today, weekStart } from '../lib/stats'
import type { RitualStep } from '../lib/types'
import { Bars } from '../ui/charts'
import { Btn, Card, Check, cx, Empty, Field, Meter, Modal, Num, Page, Stat, Tabs, Tag } from '../ui/kit'

type View = 'day' | 'mine' | 'track'
const pct = (x: number) => `${Math.round(x * 100)} %`, tone = (x: number) => x >= KEPT ? 'gain' as const : x >= .5 ? 'warn' as const : 'loss' as const
const useDayName = () => { const { locale } = useApp(); return (i: number, weekday: 'short' | 'long' = 'short') => dateFmt(locale, { weekday }).format(new Date(2024, 0, 7 + i)) }
const blank = (): RitualDraft => ({ name: '', steps: [], days: [1, 2, 3, 4, 5], remind: false })

export function Routine() {
  const { t, data, settings } = useApp(), book = bookOf({ ...data, settings }), [view, setView] = useState<View>('day'), [day, setDate] = useState(today()), [form, setForm] = useState<RitualDraft | null>(null), none = !data.rituals.length
  return <Page title={t('My trading routine', 'Ma routine de trading')} lead={t('You write it, you keep it, you see what it changes.', 'Tu l’écris, tu la tiens, tu vois ce qu’elle change.')} actions={<Btn kind="primary" icon={Plus} onClick={() => setForm(blank())}>{t('Create a routine', 'Créer une routine')}</Btn>}>
    {(!none || data.routines.length > 0) && <div className="row"><Tabs<View> label={t('Sections', 'Parties')} value={view} onChange={setView} items={[['day', t('My day', 'Ma journée')], ['mine', t('My routines', 'Mes routines')], ['track', t('Tracking', 'Suivi')]]} /></div>}
    {view === 'track' ? <Track book={book} onDay={d => { setDate(d); setView('day') }} /> : none ? <Start book={book} onEdit={setForm} /> : view === 'day' ? <Day book={book} day={day} setDate={setDate} /> : <Mine book={book} onEdit={setForm} />}
    {form && <Editor initial={form} onClose={() => setForm(null)} />}
  </Page>
}

/* ---------- First visit ---------- */
function Start({ book, onEdit }: { book: Book; onEdit: (r: RitualDraft) => void }) {
  const { t, db, settings, toast } = useApp(), old = oldTasks(book), r = settings.reminders.routine
  return <>
    {old.length > 0 && <Card title={t('Your former list', 'Ton ancienne liste')} className="lift"><div className="stack"><p>{old.join(', ')}</p><div className="row"><Btn kind="primary" onClick={async () => { await adoptOld(db, book, t('My routine', 'Ma routine'), r); toast(t('Your list is now a routine you can edit', 'Ta liste est devenue une routine modifiable')) }}>{t('Keep it as a routine', 'La garder comme routine')}</Btn></div><p className="muted small">{t('The days you already ticked stay in your tracking.', 'Les jours déjà cochés restent dans ton suivi.')}</p></div></Card>}
    <Empty title={t('No routine yet', 'Aucune routine')} body={t('Write the steps you want to follow before, during or after your sessions.', 'Écris les étapes que tu veux suivre avant, pendant ou après tes sessions.')} action={<Btn kind="primary" icon={Plus} onClick={() => onEdit(blank())}>{t('Write my first routine', 'Écrire ma première routine')}</Btn>} />
    <Ideas onEdit={onEdit} />
  </>
}
function Ideas({ onEdit }: { onEdit: (r: RitualDraft) => void }) {
  const { t } = useApp(), name = useDayName()
  return <Card title={t('Need an idea?', 'Besoin d’une idée ?')}><p className="muted" style={{ marginBottom: 12 }}>{t('Open one, change what you want, then save it. Nothing is added without you.', 'Ouvre un modèle, change ce que tu veux, puis enregistre-le. Rien n’est ajouté sans toi.')}</p><div className="mist">{ideas(t).map(r => <div key={r.name}><button onClick={() => onEdit(r)}><strong>{r.name}</strong><br /><span className="muted small">{t(`${r.steps.length} steps`, `${r.steps.length} étapes`)} · {daysText(r.days, t, name)}</span></button></div>)}</div></Card>
}

/* ---------- The day ---------- */
function Day({ book, day, setDate }: { book: Book; day: string; setDate: (d: string) => void }) {
  const { t, db, fmtDate } = useApp(), now = today(), name = useDayName(), start = weekStart(day), items = dayItems(book, day), score = dayScore(book, day), rec = book.days.find(d => d.date === day), run = streaks(book), future = day > now, [open, setOpen] = useState<string[]>([]), [play, setPlay] = useState<DayItem | null>(null)
  useEffect(() => setOpen([]), [day])
  const extra = future ? [] : byOrder(book.rituals).filter(r => !r.paused && r.steps.length && !items.some(i => i.id === r.id) && (day === now || r.since <= day)), shown = [...items, ...extra.filter(r => open.includes(r.id)).map(r => ({ id: r.id, name: r.name, steps: r.steps, done: [], time: r.time, free: true }))], legacy = !items.length && !!rec?.done.length
  return <>
    <Card><div className="week-strip"><Btn kind="quiet" icon={ChevronLeft} aria-label={t('Previous week', 'Semaine précédente')} onClick={() => setDate(addDays(day, -7))} />{Array.from({ length: 7 }, (_, i) => addDays(start, i)).map(d => { const s = d > now ? null : dayScore(book, d), rest = book.days.find(x => x.date === d)?.rest; return <button key={d} type="button" className={cx('wd', d === now && 'now')} aria-pressed={d === day} aria-label={`${fmtDate(d, { dateStyle: 'full' })}${s !== null ? `, ${pct(s)}` : ''}`} onClick={() => setDate(d)}><span>{name(parseDay(d).getDay())}</span><b>{parseDay(d).getDate()}</b><small className={s === null ? '' : tone(s)}>{rest ? t('rest', 'repos') : s === null ? '–' : pct(s)}</small></button> })}<Btn kind="quiet" icon={ChevronRight} aria-label={t('Next week', 'Semaine suivante')} onClick={() => setDate(addDays(day, 7))} /></div></Card>
    <div className="grid g21"><div className="stack">
      <h2 className="cap">{day === now ? t('Today', 'Aujourd’hui') : fmtDate(day, { weekday: 'long', day: 'numeric', month: 'long' })}</h2>
      {rec?.rest && <div className="note"><Coffee size={18} aria-hidden /><span>{t('Rest day: it does not count, and your streak is safe.', 'Jour de repos : il ne compte pas, et ta série est protégée.')}</span></div>}
      {legacy && <div className="note"><span>{t('Ticked with your former list: ', 'Coché avec ton ancienne liste : ')}{rec!.done.join(', ')}</span></div>}
      {!shown.length && !legacy && <p className="muted">{t('Nothing planned for this day.', 'Rien de prévu ce jour-là.')}</p>}
      {shown.map(i => <Checklist key={i.id} item={i} day={day} disabled={future} onPlay={() => setPlay(i)} />)}
      {extra.some(r => !open.includes(r.id)) && <Card title={t('When you need it', 'Quand tu en as besoin')}><div className="chips">{extra.filter(r => !open.includes(r.id)).map(r => <button key={r.id} type="button" onClick={() => setOpen([...open, r.id])}>+ {r.name}</button>)}</div></Card>}
    </div><div className="stack">
      <Card><div className="stack"><Stat label={t('Done this day', 'Fait ce jour')} value={score === null ? '–' : pct(score)} />{score !== null && <Meter value={score} tone={tone(score)} label={t('Done this day', 'Fait ce jour')} />}<div className="stats"><Stat label={t('Current streak', 'Série en cours')} value={t(`${run.now} days`, `${run.now} j`)} /><Stat label={t('Best streak', 'Meilleure série')} value={t(`${run.best} days`, `${run.best} j`)} /></div><p className="muted small">{t('A day is kept from 80% of its steps.', 'Une journée est tenue à partir de 80 % des étapes.')}</p></div></Card>
      {!future && <Card title={t('Notes', 'Notes')}><div className="stack"><DayNote key={day} day={day} saved={rec?.note ?? ''} /><Check checked={!!rec?.rest} onChange={rest => void setDay(db, day, { rest })}>{t('Rest day, I am not trading', 'Jour de repos, je ne trade pas')}</Check></div></Card>}
    </div></div>
    {play && <Player item={play} day={day} onClose={() => setPlay(null)} />}
  </>
}
function DayNote({ day, saved }: { day: string; saved: string }) {
  const { t, db } = useApp(), [text, setText] = useState(saved)
  return <Field label={t('How did it go?', 'Comment ça s’est passé ?')} hint={t('Saved when you leave the box.', 'Enregistré quand tu quittes la case.')}><textarea rows={3} maxLength={1000} value={text} onChange={e => setText(e.target.value)} onBlur={() => { if (text !== saved) void setDay(db, day, { note: text.trim() }) }} /></Field>
}
function Checklist({ item, day, disabled, onPlay }: { item: DayItem; day: string; disabled: boolean; onPlay: () => void }) {
  const { t, db } = useApp(), n = item.done.length, all = n === item.steps.length, min = minutesOf(item.steps)
  return <Card title={item.name} action={!disabled && (all ? <Tag tone="gain">{t('Done', 'Terminée')}</Tag> : <Btn icon={Play} onClick={onPlay}>{n ? t('Continue', 'Continuer') : t('Start', 'Lancer')}</Btn>)}><div className="stack">
    <p className="muted small">{[item.time, t(`${n} of ${item.steps.length} steps`, `${n} sur ${item.steps.length} étapes`), min ? `${min} min` : '', item.free ? t('on demand, not in the score', 'à la demande, hors score') : ''].filter(Boolean).join(' · ')}</p>
    <Meter value={n / item.steps.length} tone={all ? 'gain' : undefined} label={item.name} />
    <ul className="steps">{item.steps.map(s => { const on = item.done.includes(s.id); return <li key={s.id}><label className={cx(on && 'on')}><input type="checkbox" disabled={disabled} checked={on} onChange={() => void tick(db, day, item, s.id)} /><span>{s.label}</span>{s.minutes && <small>{s.minutes} min</small>}</label></li> })}</ul>
  </div></Card>
}
/** One step at a time, with a countdown when the step has a length. */
function Player({ item, day, onClose }: { item: DayItem; day: string; onClose: () => void }) {
  const { t, db } = useApp(), [todo] = useState(() => item.steps.filter(s => !item.done.includes(s.id))), [i, setI] = useState(0), [done, setDone] = useState(item.done.length), s: RitualStep | undefined = todo[i]
  const [end, setEnd] = useState<number | null>(null), [left, setLeft] = useState((todo[0]?.minutes ?? 0) * 60)
  useEffect(() => { if (end === null) return; const f = () => { const x = Math.max(0, Math.ceil((end - Date.now()) / 1000)); setLeft(x); if (!x) setEnd(null) }; f(); const h = setInterval(f, 250); return () => clearInterval(h) }, [end])
  const next = async (ok: boolean) => { if (ok) { await tick(db, day, item, s!.id, true); setDone(done + 1) } setEnd(null); setLeft((todo[i + 1]?.minutes ?? 0) * 60); setI(i + 1) }
  return <Modal title={item.name} onClose={onClose} footer={s ? <><Btn onClick={() => void next(false)}>{t('Skip', 'Passer')}</Btn><Btn kind="primary" icon={Tick} onClick={() => void next(true)}>{t('Done, next', 'Fait, suivant')}</Btn></> : <Btn kind="primary" onClick={onClose}>{t('Close', 'Fermer')}</Btn>}>
    <div className="player" aria-live="polite">{s ? <><span className="muted">{t(`Step ${i + 1} of ${todo.length}`, `Étape ${i + 1} sur ${todo.length}`)}</span><strong>{s.label}</strong>{s.minutes && <div className="stack" aria-live="off"><span className="count num">{pad(Math.floor(left / 60))}:{pad(left % 60)}</span>{left === 0 ? <Tag tone="gain">{t('Time is up', 'Temps écoulé')}</Tag> : <Btn icon={end === null ? Play : Pause} onClick={() => setEnd(end === null ? Date.now() + left * 1000 : null)}>{end === null ? t('Start the timer', 'Lancer le minuteur') : t('Pause', 'Pause')}</Btn>}</div>}</>
      : <><strong>{done >= item.steps.length ? t('Routine complete.', 'Routine terminée.') : t(`${done} of ${item.steps.length} steps done.`, `${done} étapes sur ${item.steps.length} faites.`)}</strong><span className="muted">{done >= item.steps.length ? t('Well done.', 'Bien joué.') : t('You can come back to the others later.', 'Tu peux revenir aux autres plus tard.')}</span></>}</div>
  </Modal>
}

/* ---------- Routines ---------- */
function Mine({ book, onEdit }: { book: Book; onEdit: (r: RitualDraft) => void }) {
  const { t, db, ask, toast } = useApp(), name = useDayName(), list = byOrder(book.rituals), from = addDays(today(), -29)
  return <>{list.map((r, i) => { const st = ritualStats(book, r.id, from); return <Card key={r.id} title={<>{r.name} {r.paused && <Tag tone="warn">{t('Paused', 'En pause')}</Tag>}</>} action={<div className="row"><Btn kind="quiet" icon={ArrowUp} disabled={!i} aria-label={t(`Move ${r.name} up`, `Monter ${r.name}`)} onClick={() => void moveRitual(db, list, r.id, -1)} /><Btn kind="quiet" icon={ArrowDown} disabled={i === list.length - 1} aria-label={t(`Move ${r.name} down`, `Descendre ${r.name}`)} onClick={() => void moveRitual(db, list, r.id, 1)} /></div>}><div className="stack">
    <p className="muted">{[daysText(r.days, t, name), r.time, r.remind && r.time && r.days.length ? t('with a reminder', 'avec rappel') : '', minutesOf(r.steps) ? `${minutesOf(r.steps)} min` : '', st.n ? t(`${pct(st.rate)} done over 30 days`, `${pct(st.rate)} fait sur 30 jours`) : ''].filter(Boolean).join(' · ')}</p>
    <ol className="step-list">{r.steps.map(s => <li key={s.id}>{s.label}{s.minutes && <span className="muted"> · {s.minutes} min</span>}</li>)}</ol>
    <div className="row"><Btn icon={Pencil} onClick={() => onEdit(r)}>{t('Edit', 'Modifier')}</Btn><Btn icon={Copy} onClick={() => onEdit({ name: `${r.name} (${t('copy', 'copie')})`, steps: r.steps.map(s => newStep(s.label, s.minutes)), days: r.days, time: r.time, remind: r.remind })}>{t('Duplicate', 'Dupliquer')}</Btn><Btn icon={r.paused ? Play : Pause} onClick={() => void saveRitual(db, { ...r, paused: !r.paused })}>{r.paused ? t('Resume', 'Reprendre') : t('Pause', 'Mettre en pause')}</Btn><Btn kind="quiet" icon={Trash2} aria-label={t(`Delete ${r.name}`, `Supprimer ${r.name}`)} onClick={async () => { if (await ask(t(`Delete “${r.name}”?`, `Supprimer « ${r.name} » ?`), t('The days already tracked stay in your history.', 'Les jours déjà suivis restent dans ton historique.'), t('Delete routine', 'Supprimer la routine'))) { await removeRitual(db, r); toast(t('Routine deleted', 'Routine supprimée')) } }} /></div>
  </div></Card> })}<Ideas onEdit={onEdit} /></>
}
function Editor({ initial, onClose }: { initial: RitualDraft; onClose: () => void }) {
  const { t, db, toast } = useApp(), name = useDayName(), [f, setF] = useState<RitualDraft>(initial), [add, setAdd] = useState(''), [err, setErr] = useState(''), set = (p: Partial<RitualDraft>) => setF(x => ({ ...x, ...p }))
  const step = (id: string, p: Partial<RitualStep>) => set({ steps: f.steps.map(s => s.id === id ? { ...s, ...p } : s) }), move = (i: number, by: number) => { const l = [...f.steps]; [l[i], l[i + by]] = [l[i + by], l[i]]; set({ steps: l }) }
  const push = () => { const x = readSteps(add); if (x.length) { set({ steps: [...f.steps, ...x] }); setAdd(''); setErr('') } }
  const paste = (e: ClipboardEvent) => { const x = e.clipboardData.getData('text'); if (!x.trim().includes('\n')) return; e.preventDefault(); set({ steps: [...f.steps, ...readSteps(x)] }); setErr('') }
  const store = async () => {
    // A step still being typed is saved too.
    const steps = [...f.steps, ...readSteps(add)].map(s => ({ ...s, label: s.label.trim() })).filter(s => s.label)
    if (!steps.length) { setErr(t('Add at least one step.', 'Ajoute au moins une étape.')); return }
    await saveRitual(db, { ...f, name: f.name.trim(), steps, time: f.time || undefined, remind: f.remind && !!f.time && f.days.length > 0 }); toast(t('Routine saved', 'Routine enregistrée')); onClose()
  }
  return <Modal wide title={f.id ? t('Edit the routine', 'Modifier la routine') : t('New routine', 'Nouvelle routine')} onClose={onClose} footer={<><Btn onClick={onClose}>{t('Cancel', 'Annuler')}</Btn><Btn kind="primary" type="submit" form="rit">{t('Save the routine', 'Enregistrer la routine')}</Btn></>}><form id="rit" className="stack" onSubmit={e => { e.preventDefault(); void store() }}>
    <Field label={t('Name', 'Nom')}><input required maxLength={60} value={f.name} onChange={e => set({ name: e.target.value })} placeholder={t('Before London, evening review…', 'Avant Londres, bilan du soir…')} /></Field>
    <div className="field"><span>{t('My steps', 'Mes étapes')}</span>
      {f.steps.map((s, i) => <div className="step-edit" key={s.id}><input aria-label={t(`Step ${i + 1}`, `Étape ${i + 1}`)} maxLength={120} value={s.label} onChange={e => step(s.id, { label: e.target.value })} /><Num min={0} max={600} step={1} unit="min" aria-label={t(`Minutes for step ${i + 1}`, `Minutes de l’étape ${i + 1}`)} value={s.minutes} onChange={v => step(s.id, { minutes: v && v > 0 ? Math.round(v) : undefined })} /><span className="row"><Btn kind="quiet" icon={ArrowUp} disabled={!i} aria-label={t('Move up', 'Monter')} onClick={() => move(i, -1)} /><Btn kind="quiet" icon={ArrowDown} disabled={i === f.steps.length - 1} aria-label={t('Move down', 'Descendre')} onClick={() => move(i, 1)} /><Btn kind="quiet" icon={Trash2} aria-label={t('Remove this step', 'Retirer cette étape')} onClick={() => set({ steps: f.steps.filter(x => x.id !== s.id) })} /></span></div>)}
      <div className="step-add"><input aria-label={t('New step', 'Nouvelle étape')} value={add} onChange={e => setAdd(e.target.value)} onPaste={paste} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); push() } }} placeholder={t('Write a step, then press Enter', 'Écris une étape, puis appuie sur Entrée')} /><Btn icon={Plus} disabled={!add.trim()} onClick={push}>{t('Add', 'Ajouter')}</Btn></div>
      <small>{t('You can paste a whole list: one step per line. Minutes are optional and give you a timer.', 'Tu peux coller une liste entière : une étape par ligne. Les minutes sont facultatives et te donnent un minuteur.')}</small></div>
    {err && <div className="note bad" role="alert">{err}</div>}
    <div className="field"><span>{t('Days', 'Jours')}</span><div className="chips">{WEEK.map(i => <button key={i} type="button" aria-label={name(i, 'long')} aria-pressed={f.days.includes(i)} onClick={() => set({ days: f.days.includes(i) ? f.days.filter(x => x !== i) : [...f.days, i] })}>{name(i)}</button>)}</div><small>{f.days.length ? t('It counts in your score on these days.', 'Elle compte dans ton score ces jours-là.') : t('No day: you start it when you need it, and it never lowers your score.', 'Aucun jour : tu la lances quand tu en as besoin, sans effet sur ton score.')}</small></div>
    <div className="form"><Field label={t('Time (optional)', 'Heure (facultatif)')}><input type="time" value={f.time ?? ''} onChange={e => set({ time: e.target.value || undefined, ...(e.target.value && !f.time ? { remind: true } : {}) })} /></Field>{f.time && f.days.length > 0 && <div className="field" style={{ alignContent: 'end' }}><Check checked={f.remind} onChange={remind => set({ remind })}>{t('Remind me at this time', 'Me le rappeler à cette heure')}</Check></div>}</div>
    {f.id && <p className="muted small">{t('Your changes start today. Past days keep the steps they had.', 'Tes changements commencent aujourd’hui. Les jours passés gardent leurs étapes d’origine.')}</p>}
  </form></Modal>
}

/* ---------- Tracking ---------- */
function Track({ book, onDay }: { book: Book; onDay: (d: string) => void }) {
  const { t, trades, money, locale, fmtDate } = useApp(), now = today(), from = addDays(now, -29), h = history(book, from, now), run = streaks(book), [month, setMonth] = useState(now.slice(0, 7)), name = useDayName(), rows = byOrder(book.rituals).filter(r => r.days.length).map(r => ({ r, s: ritualStats(book, r.id, from) })).filter(x => x.s.n), e = routineEdge(trades.filter(x => !isCopy(x)), book)
  const steps = rows.flatMap(({ r, s }) => s.steps.filter(x => x.n >= 3 && x.rate < 1).map(x => ({ label: x.label, value: x.rate, sub: r.name }))).sort((a, b) => a.value - b.value).slice(0, 8), notes = book.days.filter(d => d.note).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 5)
  const first = parseDay(`${month}-01`), n = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate(), lead = (first.getDay() + 6) % 7, go = (by: number) => { const d = new Date(first.getFullYear(), first.getMonth() + by, 1); setMonth(`${d.getFullYear()}-${pad(d.getMonth() + 1)}`) }
  const side = (label: string, s: typeof e.kept): ReactNode => <div className="stack"><strong>{label}</strong><div className="stats"><Stat label={t('Average per trade', 'Moyenne par trade')} value={money(s.expectancy, { sign: true })} tone={s.expectancy} /><Stat label={t('Win rate', 'Taux de réussite')} value={pct(s.winRate)} /><Stat label={t('Trades', 'Trades')} value={s.n} /></div></div>
  return <>
    <Card title={t('Last 30 days', '30 derniers jours')}><div className="stats"><Stat label={t('Average', 'Moyenne')} value={h.length ? pct(mean(h.map(x => x.score))) : '–'} /><Stat label={t('Days kept', 'Jours tenus')} value={`${h.filter(x => x.score >= KEPT).length} / ${h.length}`} /><Stat label={t('Current streak', 'Série en cours')} value={t(`${run.now} days`, `${run.now} j`)} /><Stat label={t('Best streak', 'Meilleure série')} value={t(`${run.best} days`, `${run.best} j`)} /></div></Card>
    <div className="grid g2"><Card title={<span className="cap" style={{ display: 'inline-block' }}>{dateFmt(locale, { month: 'long', year: 'numeric' }).format(first)}</span>} action={<div className="row"><Btn kind="quiet" icon={ChevronLeft} aria-label={t('Previous month', 'Mois précédent')} onClick={() => go(-1)} /><Btn kind="quiet" icon={ChevronRight} aria-label={t('Next month', 'Mois suivant')} disabled={month >= now.slice(0, 7)} onClick={() => go(1)} /></div>}>
      <div className="rcal">{WEEK.map(i => <span key={i} className="muted small">{name(i)}</span>)}{Array.from({ length: lead }, (_, i) => <i key={`x${i}`} />)}{Array.from({ length: n }, (_, i) => { const d = `${month}-${pad(i + 1)}`, s = d > now ? null : dayScore(book, d), rest = book.days.find(x => x.date === d)?.rest; return <button key={d} type="button" disabled={d > now} className={cx(s !== null && tone(s), d === now && 'now')} aria-label={`${fmtDate(d, { dateStyle: 'long' })}: ${rest ? t('rest', 'repos') : s === null ? t('nothing planned', 'rien de prévu') : pct(s)}`} onClick={() => onDay(d)}><b>{i + 1}</b><small>{rest ? t('rest', 'repos') : s === null ? '' : pct(s)}</small></button> })}</div>
      <p className="muted small" style={{ marginTop: 10 }}>{t('Green: 80% or more. Yellow: 50 to 79%. Red: below 50%.', 'Vert : 80 % ou plus. Jaune : de 50 à 79 %. Rouge : moins de 50 %.')}</p></Card>
      <Card title={t('Steps you skip most', 'Les étapes que tu oublies le plus')}>{steps.length ? <><Bars neutral data={steps.map((s, i) => ({ ...s, label: steps.findIndex(x => x.label === s.label) === i ? s.label : `${s.label} (${s.sub})` }))} fmt={pct} /><p className="muted small" style={{ marginTop: 10 }}>{t('Share of days done. A step you always skip may be too long: shorten or remove it.', 'Part des jours où l’étape est faite. Une étape toujours sautée est peut-être trop longue : raccourcis-la ou retire-la.')}</p></> : <p className="muted">{t('Nothing to show: either no step was skipped, or fewer than 3 days are tracked.', 'Rien à montrer : aucune étape oubliée, ou moins de 3 jours suivis.')}</p>}</Card></div>
    <Card title={t('Does your routine help your results?', 'Ta routine aide-t-elle tes résultats ?')}>{e.enough ? <div className="stack"><div className="grid g2">{side(t('Days with the routine kept', 'Jours avec la routine tenue'), e.kept)}{side(t('Other days', 'Les autres jours'), e.missed)}</div><div className={cx('note', e.kept.expectancy > e.missed.expectancy ? 'good' : 'warn')}><span>{e.kept.expectancy > e.missed.expectancy ? t(`You earn ${money(e.kept.expectancy - e.missed.expectancy)} more per trade when the routine is kept.`, `Tu gagnes ${money(e.kept.expectancy - e.missed.expectancy)} de plus par trade quand la routine est tenue.`) : t('No gain visible so far. Check that your steps really prepare your trades.', 'Pas de gain visible pour l’instant. Vérifie que tes étapes préparent vraiment tes trades.')}</span></div><p className="muted small">{t('A link between the two is not proof: other things change from day to day.', 'Un lien entre les deux n’est pas une preuve : d’autres choses changent d’un jour à l’autre.')}</p></div> : <p className="muted">{t(`At least 5 closed trades are needed on each side. So far: ${e.kept.n} with the routine kept, ${e.missed.n} without.`, `Il faut au moins 5 trades clôturés de chaque côté. Pour l’instant : ${e.kept.n} avec la routine tenue, ${e.missed.n} sans.`)}</p>}</Card>
    {rows.length > 0 && <Card title={t('Routine by routine, 30 days', 'Routine par routine, 30 jours')}><div className="scroll"><table><thead><tr><th>{t('Routine', 'Routine')}</th><th className="r">{t('Days planned', 'Jours prévus')}</th><th className="r">{t('Average', 'Moyenne')}</th><th className="r">{t('Streak', 'Série')}</th></tr></thead><tbody>{rows.map(({ r, s }) => <tr key={r.id}><td><strong>{r.name}</strong></td><td className="r">{s.n}</td><td className="r"><Tag tone={tone(s.rate)}>{pct(s.rate)}</Tag></td><td className="r">{s.run}</td></tr>)}</tbody></table></div></Card>}
    {notes.length > 0 && <Card title={t('Latest notes', 'Dernières notes')}><div className="list">{notes.map(d => <div key={d.date}><button type="button" className="link" onClick={() => onDay(d.date)}>{fmtDate(d.date, { dateStyle: 'medium' })}</button><p className="prose">{d.note}</p></div>)}</div></Card>}
  </>
}
