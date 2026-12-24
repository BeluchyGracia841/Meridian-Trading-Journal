import Dexie, { type Table } from 'dexie'
import { COLLECTIONS, type Collection, type Row, type Settings, type Tables } from './types'

/** One IndexedDB database per profile, so users of the same device never share rows. */
export class JournalDB extends Dexie {
  constructor(profileId: string) {
    super(`meridian-${profileId}`)
    this.version(1).stores({
      ...Object.fromEntries(COLLECTIONS.filter(c => c !== 'tplan' && c !== 'files').map(c => [c, 'id, dirty'])),
      shots: 'id, dirty, tradeId',
      meta: 'key',
    })
    this.version(2).stores({ coach: 'id, dirty' })
    // The paid AI comments were replaced by the built-in coach.
    this.version(3).stores({ coach: null, tplan: 'id, dirty', files: 'id, dirty' })
  }
  of<C extends Collection>(c: C) { return this.table(c) as Table<Tables[C], string> }
  get meta() { return this.table('meta') as Table<{ key: string; value: string }, string> }
}

export const uid = () => crypto.randomUUID()
type Draft<T extends Row> = Omit<T, 'id' | 'updatedAt' | 'dirty' | 'deleted'> & { id?: string }

const listeners = new Set<() => void>()
export const onLocalChange = (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn) } }
const changed = () => listeners.forEach(f => f())

export async function save<C extends Collection>(db: JournalDB, c: C, rows: Draft<Tables[C]> | Draft<Tables[C]>[]) {
  const list = (Array.isArray(rows) ? rows : [rows]).map(r => ({ ...r, id: r.id ?? uid(), updatedAt: Date.now(), dirty: 1 }) as unknown as Tables[C])
  await db.of(c).bulkPut(list)
  changed()
  return list
}
/** Keeps a tombstone so the deletion reaches the user's other devices. */
export async function remove(db: JournalDB, c: Collection, ids: string | string[]) {
  const list = Array.isArray(ids) ? ids : [ids]
  await db.of(c).bulkPut(list.map(id => ({ id, updatedAt: Date.now(), dirty: 1, deleted: 1 }) as any))
  changed()
}
export async function removeTrades(db: JournalDB, ids: string[]) {
  const shots = await db.of('shots').where('tradeId').anyOf(ids).primaryKeys()
  await remove(db, 'trades', ids)
  if (shots.length) await remove(db, 'shots', shots)
}
export async function all<C extends Collection>(db: JournalDB, c: C): Promise<Tables[C][]> {
  return (await db.of(c).toArray()).filter(r => !r.deleted)
}

