import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { COLLECTIONS, type Collection } from './types'
import type { JournalDB } from './db'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined, key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined
/** Without these variables the app runs fully on the device, with no account needed. */
export const supabase: SupabaseClient | null = url && key ? createClient(url, key) : null

export interface RemoteRow { collection: string; id: string; data: any; updated_at: number; deleted: boolean; server_at?: string }
export interface Remote { push(rows: RemoteRow[]): Promise<void>; pull(since: string, limit: number): Promise<RemoteRow[]> }

export function supabaseRemote(sb: SupabaseClient, userId: string): Remote {
  return {
    async push(rows) {
      const { error } = await sb.from('records').upsert(rows.map(r => ({ ...r, user_id: userId })), { onConflict: 'user_id,collection,id' })
      if (error) throw error
    },
    async pull(since, limit) {
      const { data, error } = await sb.from('records').select('collection,id,data,updated_at,deleted,server_at').eq('user_id', userId).gt('server_at', since).order('server_at').limit(limit)
      if (error) throw error
      return data as RemoteRow[]
    },
  }
}

/** Push local changes, then pull. The most recent edit of a row wins, on both sides. */
export async function syncOnce(db: JournalDB, remote: Remote) {
  let pushed = 0, pulled = 0
  for (const c of COLLECTIONS) {
    const dirty = await db.of(c).where('dirty').equals(1).toArray()
    const size = c === 'files' ? 1 : c === 'shots' ? 5 : 200
    for (let i = 0; i < dirty.length; i += size) {
      const batch = dirty.slice(i, i + size)
      await remote.push(batch.map(({ id, updatedAt, dirty: _d, deleted, ...data }) => ({ collection: c, id, data: deleted ? {} : data, updated_at: updatedAt, deleted: !!deleted })))
      await db.transaction('rw', db.of(c), async () => {
        for (const r of batch) {
          const cur = await db.of(c).get(r.id)
          // Leave it dirty if the user edited the row while the request was in flight.
          if (cur && cur.updatedAt === r.updatedAt) await db.of(c).put({ ...cur, dirty: 0 } as any)
        }
      })
      pushed += batch.length
    }
  }
  let limit = 100
  let since = (await db.meta.get('cursor'))?.value ?? '1970-01-01T00:00:00Z'
  for (;;) {
    const rows = await remote.pull(since, limit)
    for (const r of rows) {
      if (!COLLECTIONS.includes(r.collection as Collection)) continue
      const t = db.of(r.collection as Collection), cur = await t.get(r.id)
      if (cur && cur.updatedAt >= Number(r.updated_at)) continue
      await t.put({ ...r.data, id: r.id, updatedAt: Number(r.updated_at), dirty: 0, ...(r.deleted ? { deleted: 1 } : {}) } as any)
      pulled++
    }
    const full = rows.length >= limit, last = rows.at(-1)?.server_at
    // Rows can share a server time. A full page may stop in the middle of them, so the next one starts again from the time before.
    const next = full ? rows.findLast(r => r.server_at !== last)?.server_at : last
    if (next) { since = next; await db.meta.put({ key: 'cursor', value: since }) } else if (full) limit *= 2
    if (!full) break
  }
  await db.meta.put({ key: 'lastSync', value: String(Date.now()) })
  return { pushed, pulled }
}
export async function pendingCount(db: JournalDB) {
  return (await Promise.all(COLLECTIONS.map(c => db.of(c).where('dirty').equals(1).count()))).reduce((a, b) => a + b, 0)
}
