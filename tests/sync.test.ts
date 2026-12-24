import { beforeAll, describe, expect, it } from 'vitest'
import { PGlite } from '@electric-sql/pglite'
import { GET, POST, useDatabase } from '../api/account'
import { all, exportBackup, importBackup, JournalDB, remove, removeTrades, save } from '../src/lib/db'
import { pendingCount, syncOnce, type Remote, type RemoteRow } from '../src/lib/sync'
import { seedDemo } from '../src/lib/demo'

// The real server code, on a real Postgres. Each browser keeps its own cookie.
const pg = new PGlite(), PW = 'a long password'
const browser = (ip = 'home') => {
  let jar = ''
  return async (action: string, body: object = {}, headers: Record<string, string> = {}) => {
    const r = await POST(new Request('http://x/api/account', { method: 'POST', headers: { 'content-type': 'application/json', cookie: jar, 'x-real-ip': ip, ...headers }, body: JSON.stringify({ action, ...body }) }))
    const c = r.headers.get('set-cookie'); if (c) jar = c.split(';')[0]
    return { status: r.status, cookie: c, ...await r.json() } as any
  }
}
const remote = (go: ReturnType<typeof browser>, user: string): Remote => ({
  push: async rows => { const r = await go('push', { user, rows }); if (r.status !== 200) throw new Error(r.error) },
  pull: async since => { const r = await go('pull', { user, since }); if (r.status !== 200) throw new Error(r.error); return r },
})
let R1: Remote, R2: Remote, id1 = '', id2 = '', code = ''
beforeAll(async () => {
  useDatabase(async (q, a) => (await pg.query(q, a as any[])).rows as any[])
  const one = browser(), two = browser(), a = await one('signup', { username: 'Gracia  Frank', password: PW }), b = await two('signup', { username: 'ami', password: PW })
  id1 = a.user.id; id2 = b.user.id; code = a.code; R1 = remote(one, id1); R2 = remote(two, id2)
}, 60000)
const lesson = (title: string, id?: string) => ({ id, title, category: '', content: '', status: 'todo' as const })
const wait = () => new Promise(r => setTimeout(r, 5))

