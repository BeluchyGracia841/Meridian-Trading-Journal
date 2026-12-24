import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'
import { nearNews, stampNews } from '../src/lib/advisor'
import { all, defaultSettings, exportBackup, importBackup, JournalDB, save } from '../src/lib/db'
import { asUrl, avoid, compare, explain, infoText, newsEdge, ownEvents, readPaste, sources } from '../src/lib/infos'
import { relevant, targetsOf, type NewsEvent } from '../src/lib/news'
import { afterLoss, cleanRun, rateBy, slips, table, weeks } from '../src/lib/slips'
import type { Info, MistakeLog, Trade } from '../src/lib/types'

let n = 0
const t = (e: string) => e, I = (o: Partial<Info> = {}): Info => ({ id: `i${n++}`, updatedAt: 0, dirty: 0, title: 'x', about: 'ALL', impact: 'High', date: '2026-03-04', ...o })
const T = (day: string, pnl: number, o: Partial<Trade> = {}): Trade => ({ id: `t${String(n++).padStart(4, '0')}`, updatedAt: 0, dirty: 0, accountId: 'a', pair: 'EURUSD', direction: 'long', openedAt: `${day}T09:00`, closedAt: `${day}T10:00`, session: 'London', risk: 100, pnl, mistakes: [], ...o })
const L = (date: string, tag = 'FOMO', o: Partial<MistakeLog> = {}): MistakeLog => ({ id: `l${n++}`, updatedAt: 0, dirty: 0, date, tag, ...o })
const E = (at: string, o: Partial<NewsEvent> = {}): NewsEvent => ({ title: 'CPI y/y', currency: 'USD', at: Date.parse(at), impact: 'High', forecast: '', previous: '', ...o })

