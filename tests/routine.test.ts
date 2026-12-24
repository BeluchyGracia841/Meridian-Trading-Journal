import { describe, expect, it } from 'vitest'
import { all, defaultSettings, JournalDB, save } from '../src/lib/db'
import { seedDemo } from '../src/lib/demo'
import { adoptOld, bookOf, dayItems, dayScore, daysText, history, moveRitual, oldTasks, OLD_LISTS, readSteps, reminders, removeRitual, ritualStats, routineEdge, saveRitual, setDay, streaks, tick, type Book, type DayItem } from '../src/lib/routine'

const now = '2026-03-20' /* a Friday */, W = [1, 2, 3, 4, 5]
const st = (...l: string[]) => l.map(id => ({ id, label: id })), rit = (id: string, p: object = {}): any => ({ id, name: id, steps: st('a', 'b', 'c', 'd', 'e'), days: W, remind: false, since: '2026-03-02', order: 1, updatedAt: 0, dirty: 0, ...p })
const log = (id: string, done: string, p: object = {}): any => ({ id, name: id, steps: st('a', 'b', 'c', 'd', 'e'), done: [...done], ...p }), day = (date: string, l: any[], p: object = {}): any => ({ id: date, date, done: [], log: l, updatedAt: 0, dirty: 0, ...p }), book = (b: Partial<Book>): Book => ({ rituals: [], days: [], old: [], ...b })
const read = async (db: JournalDB, old: string[] = []) => book({ rituals: await all(db, 'rituals'), days: await all(db, 'routines'), old })

