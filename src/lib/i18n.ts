export type Lang = 'fr' | 'en' | 'ht' | 'es'
export type T = (en: string, fr: string) => string
/** The languages offered, in the order shown, each under its own name. */
export const LANGS: [Lang, string][] = [['fr', 'Français'], ['en', 'English'], ['ht', 'Kreyòl'], ['es', 'Español']]
export const isLang = (v: unknown): v is Lang => LANGS.some(([l]) => l === v)
export const localeOf = (l: Lang) => ({ fr: 'fr-FR', en: 'en-US', ht: 'fr-HT', es: 'es-ES' })[l]

/** French and English are written in the code. The others are looked up from the English text, `{0}` standing for a value.
 *  `{0|s=x|=y}` chooses a word from that value, and `text|french` separates two meanings of the same English word. */
export type Dict = Record<string, string>
interface Pattern { re: RegExp; to: string; slots: number[]; size: number }
interface Loaded { exact: Dict; patterns: Pattern[]; seen: Map<string, string | undefined> }
const loaded = new Map<Lang, Loaded>(), HOLE = /\{(\d+)\}/g, SLOT = /\{(\d+)((?:\|[^{}|=]*=[^{}|]*)*)\}/g
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
export function compile(d: Dict): Loaded {
  const exact: Dict = Object.create(null), patterns: Pattern[] = []
  for (const [k, to] of Object.entries(d)) if (/\{\d+\}/.test(k)) { const slots: number[] = [], re = k.split(HOLE).map((x, i) => { if (i % 2) { slots.push(Number(x)); return '([\\s\\S]*?)' } return esc(x) }).join(''); patterns.push({ re: new RegExp(`^${re}$`), to, slots, size: k.replace(HOLE, '').length }) } else exact[k] = to
  // The most precise sentence wins.
  return { exact, patterns: patterns.sort((a, b) => b.size - a.size), seen: new Map() }
}
export function translate(d: Loaded, en: string, fr: string): string | undefined {
  const own = d.exact[`${en}|${fr}`] ?? d.exact[en]; if (own !== undefined) return own
  if (d.seen.has(en)) return d.seen.get(en)
  let out: string | undefined
  for (const p of d.patterns) { const m = p.re.exec(en); if (!m) continue; out = p.to.replace(SLOT, (_, n: string, pick: string) => { const v = m[p.slots.indexOf(Number(n)) + 1] ?? ''; if (!pick) return v; const c = pick.slice(1).split('|').map(x => x.split('=') as [string, string]); return (c.find(([a]) => a === v) ?? c.find(([a]) => a === '*'))?.[1] ?? v }); break }
  if (d.seen.size > 5000) d.seen.clear()
  d.seen.set(en, out); return out
}
export const langReady = (l: Lang) => l === 'fr' || l === 'en' || loaded.has(l)
/** Fetches the words of a language, once. Without them the text stays in English. */
export async function loadLang(l: Lang): Promise<void> {
  if (langReady(l)) return
  const d: Dict = l === 'es' ? (await import('./lang/es')).default : (await import('./lang/ht')).default
  loaded.set(l, compile(d))
}
const made = new Map<Lang, T>()
export function makeT(l: Lang): T {
  let t = made.get(l); if (t) return t
  t = l === 'fr' ? (_, fr) => fr : l === 'en' ? en => en : (en, fr) => { const d = loaded.get(l); return d ? translate(d, en, fr) ?? en : en }
  made.set(l, t); return t
}

/* Browsers do not know the days and months in Haitian Creole. */
const WEEK: Record<string, [string, string]> = { lundi: ['lendi', 'len.'], mardi: ['madi', 'mad.'], mercredi: ['mèkredi', 'mèk.'], jeudi: ['jedi', 'jed.'], vendredi: ['vandredi', 'van.'], samedi: ['samdi', 'sam.'], dimanche: ['dimanch', 'dim.'] }
const YEAR: [string, string][] = [['janvye', 'janv.'], ['fevriye', 'fevr.'], ['mas', 'mas'], ['avril', 'avr.'], ['me', 'me'], ['jen', 'jen'], ['jiyè', 'jiy.'], ['out', 'out'], ['septanm', 'sept.'], ['oktòb', 'okt.'], ['novanm', 'nov.'], ['desanm', 'des.']]
const MONTHS = ['janv', 'févr', 'mars', 'avr', 'mai', 'juin', 'juil', 'août', 'sept', 'oct', 'nov', 'déc']
const word = (type: string, v: string) => {
  const low = v.toLowerCase()
  if (type === 'weekday') { const k = Object.keys(WEEK).find(k => k.startsWith(low.replace('.', ''))); return k ? WEEK[k][k === low ? 0 : 1] : v }
  const i = MONTHS.findIndex(m => low.startsWith(m)); return i < 0 ? v : YEAR[i][/\.$/.test(v) ? 1 : 0]
}
/** Like Intl.DateTimeFormat, in the four languages. */
export function dateFmt(locale: string, o?: Intl.DateTimeFormatOptions): { format: (d?: Date | number) => string } {
  const f = new Intl.DateTimeFormat(locale, o); if (!locale.startsWith('fr-HT')) return f
  return { format: d => f.formatToParts(d).map(p => p.type === 'weekday' || p.type === 'month' ? word(p.type, p.value) : p.value).join('') }
}
