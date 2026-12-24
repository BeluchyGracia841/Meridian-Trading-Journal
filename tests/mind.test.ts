import { describe, expect, it } from 'vitest'
import { advised, COURSES, dueNotes, GLOSSARY, recall } from '../src/lib/academy'
import { decisions, factors, keyFactor, mindLines, reactions, readiness, stateDays } from '../src/lib/mind'
import { adviceFor, PROOF, proof, templates } from '../src/lib/playbook'
import type { CheckIn, Lesson, Strategy, Trade } from '../src/lib/types'

let n = 0
const T = (day: string, h: number, pnl: number | undefined, o: Partial<Trade> = {}) => ({ id: `t${String(n++).padStart(4, '0')}`, updatedAt: 0, accountId: 'a', pair: 'EURUSD', direction: 'long', session: 'London', risk: 100, mistakes: [], openedAt: `${day}T${String(h).padStart(2, '0')}:00`, closedAt: pnl === undefined ? undefined : `${day}T${String(h).padStart(2, '0')}:30`, pnl, ...o }) as unknown as Trade
const D = (i: number) => `2026-${String(1 + Math.floor(i / 28)).padStart(2, '0')}-${String(1 + i % 28).padStart(2, '0')}`
const C = (date: string, sleep: number, stress = 3) => ({ id: date, updatedAt: 0, date, sleep, stress, focus: 3, mood: 3 }) as unknown as CheckIn
const t = (_e: string, f: string) => f, many = (k: number, f: (i: number) => number, o: Partial<Trade> = {}) => Array.from({ length: k }, (_, i) => T(D(i), 9, f(i), o))
describe('psychology', () => {
  it('sorts trades by what happened just before', () => {
    const l = [T('2026-05-04', 9, -100), T('2026-05-04', 10, -100), T('2026-05-04', 11, 50), T('2026-05-04', 12, 20), T('2026-05-05', 9, 30)], r = reactions(l)
    expect([r.first.n, r.loss.n, r.losses.n, r.win.n]).toEqual([2, 1, 1, 1])
  })
  it('counts a copied trade once, but keeps a copy seen alone', () => { const a = T('2026-05-04', 9, 10, { copyGroup: 'g', copyMaster: true }), b = T('2026-05-04', 9, 20, { copyGroup: 'g' }); expect(decisions([a, b])).toEqual([a]); expect(decisions([b])).toEqual([b]) })
  it('finds the factor that matters', () => {
    const ts = many(12, i => i % 2 ? 200 : -100), cs = ts.map((x, i) => C(x.openedAt.slice(0, 10), i % 2 ? 5 : 1)); expect(factors(ts, cs)[0].high.n).toBe(6); expect(keyFactor(ts, cs)!.k).toBe('sleep')
    expect(keyFactor(ts.slice(0, 6), cs)).toBeUndefined(); expect(mindLines(ts, cs, String, t).some(l => l.text.includes('sommeil'))).toBe(true); expect(stateDays(ts, cs, '2026-01-03')).toHaveLength(10); expect(readiness({ sleep: 5, focus: 5, mood: 5, stress: 1 })).toBe(5); expect(mindLines([], [], String, t)).toEqual([])
  })
})
describe('playbook', () => {
  it('gives a verdict only with enough trades', () => {
    expect(proof([]).verdict).toBe('none'); expect(proof(many(PROOF - 1, () => 100)).verdict).toBe('young'); expect(proof(many(60, i => i % 2 ? 200 : -100)).verdict).toBe('solid'); expect(proof(many(30, i => i % 3 === 0 ? 210 : -100)).verdict).toBe('fragile'); expect(proof(many(40, i => i % 4 ? -100 : 100)).verdict).toBe('losing')
    expect(proof(many(60, i => i < 40 ? (i % 2 ? 200 : -50) : -100)).fading).toBe(true)
  })
  it('advises without failing on any state', () => { const x = { id: 's', name: 'S', rules: [] } as unknown as Strategy; for (const l of [[], many(1, () => 1), many(40, i => i % 4 ? -100 : 100), many(29, () => 5)]) expect(adviceFor(x, l, t).length).toBeGreaterThan(0); expect(adviceFor(x, many(29, i => i % 2 ? 5 : 3), t)[0].text).toContain('Encore 1 trade avant'); expect(templates(t).every(m => m.rules.length >= 3)).toBe(true) })
})
describe('education', () => {
  it('has complete lessons and unique words', () => { expect(new Set(COURSES.map(c => c.id)).size).toBe(COURSES.length); for (const c of COURSES) { expect(c.options).toHaveLength(3); expect(c.options[c.answer]).toBeDefined() } expect(new Set(GLOSSARY.map(g => g.term[1])).size).toBe(GLOSSARY.length); expect(.95 ** 10).toBeCloseTo(.6, 1) })
  it('recommends from the trades, not what is already learned', () => { const l = many(8, i => i % 2 ? 50 : -100, { followedPlan: false, stop: 1 }), ids = advised(l, [], t).map(x => x.c.id); expect(ids).toEqual(expect.arrayContaining(['plan'])); expect(advised(l, ['plan'], t).map(x => x.c.id)).not.toContain('plan'); expect(advised([], [], t).map(x => x.c.id)).toEqual(['sample']) })
  it('brings a note back later each time it is known', () => {
    let l = { id: 'l', title: 'x', category: '', content: 'y', status: 'learning' } as unknown as Lesson; expect(dueNotes([l], '2026-05-01')).toHaveLength(1); const due: string[] = []
    for (let i = 0; i < 4; i++) { l = { ...l, ...recall(l, true, '2026-05-01') }; due.push(l.due!) } expect(due).toEqual(['2026-05-02', '2026-05-04', '2026-05-08', '2026-05-15']); expect(l.status).toBe('mastered'); expect(dueNotes([l], '2026-05-14')).toHaveLength(0)
    expect(recall(l, false, '2026-05-01')).toEqual({ step: 0, due: '2026-05-02', status: 'learning' })
  })
})
