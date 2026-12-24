import { writeFileSync } from 'node:fs'
import { expect, it, vi } from 'vitest'
vi.mock('write-excel-file/browser', async () => await import('write-excel-file/universal'))
import { all, JournalDB } from '../src/lib/db'
import { seedDemo } from '../src/lib/demo'
import { parseTrades } from '../src/lib/csv'
import { csvReport, excelReport, latin, pdfReport, type ReportInput } from '../src/lib/report'

it('writes readable PDF, Excel and CSV files', async () => {
  const db = new JournalDB('report'); await seedDemo(db, 'fr')
  const i: ReportInput = { trades: await all(db, 'trades'), accounts: await all(db, 'accounts'), strategies: await all(db, 'strategies'), title: 'Rapport de performance', period: '1 sept. – 23 déc. 2026', owner: 'Démo', currency: 'EUR', t: (_e, f) => f, money: n => new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' }).format(n) }
  const pdf = Buffer.from(await (await pdfReport(i)).arrayBuffer()), xlsx = Buffer.from(await (await excelReport(i)).arrayBuffer())
  expect(pdf.subarray(0, 5).toString()).toBe('%PDF-'); expect(xlsx.subarray(0, 2).toString()).toBe('PK')
  if (process.env.REPORT_OUT) { writeFileSync(`${process.env.REPORT_OUT}/r.pdf`, pdf); writeFileSync(`${process.env.REPORT_OUT}/r.xlsx`, xlsx) }
  const back = parseTrades(csvReport(i)); expect(back.trades.length).toBe(i.trades.length); expect(back.skipped).toBe(0)
  expect(back.trades.reduce((a, x) => a + x.pnl!, 0)).toBeCloseTo(i.trades.reduce((a, x) => a + x.pnl!, 0)); expect(latin('−1\u202F000 €')).toBe('-1 000 €')
}, 40000)
