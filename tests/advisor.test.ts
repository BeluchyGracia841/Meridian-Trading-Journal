import { makeT } from '../src/lib/i18n'
import { describe, expect, it } from 'vitest'
import { strToU8, zipSync } from 'fflate'
import { adherence, balanceBefore, checkTrade, commonMistakes, dayBrief, mistakeTip, newTradeHints, stampNews, tradeVerdict, type Ctx } from '../src/lib/advisor'
import { defaultSettings } from '../src/lib/db'
import type { NewsEvent } from '../src/lib/news'
import { findRules, readPlanFile, sameMarket, template, wordText } from '../src/lib/plan'
import type { PlanRules, Trade } from '../src/lib/types'

let n = 0
const row = { updatedAt: 0, dirty: 0 as const }, D = '2026-03-04'
const tr = (time: string, pnl: number | undefined, p: Partial<Trade> = {}): Trade => ({ ...row, id: String(++n).padStart(4, '0'), accountId: 'a', pair: 'EURUSD', direction: 'long', openedAt: `${D}T${time}`, closedAt: pnl === undefined ? undefined : `${D}T${time.slice(0, 3)}59`, session: 'London', risk: 100, pnl, mistakes: [], ...p })
const ctx = (rules: Partial<PlanRules> | null, trades: Trade[] = [], events: NewsEvent[] = []): Ctx => ({ plan: rules ? { ...row, id: 'main', text: '', rules: { pairs: [], sessions: [], ...rules } } : undefined, settings: defaultSettings('en'), accounts: [{ ...row, id: 'a', name: 'A', kind: 'personal', balance: 10000 }], trades, events, t: en => en })
const ids = (x: Trade, c: Ctx) => checkTrade(x, c).map(b => b.rule)
const ev = (time: string, p: Partial<NewsEvent> = {}): NewsEvent => ({ title: 'CPI', currency: 'USD', at: Date.parse(`${D}T${time}`), impact: 'High', forecast: '', previous: '', ...p })

