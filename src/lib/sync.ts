import { COLLECTIONS, type Collection } from './types'
import type { JournalDB } from './db'

/** `data` is JSON text: the server stores it as it is. */
export interface RemoteRow { collection: string; id: string; data: string; updated_at: number; deleted: boolean }
export type Cursor = [seq: string, collection: string, id: string]
export interface Remote { push(rows: RemoteRow[]): Promise<void>; pull(since: Cursor | null): Promise<{ rows: RemoteRow[]; next: Cursor | null; more: boolean }> }

const bytes = (s: string) => new Blob([s]).size
/** Vercel refuses requests over 4.5 MB. */
const BATCH = 3e6, BIGGEST = 4.2e6

/** Push local changes, then pull. The most recent edit of a row wins, on both sides. */
export async function syncOnce(db: JournalDB, remote: Remote) {
  let pushed = 0, pulled = 0
  for (const c of COLLECTIONS) {
    let batch: RemoteRow[] = [], size = 0
    const send = async () => {
      if (!batch.length) return
      const sent = batch; batch = []; size = 0
      await remote.push(sent)
      await db.transaction('rw', db.of(c), async () => {
        for (const r of sent) {
          const cur = await db.of(c).get(r.id)
          // Leave it dirty if the user edited the row while the request was in flight.
          if (cur && cur.updatedAt === r.updated_at) await db.of(c).put({ ...cur, dirty: 0 } as any)
        }
      })
      pushed += sent.length
    }
    for (const id of await db.of(c).where('dirty').equals(1).primaryKeys()) {
      const x = await db.of(c).get(id); if (!x) continue
      const { id: _i, updatedAt, dirty: _d, deleted, ...rest } = x, row: RemoteRow = { collection: c, id, data: deleted ? '{}' : JSON.stringify(rest), updated_at: updatedAt, deleted: !!deleted }, n = bytes(JSON.stringify(row))
      // Too heavy to send: it stays on this device, marked as not online.
      if (n > BIGGEST) continue
      if (size + n > BATCH || batch.length === 200) await send()
      batch.push(row); size += n
    }
    await send()
  }
  const saved = (await db.meta.get('cursor'))?.value
  let since: Cursor | null = saved ? JSON.parse(saved) : null
  for (;;) {
    const { rows, next, more } = await remote.pull(since)
    for (const r of rows) {
      if (!COLLECTIONS.includes(r.collection as Collection)) continue
      const t = db.of(r.collection as Collection)
      await db.transaction('rw', t, async () => {
        const cur = await t.get(r.id)
        if (cur && cur.updatedAt >= r.updated_at) return
        await t.put({ ...JSON.parse(r.data), id: r.id, updatedAt: r.updated_at, dirty: 0, ...(r.deleted ? { deleted: 1 } : {}) } as any)
        pulled++
      })
    }
    if (next) { since = next; await db.meta.put({ key: 'cursor', value: JSON.stringify(next) }) }
    if (!more) break
  }
  await db.meta.put({ key: 'lastSync', value: String(Date.now()) })
  return { pushed, pulled }
}
export async function pendingCount(db: JournalDB) {
  return (await Promise.all(COLLECTIONS.map(c => db.of(c).where('dirty').equals(1).count()))).reduce((a, b) => a + b, 0)
}
