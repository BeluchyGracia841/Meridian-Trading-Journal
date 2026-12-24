/** Online accounts: a username, a password and a private copy of the journal in Postgres. */
import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto'
import { neon } from '@neondatabase/serverless'

type Query = (sql: string, args?: unknown[]) => Promise<any[]>
interface Row { collection: string; id: string; data: string; updated_at: number; deleted: boolean }
const COLLECTIONS = ['trades', 'accounts', 'strategies', 'plans', 'mistakes', 'routines', 'checkins', 'reviews', 'lessons', 'payouts', 'shots', 'backtests', 'tplan', 'files', 'settings']
const COOKIE = 'meridian_session', DAYS = 90, ROOM = 60e6, PAGE = 3e6, UUID = /^[0-9a-f-]{36}$/

const TABLES = [
  `create table if not exists mj_users (id uuid primary key default gen_random_uuid(), username text not null unique, name text not null, pass text not null, recovery text not null, seq bigint not null default 0, created_at timestamptz not null default now())`,
  `create table if not exists mj_sessions (hash text primary key, user_id uuid not null references mj_users on delete cascade, expires timestamptz not null)`,
  `create index if not exists mj_sessions_user on mj_sessions (user_id)`,
  `create table if not exists mj_attempts (key text not null, at timestamptz not null default now())`,
  `create index if not exists mj_attempts_key on mj_attempts (key, at)`,
  `create table if not exists mj_records (user_id uuid not null references mj_users on delete cascade, collection text not null, id text not null, data text not null, updated_at bigint not null, deleted boolean not null, seq bigint not null, primary key (user_id, collection, id))`,
  `create index if not exists mj_records_pull on mj_records (user_id, seq, collection, id)`,
]
let db: Query | null | undefined, ready: Promise<void> | undefined
/** For the tests and the local server. */
export function useDatabase(q: Query | null) { db = q; ready = undefined }
function open(): Query | null {
  if (db === undefined) { const url = process.env.DATABASE_URL || process.env.POSTGRES_URL; if (url) { const sql = neon(url); db = (q, a) => sql.query(q, a as any[]) as Promise<any[]> } else db = null }
  return db
}
async function prepare(q: Query) {
  const [r] = await q(`select to_regclass('mj_records_pull') is not null as done`)
  if (!r.done) for (const s of TABLES) await q(s)
}

class Refused extends Error { constructor(public code: string, public status = 400) { super(code) } }
const sha = (s: string) => createHash('sha256').update(s).digest('hex')
const derive = (pw: string, salt: Buffer) => new Promise<Buffer>((ok, no) => scrypt(pw.normalize('NFKC'), salt, 32, { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 }, (e, k) => e ? no(e) : ok(k)))
const seal = async (pw: string) => { const salt = randomBytes(16); return `${salt.toString('hex')}:${(await derive(pw, salt)).toString('hex')}` }
const NOBODY = `${'0'.repeat(32)}:${'0'.repeat(64)}`
async function matches(pw: string, sealed: string) { const [salt, key] = sealed.split(':'); return timingSafeEqual(await derive(pw, Buffer.from(salt, 'hex')), Buffer.from(key, 'hex')) }
/** 20 letters and digits that cannot be mistaken for one another: 100 bits. */
const newCode = () => [...randomBytes(20)].map(b => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[b % 32]).join('').replace(/(.{5})(?=.)/g, '$1-')
const codeHash = (s: string) => sha(s.toUpperCase().replace(/[^A-Z0-9]/g, ''))

