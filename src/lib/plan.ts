import { targetsOf } from './news'
import type { PlanRules, Session } from './types'

/* ---------- Reading a file: everything happens on the device ---------- */
export type PlanFileError = 'too-big' | 'old-word' | 'password' | 'no-text' | 'unsupported' | 'unreadable'
export const MAX_FILE = 4 * 1024 * 1024
const entities: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }
const decode = (s: string) => s.replace(/&(#x?[0-9a-f]+|\w+);/gi, (m, e: string) => e[0] === '#' ? String.fromCodePoint(e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : Number(e.slice(1))) : entities[e] ?? m)
const tidy = (s: string) => s.replace(/\r/g, '').replace(/[\u00a0\u202f]/g, ' ').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim()
/** Text of a Word document. Lists keep a dash, and a table row stays on one line. */
export function wordText(xml: string) {
  const flat = xml.replace(/<mc:Fallback>[\s\S]*?<\/mc:Fallback>/g, '').replace(/<\/w:p>\s*<\/w:tc>/g, '<w:tab/></w:tc>').replace(/<\/w:tr>/g, '</w:p>')
  return tidy(flat.split('</w:p>').map(p => {
    const body = p.replace(/<w:pPr>[\s\S]*?<\/w:pPr>/g, '')
    const text = [...body.matchAll(/<w:t(?:\s[^>]*)?>([^<]*)<\/w:t>|<w:tab(?:\s[^>]*)?\/>|<w:(?:br|cr)(?:\s[^>]*)?\/>/g)].map(m => m[1] !== undefined ? decode(m[1]) : m[0].startsWith('<w:tab') ? ' ' : '\n').join('')
    return (/<w:numPr[\s/>]/.test(p) && text.trim() ? '- ' : '') + text
  }).join('\n'))
}
export async function readPlanFile(f: File, min = 20): Promise<string> {
  if (f.size > MAX_FILE) throw 'too-big' satisfies PlanFileError
  const b = new Uint8Array(await f.arrayBuffer()), head = String.fromCharCode(...b.slice(0, 4))
  let text = ''
  if (head === '%PDF') {
    const [pdf, worker] = await Promise.all([import('pdfjs-dist/legacy/build/pdf.mjs'), import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url')])
    pdf.GlobalWorkerOptions.workerSrc = worker.default
    const task = pdf.getDocument({ data: b })
    try {
      const doc = await task.promise
      for (let i = 1; i <= Math.min(doc.numPages, 60); i++) {
        const c = await (await doc.getPage(i)).getTextContent()
        text += c.items.map(x => 'str' in x ? x.str + (x.hasEOL ? '\n' : '') : '').join('') + '\n\n'
      }
    } catch (e) { throw ((e as Error)?.name === 'PasswordException' ? 'password' : 'unreadable') satisfies PlanFileError }
    finally { void task.destroy() }
  } else if (head.startsWith('PK')) {
    const { unzipSync, strFromU8 } = await import('fflate'); let z: Record<string, Uint8Array>
    // The size check stops a small file that would unpack into gigabytes.
    try { z = unzipSync(b, { filter: x => x.name === 'word/document.xml' && x.originalSize < 30 * 1024 * 1024 }) } catch { throw 'unreadable' satisfies PlanFileError }
    if (!z['word/document.xml']) throw 'unsupported' satisfies PlanFileError
    text = wordText(strFromU8(z['word/document.xml']))
  } else if (b[0] === 0xd0 && b[1] === 0xcf) throw 'old-word' satisfies PlanFileError
  else if (/\.(txt|md)$/i.test(f.name)) text = new TextDecoder().decode(b)
  else throw 'unsupported' satisfies PlanFileError
  text = tidy(text).slice(0, 100000)
  if (text.length < min) throw 'no-text' satisfies PlanFileError
  return text
}

/* ---------- Finding the rules written in a text ---------- */
const plain = (s: string) => s.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/[’`]/g, "'")
const WORDS: Record<string, number> = { un: 1, une: 1, deux: 2, trois: 3, quatre: 4, cinq: 5, six: 6, one: 1, two: 2, three: 3, four: 4, five: 5, uno: 1, una: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, youn: 1, twa: 3, kat: 4, senk: 5, sis: 6 }
const NUM = `(\\d+|${Object.keys(WORDS).join('|')})`, num = (s: string) => WORDS[s] ?? Number(s.replace(',', '.'))
const NO = /\b(pas|jamais|eviter?|sans|aucune?|interdite?s?|hors|no|not|never|avoid|without|don't|outside|ningun[ao]?|nunca|sin|evit[ao]|fuera|okenn|janm|deyo)\b/
const ALIAS: [RegExp, string][] = [[/\bl'or\b|\bgold\b|\boro\b/, 'XAUUSD'], [/\bnasdaq\b|\bus100\b/, 'NAS100'], [/\bdow jones\b/, 'US30'], [/\bdax\b|\bde40\b/, 'GER40'], [/\bs&p ?500\b|\bus500\b/, 'SPX500'], [/\bbitcoin\b/, 'BTCUSD']]
const CUR = 'usd|eur|gbp|jpy|chf|cad|aud|nzd|cny|xau|xag|btc|eth'
const SESS: [RegExp, Session][] = [[/\b(londres|london|lond)\b/, 'London'], [/\b(new york|ny|americaine|americana|ameriken|us session)\b/, 'New York'], [/\b(tokyo|asie|asiatique|asiatica|azi|asian?)\b/, 'Tokyo']]

/** Reads the usual rules out of free text, in the four languages. The trader always checks them before saving. */
export function findRules(text: string): Partial<PlanRules> & { riskPct?: number; dailyLossPct?: number } {
  const out: ReturnType<typeof findRules> = {}, pairs = new Set<string>(), sessions = new Set<Session>()
  // PDF lines are cut at the margin: a line that starts in lower case continues the one before.
  for (const l of plain(text.replace(/([^\n.;!?])[ \t]*\n(?=[a-zà-ÿ%])/g, '$1 ')).split(/\n|[.;!](?=\s|$)/)) {
    const pct = l.match(/(\d+(?:[.,]\d+)?)\s*%/), daily = /\b(jour|jours|journalier\w*|quotidien\w*|journee|daily|day|dias?|diari[ao]|jou|jounen)\b/.test(l), no = NO.test(l), news = /\b(annonces?|noticias?|anuncios?|anons|news|nfp|cpi|fomc)\b/.test(l)
    if (pct) {
      const v = num(pct[1])
      if (daily && /\b(pertes?|perdidas?|pet|pedi|perder|loss|drawdown|dd|perdre|lose)\b/.test(l)) { if (v > 0 && v <= 50) out.dailyLossPct ??= v }
      else if (/\b(risqu\w*|risk\w*|riesgo|arriesg\w*)\b/.test(l) && !/\b(semaine|week|mois|month|semana|semen|mes|mwa|total)/.test(l) && !daily && v > 0 && v <= 20) out.riskPct ??= v
    }
    const loss = l.match(new RegExp(`\\b${NUM}\\s+(?:trades?\\s+|positions?\\s+|operaciones\\s+)?(?:pertes?|perdidas?|pet|losses|loss|losing|perdante?s?)\\b`))
    if (loss) { const v = num(loss[1]); if (v > 0 && v <= 20) out.maxLosses ??= v }
    else if (daily && !pct) { const m = l.match(new RegExp(`\\b${NUM}\\s+(?:[a-z]+\\s+){0,2}?(?:trades?|positions?|operacion(?:es)?)\\b`)) ?? l.match(/\b(?:trades?|positions?|operacion(?:es)?)\b[^0-9]{0,30}?\b(\d+)\b/); const v = m && num(m[1]); if (v && v <= 50) out.maxTrades ??= v }
    const rr = l.match(/\b1\s*[:/]\s*(\d+(?:[.,]\d+)?)/) ?? l.match(/\b(\d+(?:[.,]\d+)?)\s*r\b/)
    if (rr && /\b(ratio|rr|r\/r|r:r|risk.?reward|reward|gain|minimum|min|objectif|target|objetivo|objektif|minimo|minimom|rapo)\b/.test(l)) { const v = num(rr[1]); if (v > 0 && v <= 20) out.minRR ??= v }
    if (news) { const m = l.match(/(\d+)\s*(min|h)/); if (m) { const v = Number(m[1]) * (m[2] === 'h' ? 60 : 1); if (v > 0 && v <= 120) out.newsMinutes ??= v } }
    if (no) continue
    const h = !news && l.match(/\b(\d{1,2})\s*[h:]\s*(\d{2})?\s*(?:a|-|–|to|et|and|jusqu'a|hasta|rive)\s*(\d{1,2})\s*[h:]\s*(\d{2})?/)
    if (h && Number(h[1]) < 24 && Number(h[3]) < 24 && !out.from) { out.from = `${h[1].padStart(2, '0')}:${h[2] ?? '00'}`; out.to = `${h[3].padStart(2, '0')}:${h[4] ?? '00'}` }
    if (/\b(sessions?|sesion(?:es)?|sesyon|horarios?|orè|oper[oa]r?|horaires?|hours|kill ?zones?|trad\w+)\b/.test(l) && !/\brange\b/.test(l)) for (const [r, s] of SESS) if (r.test(l)) sessions.add(s)
    for (const m of l.matchAll(new RegExp(`\\b(${CUR}) ?[/-]? ?(${CUR})\\b`, 'g'))) if (m[1] !== m[2]) pairs.add((m[1] + m[2]).toUpperCase())
    for (const m of l.matchAll(/\b(us30|nas100|spx500|ger40|uk100|fra40|jp225|us2000|usoil)\b/g)) pairs.add(m[1].toUpperCase())
    for (const [r, p] of ALIAS) if (r.test(l)) pairs.add(p)
  }
  if (pairs.size) out.pairs = [...pairs]
  if (sessions.size) out.sessions = [...sessions]
  return out
}

const SAME: Record<string, string> = { US100: 'NAS100', US500: 'SPX500', DE40: 'GER40', GOLD: 'XAUUSD' }
/** Brokers add suffixes (EURUSD.m) or use other names (US100): they are the same market. */
export function sameMarket(a: string, b: string) {
  const f = (s: string) => { const x = s.toUpperCase().replace(/[^A-Z0-9]/g, ''), k = Object.keys(SAME).find(k => x.startsWith(k)); return k ? SAME[k] : x }
  const x = f(a), y = f(b); return !!x && !!y && (x.startsWith(y) || y.startsWith(x))
}
export const planCurrencies = (pairs: string[]) => new Set(pairs.flatMap(targetsOf))
export const emptyRules = (): PlanRules => ({ pairs: [], sessions: [] })

export const template = (t: (en: string, fr: string) => string) => t(`MY GOAL
Why I trade, and what I aim for this year:

MY MARKETS AND HOURS
Markets: EURUSD, XAUUSD
I trade the London session, 09:00 to 12:00.

MY METHOD
My setup:
What I wait for before I enter:
Where I place my stop:
Minimum ratio: 1:2

MY RISK
Risk per trade: 1%
Maximum loss per day: 3%
Maximum 3 trades per day.
I stop after 2 losses in a day.
No entry within 30 minutes of major news.

MY DISCIPLINE
Before the session:
If I feel frustration or FOMO:
After the session:`, `MON OBJECTIF
Pourquoi je trade, et ce que je vise cette année :

MES MARCHÉS ET MES HORAIRES
Marchés : EURUSD, XAUUSD
Je trade la session de Londres, de 9h à 12h.

MA MÉTHODE
Mon setup :
Ce que j'attends avant d'entrer :
Où je place mon stop :
Ratio minimum : 1:2

MON RISQUE
Risque par trade : 1 %
Perte maximale par jour : 3 %
Maximum 3 trades par jour.
J'arrête après 2 pertes dans la journée.
Aucune entrée 30 minutes avant ou après une annonce majeure.

MA DISCIPLINE
Avant la séance :
Si je sens la frustration ou le FOMO :
Après la séance :`)