describe('infos added by the trader', () => {
  it('reads a pasted link, a text, or both', () => {
    expect(readPaste('https://www.example.com/a?b=1')).toEqual({ title: 'example.com', text: undefined, url: 'https://www.example.com/a?b=1', source: 'example.com' })
    expect(readPaste('Gold may rise (www.example.org/x).')).toMatchObject({ url: 'https://www.example.org/x', source: 'example.org' })
    expect(readPaste('Title\nThe body')).toEqual({ title: 'Title', text: 'Title\nThe body', url: undefined, source: undefined })
    expect(readPaste('word '.repeat(60)).title!.length).toBeLessThanOrEqual(110); expect(readPaste('Short note')).toMatchObject({ title: 'Short note', text: undefined })
  })
  it('refuses links that are not web pages', () => { expect(asUrl('javascript:alert(1)')).toBeUndefined(); expect(asUrl('data:text/html,x')).toBeUndefined(); expect(asUrl('hello')).toBeUndefined(); expect(asUrl('site.com/a')).toBe('https://site.com/a') })
  it('puts a timed info in the calendar, for its market only', () => {
    const [e, ...r] = ownEvents([I({ at: '2026-03-04T10:00', about: 'XAUUSD' }), I(), I({ at: 'bad' })]); expect(r).toEqual([]); expect(e).toMatchObject({ own: true, currency: 'XAUUSD' })
    expect(nearNews({ pair: 'XAU/USD', openedAt: '2026-03-04T09:50' }, [e])?.min).toBe(10); expect(nearNews({ pair: 'EURUSD', openedAt: '2026-03-04T09:50' }, [e])).toBeUndefined()
    expect(relevant({ ...e, impact: 'Low' }, defaultSettings('en'))).toBe(true); expect(targetsOf('XAUUSD')).toEqual(['USD', 'XAUUSD'])
  })
  it('does not take an own info for full coverage of its period', () => {
    const own = E('2026-06-01T10:00', { own: true, currency: 'ALL' }), feed = [E('2026-03-02T10:00'), E('2026-03-06T10:00')], old = T('2026-04-10', 1, { news: { title: 'USD NFP', min: 5 } })
    expect(stampNews(old, old, [...feed, own])).toEqual(old.news); expect(stampNews(T('2026-06-01', 1), {}, [...feed, own])).toMatchObject({ min: 60 })
  })
  it('shares only what is filled in, and ranks sources', () => {
    expect(infoText(I({ title: 'A', url: 'https://a.com/', source: 'a.com' }), t, x => x)).toBe('A\n\nSource: a.com\nhttps://a.com/')
    expect(sources([I({ source: 'A', useful: true }), I({ source: 'a', useful: false }), I({ source: 'B' }), I()])).toEqual([{ name: 'A', n: 2, judged: 2, good: 1 }, { name: 'B', n: 1, judged: 0, good: 0 }])
  })
  it('keeps infos and notes in the backup', async () => {
    const a = new JournalDB('na'), b = new JournalDB('nb'); await save(a, 'infos', { title: 'kept', about: 'ALL', impact: 'Low', date: '2026-01-01' }); await save(a, 'marks', { id: 'm', event: { title: 'x', currency: 'USD', at: 1, impact: 'High', forecast: '', previous: '' }, plan: 'wait' })
    await importBackup(b, structuredClone(await exportBackup(a))); expect((await all(b, 'infos'))[0].title).toBe('kept'); expect((await all(b, 'marks'))[0].plan).toBe('wait')
  })
})
describe('announcements', () => {
  it('merges the times to avoid and leaves other markets out', () => {
    const l = avoid([E('2026-03-04T10:00'), E('2026-03-04T10:40', { title: 'Speech' }), E('2026-03-04T15:00'), E('2026-03-04T12:00', { currency: 'JPY' }), E('2026-03-05T10:00'), E('2026-03-04T18:00', { impact: 'Medium' })], ['EURUSD'], 30, '2026-03-04')
    expect(l.map(w => [new Date(w.from).getHours() * 60 + new Date(w.from).getMinutes(), new Date(w.to).getHours() * 60 + new Date(w.to).getMinutes(), w.names.length])).toEqual([[570, 670, 2], [870, 930, 1]])
  })
  it('compares a result with its forecast', () => { expect(compare('3,2 %', '3.1%')).toBe('above'); expect(compare('980K', '1.1M')).toBe('below'); expect(compare('-0.1%', '-0.1%')).toBe('equal'); expect(compare('x', '1')).toBeUndefined(); expect(compare('3', '')).toBeUndefined() })
  it('explains the usual titles', () => { const k = (x: string) => explain(x, t)?.name; expect(['Unemployment Claims', 'Non-Farm Employment Change', 'Core CPI m/m', 'Federal Funds Rate', 'FOMC Statement', 'Flash Manufacturing PMI', 'Core PCE Price Index m/m', 'PPI m/m', 'Unemployment Rate'].map(k)).toEqual(['Jobless claims', 'Job creation', 'Inflation', 'Interest rate decision', 'Central bank statement', 'Business activity', 'Inflation', 'Producer prices', 'Unemployment rate']); expect(explain('Unemployment Rate', t)!.up).toBe(-1); expect(k('Something else')).toBeUndefined() })
  it('separates trades near the news', () => { const w = (min: number) => ({ news: { title: 'x', min } }), x = newsEdge([T('2026-03-02', -100, w(10)), T('2026-03-03', 50, w(-20)), T('2026-03-04', 10, w(90)), T('2026-03-05', 10)], 30); expect([x.before.n, x.after.n, x.rest.n]).toEqual([1, 1, 2]) })
})
describe('mistakes', () => {
  it('counts a copied trade once, with all its money', () => {
    const a = T('2026-03-04', -100, { mistakes: ['FOMO'], copyGroup: 'g', copyMaster: true }), b = { ...a, id: 'copy', copyMaster: undefined, pnl: -50 }, r = table([a, b], [L('2026-03-03'), L('2026-02-19')], 7, '2026-03-05')
    expect(r).toHaveLength(1); expect(r[0]).toMatchObject({ tag: 'FOMO', n: 2, before: 0, trades: 1, net: -150, last: '2026-03-04' }); expect(table([a, b], [L('2026-02-25')], 7, '2026-03-05')[0].before).toBe(1)
  })
  it('counts clean trading days only', () => { const ts = ['2026-03-02', '2026-03-03', '2026-03-04', '2026-03-06', '2026-03-09'].map(d => T(d, 1)), l = slips(ts, [L('2026-03-05')]); expect(cleanRun(ts, l)).toEqual({ now: 2, best: 3, days: 6 }); expect(cleanRun([], [])).toEqual({ now: 0, best: 0, days: 0 }) })
  it('groups by week, ending this week', () => { const w = weeks(slips([], [L('2026-03-04'), L('2026-02-25')]), 3, '2026-03-05'); expect(w).toEqual([{ from: '2026-02-16', n: 0 }, { from: '2026-02-23', n: 1 }, { from: '2026-03-02', n: 1 }]) })
  it('sees mistakes that follow a loss', () => {
    const ts = Array.from({ length: 6 }, (_, i) => `2026-03-0${i + 1}`).flatMap(d => [T(d, -100), T(d, -50, { openedAt: `${d}T11:00`, closedAt: `${d}T12:00`, mistakes: ['Revenge'] })])
    expect(afterLoss(ts)).toEqual({ loss: 1, other: 0, n: 6 }); expect(afterLoss(ts.slice(0, 6))).toBeUndefined(); expect(rateBy(ts, x => x.session)).toEqual([{ key: 'London', n: 12, rate: .5 }]); expect(rateBy(ts.slice(0, 4), x => x.session)).toEqual([])
  })
})