const text = (v: unknown, max: number) => typeof v === 'string' && v.length <= max ? v : ''
function username(v: unknown) {
  const name = text(v, 60).normalize('NFKC').trim().replace(/\s+/g, ' ')
  if (!/^[\p{L}\p{N}][\p{L}\p{M}\p{N} ._'’-]{2,29}$/u.test(name)) throw new Refused('bad-name')
  return { name, key: name.toLowerCase() }
}
function password(v: unknown) { const p = text(v, 200); if (p.length < 8) throw new Refused('bad-password'); return p }

/** Slows down guessing. The attempt is recorded first, so parallel tries count too. */
async function limit(q: Query, key: string, max: number, minutes: number) {
  const k = sha(key).slice(0, 40)
  await q(`insert into mj_attempts (key) values ($1)`, [k])
  const [r] = await q(`select count(*)::int as n from mj_attempts where key = $1 and at > now() - make_interval(mins => $2::int)`, [k, minutes])
  if (r.n > max) throw new Refused('too-many', 429)
}
const forget = (q: Query, key: string) => q(`delete from mj_attempts where key = $1`, [sha(key).slice(0, 40)])

const token = (req: Request) => req.headers.get('cookie')?.match(new RegExp(`(?:^|; )${COOKIE}=([\\w-]{43})(?:;|$)`))?.[1]
const cookie = (v: string, age: number) => ({ 'Set-Cookie': `${COOKIE}=${v}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${age}` })
const reply = (body: unknown, status = 200, headers: Record<string, string> = {}) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...headers } })
async function start(q: Query, user: { id: string; name: string }, extra: object = {}) {
  const v = randomBytes(32).toString('base64url')
  await q(`insert into mj_sessions (hash, user_id, expires) values ($1, $2, now() + make_interval(days => $3::int))`, [sha(v), user.id, DAYS])
  await q(`delete from mj_sessions where expires < now()`); await q(`delete from mj_attempts where at < now() - interval '1 day'`)
  return reply({ user: { id: user.id, name: user.name }, ...extra }, 200, cookie(v, DAYS * 86400))
}
/** The signed-in user. A page opened by someone else on this browser must not write into this account. */
async function me(q: Query, req: Request, b: any) {
  const v = token(req), [u] = v ? await q(`select u.id, u.name, u.pass from mj_sessions s join mj_users u on u.id = s.user_id where s.hash = $1 and s.expires > now()`, [sha(v)]) : []
  if (!u || u.id !== b.user) throw new Refused('signed-out', 401)
  return u as { id: string; name: string; pass: string }
}

