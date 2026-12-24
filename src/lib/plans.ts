import { findRules } from './plan'
import { save, uid, type JournalDB } from './db'
import type { PlanRules, PlanVersion, Settings, TradingPlan } from './types'

type T = (en: string, fr: string) => string
type Risk = Pick<Settings, 'riskPct' | 'dailyLossPct'>
/** The plan the coach follows. Journals made before several plans existed hold one plan, "main". */
export const activePlan = (list: TradingPlan[]) => list.find(p => p.active) ?? list.find(p => p.id === 'main') ?? [...list].sort((a, b) => savedAt(b) - savedAt(a))[0]
export const savedAt = (p: TradingPlan) => p.savedAt ?? p.updatedAt
export const planName = (p: Pick<TradingPlan, 'name'>, t: T) => p.name || t('My trading plan', 'Mon plan de trading')
/** The active plan shares its risk with Settings; the others keep their own until they are followed. */
export const riskOf = (p: TradingPlan, list: TradingPlan[], s: Risk): Risk => p.id === activePlan(list)?.id ? { riskPct: s.riskPct, dailyLossPct: s.dailyLossPct } : { riskPct: p.riskPct ?? s.riskPct, dailyLossPct: p.dailyLossPct ?? s.dailyLossPct }
export const fileId = (id: string) => id === 'main' ? 'plan' : `plan-${id}`
export const KEEP = 10

const rows = async (db: JournalDB) => (await db.of('tplan').toArray()).filter(p => !p.deleted)
const tx = <X>(db: JournalDB, f: () => Promise<X>) => db.transaction('rw', db.of('tplan'), db.of('files'), f)
/** Leaves a tombstone, without the content. */
const wipe = (id: string) => ({ id, updatedAt: Date.now(), dirty: 1, deleted: 1 }) as any
const same = (a: PlanVersion, b: PlanVersion) => { const k = (v: PlanVersion) => JSON.stringify([v.text, v.rules.pairs, v.rules.sessions, v.rules.from, v.rules.to, v.rules.maxTrades, v.rules.maxLosses, v.rules.minRR, v.rules.newsMinutes, v.riskPct, v.dailyLossPct]); return k(a) === k(b) }

export interface PlanDraft { id?: string; name: string; text: string; rules: PlanRules; riskPct: number; dailyLossPct: number; file?: TradingPlan['file'] }
/** Saves a new plan or a new version of one. The version it replaces is kept. The first plan is followed at once. */
export const savePlan = (db: JournalDB, d: PlanDraft, s: Risk, fileData?: string) => tx(db, async () => {
  const list = await rows(db), old = list.find(p => p.id === d.id), id = old?.id ?? uid(), now = Date.now()
  const last: PlanVersion | undefined = old && { at: savedAt(old), text: old.text, rules: old.rules, ...riskOf(old, list, s) }, next = { text: d.text.trim(), rules: d.rules, riskPct: d.riskPct, dailyLossPct: d.dailyLossPct }
  const history = last && !same(last, { at: now, ...next }) ? [last, ...old!.history ?? []].slice(0, KEEP) : old?.history
  const [plan] = await save(db, 'tplan', { ...old, id, name: d.name.trim(), ...next, file: d.file, savedAt: now, active: old ? old.active : !list.length, history })
  if (fileData && d.file) await save(db, 'files', { id: fileId(id), name: d.file.name, data: fileData }); else if (old?.file && !d.file) await db.of('files').put(wipe(fileId(id)))
  return plan
})
/** Makes the coach follow a plan. Returns the risk to write in Settings; the plan left keeps the risk it had. */
export const follow = (db: JournalDB, id: string, s: Risk) => tx(db, async (): Promise<Risk> => {
  const list = await rows(db), was = activePlan(list), p = list.find(x => x.id === id); if (!p) return s
  const risk = riskOf(p, list, s)
  await save(db, 'tplan', list.map(x => ({ ...x, active: x.id === id, savedAt: savedAt(x), ...(x.id === was?.id && x.id !== id ? { riskPct: s.riskPct, dailyLossPct: s.dailyLossPct } : {}) })))
  return risk
})
/** The plan that takes over if this one is deleted. */
export const heir = (list: TradingPlan[], id: string) => activePlan(list)?.id === id ? [...list].filter(p => p.id !== id).sort((a, b) => savedAt(b) - savedAt(a))[0] : undefined
export const deletePlan = (db: JournalDB, id: string, s: Risk) => tx(db, async (): Promise<Risk> => {
  const next = heir(await rows(db), id), risk = next ? await follow(db, next.id, s) : s
  await db.of('tplan').put(wipe(id)); await db.of('files').put(wipe(fileId(id))); return risk
})
export const markRead = async (db: JournalDB, p: TradingPlan, day: string) => { await save(db, 'tplan', { ...p, savedAt: savedAt(p), readOn: day }) }

