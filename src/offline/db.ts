import Dexie, { type Table } from 'dexie'
import type { OutboxOp, OutboxOpKind } from '@/domain/types'

/**
 * What this device keeps (IndexedDB):
 *  - outbox: entries made without a connection. They survive restarts and stay
 *    until the server confirms them.
 *  - cache: copies of a few lists, for looking things up without a connection.
 *    Removed at sign-out.
 */
export interface OutboxRow extends OutboxOp {
  localSeq?: number
}

export interface CacheRow {
  key: string
  value: unknown
  updatedAt: string
}

class OfflineDb extends Dexie {
  outbox!: Table<OutboxRow, number>
  cache!: Table<CacheRow, string>

  constructor() {
    super('fms-offline')
    this.version(1).stores({ outbox: '++localSeq, opId, kind, syncState, createdAt', cache: 'key, updatedAt', photos: 'id, synced, createdAt', meta: 'key' })
    this.version(2).stores({ outbox: '++localSeq, &opId, syncState, actorId', cache: 'key, updatedAt', photos: null, meta: null })
  }
}

export const offlineDb = new OfflineDb()

export async function enqueueOp(kind: OutboxOpKind, payload: unknown, actorId: string, opId: string, summary: string): Promise<void> {
  const existing = await offlineDb.outbox.where('opId').equals(opId).first()
  if (existing) return // the same form submitted twice
  await offlineDb.outbox.add({ opId, kind, payload, summary, createdAt: new Date().toISOString(), syncState: 'pending', attempts: 0, actorId })
}

export const updateOp = (opId: string, change: Partial<OutboxRow>) => offlineDb.outbox.where('opId').equals(opId).modify(change)

/** Entries this user made that are ready to upload, oldest first. */
export async function pendingOps(actorId: string): Promise<OutboxRow[]> {
  return (await offlineDb.outbox.where('actorId').equals(actorId).sortBy('localSeq')).filter((o) => o.syncState === 'pending')
}

/** After a crash or closed tab, uploads in progress are simply tried again. Their IDs make that safe. */
export const recoverInterrupted = () => offlineDb.outbox.where('syncState').equals('syncing').modify({ syncState: 'pending' })

export const discardOp = (opId: string) => offlineDb.outbox.where('opId').equals(opId).delete()

export async function outboxCounts(): Promise<{ pending: number; failed: number; conflicts: number }> {
  const count = (s: string) => offlineDb.outbox.where('syncState').equals(s).count()
  const [pending, syncing, failed, conflicts] = await Promise.all([count('pending'), count('syncing'), count('failed'), count('conflict')])
  return { pending: pending + syncing, failed, conflicts }
}

export async function cacheSet(key: string, value: unknown): Promise<void> {
  try {
    await offlineDb.cache.put({ key, value, updatedAt: new Date().toISOString() })
  } catch {
    /* storage unavailable or full: only the offline copy is missing */
  }
}

export async function cacheGet<T>(key: string): Promise<{ value: T; updatedAt: string } | undefined> {
  try {
    const row = await offlineDb.cache.get(key)
    return row && { value: row.value as T, updatedAt: row.updatedAt }
  } catch {
    return undefined
  }
}

export async function cacheClear(): Promise<void> {
  try {
    await offlineDb.cache.clear()
  } catch {
    /* nothing stored */
  }
}
