import { parseCSV } from './csv'
import { MAX_FILE, readPlanFile, type PlanFileError } from './plan'
import type { Expense, ExpenseCategory } from './types'

type T = (en: string, fr: string) => string
/** In the order they should be paid when money is short. */
export const CATEGORIES: ExpenseCategory[] = ['housing', 'food', 'bills', 'transport', 'family', 'debt', 'trading', 'other']
export const categoryName = (c: ExpenseCategory, t: T) => ({ housing: t('Housing', 'Logement'), food: t('Food', 'Nourriture'), bills: t('Bills', 'Factures'), transport: t('Transport', 'Transport'), family: t('Family and health', 'Famille et santé'), debt: t('Debts', 'Dettes'), trading: t('Trading tools', 'Outils de trading'), other: t('Other', 'Autre') })[c]
export interface FoundExpense { label: string; amount: number; category: ExpenseCategory }

const plain = (s: string) => s.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/[’`]/g, "'")
const HINTS: [ExpenseCategory, RegExp][] = [
  ['trading', /\b(vps|tradingview|challenge|prop ?firm|broker|trading|formation|cours|course|mt[45]|rithmic|ninjatrader)\b/],
  ['debt', /\b(dettes?|credits?|prets?|emprunts?|loans?|debts?|remboursements?|carte de credit|credit cards?)\b/],
  ['housing', /\b(loyers?|rent|hypotheque|mortgage|logement|maison|appartement|housing|charges)\b/],
  ['food', /\b(nourriture|courses?|alimentation|epicerie|food|grocer\w*|repas|restaurants?|manger|provisions?|marche)\b/],
  ['transport', /\b(transports?|essence|carburant|gas|fuel|voiture|car|bus|metro|taxi|uber|train|parking|moto)\b/],
  ['bills', /\b(electricite|electricity|eau|water|internet|wifi|telephone|phone|mobile|forfait|assurances?|insurance|gaz|abonnements?|subscriptions?|netflix|spotify|canal|factures?|bills?|impots?|tax(es)?)\b/],
  ['family', /\b(enfants?|ecole|scolarite|school|creche|famille|family|parents?|mere|pere|sante|health|medecin|doctor|pharmacie|medicaments?|bebe|kids?|children|gym|sport)\b/],
]
export const guessCategory = (label: string): ExpenseCategory => HINTS.find(([, r]) => r.test(plain(label)))?.[0] ?? 'other'

/** 1 200,50 · 1,200.50 · 1.200,50 · 1200. A single mark before exactly three digits separates thousands. */
export function parseAmount(s: string): number | undefined {
  let x = s.replace(/[^\d.,]/g, '').replace(/[.,]+$/, ''); if (!/\d/.test(x)) return
  const mark = Math.max(x.lastIndexOf(','), x.lastIndexOf('.'))
  if (mark >= 0) { const tail = x.length - mark - 1, both = x.includes(',') && x.includes('.'), many = x.split(x[mark]).length > 2; x = tail === 3 && !both || many && !both ? x.replace(/[.,]/g, '') : `${x.slice(0, mark).replace(/[.,]/g, '')}.${x.slice(mark + 1)}` }
  const n = Number(x); return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : undefined
}

const MONTHS = 'janvier|fevrier|mars|avril|mai|juin|juillet|aout|septembre|octobre|novembre|decembre|january|february|march|april|may|june|july|august|september|october|november|december'
const CUR = '(?:\\$|€|£|usd|eur|gbp|euros?|dollars?|fcfa|xaf|xof|cfa|cad|chf|mad|dh|francs?|fc|cdf)'
const NUM = '\\d{1,3}(?:[ .,]\\d{3})+(?:[.,]\\d{1,2})?|\\d+(?:[.,]\\d{1,2})?'
const SKIP = /\b(sous[- ]?total|total|totaux|somme|subtotal|sum|revenus?|salaires?|income|salary|budget)\b/
const FILLER = /^(?:(?:et|and|puis|aussi|also|plus|j'ai|j'|je|i|we|on|nous|paye|paie|paies|pay|depense|depenses|spend|dois|need|environ|about|around|pres|il|faut|mets|met|donne|c'est|est|is|it|me|mon|ma|mes|my|our|notre|nos|le|la|les|l'|the|un|une|des|du|de|d'|a|au|aux|en|for|pour|on|of|to|coute|costs?|chaque|every|each|mois|month|par|per)(?=\s|$)|(?<=')|[ldj]'(?=\w)|[-–—•*:=()/|.,\s]+)\s*/
const TAIL = /\s*(?:[-–—•*:=()/|.,\s]+|(?<=\s)(?:et|and|de|du|d'|des|pour|a|au|est|is|of|for|me|coute|costs?|environ|about|par|per|chaque|every|each|le|la|mois|month|mensuel\w*|monthly))$/
function cleanLabel(s: string) {
  let x = s.replace(/\s+/g, ' ').trim()
  // Accents never change the length here, so positions match the original text.
  for (let i = 0; i < 20; i++) { const p = x.normalize('NFC'), q = [...p].map(c => plain(c)[0] ?? ' ').join(''), a = q.match(FILLER)?.[0].length ?? 0; if (a) { x = p.slice(a); continue } const b = q.match(TAIL)?.[0].length ?? 0; if (!b) break; x = p.slice(0, p.length - b) }
  return x ? x[0].toUpperCase() + x.slice(1, 60) : ''
}
/** Expenses written in plain words: one per line, or inside sentences. */
export function findExpenses(text: string): FoundExpense[] {
  const out: FoundExpense[] = [], push = (l: string, amount: number) => { const label = cleanLabel(l); if (/\p{L}/u.test(label)) out.push({ label, amount: Math.round(amount * 100) / 100, category: guessCategory(label) }) }
  for (const raw of text.replace(/[\u00a0\u202f\t]/g, ' ').split(/\n|;/)) {
    const line = raw.replace(/^\s*(?:\d{1,2}[.)]\s+|[-•*]\s*)/, '').replace(/\b\d{1,4}[/-]\d{1,2}(?:[/-]\d{2,4})?\b/g, ' ')
    const parts = line.split(/(\s(?:et|and|plus|puis)\s|,(?!\d)\s*|\.(?=\s|$))/i); let carry = ''
    for (let i = 0; i < parts.length; i += 2) {
      const s = parts[i], next = parts[i + 1] ?? '', before = parts[i - 1] ?? '', joins = (x: string) => /\p{L}/u.test(x)
      const q = [...s].map(c => plain(c)[0] ?? ' ').join('').replace(new RegExp(`\\b(${MONTHS}) 20\\d\\d\\b`, 'g'), m => m.replace(/\d/g, ' ')).replace(/\d+(?:[.,]\d+)?\s*%/g, m => ' '.repeat(m.length))
      if (SKIP.test(q)) { carry = ''; continue }
      const money = [...q.matchAll(new RegExp(`${CUR}\\s?(${NUM})|(${NUM})\\s?${CUR}(?![a-z])`, 'g'))], nums = [...q.matchAll(new RegExp(`(?<![\\w.,])(?:${NUM})(?![\\w%])`, 'g'))], m = money.at(-1) ?? nums.at(-1)
      if (!m) { if (joins(next)) carry += `${s}${next}`; else { if (joins(before) && out.length && /\p{L}/u.test(s) && parts.slice(0, i).some(x => /\d/.test(x))) out.at(-1)!.label += ` ${before.trim()} ${s.trim()}`; carry = '' } continue }
      const n = parseAmount(m[1] ?? m[2] ?? m[0]); if (!n) { carry = ''; continue }
      const per = /\b(?:par|per|\/|chaque|a|every|each)\s?(semaine|week)\b|\b(hebdo\w*|weekly)\b/.test(q) ? 52 / 12 : /\b(?:par|per|chaque|every|each)\s?(jour|day)\b|\b(quotidien\w*|daily)\b/.test(q) ? 30 : /\b(?:par|per|chaque|every|each)\s?(an|annee|year)\b|\b(annuel\w*|yearly)\b/.test(q) ? 1 / 12 : 1
      const rest = `${s.slice(0, m.index)} ${s.slice(m.index + m[0].length)}`.replace(/\b(?:par|per|chaque|every|each)\s+(?:semaine|week|jour|day|an|ann[ée]e|year|mois|month)(?!\p{L})/giu, ' ')
      push(carry + rest, n * per); carry = ''
    }
  }
  return out
}

const AMOUNT = /\b(montants?|amount|prix|cout|cost|price|depenses?|valeur|value|total|budget|mensuel|monthly)\b/, LABEL = /\b(libelle|description|designation|nom|name|label|depenses?|expenses?|poste|item|intitule|objet)\b/
const numeric = (v: string) => /^[^\p{L}]*\d[\d\s.,]*(?:\s?\p{L}{0,5})?[^\p{L}\d]*$/u.test(v) && !/^\d{1,4}[/-]\d{1,2}[/-]\d{1,4}/.test(v) && !v.includes('%')
/** Expenses in a table. Headers are used when present, else the first text and the last number of each row. */
export function tableExpenses(rows: string[][]): FoundExpense[] {
  const h = rows.findIndex((r, i) => i < 15 && r.filter(Boolean).length > 1 && !r.some(numeric) && r.some(c => AMOUNT.test(plain(c)))), head = h < 0 ? [] : rows[h].map(plain)
  // "Dépenses | Montant": the plain word for amount wins over the ambiguous ones.
  const strict = head.findIndex(c => /\b(montants?|amount|prix|cout|cost|price)\b/.test(c)), ai = strict >= 0 ? strict : head.findLastIndex(c => AMOUNT.test(c)), li = head.findIndex((c, i) => i !== ai && LABEL.test(c)), out: FoundExpense[] = []
  for (const r of rows.slice(h + 1)) {
    const text = r.findIndex((c, i) => i !== ai && /\p{L}/u.test(c) && !numeric(c)), at = li >= 0 && /\p{L}/u.test(r[li] ?? '') ? li : text; if (at < 0) continue
    const label = r[at].replace(/\s+/g, ' ').trim().slice(0, 60); if (SKIP.test(plain(label))) continue
    const v = ai >= 0 ? r[ai] : r.findLast((c, i) => i !== at && numeric(c)), n = v && numeric(v) ? parseAmount(v) : undefined
    if (n) out.push({ label, amount: n, category: guessCategory(`${label} ${r.filter((_, i) => i !== at && i !== ai).join(' ')}`) })
  }
  return out
}

const entities: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }
const decode = (s: string) => s.replace(/&(#x?[0-9a-f]+|\w+);/gi, (m, e: string) => e[0] === '#' ? String.fromCodePoint(e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : Number(e.slice(1))) : entities[e] ?? m)
/** Rows of a worksheet, read straight from the XML of an .xlsx file. */
export function sheetRows(sheet: string, strings: string[]): string[][] {
  const col = (ref: string) => [...ref.replace(/\d/g, '')].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1
  return [...sheet.replace(/<(\/?)\w+:/g, '<$1').matchAll(/<row\b[^>]*?(?:\/>|>([\s\S]*?)<\/row>)/g)].map(r => {
    const out: string[] = []
    for (const c of (r[1] ?? '').matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const ref = c[1].match(/\br="([A-Z]+)\d+"/)?.[1], type = c[1].match(/\bt="(\w+)"/)?.[1], v = c[2]?.match(/<v[^>]*>([\s\S]*?)<\/v>/)?.[1], i = ref ? col(ref) : out.length; if (i > 200) continue
      // A raw number never carries thousands marks: 1200.125 is not 1,200,125.
      out[i] = type === 's' ? strings[Number(v)] ?? '' : type === 'inlineStr' ? decode([...(c[2] ?? '').matchAll(/<t[^>]*>([^<]*)<\/t>/g)].map(x => x[1]).join('')) : type === 'e' || type === 'b' || v === undefined ? '' : type === 'str' ? decode(v) : String(Math.round(Number(v) * 100) / 100)
    }
    return Array.from(out, x => x ?? '')
  }).filter(r => r.some(Boolean))
}
export type ExpenseFileError = PlanFileError | 'none'
export async function readExpenseFile(f: File): Promise<FoundExpense[]> {
  if (f.size > MAX_FILE) throw 'too-big' satisfies ExpenseFileError
  const b = new Uint8Array(await f.arrayBuffer()); let out: FoundExpense[] = []
  if (b[0] === 0x50 && b[1] === 0x4b) {
    const { unzipSync, strFromU8 } = await import('fflate'); let z: Record<string, Uint8Array>
    try { z = unzipSync(b, { filter: x => /^xl\/(sharedStrings|worksheets\/sheet\d+)\.xml$/i.test(x.name) && x.originalSize < 30 * 1024 * 1024 }) } catch { throw 'unreadable' satisfies ExpenseFileError }
    const names = Object.keys(z).filter(n => n.includes('worksheets')).sort((x, y) => parseInt(x.replace(/\D/g, '')) - parseInt(y.replace(/\D/g, '')))
    if (names.length) {
      const ss = z[Object.keys(z).find(n => /sharedStrings/i.test(n)) ?? ''], strings = ss ? [...strFromU8(ss).replace(/<(\/?)\w+:/g, '<$1').replace(/<rPh[\s\S]*?<\/rPh>/g, '').matchAll(/<si\b[^>]*?(?:\/>|>([\s\S]*?)<\/si>)/g)].map(m => decode([...(m[1] ?? '').matchAll(/<t[^>]*>([^<]*)<\/t>/g)].map(x => x[1]).join(''))) : []
      // The first sheet holding expenses is enough; the others are often summaries.
      for (const n of names) { out = tableExpenses(sheetRows(strFromU8(z[n]), strings)); if (out.length) break }
    } else out = findExpenses(await readPlanFile(f, 3))
  } else if (/\.csv$/i.test(f.name)) out = tableExpenses(parseCSV(new TextDecoder().decode(b)))
  else out = findExpenses(await readPlanFile(f, 3))
  if (!out.length) throw 'none' satisfies ExpenseFileError
  return out.slice(0, 100)
}
/** The ones that count for a month (YYYY-MM): repeated every month, or entered for that month only. */
export const expensesOf = (list: Expense[], month: string) => list.filter(e => !e.month || e.month === month)
/** Same name and same scope: the new amount replaces the old one. */
export const mergeExpenses = (old: Expense[], found: FoundExpense[], month?: string) => { const used = new Set<string>(); return found.map(f => { const same = old.find(e => e.month === month && plain(e.label) === plain(f.label) && !used.has(e.id)); if (same) used.add(same.id); return { ...f, id: same?.id, month } }) }
