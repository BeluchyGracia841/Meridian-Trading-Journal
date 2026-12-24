import { readFileSync } from 'node:fs'
import { beforeAll, describe, expect, it } from 'vitest'
import { PGlite } from '@electric-sql/pglite'
import { all, exportBackup, importBackup, JournalDB, remove, removeTrades, save } from '../src/lib/db'
import { pendingCount, syncOnce, type Remote, type RemoteRow } from '../src/lib/sync'
import { seedDemo } from '../src/lib/demo'

const U1 = '00000000-0000-0000-0000-000000000001', U2 = '00000000-0000-0000-0000-000000000002'
const pg = new PGlite()
/** Runs the shipped schema on a real Postgres, as the signed-in user, with row level security on. */
beforeAll(async () => {
  await pg.exec(`create role anon; create role authenticated; create schema auth; create table auth.users (id uuid primary key); insert into auth.users values ('${U1}'),('${U2}'); create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('app.uid', true),'')::uuid $$; grant usage on schema auth, public to authenticated, anon;`)
  const sql = readFileSync('supabase/schema.sql', 'utf8'); await pg.exec(sql); await pg.exec(sql)
}, 60000)
const as = async <X>(u: string, f: (q: any) => Promise<X>) => pg.transaction(async tx => { await tx.exec(`set local role authenticated; set local app.uid = '${u}'`); return f(tx) }) as Promise<X>
const remote = (u: string, claim = u): Remote => ({
  push: rows => as(u, async tx => { for (const r of rows) await tx.query(`insert into records (user_id,collection,id,data,updated_at,deleted) values ($1,$2,$3,$4,$5,$6) on conflict (user_id,collection,id) do update set data=excluded.data, updated_at=excluded.updated_at, deleted=excluded.deleted`, [claim, r.collection, r.id, JSON.stringify(r.data), r.updated_at, r.deleted]) }),
  pull: (since, limit) => as(u, async tx => (await tx.query(`select collection,id,data,updated_at,deleted,server_at::text as server_at from records where server_at > $1::timestamptz order by server_at limit $2`, [since, limit])).rows as RemoteRow[]),
})
const lesson = (title: string, id?: string) => ({ id, title, category: '', content: '', status: 'todo' as const })
const wait = () => new Promise(r => setTimeout(r, 5))

describe('sync against Postgres', () => {
  it('shares rows, edits and deletions between two devices', async () => {
    const a = new JournalDB('a'), b = new JournalDB('b'), R = remote(U1)
    const [x] = await save(a, 'lessons', lesson('one')); await syncOnce(a, R); await syncOnce(b, R)
    expect((await all(b, 'lessons'))[0].title).toBe('one'); expect(await pendingCount(a)).toBe(0)
    await wait(); await save(b, 'lessons', lesson('two', x.id)); await syncOnce(b, R); await syncOnce(a, R)
    expect((await all(a, 'lessons'))[0].title).toBe('two')
    await wait(); await remove(a, 'lessons', x.id); await syncOnce(a, R); await syncOnce(b, R)
    expect(await all(b, 'lessons')).toEqual([])
  })
  it('keeps the most recent edit whatever the sync order', async () => {
    const a = new JournalDB('c'), b = new JournalDB('d'), R = remote(U1)
    await save(a, 'lessons', lesson('older', 'k')); await wait(); await save(b, 'lessons', lesson('newer', 'k'))
    await syncOnce(b, R); await syncOnce(a, R); await syncOnce(b, R)
    for (const d of [a, b]) expect((await all(d, 'lessons')).find(l => l.id === 'k')!.title).toBe('newer')
  })
  it('keeps users apart', async () => {
    const z = new JournalDB('z'); await syncOnce(z, remote(U2)); expect(await all(z, 'lessons')).toEqual([])
    await save(z, 'lessons', lesson('intruder')); await expect(syncOnce(z, remote(U2, U1))).rejects.toThrow(/row-level security/); expect(await pendingCount(z)).toBe(1)
  })
  it('pages through a full journal', async () => {
    const a = new JournalDB('e'), b = new JournalDB('f'); await seedDemo(a, 'fr'); await syncOnce(a, remote(U2)); await syncOnce(b, remote(U2))
    expect((await all(b, 'trades')).length).toBe((await all(a, 'trades')).length); expect((await all(b, 'shots')).length).toBe((await all(a, 'shots')).length)
  }, 50000)
})
it('misses no row when several share a server time at the end of a page', async () => {
  const rows: RemoteRow[] = Array.from({ length: 350 }, (_, i) => ({ collection: 'lessons', id: `r${i}`, data: lesson(`r${i}`), updated_at: 1, deleted: false, server_at: `2026-01-01T00:00:00.${String(i < 99 ? i : i < 102 ? 99 : i < 320 ? 200 : i).padStart(6, '0')}Z` }))
  const db = new JournalDB('ties'); let calls = 0
  await syncOnce(db, { push: async () => {}, pull: async (since, limit) => { if (++calls > 20) throw new Error('endless'); return rows.filter(r => r.server_at! > since).slice(0, limit) } })
  expect((await all(db, 'lessons')).length).toBe(350)
})
it('restores a backup and refuses other files', async () => {
  const a = new JournalDB('g'), b = new JournalDB('h'); await seedDemo(a, 'en'); const file = JSON.parse(JSON.stringify(await exportBackup(a))); await importBackup(b, file)
  expect((await all(b, 'trades')).length).toBe((await all(a, 'trades')).length); await expect(importBackup(b, { foo: 1 })).rejects.toThrow()
  const shot = (await all(b, 'shots'))[0]; await removeTrades(b, [shot.tradeId]); expect((await all(b, 'shots')).some(s => s.tradeId === shot.tradeId)).toBe(false)
})