const actions: Record<string, (q: Query, b: any, req: Request, ip: string) => Promise<Response>> = {
  async signup(q, b, _r, ip) {
    const { name, key } = username(b.username), pw = password(b.password)
    await limit(q, `new:${ip}`, 10, 60)
    const code = newCode(), [u] = await q(`insert into mj_users (username, name, pass, recovery) values ($1, $2, $3, $4) on conflict (username) do nothing returning id, name`, [key, name, await seal(pw), codeHash(code)])
    if (!u) throw new Refused('taken', 409)
    return start(q, u, { code })
  },
  async login(q, b, _r, ip) {
    const key = text(b.username, 60).normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase(), pw = text(b.password, 200), mine = `in:${key}:${ip}`
    await limit(q, `ip:${ip}`, 60, 15); await limit(q, `name:${key}`, 100, 60); await limit(q, mine, 10, 15)
    const [u] = await q(`select id, name, pass from mj_users where username = $1`, [key])
    // An unknown name takes as long as a wrong password.
    if (!await matches(pw, u?.pass ?? NOBODY) || !u) throw new Refused('wrong', 401)
    await forget(q, mine)
    return start(q, u)
  },
  async reset(q, b, _r, ip) {
    const { key } = username(b.username), pw = password(b.password)
    await limit(q, `reset:${ip}`, 10, 60)
    const code = newCode(), [u] = await q(`update mj_users set pass = $3, recovery = $4 where username = $1 and recovery = $2 returning id, name`, [key, codeHash(text(b.code, 60)), await seal(pw), codeHash(code)])
    if (!u) throw new Refused('wrong-code', 401)
    await q(`delete from mj_sessions where user_id = $1`, [u.id])
    return start(q, u, { code })
  },
  async password(q, b, req) {
    const u = await me(q, req, b), pw = password(b.password)
    await limit(q, `change:${u.id}`, 10, 15)
    if (!await matches(text(b.current, 200), u.pass)) throw new Refused('wrong', 401)
    const code = newCode()
    await q(`update mj_users set pass = $2, recovery = $3 where id = $1`, [u.id, await seal(pw), codeHash(code)])
    await q(`delete from mj_sessions where user_id = $1`, [u.id])
    return start(q, u, { code })
  },
  async logout(q, _b, req) { const v = token(req); if (v) await q(`delete from mj_sessions where hash = $1`, [sha(v)]); return reply({}, 200, cookie('', 0)) },
  async remove(q, b, req) {
    const u = await me(q, req, b)
    await limit(q, `change:${u.id}`, 10, 15)
    if (!await matches(text(b.current, 200), u.pass)) throw new Refused('wrong', 401)
    await q(`delete from mj_users where id = $1`, [u.id])
    return reply({}, 200, cookie('', 0))
  },
  async push(q, b, req) {
    const u = await me(q, req, b), rows = new Map<string, Row>()
    if (!Array.isArray(b.rows) || b.rows.length > 500) throw new Refused('bad-request')
    for (const r of b.rows) {
      if (!COLLECTIONS.includes(r?.collection) || typeof r.id !== 'string' || !r.id || r.id.length > 100 || typeof r.data !== 'string' || !Number.isSafeInteger(r.updated_at)) throw new Refused('bad-request')
      rows.set(`${r.collection}/${r.id}`, { collection: r.collection, id: r.id, data: r.data, updated_at: r.updated_at, deleted: !!r.deleted })
    }
    const list = [...rows.values()], [s] = await q(`select coalesce(sum(octet_length(data)), 0)::float8 as n from mj_records where user_id = $1`, [u.id])
    if (list.some(r => !r.deleted) && s.n + list.reduce((a, r) => a + r.data.length, 0) > ROOM) throw new Refused('full', 413)
    // Updating the user first makes pushes wait for one another, so a reader never skips a lower number that arrives late. The last edit wins.
    await q(`with u as (update mj_users set seq = seq + 1 where id = $1 returning seq)
      insert into mj_records (user_id, collection, id, data, updated_at, deleted, seq)
      select $1, r.collection, r.id, r.data, r.updated_at, r.deleted, u.seq from u, jsonb_to_recordset($2::jsonb) as r(collection text, id text, data text, updated_at bigint, deleted boolean)
      on conflict (user_id, collection, id) do update set data = excluded.data, updated_at = excluded.updated_at, deleted = excluded.deleted, seq = excluded.seq where mj_records.updated_at <= excluded.updated_at`, [u.id, JSON.stringify(list)])
    return reply({})
  },
  async pull(q, b, req) {
    const u = await me(q, req, b), [seq, c, id] = Array.isArray(b.since) && b.since.length === 3 ? b.since.map(String) : ['0', '', '']
    if (!/^\d{1,18}$/.test(seq)) throw new Refused('bad-request')
    // A page stops before it gets too heavy for one answer, but always holds at least one row.
    const rows = await q(`with k as (select collection, id, seq, count(*) over () as total, row_number() over w as n, sum(octet_length(data)) over w as size from mj_records where user_id = $1 and (seq, collection, id) > ($2::bigint, $3::text, $4::text) window w as (order by seq, collection, id))
      select r.collection, r.id, r.data, r.updated_at::float8 as updated_at, r.deleted, k.seq::text as seq, k.total::int as total from k join mj_records r on r.user_id = $1 and r.collection = k.collection and r.id = k.id where k.n = 1 or (k.n <= 400 and k.size < ${PAGE}) order by k.seq, k.collection, k.id`, [u.id, seq, c, id])
    const last = rows.at(-1)
    return reply({ rows: rows.map(({ collection, id, data, updated_at, deleted }) => ({ collection, id, data, updated_at, deleted })), next: last ? [last.seq, last.collection, last.id] : null, more: !!last && last.total > rows.length })
  },
}

/** Tells the app whether this installation has a database. */
export async function GET() { return reply({ on: !!open() }) }
export async function POST(req: Request) {
  const q = open()
  if (!q) return reply({ error: 'off' }, 503)
  try {
    // Another site cannot send JSON here without the browser asking first, and the answer is no.
    if (!req.headers.get('content-type')?.startsWith('application/json') || !['same-origin', null].includes(req.headers.get('sec-fetch-site'))) throw new Refused('bad-request', 403)
    const b = await req.json().catch(() => null), run = b && Object.hasOwn(actions, b.action) ? actions[b.action] : undefined
    if (!run || (b.user !== undefined && !UUID.test(b.user))) throw new Refused('bad-request')
    await (ready ??= prepare(q).catch(e => { ready = undefined; throw e }))
    return await run(q, b, req, req.headers.get('x-real-ip') ?? 'local')
  } catch (e) {
    if (e instanceof Refused) return reply({ error: e.code }, e.status)
    console.error('Account failed', e instanceof Error ? e.message : e)
    return reply({ error: 'server' }, 500)
  }
}
