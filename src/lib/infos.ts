import { decisions } from './mind'
import { nameOf, targetsOf, type NewsEvent } from './news'
import { computeStats, isClosed, today } from './stats'
import type { Info, NewsMark, Trade } from './types'

type T = (en: string, fr: string) => string
export const NEWS_CODES = ['USD', 'EUR', 'GBP', 'JPY', 'CHF', 'CAD', 'AUD', 'NZD', 'CNY']

/* ---------- What the trader adds ---------- */
const LINK = /(?:https?:\/\/|www\.)[^\s<>"']+/i
export const asUrl = (s?: string) => { const v = s?.trim(); if (!v) return undefined; try { const u = new URL(/^[a-z][a-z\d+.-]*:/i.test(v) ? v : `https://${v}`); return /^https?:$/.test(u.protocol) && u.hostname.includes('.') ? u.href : undefined } catch { return undefined } }
export const hostOf = (u?: string) => { const v = asUrl(u); return v ? new URL(v).hostname.replace(/^www\./, '') : '' }
/** Splits what was pasted into a link, a title and a text. */
export function readPaste(s: string): Partial<Info> {
  const raw = s.match(LINK)?.[0].replace(/[),.;!?\]]+$/, ''), url = asUrl(raw), rest = (raw && url ? s.replace(raw, ' ') : s).split(/\r?\n/).map(l => l.replace(/[ \t]+/g, ' ').trim()).join('\n').replace(/\n{3,}/g, '\n\n').trim()
  const first = rest.split('\n')[0] ?? '', short = first.length > 110 ? `${first.slice(0, 107).replace(/\s+\S*$/, '')}…` : first
  // When the whole text fits in the title, repeating it below adds nothing.
  return { title: short || hostOf(url), text: rest && rest !== short ? rest : undefined, url, source: hostOf(url) || undefined }
}
/** Infos with a time join the calendar, the reminders and the coach. */
export const ownEvents = (l: Info[]): NewsEvent[] => l.filter(i => i.at && Number.isFinite(Date.parse(i.at))).map(i => ({ title: i.title, currency: i.about || 'ALL', at: Date.parse(i.at!), impact: i.impact, forecast: '', previous: '', own: true }))
export const touches = (about: string, pair: string) => about === 'ALL' || targetsOf(pair).includes(about)
export const infoText = (i: Info, t: T, when: (at: string) => string) => [i.title, i.at && when(i.at), i.about !== 'ALL' && i.about, i.view && (i.view === 'up' ? t('Expected up', 'Hausse attendue') : t('Expected down', 'Baisse attendue')), i.text && `\n${i.text}`, i.source && `\n${t('Source: ', 'Source : ')}${i.source}`, asUrl(i.url)].filter(Boolean).join('\n')
/** Which sources helped, among the infos judged afterwards. */
export function sources(l: Info[]) {
  const m = new Map<string, { name: string; n: number; judged: number; good: number }>()
  for (const i of l) if (i.source) { const k = i.source.toLowerCase(), s = m.get(k) ?? { name: i.source, n: 0, judged: 0, good: 0 }; s.n++; if (i.useful !== undefined) { s.judged++; if (i.useful) s.good++ } m.set(k, s) }
  return [...m.values()].sort((a, b) => b.n - a.n || a.name.localeCompare(b.name))
}

/* ---------- Announcements ---------- */
export const markId = (e: Pick<NewsEvent, 'at' | 'currency' | 'title'>) => `${e.at}|${e.currency}|${e.title}`
export const findMark = (l: NewsMark[], e: NewsEvent) => l.find(m => m.id === markId(e))
/** Times to stay out today: overlapping announcements make one window. */
export function avoid(events: NewsEvent[], pairs: string[], minutes: number, day = today()) {
  const a = new Date(`${day}T00:00`).getTime(), b = new Date(a); b.setDate(b.getDate() + 1); const w = minutes * 60000, out: { from: number; to: number; names: string[] }[] = []
  for (const e of events.filter(e => e.impact === 'High' && e.at >= a && e.at < b.getTime() && (e.currency === 'ALL' || pairs.some(p => targetsOf(p).includes(e.currency)))).sort((x, y) => x.at - y.at)) {
    const last = out.at(-1); if (last && e.at - w <= last.to) { last.to = e.at + w; if (!last.names.includes(nameOf(e))) last.names.push(nameOf(e)) } else out.push({ from: e.at - w, to: e.at + w, names: [nameOf(e)] })
  }
  return out
}
const figure = (s?: string) => { const m = s?.replace(/[\s\u202f]/g, '').replace(',', '.').match(/^[<>]?([+-]?\d+(?:\.\d+)?)([KMBT%])?/i); return m ? Number(m[1]) * ({ K: 1e3, M: 1e6, B: 1e9, T: 1e12 }[m[2]?.toUpperCase() ?? ''] ?? 1) : undefined }
export const compare = (actual?: string, forecast?: string) => { const a = figure(actual), f = figure(forecast); return a === undefined || f === undefined ? undefined : a > f ? 'above' : a < f ? 'below' : 'equal' }