describe('accounts', () => {
  it('signs in with any case, and refuses a wrong password, a taken or a bad name', async () => {
    const r = await browser()('login', { username: ' gracia frank ', password: PW }); expect(r.user).toEqual({ id: id1, name: 'Gracia Frank' }); expect(r.cookie).toMatch(/HttpOnly; Secure; SameSite=Lax/); expect(r.code).toBeUndefined()
    expect(await browser()('login', { username: 'gracia frank', password: 'nope nope' })).toMatchObject({ status: 401, error: 'wrong' }); expect(await browser()('login', { username: 'nobody', password: PW })).toMatchObject({ error: 'wrong' })
    expect(await browser()('signup', { username: 'AMI', password: PW })).toMatchObject({ error: 'taken' }); expect(await browser()('signup', { username: 'a<b>c', password: PW })).toMatchObject({ error: 'bad-name' }); expect(await browser()('signup', { username: 'short', password: '1234567' })).toMatchObject({ error: 'bad-password' })
  })
  it('keeps no readable password, code or session', async () => { const s = JSON.stringify([(await pg.query('select * from mj_users')).rows, (await pg.query('select * from mj_sessions')).rows]); expect(s).not.toContain(PW); expect(s).not.toContain(code) })
  it('ends the session on sign-out', async () => { const go = browser(); await go('login', { username: 'ami', password: PW }); expect((await go('pull', { user: id2 })).status).toBe(200); await go('logout'); expect(await go('pull', { user: id2 })).toMatchObject({ status: 401, error: 'signed-out' }) })
  it('keeps users apart', async () => {
    const go = browser(); await go('login', { username: 'ami', password: PW })
    expect((await go('pull', { user: id1 })).status).toBe(401); expect((await go('push', { user: id1, rows: [] })).status).toBe(401); expect((await browser()('pull', { user: id1 })).status).toBe(401)
    const z = new JournalDB('z'); await save(z, 'lessons', lesson('intruder')); await expect(syncOnce(z, remote(go, id1))).rejects.toThrow('signed-out'); expect(await pendingCount(z)).toBe(1)
  })
  it('refuses other sites and unknown requests', async () => {
    const go = browser(); expect((await go('login', {}, { 'sec-fetch-site': 'cross-site' })).status).toBe(403); expect((await go('login', {}, { 'content-type': 'text/plain' })).status).toBe(403); expect((await go('constructor')).status).toBe(400)
    await go('login', { username: 'ami', password: PW }); expect((await go('push', { user: id2, rows: [{ collection: 'users', id: 'x', data: '{}', updated_at: 1 }] })).status).toBe(400)
  })
  it('stops password guessing', async () => { const go = browser('thief'); let r; for (let i = 0; i < 11; i++) r = await go('login', { username: 'ami', password: 'guess' + i }); expect(r).toMatchObject({ status: 429, error: 'too-many' }); expect((await browser('elsewhere')('login', { username: 'ami', password: PW })).status).toBe(200) }, 20000)
  it('replaces a lost password with the recovery code, once, and closes the other sessions', async () => {
    const old = browser(), go = browser('reset'), s = await old('signup', { username: 'oubli', password: PW }); expect((await go('reset', { username: 'oubli', code: 'AAAAA-AAAAA-AAAAA-AAAAA', password: 'brand new one' })).error).toBe('wrong-code')
    const r = await go('reset', { username: 'Oubli', code: s.code.toLowerCase().replaceAll('-', ' '), password: 'brand new one' }); expect(r.user.id).toBe(s.user.id); expect((await old('pull', { user: s.user.id })).status).toBe(401)
    expect((await go('reset', { username: 'oubli', code: s.code, password: 'again and again' })).error).toBe('wrong-code'); expect((await browser()('login', { username: 'oubli', password: 'brand new one' })).status).toBe(200)
    expect((await go('password', { user: s.user.id, current: 'bad', password: 'third password' })).error).toBe('wrong'); expect((await go('password', { user: s.user.id, current: 'brand new one', password: 'third password' })).code).toBeTruthy()
    expect((await go('remove', { user: s.user.id, current: 'third password' })).status).toBe(200); expect((await browser()('login', { username: 'oubli', password: 'third password' })).error).toBe('wrong')
  }, 20000)
  it('says when there is no database', async () => { expect(await (await GET()).json()).toEqual({ on: true }) })
})
describe('sync against Postgres', () => {
  it('shares rows, edits and deletions between two devices', async () => {
    const a = new JournalDB('a'), b = new JournalDB('b'), R = R1
    const [x] = await save(a, 'lessons', lesson('one')); await syncOnce(a, R); await syncOnce(b, R)
    expect((await all(b, 'lessons'))[0].title).toBe('one'); expect(await pendingCount(a)).toBe(0)
    await wait(); await save(b, 'lessons', lesson('two', x.id)); await syncOnce(b, R); await syncOnce(a, R)
    expect((await all(a, 'lessons'))[0].title).toBe('two')
    await wait(); await remove(a, 'lessons', x.id); await syncOnce(a, R); await syncOnce(b, R)
    expect(await all(b, 'lessons')).toEqual([])
  })
  it('keeps the most recent edit whatever the sync order', async () => {
    const a = new JournalDB('c'), b = new JournalDB('d'), R = R1
    await save(a, 'lessons', lesson('older', 'k')); await wait(); await save(b, 'lessons', lesson('newer', 'k'))
    await syncOnce(b, R); await syncOnce(a, R); await syncOnce(b, R)
    for (const d of [a, b]) expect((await all(d, 'lessons')).find(l => l.id === 'k')!.title).toBe('newer')
  })
  it('brings a whole journal back in a new browser, page by page', async () => {
    const a = new JournalDB('e'), b = new JournalDB('f'); await seedDemo(a, 'fr'); await save(a, 'shots', Array.from({ length: 9 }, (_, i) => ({ tradeId: 't', data: 'é'.repeat(6e5) + i }))); await save(a, 'files', { id: 'plan', name: 'big', data: 'x'.repeat(4.3e6) })
    await syncOnce(a, R2); expect(await pendingCount(a)).toBe(1)
    const go = browser(), { user } = await go('login', { username: 'ami', password: PW }); let pages = 0; const r = remote(go, user.id); await syncOnce(b, { ...r, pull: s => { pages++; return r.pull(s) } }); expect(pages).toBeGreaterThan(3)
    for (const c of ['trades', 'shots', 'tplan', 'settings'] as const) expect((await all(b, c)).map(({ dirty: _, ...x }) => x).sort((x, y) => x.id < y.id ? -1 : 1)).toEqual((await all(a, c)).map(({ dirty: _, ...x }) => x).sort((x, y) => x.id < y.id ? -1 : 1))
    pages = 0; await syncOnce(b, { ...r, pull: s => { pages++; return r.pull(s) } }); expect(pages).toBe(1)
  }, 50000)
  it('refuses to fill the database', async () => { const big = (i: number): RemoteRow => ({ collection: 'shots', id: 'big' + i, data: 'x'.repeat(4e6), updated_at: 1, deleted: false }); await expect((async () => { for (let i = 0; i < 16; i++) await R1.push([big(i)]) })()).rejects.toThrow('full') }, 50000)
})
it('restores a backup and refuses other files', async () => {
  const a = new JournalDB('g'), b = new JournalDB('h'); await seedDemo(a, 'en'); const file = JSON.parse(JSON.stringify(await exportBackup(a))); await importBackup(b, file)
  expect((await all(b, 'trades')).length).toBe((await all(a, 'trades')).length); await expect(importBackup(b, { foo: 1 })).rejects.toThrow()
  const shot = (await all(b, 'shots'))[0]; await removeTrades(b, [shot.tradeId]); expect((await all(b, 'shots')).some(s => s.tradeId === shot.tradeId)).toBe(false)
})
