import { beforeAll, describe, expect, it } from 'vitest'
import { defaultSettings } from '../src/lib/db'
import { compile, dateFmt, type Dict, langReady, LANGS, loadLang, makeT, translate } from '../src/lib/i18n'
import es from '../src/lib/lang/es'
import ht from '../src/lib/lang/ht'
import { findRules, template } from '../src/lib/plan'

const holes = (s: string) => new Set([...s.matchAll(/\{(\d+)/g)].map(m => m[1])), fill = (k: string) => k.replace(/\{(\d+)\}/g, (_, n) => `7${n}1`)
beforeAll(async () => { expect(langReady('es')).toBe(false); expect(makeT('es')('Save', 'Enregistrer')).toBe('Save'); await Promise.all([loadLang('es'), loadLang('ht')]) })
describe.each([['es', es], ['ht', ht]] as [string, Dict][])('words in %s', (_, d) => {
  it('only uses the values of the English sentence', () => { const bad = Object.entries(d).filter(([k, v]) => !v.trim() || [...holes(v)].some(h => !holes(k).has(h))); expect(bad).toEqual([]) })
  it('recognises each sentence with values as itself', () => {
    const l = compile(d), bad = Object.entries(d).filter(([k]) => /\{\d+\}/.test(k)).filter(([k, v]) => { const got = translate(l, fill(k), ''); return !got || /[{}]/.test(got) || got !== translate(compile({ [k]: v }), fill(k), '') }).map(([k]) => k); expect(bad).toEqual([])
  })
})
it('covers the same texts in both languages', () => { const a = Object.keys(es), b = Object.keys(ht); expect(a.length).toBeGreaterThan(2900); expect(a.filter(k => !(k in ht)).length + b.filter(k => !(k in es)).length).toBeLessThan(60) })
it('keeps French and English as written', () => { expect(LANGS.map(([l]) => l)).toEqual(['fr', 'en', 'ht', 'es']); expect(makeT('fr')('Save', 'Enregistrer')).toBe('Enregistrer'); expect(makeT('en')('Save', 'Enregistrer')).toBe('Save') })
it('separates the meanings of a word, and agrees with a number', () => {
  const t = makeT('es'), h = makeT('ht'); expect([t('Open', 'Ouvrir'), t('Open', 'Ouvert')]).toEqual(['Abrir', 'Abierta']); expect(h('Stop', 'Arrêter')).toBe('Kanpe'); expect(h('Stop', 'Stop')).toBe('Stop')
  expect(t('1 open position has no stop in the journal.', '')).toBe('1 posición abierta no tiene stop en el diario.'); expect(t('3 open positions have no stop in the journal.', '')).toBe('3 posiciones abiertas no tienen stop en el diario.'); expect(t('No such text', '')).toBe('No such text')
})
it('writes the days and months in Creole', () => { const d = new Date(2026, 7, 5, 12); expect(dateFmt('fr-HT', { weekday: 'long', day: 'numeric', month: 'long' }).format(d)).toBe('mèkredi 5 out'); expect(dateFmt('es-ES', { month: 'long' }).format(d)).toBe('agosto'); expect(dateFmt('fr-FR', { month: 'long' }).format(d)).toBe('août') })
it('finds the same rules in a plan written in each language', () => { const read = (l: 'fr' | 'es' | 'ht') => findRules(template(makeT(l))), fr = read('fr'); expect(Object.keys(fr).length).toBeGreaterThan(5); expect(read('es')).toEqual(fr); expect(read('ht')).toEqual(fr) })
it('starts a journal in its own language', () => { expect(JSON.stringify(defaultSettings('es'))).toContain('Sobreoperar'); expect(JSON.stringify(defaultSettings('ht'))).toContain('Twòp trade') })