/** `up`: a higher figure usually supports the currency (1), weighs on it (-1), or neither. */
interface Guide { name: string; what: string; up: 1 | -1 | 0 }
const G: [RegExp, [string, string], [string, string], 1 | -1 | 0][] = [
  [/unemployment claims|jobless|claimant/i, ['Jobless claims', 'Demandes d’allocations chômage'], ['How many people have just asked for unemployment benefit. It shows early whether jobs hold up.', 'Le nombre de personnes qui viennent de demander le chômage. Un signe rapide de la santé de l’emploi.'], -1],
  [/unemployment rate/i, ['Unemployment rate', 'Taux de chômage'], ['The share of people looking for work without finding any.', 'La part des personnes qui cherchent du travail sans en trouver.'], -1],
  [/non-farm|employment change|payroll/i, ['Job creation', 'Créations d’emplois'], ['Jobs added in a month. The US figure, on the first Friday, is among the most violent moves of the month.', 'Les emplois créés sur un mois. Le chiffre américain, souvent le premier vendredi, provoque des mouvements parmi les plus violents du mois.'], 1],
  [/hourly earnings|wage|earnings index/i, ['Wages', 'Salaires'], ['How fast pay rises. Rising wages can feed inflation.', 'La vitesse de hausse des salaires. Elle peut nourrir l’inflation.'], 1],
  [/jolts|job openings/i, ['Job openings', 'Offres d’emploi'], ['Positions still open in companies.', 'Les postes à pourvoir dans les entreprises.'], 1],
  [/press conference/i, ['Press conference', 'Conférence de presse'], ['The central bank explains its decision. Price can turn several times on a single sentence.', 'La banque centrale explique sa décision. Le prix peut se retourner plusieurs fois sur une seule phrase.'], 0],
  [/minutes|meeting accounts/i, ['Meeting minutes', 'Compte rendu de réunion'], ['The detail of what was said at the last central bank meeting.', 'Le détail de ce qui s’est dit à la dernière réunion de la banque centrale.'], 0],
  [/funds rate|refinancing rate|bank rate|policy rate|cash rate|overnight rate|interest rate|rate decision/i, ['Interest rate decision', 'Décision de taux'], ['The rate set by the central bank. The surprise against the forecast matters more than the rate itself.', 'Le taux fixé par la banque centrale. La surprise par rapport à la prévision compte plus que le taux lui-même.'], 1],
  [/statement|policy report|projections/i, ['Central bank statement', 'Communiqué de banque centrale'], ['The text that comes with the decision. Traders look for a change of tone.', 'Le texte qui accompagne la décision. Les traders y cherchent un changement de ton.'], 0],
  [/speaks|testif|speech/i, ['Speech', 'Discours'], ['An official speaks. No figure, but a remark on rates can move price without warning.', 'Un responsable prend la parole. Pas de chiffre, mais une remarque sur les taux peut faire bouger le prix sans prévenir.'], 0],
  [/crude oil inventories|natural gas storage/i, ['Energy stocks', 'Stocks d’énergie'], ['Reserves of oil or gas. Larger stocks than expected usually weigh on the price of energy.', 'Les réserves de pétrole ou de gaz. Des stocks plus gros que prévu pèsent souvent sur le prix de l’énergie.'], 0],
  [/ppi|producer price/i, ['Producer prices', 'Prix à la production'], ['What companies pay and charge before goods reach the shops. Often a first sign of inflation.', 'Les prix entre entreprises, avant les magasins. Souvent un premier signe d’inflation.'], 1],
  [/cpi|pce|inflation|price index/i, ['Inflation', 'Inflation'], ['How fast prices rise. “Core” leaves out food and energy. High inflation can push the central bank to raise rates.', 'La vitesse de hausse des prix. « Core » exclut l’alimentation et l’énergie. Une inflation forte peut pousser la banque centrale à monter ses taux.'], 1],
  [/gdp/i, ['Growth (GDP)', 'Croissance (PIB)'], ['The value of everything the country produces. The first estimate moves price the most.', 'La valeur de tout ce que produit le pays. La première estimation fait le plus bouger le prix.'], 1],
  [/retail sales|spending/i, ['Household spending', 'Consommation'], ['What households spend. Strong spending supports growth.', 'Ce que dépensent les ménages. Une forte consommation soutient la croissance.'], 1],
  [/pmi|ism|manufacturing index|ifo|tankan|business/i, ['Business activity', 'Activité des entreprises'], ['A survey of companies. For a PMI, above 50 means activity is growing, below 50 that it is shrinking.', 'Une enquête auprès des entreprises. Pour un PMI, au-dessus de 50 l’activité progresse, en dessous elle recule.'], 1],
  [/sentiment|confidence|zew/i, ['Confidence', 'Confiance'], ['A survey on how people see the economy.', 'Une enquête sur la façon dont les gens voient l’économie.'], 1],
  [/trade balance|current account/i, ['Trade balance', 'Balance commerciale'], ['What the country sells abroad, less what it buys.', 'Ce que le pays vend à l’étranger, moins ce qu’il achète.'], 1],
  [/holiday/i, ['Bank holiday', 'Jour férié'], ['Banks are closed: fewer participants, slower or erratic price.', 'Les banques sont fermées : moins de participants, un prix lent ou irrégulier.'], 0],
]
export function explain(title: string, t: T): Guide | undefined { const g = G.find(([r]) => r.test(title)); return g && { name: t(...g[1]), what: t(...g[2]), up: g[3] } }

/** Trades opened just before or after a major announcement, against all the others. Copies count once. */
export function newsEdge(trades: Trade[], minutes: number) {
  const ts = decisions(trades).filter(isClosed), near = (x: Trade, f: (m: number) => boolean) => !!x.news && Math.abs(x.news.min) <= minutes && f(x.news.min)
  const before = ts.filter(x => near(x, m => m >= 0)), after = ts.filter(x => near(x, m => m < 0)), close = new Set([...before, ...after])
  return { before: computeStats(before), after: computeStats(after), near: computeStats([...close]), rest: computeStats(ts.filter(x => !close.has(x))), list: [...close].sort((a, b) => b.openedAt.localeCompare(a.openedAt)) }
}
