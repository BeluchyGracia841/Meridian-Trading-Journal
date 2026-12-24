import { save, type JournalDB } from './db'
import { addDays, computeStats, mean, parseDay, sum, today } from './stats'
import type { Ritual, RitualLog, RitualStep, RoutineDay, Settings, Trade } from './types'

type T = (en: string, fr: string) => string
/** Everything needed to score a day. `old` is the single task list used before traders wrote their own routines. */
export interface Book { rituals: Ritual[]; days: RoutineDay[]; old: string[] }
export const bookOf = (x: { rituals: Ritual[]; routines: RoutineDay[]; settings: Settings }): Book => ({ rituals: x.rituals, days: x.routines, old: x.settings.routine })
export interface DayItem { id: string; name: string; steps: RitualStep[]; done: string[]; time?: string; /** Done by choice on a day it was not planned: never counts against the score. */ free: boolean }

export const KEPT = .8
/** Weekdays in display order, Monday first. */
export const WEEK = [1, 2, 3, 4, 5, 6, 0]
export function daysText(days: number[], t: T, name: (i: number) => string) {
  if (!days.length) return t('On demand', 'À la demande'); if (days.length === 7) return t('Every day', 'Tous les jours')
  const l = WEEK.filter(d => days.includes(d)); return l.join() === '1,2,3,4,5' ? t('Monday to Friday', 'Du lundi au vendredi') : l.map(d => name(d)).join(', ')
}
export const planned = (r: Ritual, date: string) => !r.paused && r.steps.length > 0 && date >= r.since && r.days.includes(parseDay(date).getDay())
export const byOrder = (rs: Ritual[]) => [...rs].sort((a, b) => a.order - b.order || a.name.localeCompare(b.name))
export const minutesOf = (steps: RitualStep[]) => sum(steps.map(s => s.minutes ?? 0))

/** The routines of a day. Past days keep the steps they had then, so editing a routine never rewrites history. */
export function dayItems(b: Book, date: string, now = today()): DayItem[] {
  const logs = b.days.find(d => d.date === date)?.log ?? [], live = byOrder(b.rituals), out: DayItem[] = [], seen = new Set<string>()
  const old = (l: RitualLog): DayItem => ({ id: l.id, name: l.name, steps: l.steps, done: l.done, free: !!l.free })
  for (const r of live) {
    const l = logs.find(x => x.id === r.id), on = planned(r, date); seen.add(r.id)
    if (l && date < now) out.push({ ...old(l), time: r.time })
    else if (on || l?.done.length) out.push({ id: r.id, name: r.name, steps: r.steps, done: (l?.done ?? []).filter(id => r.steps.some(s => s.id === id)), time: r.time, free: !on })
  }
  return [...out, ...logs.filter(l => !seen.has(l.id) && (date < now || l.done.length)).map(old)]
}
/** Share of the planned steps done, or null when nothing was planned or on a rest day. */
export function dayScore(b: Book, date: string, now = today()): number | null {
  const rec = b.days.find(d => d.date === date); if (rec?.rest) return null
  const items = dayItems(b, date, now).filter(i => !i.free && i.steps.length)
  if (items.length) return sum(items.map(i => i.done.length)) / sum(items.map(i => i.steps.length))
  if (!rec?.done.length || rec.log?.length) return null
  return b.old.length ? b.old.filter(x => rec.done.includes(x)).length / b.old.length : Math.min(1, rec.done.length / 6)
}
/** Scored days of a period. Today only counts once it is a success: it is not over yet. */
export function history(b: Book, from: string, to: string, now = today()) {
  const out: { date: string; score: number }[] = [], end = to < now ? to : now
  for (let d = from; d <= end; d = addDays(d, 1)) { const score = dayScore(b, d, now); if (score !== null && (d < now || score >= KEPT)) out.push({ date: d, score }) }
  return out
}
export const firstDay = (b: Book, now = today()) => { const x = [...b.days.map(d => d.date), ...b.rituals.map(r => r.since)].sort()[0] ?? now, limit = addDays(now, -800); return x < limit ? limit : x > now ? now : x }
/** Days in a row at 80 % or more. Days with nothing planned and rest days are skipped. */
export function streaks(b: Book, now = today()) {
  let run = 0, best = 0
  for (const d of history(b, firstDay(b, now), now, now)) { run = d.score >= KEPT ? run + 1 : 0; best = Math.max(best, run) }
  return { now: run, best }
}
/** One routine over a period: how often it was kept, its run, and how often each step was done. */
export function ritualStats(b: Book, id: string, from: string, now = today()) {
  const days: DayItem[] = []; let run = 0
  for (let d = from; d <= now; d = addDays(d, 1)) {
    if (b.days.find(x => x.date === d)?.rest) continue
    const i = dayItems(b, d, now).find(x => x.id === id); if (!i || i.free || !i.steps.length) continue
    const kept = i.done.length / i.steps.length >= KEPT; if (d === now && !kept) continue
    days.push(i); run = kept ? run + 1 : 0
  }
  const steps = (b.rituals.find(r => r.id === id)?.steps ?? []).map(s => { const on = days.filter(d => d.steps.some(x => x.id === s.id)); return { ...s, n: on.length, rate: on.length ? on.filter(d => d.done.includes(s.id)).length / on.length : 0 } })
  return { n: days.length, rate: mean(days.map(d => d.done.length / d.steps.length)), run, steps }
}
/** Results of the trades opened on days with the routine kept, against the other scored days. */
export function routineEdge(trades: Trade[], b: Book, now = today()) {
  const score = new Map<string, number | null>(), of = (d: string) => { if (!score.has(d)) score.set(d, dayScore(b, d, now)); return score.get(d)! }
  const pick = (f: (x: number) => boolean) => computeStats(trades.filter(t => { const d = t.openedAt.slice(0, 10), s = of(d); return s !== null && (d < now || s >= KEPT) && f(s) }))
  const kept = pick(s => s >= KEPT), missed = pick(s => s < KEPT); return { kept, missed, enough: kept.n >= 5 && missed.n >= 5 }
}
/** Planned routines of today with a reminder time. */
export function reminders(b: Book, now = today()) {
  if (b.days.find(d => d.date === now)?.rest) return []
  return dayItems(b, now, now).filter(i => !i.free).flatMap(i => { const r = b.rituals.find(x => x.id === i.id); return r?.remind && r.time ? [{ id: r.id, name: r.name, time: r.time, score: i.done.length / i.steps.length }] : [] })
}