describe('rules found in a plan', () => {
  it('reads both templates in full', () => {
    const want = { riskPct: 1, dailyLossPct: 3, maxTrades: 3, maxLosses: 2, minRR: 2, newsMinutes: 30, from: '09:00', to: '12:00', sessions: ['London'], pairs: ['EURUSD', 'XAUUSD'] }
    expect(findRules(template(makeT('fr')))).toEqual(want); expect(findRules(template(makeT('en')))).toEqual(want)
  })
  it('reads other wordings', () => {
    expect(findRules('Je risque 0,5 % du capital par position.\nPas plus de deux trades par jour\nRR min 1:2,5')).toEqual({ riskPct: .5, maxTrades: 2, minRR: 2.5 })
    expect(findRules('Never lose more than 4% in a day. Risk 0.25% on gold and NASDAQ.')).toEqual({ dailyLossPct: 4, riskPct: .25, pairs: ['XAUUSD', 'NAS100'] })
    expect(findRules('Stop après 3 pertes dans la journée')).toEqual({ maxLosses: 3 }); expect(findRules('Pas de position 1h avant le NFP')).toEqual({ newsMinutes: 60 })
  })
  it('follows a sentence cut at the margin of a PDF', () => expect(findRules('Je prends au maximum 3\ntrades par jour')).toEqual({ maxTrades: 3 }))
  it('does not take a ban for a permission, nor invent rules', () => {
    expect(findRules('Je ne trade pas la session de Tokyo. Jamais de GBPJPY.')).toEqual({}); expect(findRules('Clôture partielle de 50 % à 1/2 du chemin. Or donc, je reste calme 10 minutes.')).toEqual({}); expect(findRules('Risque total par semaine : 5 %')).toEqual({})
  })
  it('treats broker names as one market', () => { expect(sameMarket('EURUSD.m', 'EUR/USD')).toBe(true); expect(sameMarket('US100', 'NAS100')).toBe(true); expect(sameMarket('EURUSD', 'EURGBP')).toBe(false); expect(sameMarket('', 'EURUSD')).toBe(false) })
})
describe('plan files', () => {
  const xml = '<w:document><w:body><w:p><w:pPr><w:tabs><w:tab w:val="left"/></w:tabs></w:pPr><w:r><w:t>R&amp;D </w:t></w:r><w:r><w:t xml:space="preserve">caf&#233;</w:t></w:r></w:p><w:p><w:pPr><w:numPr/></w:pPr><w:r><w:t>Maximum 3 trades</w:t></w:r><w:r><w:t xml:space="preserve"> par jour</w:t></w:r><w:del><w:r><w:delText>old</w:delText></w:r></w:del></w:p><w:tbl><w:tr><w:tc><w:p><w:r><w:t>Risque par trade</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>1 %</w:t></w:r></w:p></w:tc></w:tr></w:tbl></w:body></w:document>'
  const file = (b: Uint8Array | string, name: string) => new File([b as BlobPart], name)
  it('reads Word text, lists and tables, without deleted words', () => { const s = wordText(xml); expect(s).toBe('R&D café\n- Maximum 3 trades par jour\nRisque par trade 1 %'); expect(findRules(s)).toEqual({ maxTrades: 3, riskPct: 1 }) })
  it('opens a .docx and explains other files', async () => {
    expect(await readPlanFile(file(zipSync({ 'word/document.xml': strToU8(xml) }), 'p.docx'))).toContain('café'); expect(await readPlanFile(file('Risk 1% per trade, always.', 'p.txt'))).toContain('Risk')
    await expect(readPlanFile(file(zipSync({ 'xl/workbook.xml': strToU8('x') }), 'a.xlsx'))).rejects.toBe('unsupported'); await expect(readPlanFile(file(new Uint8Array([0xd0, 0xcf, 0x11, 0xe0]), 'a.doc'))).rejects.toBe('old-word')
    await expect(readPlanFile(file(new Uint8Array(5e6), 'a.pdf'))).rejects.toBe('too-big'); await expect(readPlanFile(file('PK garbage', 'a.docx'))).rejects.toBe('unreadable'); await expect(readPlanFile(file('x', 'a.txt'))).rejects.toBe('no-text'); await expect(readPlanFile(file('hello world hello world', 'a.png'))).rejects.toBe('unsupported')
  })
})
describe('trade checks', () => {
  it('finds each rule broken', () => {
    expect(ids(tr('10:00', 50, { pair: 'GBPJPY' }), ctx({ pairs: ['EURUSD'] }))).toEqual(['pair']); expect(ids(tr('10:00', 50, { session: 'Tokyo' }), ctx({ sessions: ['London'] }))).toEqual(['session'])
    expect(ids(tr('13:00', 50), ctx({ from: '09:00', to: '12:00' }))).toEqual(['hours']); expect(ids(tr('23:30', 50), ctx({ from: '22:00', to: '02:00' }))).toEqual([]); expect(ids(tr('12:00', 50), ctx({ from: '22:00', to: '02:00' }))).toEqual(['hours'])
    expect(ids(tr('10:00', 50, { risk: 104 }), ctx({}))).toEqual([]); expect(ids(tr('10:00', 50, { risk: 150 }), ctx({}))).toEqual(['risk'])
    expect(ids(tr('10:00', 50, { entry: 1.1, stop: 1.09, target: 1.11 }), ctx({ minRR: 2 }))).toEqual(['rr']); expect(ids(tr('10:00', 50, { entry: 1.1, stop: 1.09, target: 1.12 }), ctx({ minRR: 2 }))).toEqual([]); expect(ids(tr('10:00', 50, { entry: 1.1 }), ctx(null))).toEqual(['stop'])
  })
  it('counts the day before the trade, without copies', () => {
    const a = tr('08:00', -200), b = tr('09:00', -150), copy = tr('09:00', -150, { copyGroup: 'g' }), c = tr('10:00', 10), all = [a, b, copy, c]
    expect(ids(b, ctx({ maxTrades: 2, maxLosses: 2 }, all))).toEqual([]); expect(ids(c, ctx({ maxTrades: 2, maxLosses: 2 }, all))).toEqual(['count', 'losses', 'dayloss'])
    expect(ids(tr('08:30', undefined), ctx({ maxLosses: 1 }, all))).toEqual([]) // the first loss was still open
  })
  it('uses the economic calendar, and what was kept with the trade', () => {
    const e = [ev('10:20')]; expect(ids(tr('10:00', 1), ctx(null, [], e))).toEqual(['news']); expect(ids(tr('10:00', 1), ctx({ newsMinutes: 15 }, [], e))).toEqual([]); expect(ids(tr('10:00', 1, { pair: 'EURGBP' }), ctx(null, [], e))).toEqual([]); expect(ids(tr('10:00', 1), ctx(null, [], [ev('10:20', { impact: 'Medium' })]))).toEqual([])
    const week = [ev('08:00', { currency: 'NZD' }), ev('10:20'), ev('20:00', { currency: 'NZD' })], x = tr('10:00', 1), kept = stampNews(x, {}, week); expect(kept).toEqual({ title: 'USD CPI', min: 20 })
    expect(ids({ ...x, news: kept }, ctx(null))).toEqual(['news']); expect(stampNews(x, { ...x, news: kept }, [])).toEqual(kept); expect(stampNews({ ...x, pair: 'EURGBP' }, { ...x, news: kept }, [])).toBeUndefined()
  })
  it('sums up a period and separates luck from discipline', () => {
    const ok = tr('08:00', -100), bad = tr('09:00', 300, { pair: 'GBPJPY' }), c = ctx({ pairs: ['EURUSD'] }, [ok, bad]), en = (x: string) => x
    expect(adherence([ok, bad], c)).toEqual({ checked: 2, ok: 1, brokenNet: 300, rules: [{ rule: 'pair', n: 1, net: 300 }] })
    expect(tradeVerdict(ok, [], true, en).text).toContain('normal loss'); expect(tradeVerdict(bad, checkTrade(bad, c), true, en)).toMatchObject({ tone: 'bad' })
  })
  it('counts a copied mistake once, with all its money', () => expect(commonMistakes([tr('08:00', -10, { mistakes: ['FOMO'], copyGroup: 'g', copyMaster: true }), tr('08:00', -20, { mistakes: ['FOMO'], copyGroup: 'g', accountId: 'b' })], '2026-03-02', '2026-03-08', '2026-02-23')[0]).toMatchObject({ n: 1, net: -30 }))
  it('knows the common mistakes in both languages', () => {
    const c = commonMistakes([tr('08:00', -10, { mistakes: ['FOMO'] }), tr('09:00', -10, { mistakes: ['FOMO', 'Revenge'] }), tr('09:00', -10, { mistakes: ['FOMO'], closedAt: '2026-02-26T10:00' })], '2026-03-02', '2026-03-08', '2026-02-23'); expect(c[0]).toMatchObject({ tag: 'FOMO', n: 2, before: 1 })
    const own = mistakeTip('My own', x => x); for (const l of ['fr', 'en'] as const) for (const m of defaultSettings(l).mistakes) expect(mistakeTip(m.tag, x => x), m.tag).not.toBe(own)
  })
  it('advises while a trade is typed, and for the day', () => {
    const loss = tr('09:00', -100), five = Array.from({ length: 5 }, () => tr('07:00', -10)), c = ctx({ maxTrades: 3, maxLosses: 9 }, [loss, ...five])
    expect(newTradeHints(tr('10:10', undefined), c, String)).toHaveLength(2); expect(newTradeHints(tr('15:00', undefined), ctx({}, [loss]), String)).toEqual([])
    const now = new Date(`${D}T09:00`), say = (x: Ctx) => dayBrief(x, { rituals: [], days: [], old: [] }, now, D).map(l => l.text).join(' ')
    expect(say(ctx({ maxTrades: 3 }, [loss], [ev('14:30')]))).toMatch(/still take 2 of your 3.*14:30 USD CPI/); expect(say(ctx({ maxLosses: 1 }, [loss]))).toContain('says stop'); expect(say(c)).toContain('reached your number')
  })
})

describe('balance when a trade is opened', () => {
  const A = { ...row, id: 'a', name: 'A', kind: 'personal', balance: 1000, moves: [{ id: 'm', date: '2026-05-01', amount: 500 }] } as any, T = (closedAt: string, pnl: number) => ({ accountId: 'a', openedAt: closedAt, closedAt, pnl }) as Trade, pay = [{ accountId: 'a', kind: 'payout', status: 'received', date: '2026-07-01', amount: 200 }] as any
  it('follows results, deposits and withdrawals up to that moment', () => {
    const c = { trades: [T('2026-04-01T10:00', 100), T('2026-06-01T10:00', 300)], payouts: pay }
    expect(['2026-03-01T09:00', '2026-04-02T09:00', '2026-05-02T09:00', '2026-06-01T11:00', '2026-07-02T09:00'].map(d => balanceBefore(A, c, d))).toEqual([1000, 1100, 1600, 1900, 1700])
  })
  it('never counts a prop firm account below its size', () => { expect(balanceBefore({ ...A, prop: { splitPct: 80 } }, { trades: [T('2026-04-01T10:00', -100)] }, '2026-05-02T09:00')).toBe(1000) })
})
