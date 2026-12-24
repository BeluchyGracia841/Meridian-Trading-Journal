import { expect, it, vi } from 'vitest'
import { zipSync, strToU8 } from 'fflate'
vi.mock('write-excel-file/browser', async () => await import('write-excel-file/universal'))
import { findExpenses, mergeExpenses, parseAmount, readExpenseFile, tableExpenses } from '../src/lib/expenses'

const L = (x: { label: string; amount: number }[]) => x.map(e => `${e.label}=${e.amount}`)
it('reads amounts in French and English notation', () => { expect(['1 200,50', '1,200.50', '1.200,50', '1200', '1,200', '12,5', '1 500 000', '$80'].map(parseAmount)).toEqual([1200.5, 1200.5, 1200.5, 1200, 1200, 12.5, 1500000, 80]) })
it('reads a list', () => expect(L(findExpenses('Mes dépenses de décembre 2026\n1. Loyer : 850 €\n- Courses 320,50\nÉlectricité - 95 €\nTotal 1265,50\nSalaire 1500'))).toEqual(['Loyer=850', 'Courses=320.5', 'Électricité=95']))
it('reads sentences', () => {
  expect(L(findExpenses('Je paie 500 $ de loyer, 200 $ pour la nourriture et 80 $ d’internet. Le transport me coûte 60 $ par mois.'))).toEqual(['Loyer=500', 'Nourriture=200', 'Internet=80', 'Transport me coûte=60'].map(x => x.replace(' me coûte', '')))
  expect(L(findExpenses('I spend 50 dollars per week on food and 1,200 for the rent'))).toEqual(['Food=216.67', 'Rent=1200'])
  expect(L(findExpenses('eau et électricité 90, école des enfants 150'))).toEqual(['Eau et électricité=90', 'École des enfants=150'])
  expect(findExpenses('Loyer 500\nVPS trading 30\nPrêt voiture 210').map(x => x.category)).toEqual(['housing', 'trading', 'debt']); expect(findExpenses('Bonjour, je veux économiser 20 % cette année')).toEqual([])
})
it('reads tables with and without headers', () => {
  expect(L(tableExpenses([['Date', 'Dépense', 'Montant', 'Payé'], ['2026-12-01', 'Loyer', '850', 'oui'], ['2026-12-03', 'Internet', '39,99 €', 'non'], ['', 'Total', '889,99', '']]))).toEqual(['Loyer=850', 'Internet=39.99'])
  expect(L(tableExpenses([['Loyer', '850'], ['Courses', '1 200,50']]))).toEqual(['Loyer=850', 'Courses=1200.5'])
})
it('reads real Excel, Word and CSV files', async () => {
  const { default: write } = await import('write-excel-file/universal'), S = (value: string) => ({ value, type: String }), N = (value: number) => ({ value, type: Number })
  const blob = await (write as any)([[S('Poste'), S('Montant')], [S('Loyer & charges'), N(850.5)], [S('Courses'), N(300)], [S('TOTAL'), N(1150.5)]], { sheet: 'x' }).toBlob()
  expect(L(await readExpenseFile(new File([blob], 'd.xlsx')))).toEqual(['Loyer & charges=850.5', 'Courses=300'])
  const word = zipSync({ 'word/document.xml': strToU8('<w:document><w:body><w:p><w:r><w:t>Mes dépenses</w:t></w:r></w:p><w:tbl><w:tr><w:tc><w:p><w:r><w:t>Loyer</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>700 €</w:t></w:r></w:p></w:tc></w:tr></w:tbl></w:body></w:document>') })
  expect(L(await readExpenseFile(new File([word as any], 'd.docx')))).toEqual(['Loyer=700'])
  expect(L(await readExpenseFile(new File(['Nom;Montant\nGym;25,00'], 'd.csv')))).toEqual(['Gym=25'])
  await expect(readExpenseFile(new File(['bonjour à tous'], 'd.txt'))).rejects.toBe('none'); await expect(readExpenseFile(new File([new Uint8Array([0xd0, 0xcf, 1, 2])], 'd.xls'))).rejects.toBe('old-word')
})
it('updates an expense already listed', () => { const old: any[] = [{ id: 'a', label: 'Loyer', amount: 1, category: 'housing' }]; expect(mergeExpenses(old, findExpenses('loyer 900\ngym 20')).map(x => x.id)).toEqual(['a', undefined]); expect(mergeExpenses(old, findExpenses('loyer 900'), '2026-12')[0].id).toBeUndefined() })
it('keeps the data of a journal made before expenses existed, and reads its backup', async () => {
  const { Dexie } = await import('dexie'), { all, exportBackup, importBackup, JournalDB, save } = await import('../src/lib/db'), { COLLECTIONS } = await import('../src/lib/types')
  const old = new Dexie('meridian-old'); old.version(3).stores(Object.fromEntries(COLLECTIONS.filter(c => !['expenses', 'rituals', 'infos', 'marks'].includes(c)).map(c => [c, c === 'trades' ? 'id, dirty, openedAt, accountId' : 'id, dirty'])))
  await old.table('payouts').put({ id: 'p', updatedAt: 1, dirty: 1, date: '2026-01-01', accountId: 'a', kind: 'payout', amount: 50, status: 'received' }); old.close()
  const db = new JournalDB('old'); expect((await all(db, 'payouts'))[0].amount).toBe(50); await save(db, 'expenses', { label: 'Loyer', amount: 5, category: 'housing' }); expect(await all(db, 'expenses')).toHaveLength(1)
  const b = structuredClone(await exportBackup(db)) as any; expect(JSON.stringify(b)).toContain('Loyer'); delete b.data.expenses
  const db2 = new JournalDB('new'); await importBackup(db2, b); expect(await all(db2, 'payouts')).toHaveLength(1); expect(await all(db2, 'expenses')).toHaveLength(0)
})