/* ---------- Giving a free text its structure ---------- */
export interface PlanItem { label?: string; text: string; bullet?: boolean }
export interface PlanSection { title: string; items: PlanItem[] }
const LABEL = /^([^:]{2,70}?)\s*:(?:\s+(.*))?$/, BULLET = /^\s*(?:[-–•*▪◦·]|\d{1,2}[.)])\s+/
/** A first line that is itself a rule is not a title. */
const RULE = /^(?:je|j(?=['’])|i|on|pas|aucune?|jamais|toujours|maximum|max|no|never|always|stop|yo|ning[uú]n[oa]?|nunca|siempre|m[aá]ximo|mwen|m|pa|okenn|janm|toujou|maksim[oò]m)(?![\p{L}])/iu
const caps = (l: string) => { const x = l.replace(/[^\p{L}]/gu, ''); return x.length >= 3 && x === x.toUpperCase() && l.length <= 80 }
/** Sections, labels and lists found in the text. Nothing is dropped: what is not recognised stays a paragraph. */
export function planSections(text: string): PlanSection[] {
  // PDF lines are cut at the margin: a line that starts in lower case continues the one before.
  const lines = text.replace(/\r/g, '').replace(/([^\n.;!?:])[ \t]*\n(?=[a-zà-ÿ])/g, '$1 ').split('\n').map(l => l.trim()), out: PlanSection[] = []; let cur: PlanSection | undefined, open: PlanItem | undefined
  const add = (i: PlanItem) => { if (!cur) out.push(cur = { title: '', items: [] }); cur.items.push(i) }
  lines.forEach((l, i) => {
    if (!l) { open = undefined; return }
    const clean = l.replace(/^#{1,6}\s+/, '').replace(/\*\*/g, '').trim(), alone = !lines[i - 1], next = lines[i + 1] ?? '', bare = clean.replace(/^(?:\d{1,2}|[IVX]{1,4})\s*[.)-]\s*/, '').replace(/\s*:$/, '')
    const title = bare && (/^#{1,6}\s/.test(l) || (caps(clean) && !LABEL.exec(clean)?.[2]) || (alone && next && bare.length <= 45 && !/[.;,!?]$/.test(clean) && !LABEL.test(clean) && !/^[-–•*▪◦·]/.test(clean) && !(BULLET.test(l) && BULLET.test(next)) && !RULE.test(bare)) || (alone && /:$/.test(clean) && BULLET.test(next)))
    if (title) { out.push(cur = { title: bare, items: [] }); open = undefined; return }
    const bullet = BULLET.test(l), body = clean.replace(bullet ? BULLET : /^/, ''), m = body.match(LABEL)
    if (m) { const item: PlanItem = { label: m[1].trim(), text: m[2]?.trim() ?? '', ...(bullet ? { bullet } : {}) }; add(item); open = item.text ? undefined : item }
    else if (open) open.text = open.text ? `${open.text}\n${body}` : body
    else add({ text: body, ...(bullet ? { bullet } : {}) })
  })
  return out
}
/** What a complete plan usually answers, and this one does not. */
export function gaps(p: Pick<TradingPlan, 'rules' | 'text'>, t: T): string[] {
  const r = p.rules, out: string[] = [], need = (ok: unknown, en: string, fr: string) => { if (!ok) out.push(t(en, fr)) }
  need(r.pairs.length, 'the markets you trade', 'les marchés que tu trades'); need(r.sessions.length || (r.from && r.to), 'your hours or sessions', 'tes horaires ou tes sessions'); need(r.maxTrades, 'your number of trades per day', 'ton nombre de trades par jour'); need(r.maxLosses, 'when to stop after losses', 'quand t’arrêter après des pertes'); need(r.minRR, 'your minimum ratio', 'ton ratio minimum'); need(r.newsMinutes, 'what you do around news', 'ta distance avec les annonces')
  need(/\b(setup|entr[ée]e|entry|entries|strat[ée]gie|strategy|m[ée]thode|method|cassure|breakout|retest|signal|entrada|estrategia|m[ée]todo|ruptura|se[ñn]al|antre|estrateji|met[oò]d|siyal)/i.test(planSections(p.text).flatMap(s => s.items.filter(i => i.text).flatMap(i => [s.title, i.label ?? '', i.text])).join(' ')), 'your method to enter a trade', 'ta méthode pour entrer en position')
  return out
}
/** Numbers written in the text that differ from the rules the coach checks. */
export function conflicts(p: Pick<TradingPlan, 'rules' | 'text'>, risk: Risk, t: T): string[] {
  const x = findRules(p.text), r = p.rules, f = (n: number) => n2(n, t('en-US', 'fr-FR')), out: string[] = []
  const see = (name: string, a: number | undefined, b: number | undefined, pre = '', post = '') => { if (a && b && a !== b) out.push(t(`${name}: ${pre}${f(a)}${post} in your text, ${pre}${f(b)}${post} in your rules`, `${name} : ${pre}${f(a)}${post} dans ton texte, ${pre}${f(b)}${post} dans tes règles`)) }
  see(t('Risk per trade', 'Risque par trade'), x.riskPct, risk.riskPct, '', ' %'); see(t('Maximum loss per day', 'Perte max par jour'), x.dailyLossPct, risk.dailyLossPct, '', ' %'); see(t('Trades per day', 'Trades par jour'), x.maxTrades, r.maxTrades); see(t('Stop after losses', 'Arrêt après pertes'), x.maxLosses, r.maxLosses); see(t('Minimum ratio', 'Ratio minimum'), x.minRR, r.minRR, '1:'); see(t('Minutes around news', 'Minutes autour des annonces'), x.newsMinutes, r.newsMinutes)
  return out
}
export const emptyLabels = (s: PlanSection[]) => s.flatMap(x => x.items).filter(i => i.label && !i.text).map(i => i.label!)

const n2 = (n: number, locale: string) => new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }).format(n)
/** The rules as short label and value pairs, for the page and the PDF. */
export function ruleRows(r: PlanRules, risk: Risk, t: T, session: (s: PlanRules['sessions'][number]) => string): [string, string][] {
  const f = (n: number) => n2(n, t('en-US', 'fr-FR')), out: [string, string | undefined | 0][] = [
    [t('Risk per trade', 'Risque par trade'), `${f(risk.riskPct)} %`], [t('Maximum loss per day', 'Perte max par jour'), `${f(risk.dailyLossPct)} %`], [t('Trades per day', 'Trades par jour'), r.maxTrades && t(`${r.maxTrades} at most`, `${r.maxTrades} au plus`)],
    [t('Stop after', 'Arrêt après'), r.maxLosses && t(`${r.maxLosses} loss${r.maxLosses > 1 ? 'es' : ''}`, `${r.maxLosses} perte${r.maxLosses > 1 ? 's' : ''}`)], [t('Minimum ratio', 'Ratio minimum'), r.minRR && `1:${f(r.minRR)}`], [t('Away from news', 'Distance des annonces'), r.newsMinutes && `${r.newsMinutes} min`],
    [t('Hours', 'Horaires'), r.from && r.to ? `${r.from} – ${r.to}` : r.from ? t(`from ${r.from}`, `dès ${r.from}`) : r.to ? t(`until ${r.to}`, `jusqu’à ${r.to}`) : undefined], [t('Sessions', 'Sessions'), r.sessions.map(session).join(', ')], [t('Markets', 'Marchés'), r.pairs.join(', ')]]
  return out.filter((x): x is [string, string] => !!x[1])
}
export async function planPdf(p: TradingPlan, risk: Risk, c: { t: T; owner: string; date: string; session: (s: PlanRules['sessions'][number]) => string }): Promise<Blob> {
  const { pdfDoc } = await import('./fileKit'), { t } = c, d = await pdfDoc(planName(p, t), [`${t('Saved on', 'Enregistré le')} ${c.date}`, c.owner])
  d.section(t('My rules', 'Mes règles'), [t('Rule', 'Règle'), t('Limit', 'Limite')], ruleRows(p.rules, risk, t, c.session))
  for (const s of planSections(p.text)) { const two = s.items.some(i => i.label); d.section(s.title || t('My plan', 'Mon plan'), [], s.items.map(i => two ? i.label ? [i.label, i.text || t('To fill in', 'À compléter')] : ['', i.text] : [`${i.bullet ? '- ' : ''}${i.text}`])) }
  return d.done(t('My plan, my rules. Read before every session.', 'Mon plan, mes règles. À relire avant chaque session.'))
}
