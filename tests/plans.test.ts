import { makeT } from '../src/lib/i18n'
import { describe, expect, it } from 'vitest'
import { all, JournalDB, save } from '../src/lib/db'
import { emptyRules, template } from '../src/lib/plan'
import { activePlan, conflicts, deletePlan, emptyLabels, fileId, follow, gaps, heir, KEEP, markRead, planPdf, planSections, riskOf, ruleRows, savePlan } from '../src/lib/plans'

const S = { riskPct: 1, dailyLossPct: 3 }, t = (_: string, f: string) => f, R = emptyRules(), draft = (name: string, p: object = {}): any => ({ name, text: name, rules: R, riskPct: 1, dailyLossPct: 3, ...p }), list = (db: JournalDB) => all(db, 'tplan')
describe('structure of a plan', () => {
  const words = (s: string) => s.replace(/\*\*|^#+ |^\s*(?:[-•]|\d+[.)])\s/gm, '').match(/[\p{L}\d%]+/gu)!.join(' '), flat = (s: string) => planSections(s).flatMap(x => [x.title, ...x.items.flatMap(i => [i.label ?? '', i.text])]).join(' ').match(/[\p{L}\d%]+/gu)!.join(' ')
  it('reads the template, and shows what is not filled in', () => { for (const fr of [true, false]) { const s = planSections(template(makeT(fr ? 'fr' : 'en'))); expect(s).toHaveLength(5); expect(flat(template(makeT(fr ? 'fr' : 'en')))).toBe(words(template(makeT(fr ? 'fr' : 'en')))) } const s = planSections(template(makeT('fr'))); expect(s[1].items[0]).toEqual({ label: 'Marchés', text: 'EURUSD, XAUUSD' }); expect(emptyLabels(s)).toContain('Mon setup'); expect(s[2].items.at(-1)).toEqual({ label: 'Ratio minimum', text: '1:2' }) })
  it('reads headings, lists and answers written below', () => {
    const x = '# Objectif\nVivre du trading\n\nGestion du risque :\n- 1 % par trade\n- Stop : sous le creux\n\nMon setup :\nCassure puis\nretest\n\n1. Ma routine\nLire le plan à 8:30.'
    const s = planSections(x); expect(s.map(i => i.title)).toEqual(['Objectif', 'Gestion du risque', 'Ma routine']); expect(s[1].items).toEqual([{ text: '1 % par trade', bullet: true }, { label: 'Stop', text: 'sous le creux', bullet: true }, { label: 'Mon setup', text: 'Cassure puis retest' }]); expect(flat(x)).toBe(words(x))
  })
  it('never loses plain text', () => { const x = 'Je trade seulement le matin.\nJe ne force rien.\n\nSi je perds deux fois, j’arrête.'; expect(flat(x)).toBe(words(x)); expect(planSections(x)).toHaveLength(1); expect(planSections('')).toEqual([]) })
  it('names what is missing', () => { expect(gaps({ text: '', rules: R }, t)).toHaveLength(7); expect(gaps({ text: 'Mon setup : cassure', rules: { pairs: ['EURUSD'], sessions: ['London'], maxTrades: 2, maxLosses: 2, minRR: 2, newsMinutes: 30 } }, t)).toEqual([]); expect(gaps({ text: 'Mon setup :', rules: R }, t)).toHaveLength(7) })
})
it('spots a text that contradicts the rules', () => { const p = { text: template(makeT('fr')), rules: { ...R, maxTrades: 3, minRR: 3 } }; expect(conflicts(p, S, t)).toEqual(['Ratio minimum : 1:2 dans ton texte, 1:3 dans tes règles']); expect(conflicts(p, { ...S, riskPct: .5 }, t)[0]).toBe('Risque par trade : 1 % dans ton texte, 0,5 % dans tes règles') })
describe('several plans', () => {
  it('follows the first plan, keeps the next in reserve', async () => { const db = new JournalDB('p1'), a = await savePlan(db, draft('A'), S), b = await savePlan(db, draft('B', { riskPct: 2 }), S), l = await list(db); expect(activePlan(l)!.id).toBe(a.id); expect(riskOf(l.find(p => p.id === b.id)!, l, S).riskPct).toBe(2) })
  it('switches plan and gives each its risk back', async () => { const db = new JournalDB('p2'), a = await savePlan(db, draft('A'), S), b = await savePlan(db, draft('B', { riskPct: 2 }), S); const r = await follow(db, b.id, { riskPct: .5, dailyLossPct: 3 }); expect(r).toEqual({ riskPct: 2, dailyLossPct: 3 }); expect((await list(db)).filter(p => p.active).map(p => p.id)).toEqual([b.id]); expect(await follow(db, a.id, r)).toEqual({ riskPct: .5, dailyLossPct: 3 }) })
  it('keeps the versions replaced, not the saves without change', async () => {
    const db = new JournalDB('p3'), a = await savePlan(db, draft('A'), S); await savePlan(db, draft('Nouveau nom', { id: a.id, text: 'A' }), S); expect((await list(db))[0].history ?? []).toHaveLength(0)
    for (let i = 0; i < 12; i++) await savePlan(db, draft('A', { id: a.id, text: `v${i}` }), S); const [p] = await list(db); expect(p.text).toBe('v11'); expect(p.history).toHaveLength(KEEP); expect(p.history![0].text).toBe('v10'); await markRead(db, p, '2026-03-20'); expect((await list(db))[0].savedAt).toBe(p.savedAt)
  })
  it('deletes a plan with its file, and the coach follows another', async () => {
    const db = new JournalDB('p4'), a = await savePlan(db, draft('A', { file: { name: 'a.pdf', size: 1 } }), S, 'data:x'), b = await savePlan(db, draft('B', { riskPct: 2 }), S); expect(await all(db, 'files')).toHaveLength(1); expect(heir(await list(db), b.id)).toBeUndefined(); expect(heir(await list(db), a.id)!.id).toBe(b.id)
    expect((await deletePlan(db, a.id, S)).riskPct).toBe(2); expect(activePlan(await list(db))!.id).toBe(b.id); expect(await all(db, 'files')).toHaveLength(0); expect((await db.of('files').get(fileId(a.id)))!.data).toBeUndefined(); await deletePlan(db, b.id, S); expect(activePlan(await list(db))).toBeUndefined()
  })
  it('takes over the single plan of an older journal, file included', async () => {
    const db = new JournalDB('p5'); await save(db, 'tplan', { id: 'main', text: 'Ancien', rules: R, file: { name: 'o.docx', size: 1 } }); await save(db, 'files', { id: 'plan', name: 'o.docx', data: 'data:o' }); await savePlan(db, draft('B'), S); let l = await list(db); expect(activePlan(l)!.id).toBe('main')
    await savePlan(db, draft('A', { id: 'main', text: 'Neuf', file: { name: 'o.docx', size: 1 } }), S); l = await list(db); expect(l).toHaveLength(2); expect(l.find(p => p.id === 'main')!.history![0].text).toBe('Ancien'); expect((await db.of('files').get(fileId('main')))!.data).toBe('data:o')
  })
  it('writes the PDF', async () => { const p: any = { id: 'x', name: 'Plan', text: template(makeT('fr')), rules: { ...R, maxTrades: 3, from: '09:00', to: '12:00' }, updatedAt: 1 }; expect(ruleRows(p.rules, S, t, s => s).map(r => r[1])).toEqual(['1 %', '3 %', '3 au plus', '09:00 – 12:00']); const b = Buffer.from(await (await planPdf(p, S, { t, owner: 'Démo', date: '1 mars', session: s => s })).arrayBuffer()); expect(b.subarray(0, 5).toString()).toBe('%PDF-') }, 30000)
})