/* ---------- Changes. Each one reads the day again first, so quick clicks never undo each other ---------- */
async function editDay(db: JournalDB, date: string, f: (d: RoutineDay) => Partial<RoutineDay>) {
  await db.transaction('rw', db.of('routines'), async () => {
    const rec = await db.of('routines').get(date), base: RoutineDay = rec && !rec.deleted ? rec : { id: date, date, done: [], updatedAt: 0, dirty: 1 }
    await save(db, 'routines', { ...base, ...f(base) })
  })
}
export const tick = (db: JournalDB, date: string, item: DayItem, step: string, on?: boolean) => editDay(db, date, d => {
  const log = d.log ?? [], was = log.find(l => l.id === item.id)?.done.filter(x => item.steps.some(s => s.id === x)) ?? [], want = on ?? !was.includes(step), done = want ? [...new Set([...was, step])] : was.filter(x => x !== step)
  const rest = log.filter(l => l.id !== item.id), entry: RitualLog = { id: item.id, name: item.name, steps: item.steps, done, ...(item.free ? { free: true } : {}) }
  return { log: item.free && !done.length ? rest : [...rest, entry] }
})
export const setDay = (db: JournalDB, date: string, p: Pick<Partial<RoutineDay>, 'rest' | 'note'>) => editDay(db, date, () => p)

/** Writes the missed days of a routine before its schedule changes, so they stay in the history. */
async function freeze(db: JournalDB, r: Ritual, now: string) {
  for (let d = r.since < addDays(now, -800) ? addDays(now, -800) : r.since; d < now; d = addDays(d, 1)) if (planned(r, d) && !(await db.of('routines').get(d))?.log?.some(l => l.id === r.id)) await editDay(db, d, x => ({ log: [...x.log ?? [], { id: r.id, name: r.name, steps: r.steps, done: [] }] }))
}
export type RitualDraft = Omit<Ritual, 'id' | 'updatedAt' | 'dirty' | 'deleted' | 'since' | 'order'> & { id?: string }
export async function saveRitual(db: JournalDB, r: RitualDraft, now = today()) {
  return db.transaction('rw', db.of('rituals'), db.of('routines'), async () => {
    const all = (await db.of('rituals').toArray()).filter(x => !x.deleted), old = all.find(x => x.id === r.id), moved = !!old && (old.paused !== r.paused || [...old.days].sort().join() !== [...r.days].sort().join() || old.steps.map(s => s.id).join() !== r.steps.map(s => s.id).join())
    if (old && moved) await freeze(db, old, now)
    return (await save(db, 'rituals', { ...r, since: old && !moved ? old.since : now, order: old?.order ?? Math.max(0, ...all.map(x => x.order)) + 1 }))[0]
  })
}
export async function removeRitual(db: JournalDB, r: Ritual, now = today()) {
  await db.transaction('rw', db.of('rituals'), db.of('routines'), async () => { await freeze(db, r, now); await db.of('rituals').put({ id: r.id, updatedAt: Date.now(), dirty: 1, deleted: 1 } as any) })
}
export async function moveRitual(db: JournalDB, list: Ritual[], id: string, by: -1 | 1) {
  const l = byOrder(list), i = l.findIndex(r => r.id === id), j = i + by; if (i < 0 || !l[j]) return
  ;[l[i], l[j]] = [l[j], l[i]]; await save(db, 'rituals', l.map((r, order) => ({ ...r, order })))
}