export const DEFAULT_WIDGETS = ['clocks', 'news', 'stats', 'equity', 'accounts', 'week', 'discipline', 'recent', 'insights']
export const DEFAULT_PAIRS = ['EURUSD', 'GBPUSD', 'USDJPY', 'XAUUSD', 'US30', 'NAS100', 'SPX500', 'GER40', 'UK100', 'BTCUSD']
export function defaultSettings(lang: 'fr' | 'en'): Settings {
  const fr = lang === 'fr'
  return {
    id: 'main', updatedAt: 0, dirty: 0, lang, theme: 'dark', accent: 'amber', pnlColors: 'classic', density: 'comfortable',
    currency: 'USD', privacy: false, riskPct: 1, dailyLossPct: 3,
    widgets: DEFAULT_WIDGETS.map(id => ({ id, on: true })),
    routine: fr ? ['Lecture', 'Méditation', 'Actualités éco', 'Analyse', 'Plan relu', 'Prêt mentalement'] : ['Reading', 'Meditation', 'Check news', 'Analysis', 'Plan reviewed', 'Mentally ready'],
    mistakes: fr ? [
      { tag: 'Sans plan', meaning: 'Entrée sans savoir où sortir.' }, { tag: 'Revenge', meaning: 'Nouvelle entrée pour récupérer la perte précédente.' },
      { tag: 'Surtrading', meaning: 'Continuer au-delà de ta limite, en cherchant quelque chose à faire.' }, { tag: 'SL déplacé', meaning: 'Stop élargi pour éviter de prendre la perte.' },
      { tag: 'Trop gros', meaning: 'Position plus grosse que ta règle ne le permet.' }, { tag: 'FOMO', meaning: 'Entrée parce que le prix partait sans toi.' },
      { tag: 'Sortie hâtive', meaning: 'Sortie avant l’objectif sans raison prévue.' }, { tag: 'Entrée tardive', meaning: 'Entrée après le bon niveau, avec un mauvais ratio.' },
    ] : [
      { tag: 'No plan', meaning: 'You entered without knowing where you would exit.' }, { tag: 'Revenge', meaning: 'You re-entered to win back the last loss.' },
      { tag: 'Overtrading', meaning: 'You kept going past your limit, looking for something to do.' }, { tag: 'Moved SL', meaning: 'You widened the stop to avoid taking the loss.' },
      { tag: 'Oversize', meaning: 'The position was bigger than your rule allows.' }, { tag: 'FOMO', meaning: 'You entered because price was leaving without you.' },
      { tag: 'Early exit', meaning: 'You closed before target with no planned reason.' }, { tag: 'Late entry', meaning: 'You entered past your level, at a poor ratio.' },
    ],
    rules: fr ? ['Tendance du timeframe supérieur identifiée', 'Setup présent dans mon playbook', 'Stop placé sur un niveau logique', 'Ratio d’au moins 1:2', 'Aucune annonce majeure dans les 30 minutes']
      : ['Higher-timeframe trend identified', 'Setup is in my playbook', 'Stop sits on a logical level', 'Ratio of at least 1:2', 'No major news within 30 minutes'],
    pairs: DEFAULT_PAIRS, motion: 'full',
    reminders: { routine: { on: true, time: '08:00', days: [1, 2, 3, 4, 5] }, news: { on: true, minutes: 15, medium: false, mine: true }, review: { on: true, time: '18:00', day: 5 } },
  }
}

/* ---------- Backup ---------- */
export async function exportBackup(db: JournalDB) {
  const data: Record<string, unknown[]> = {}
  for (const c of COLLECTIONS) data[c] = await all(db, c)
  return { app: 'meridian', version: 1, exportedAt: new Date().toISOString(), data }
}
export async function importBackup(db: JournalDB, raw: unknown) {
  const b = raw as { app?: string; data?: Record<string, Row[]> }
  if (b?.app !== 'meridian' || !b.data || typeof b.data !== 'object') throw new Error('not-a-backup')
  let n = 0
  await db.transaction('rw', COLLECTIONS.map(c => db.of(c) as Table), async () => {
    for (const c of COLLECTIONS) {
      const rows = b.data![c]
      if (!Array.isArray(rows)) continue
      const ok = rows.filter(r => r && typeof r.id === 'string').map(r => ({ ...r, updatedAt: Date.now(), dirty: 1 as const }))
      await db.of(c).bulkPut(ok as any)
      n += ok.length
    }
  })
  changed()
  return n
}

/* ---------- Profiles ---------- */
export interface Profile { id: string; name: string; kind: 'local' | 'demo' | 'cloud'; email?: string }
const PK = 'meridian.profiles', CK = 'meridian.current'
export const getProfiles = (): Profile[] => { try { return JSON.parse(localStorage.getItem(PK) ?? '[]') } catch { return [] } }
export const setProfiles = (p: Profile[]) => localStorage.setItem(PK, JSON.stringify(p))
export const getCurrent = () => getProfiles().find(p => p.id === localStorage.getItem(CK))
/** An invitation link opens a blank welcome screen, even where a journal is already open. */
export const INVITE = 'invitation'
export const isInvite = () => new URLSearchParams(location.search).has(INVITE)
export const setCurrent = (id: string | null) => id ? localStorage.setItem(CK, id) : localStorage.removeItem(CK)
export function upsertProfile(p: Profile) { setProfiles([...getProfiles().filter(x => x.id !== p.id), p]) }
export async function deleteProfile(id: string) {
  await Dexie.delete(`meridian-${id}`)
  setProfiles(getProfiles().filter(p => p.id !== id))
  if (localStorage.getItem(CK) === id) setCurrent(null)
}