describe('scoring a day', () => {
  it('counts planned steps, and a missed day as zero', () => { const b = book({ rituals: [rit('r')], days: [day('2026-03-19', [log('r', 'abcd')])] }); expect(dayScore(b, '2026-03-19', now)).toBe(.8); expect(dayScore(b, '2026-03-18', now)).toBe(0); expect(dayScore(b, '2026-03-15', now)).toBeNull(); expect(dayScore(b, '2026-02-27', now)).toBeNull() })
  it('keeps past steps when the routine changes', () => { const b = book({ rituals: [rit('r', { steps: st('a', 'x') })], days: [day('2026-03-19', [log('r', 'abcde')]), day(now, [log('r', 'ab')])] }); expect(dayItems(b, '2026-03-19', now)[0].steps).toHaveLength(5); expect(dayScore(b, '2026-03-19', now)).toBe(1); expect(dayScore(b, now, now)).toBe(.5) })
  it('leaves on-demand routines, pauses and rest days out', () => { const b = book({ rituals: [rit('r'), rit('od', { days: [] }), rit('p', { paused: true })], days: [day('2026-03-19', [log('r', 'abcde'), log('od', 'a', { free: true })]), day('2026-03-18', [], { rest: true })] }); expect(dayScore(b, '2026-03-19', now)).toBe(1); expect(dayItems(b, '2026-03-19', now)).toHaveLength(2); expect(dayScore(b, '2026-03-18', now)).toBeNull() })
  it('still reads days ticked with the former list', () => { const old = OLD_LISTS[0], b = book({ rituals: [rit('r', { since: now })], days: [{ ...day('2026-03-10', []), log: undefined, done: old.slice(0, 3) }], old }); expect(dayScore(b, '2026-03-10', now)).toBe(.5); expect(dayScore({ ...b, old: [] }, '2026-03-10', now)).toBe(.5) })
})
describe('tracking', () => {
  const full = (d: string) => day(d, [log('r', 'abcde')]), b = book({ rituals: [rit('r', { since: '2026-03-11' })], days: [full('2026-03-12'), full('2026-03-13'), full('2026-03-16'), day('2026-03-17', [], { rest: true }), full('2026-03-18'), day('2026-03-19', [log('r', 'abcd')])] })
  it('runs over weekends and rest days, and waits for today', () => { expect(streaks(b, now)).toEqual({ now: 5, best: 5 }); expect(history(b, '2026-03-01', '2026-03-31', now)).toHaveLength(6); expect(streaks({ ...b, days: [...b.days, full(now)] }, now).now).toBe(6); expect(streaks({ ...b, days: b.days.slice(0, 3) }, now)).toEqual({ now: 0, best: 3 }) })
  it('finds the step most often skipped', () => { const s = ritualStats(b, 'r', '2026-03-01', now); expect(s.n).toBe(6); expect(s.run).toBe(5); expect(s.steps[4].rate).toBeCloseTo(4 / 6) })
  it('compares results with and without the routine', () => { const tr = (d: string, pnl: number, i: number): any => ({ id: d + i, openedAt: `${d}T10:00`, closedAt: `${d}T11:00`, pnl, risk: 100, mistakes: [] }), ts = [1, 2, 3, 4, 5].flatMap(i => [tr('2026-03-12', 100, i), tr('2026-03-11', -50, i), tr('2026-03-17', 999, i), tr(now, 999, i)]), e = routineEdge(ts, b, now); expect(e.enough).toBe(true); expect([e.kept.expectancy, e.missed.expectancy]).toEqual([100, -50]); expect(routineEdge(ts.slice(0, 3), b, now).enough).toBe(false) })
  it('reminds only of planned routines with a time', () => { const r = { time: '08:00', remind: true }, x = book({ rituals: [rit('a', r), rit('b', { time: '09:00' }), rit('c', { ...r, days: [0] }), rit('d', { ...r, paused: true })] }); expect(reminders(x, now).map(i => i.id)).toEqual(['a']); expect(reminders({ ...x, days: [day(now, [], { rest: true })] }, now)).toEqual([]) })
})
describe('changes', () => {
  const draft = { name: 'Matin', steps: st('a', 'b'), days: W, remind: false }
  it('keeps every tick, even with quick clicks', async () => {
    const db = new JournalDB('r1'), r = await saveRitual(db, draft, now), item: DayItem = { ...r, done: [], free: false }
    await Promise.all([tick(db, now, item, 'a'), tick(db, now, item, 'b'), setDay(db, now, { note: 'ok' })]); let b = await read(db); expect(dayScore(b, now, now)).toBe(1); expect(b.days[0].note).toBe('ok'); await tick(db, now, item, 'a'); b = await read(db); expect(dayScore(b, now, now)).toBe(.5)
    const free = { ...item, id: 'z', free: true }; await tick(db, now, free, 'a'); await tick(db, now, free, 'a'); expect((await read(db)).days[0].log).toHaveLength(1)
  })
  it('never rewrites missed days when a routine is edited, paused or deleted', async () => {
    const db = new JournalDB('r2'); let r = await saveRitual(db, draft, '2026-03-16'); const seen = async () => { const b = await read(db); return ['2026-03-16', '2026-03-17', '2026-03-18', '2026-03-19'].map(d => dayScore(b, d, now)) }
    await tick(db, '2026-03-17', { ...r, done: [], free: false }, 'a'); expect(await seen()).toEqual([0, .5, 0, 0])
    r = await saveRitual(db, { ...r, days: [2], steps: st('a', 'b', 'c') }, now); expect(await seen()).toEqual([0, .5, 0, 0]); expect(dayScore(await read(db), now, now)).toBeNull()
    r = await saveRitual(db, { ...r, name: 'Autre', paused: true }, now); await removeRitual(db, r, now); expect(await seen()).toEqual([0, .5, 0, 0]); expect((await read(db)).rituals).toEqual([])
  })
  it('turns the former list into a routine, only when it was really used', async () => {
    const old = OLD_LISTS[0], db = new JournalDB('r3'); expect(oldTasks(book({ old }))).toEqual([]); expect(oldTasks(book({ old: ['Prier'] }))).toEqual(['Prier'])
    await save(db, 'routines', [{ id: now, date: now, done: [old[0]] }, { id: '2026-03-19', date: '2026-03-19', done: [...old] }]); await adoptOld(db, await read(db, old), 'Ma routine', { time: '08:00', days: W, on: true }, now)
    const b = await read(db, old); expect(b.rituals[0].steps.map(s => s.label)).toEqual(old); expect(dayScore(b, now, now)).toBeCloseTo(1 / 6); expect(dayScore(b, '2026-03-19', now)).toBe(1)
  })
  it('reorders, and reads pasted steps', async () => {
    const db = new JournalDB('r4'), a = await saveRitual(db, { ...draft, name: 'A' }, now); await saveRitual(db, { ...draft, name: 'B' }, now); await moveRitual(db, await all(db, 'rituals'), a.id, 1); expect((await all(db, 'rituals')).sort((x, y) => x.order - y.order).map(r => r.name)).toEqual(['B', 'A'])
    expect(readSteps('1. Lire mon plan 5 min\n- Tracer mes niveaux (10 min)\n\n• Respirer\nTrader le M15').map(s => [s.label, s.minutes])).toEqual([['Lire mon plan', 5], ['Tracer mes niveaux', 10], ['Respirer', undefined], ['Trader le M15', undefined]])
  })
  it('starts empty for a new journal, filled in the demo', async () => { expect(defaultSettings('fr').routine).toEqual([]); const db = new JournalDB('r5'); await seedDemo(db, 'fr'); const b = bookOf({ rituals: await all(db, 'rituals'), routines: await all(db, 'routines'), settings: defaultSettings('fr') }); expect(b.rituals).toHaveLength(2); expect(history(b, '2000-01-01', '2100-01-01').length).toBeGreaterThan(20) })
})
it('names the chosen days', () => { const n = (i: number) => 'dlmMjvs'[i], f = (d: number[]) => daysText(d, (_, x) => x, n); expect([[], [0], [5, 1], [1, 2, 3, 4, 5], [0, 1, 2, 3, 4, 5, 6]].map(f)).toEqual(['À la demande', 'd', 'l, v', 'Du lundi au vendredi', 'Tous les jours']) })