/* ---------- The former list, and ideas to start from ---------- */
export const OLD_LISTS = [['Lecture', 'Méditation', 'Actualités éco', 'Analyse', 'Plan relu', 'Prêt mentalement'], ['Reading', 'Meditation', 'Check news', 'Analysis', 'Plan reviewed', 'Mentally ready']]
/** The former tasks, only if the trader ticked them or had changed them. */
export function oldTasks(b: Book): string[] {
  const used = [...new Set(b.days.flatMap(d => d.done))], custom = b.old.length > 0 && !OLD_LISTS.some(l => l.join() === b.old.join())
  return used.length || custom ? (b.old.length ? b.old : used) : []
}
export const newStep = (label: string, minutes?: number): RitualStep => ({ id: crypto.randomUUID().slice(0, 8), label, ...(minutes ? { minutes } : {}) })
export async function adoptOld(db: JournalDB, b: Book, name: string, when: { time: string; days: number[]; on: boolean }, now = today()) {
  const steps = oldTasks(b).map(x => newStep(x)), done = b.days.find(d => d.date === now)?.done ?? [], r = await saveRitual(db, { name, steps, days: when.days, time: when.time, remind: when.on }, now)
  for (const s of steps) if (done.includes(s.label)) await tick(db, now, { id: r.id, name, steps, done: [], free: !planned(r, now) }, s.id, true)
  return r
}
export function ideas(t: T): RitualDraft[] {
  const s = (en: string, fr: string, m?: number) => newStep(t(en, fr), m), week = [1, 2, 3, 4, 5]
  return [
    { name: t('Before the session', 'Avant la session'), days: week, time: '08:00', remind: true, steps: [s('Check the economic news', 'Regarder les annonces économiques', 5), s('Mark my levels', 'Tracer mes niveaux', 15), s('Read my trading plan', 'Relire mon plan de trading', 5), s('Set my maximum loss for the day', 'Fixer ma perte maximale du jour'), s('Breathe calmly', 'Respirer calmement', 3)] },
    { name: t('After the session', 'Après la session'), days: week, time: '18:00', remind: true, steps: [s('Write down all my trades', 'Noter tous mes trades', 10), s('Add my screenshots', 'Ajouter mes captures'), s('Name one mistake or one success', 'Nommer une erreur ou une réussite', 3), s('Close the platform', 'Fermer la plateforme')] },
    { name: t('Weekend', 'Week-end'), days: [0], time: '17:00', remind: true, steps: [s('Write my weekly review', 'Écrire mon bilan de semaine', 20), s('Prepare my markets for the week', 'Préparer mes marchés de la semaine', 30), s('Back up my journal', 'Sauvegarder mon journal')] },
    { name: t('After a loss', 'Après une perte'), days: [], remind: false, steps: [s('Step away from the screen', 'M’éloigner de l’écran', 10), s('Check that I followed my plan', 'Vérifier que j’ai suivi mon plan'), s('Decide calmly: stop or go on', 'Décider au calme : arrêter ou continuer')] },
  ]
}
/** One step per line; list marks and numbers at the start are dropped. "Read my plan 5 min" keeps the 5 minutes. */
export const readSteps = (text: string) => text.split(/\r?\n/).map(l => l.replace(/^\s*(?:[-–•*✓☐]|\d{1,2}[.)])\s*/, '').trim()).filter(Boolean).slice(0, 40).map(l => { const m = l.match(/^(.+?)[\s,(:-]+(\d{1,3})\s*(?:min|mn|minutes?)\)?$/i); return m && Number(m[2]) ? newStep(m[1].slice(0, 120), Number(m[2])) : newStep(l.slice(0, 120)) })
