import { beforeAll, expect, it, vi } from 'vitest'
import { all, deleteProfile, exportBackup, getProfiles, importBackup, JournalDB, removeTrades, save, upsertProfile } from '../src/lib/db'
import { changePassword, rename, resetPassword, signIn, signUp } from '../src/lib/account'
import { seedDemo } from '../src/lib/demo'

const PW = 'a long password'
// Password checks are slow on purpose.
vi.setConfig({ testTimeout: 30000 })
beforeAll(() => { const m = new Map<string, string>(); globalThis.localStorage = { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) } as Storage })
it('finds the journal again after signing in, and keeps accounts apart', async () => {
  const { profile, code } = await signUp(' Gracia  Frank ', PW), other = await signUp('Ami', PW); expect(profile.name).toBe('Gracia Frank')
  const db = new JournalDB(profile.id); await save(db, 'lessons', { title: 'kept', category: '', content: '', status: 'todo' }); db.close()
  const back = await signIn('gracia frank', PW), again = new JournalDB(back.id); expect((await all(again, 'lessons')).map(l => l.title)).toEqual(['kept']); expect(await all(new JournalDB(other.profile.id), 'lessons')).toEqual([])
  const s = JSON.stringify(getProfiles()); expect(s).not.toContain(PW); expect(s).not.toContain(code); expect(s).not.toContain(code.replaceAll('-', ''))
})
it('refuses a wrong password, an unknown, taken or bad name', async () => {
  await expect(signIn('Ami', 'nope nope')).rejects.toThrow('wrong'); await expect(signIn('nobody', PW)).rejects.toThrow('unknown'); await expect(signUp('AMI', PW)).rejects.toThrow('taken'); await expect(signUp('x', PW)).rejects.toThrow('bad-name'); await expect(signUp('new', '1234567')).rejects.toThrow('bad-password')
  expect(getProfiles()).toHaveLength(2)
})
it('replaces a lost password with the recovery code, once', async () => {
  const { profile, code } = await signUp('oubli', PW); await expect(resetPassword('oubli', 'AAAAA-AAAAA-AAAAA-AAAAA', 'brand new one')).rejects.toThrow('wrong-code')
  const r = await resetPassword('Oubli', code.toLowerCase().replaceAll('-', ' '), 'brand new one'); expect(r.profile.id).toBe(profile.id); await expect(resetPassword('oubli', code, 'again and again')).rejects.toThrow('wrong-code'); await expect(signIn('oubli', PW)).rejects.toThrow('wrong')
  const p = await signIn('oubli', 'brand new one'); await expect(changePassword(p, 'bad', 'third password')).rejects.toThrow('wrong'); await changePassword(p, 'brand new one', 'third password'); await signIn('oubli', 'third password'); await deleteProfile(p.id); await expect(signIn('oubli', 'third password')).rejects.toThrow('unknown')
})
it('adds a password to an older journal, and keeps it when renaming', async () => {
  upsertProfile({ id: 'old', name: 'Ancien', kind: 'local' }); await expect(signIn('ancien', PW)).rejects.toThrow('open')
  const { profile } = await changePassword(getProfiles().find(p => p.id === 'old')!, '', PW); expect(() => rename(profile, 'ami')).toThrow('taken'); rename(profile, 'Nouveau'); expect((await signIn('nouveau', PW)).id).toBe('old')
})
it('restores a backup and refuses other files', async () => {
  const a = new JournalDB('g'), b = new JournalDB('h'); await seedDemo(a, 'en'); const file = JSON.parse(JSON.stringify(await exportBackup(a))); await importBackup(b, file)
  expect((await all(b, 'trades')).length).toBe((await all(a, 'trades')).length); await expect(importBackup(b, { foo: 1 })).rejects.toThrow()
  const shot = (await all(b, 'shots'))[0]; await removeTrades(b, [shot.tradeId]); expect((await all(b, 'shots')).some(s => s.tradeId === shot.tradeId)).toBe(false)
})
