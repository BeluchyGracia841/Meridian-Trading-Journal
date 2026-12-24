import { writeFileSync } from 'node:fs'
import { expect, it, vi } from 'vitest'
vi.mock('write-excel-file/browser', async () => await import('write-excel-file/universal'))
import { all, JournalDB } from '../src/lib/db'
import { seedDemo } from '../src/lib/demo'
import { parseTrades } from '../src/lib/csv'
import { propReport } from '../src/lib/propCoach'
import { propExcel, propPdf } from '../src/lib/propFiles'
import { csvReport, excelReport, excelTrade, latin, pdfReport, type ReportInput } from '../src/lib/report'

it('writes readable PDF, Excel and CSV files', async () => {
  const db = new JournalDB('report'); await seedDemo(db, 'fr')
  const i: ReportInput = { trades: await all(db, 'trades'), accounts: await all(db, 'accounts'), strategies: await all(db, 'strategies'), title: 'Rapport de performance', period: '1 sept. – 23 déc. 2026', owner: 'Démo', currency: 'EUR', t: (_e, f) => f, money: n => new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' }).format(n) }
  const pdf = Buffer.from(await (await pdfReport(i)).arrayBuffer()), xlsx = Buffer.from(await (await excelReport(i)).arrayBuffer())
  expect(pdf.subarray(0, 5).toString()).toBe('%PDF-'); expect(xlsx.subarray(0, 2).toString()).toBe('PK')
  if (process.env.REPORT_OUT) { writeFileSync(`${process.env.REPORT_OUT}/r.pdf`, pdf); writeFileSync(`${process.env.REPORT_OUT}/r.xlsx`, xlsx) }
  const back = parseTrades(csvReport(i)); expect(back.trades.length).toBe(i.trades.length); expect(back.skipped).toBe(0)
  expect(back.trades.reduce((a, x) => a + x.pnl!, 0)).toBeCloseTo(i.trades.reduce((a, x) => a + x.pnl!, 0)); expect(latin('−1\u202F000 €')).toBe('-1 000 €')
}, 40000)
it('writes one trade with its screenshot', async () => {
  const db = new JournalDB('one'); await seedDemo(db, 'fr'); const x = (await all(db, 'trades')).find(x => x.before && x.pnl! > 0)!, png = new Blob([Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64')], { type: 'image/png' })
  const b = Buffer.from(await (await excelTrade(x, { accounts: await all(db, 'accounts'), strategies: await all(db, 'strategies'), currency: 'USD', t: (_e, f) => f }, { emotion: 'Calme', coach: ['Risque trop grand.'], images: [{ content: png, width: 4, height: 3 }] })).arrayBuffer())
  if (process.env.REPORT_OUT) writeFileSync(`${process.env.REPORT_OUT}/t.xlsx`, b)
  const { unzipSync, strFromU8 } = await import('fflate'), z = unzipSync(new Uint8Array(b)), txt = Object.entries(z).filter(([k]) => k.endsWith('.xml')).map(([, v]) => strFromU8(v)).join(''); expect(txt).toContain(x.pair); expect(txt).toContain('Risque trop grand.'); expect(Object.keys(z).some(k => k.includes('media/'))).toBe(true)
}, 40000)
it('writes the report of a prop account', async () => {
  const db = new JournalDB('prop'); await seedDemo(db, 'fr'); const trades = await all(db, 'trades'), a = (await all(db, 'accounts')).find(x => x.prop?.phase === 'evaluation')!, t = (_e: string, f: string) => f, money = (n: number) => new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'USD', currencyDisplay: 'narrowSymbol' }).format(n), last = trades.map(x => x.openedAt.slice(0, 10)).sort().at(-1)!
  const r = propReport(a, '2000-01-01', last, { trades, payouts: await all(db, 'payouts'), settings: { riskPct: 1, pairs: [] }, events: [], now: `${last}T20:00`, t, money }), c = { t, money, currency: 'USD', owner: 'Démo', phase: 'Évaluation', period: 'Tout le compte' }
  expect(r.trades.length).toBeGreaterThan(10); expect(r.closing).toBeCloseTo(r.trades.at(-1)!.balance)
  const pdf = Buffer.from(await (await propPdf(r, c)).arrayBuffer()), xlsx = Buffer.from(await (await propExcel(r, c)).arrayBuffer()); expect(pdf.subarray(0, 5).toString()).toBe('%PDF-'); expect(xlsx.subarray(0, 2).toString()).toBe('PK')
  if (process.env.REPORT_OUT) { writeFileSync(`${process.env.REPORT_OUT}/p.pdf`, pdf); writeFileSync(`${process.env.REPORT_OUT}/p.xlsx`, xlsx) }
  const empty = propReport(a, '2001-01-01', '2001-01-07', { trades, payouts: [], settings: { riskPct: 1, pairs: [] }, events: [], now: `${last}T20:00`, t, money }); expect(empty.trades).toEqual([]); expect((await propPdf(empty, c)).size).toBeGreaterThan(500); expect((await propExcel(empty, c)).size).toBeGreaterThan(500)
}, 40000)
