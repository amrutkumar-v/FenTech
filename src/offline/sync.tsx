import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { getApi } from '@/api/provider'
import { ApiError, errorMessage } from '@/api/errors'
import { isReachable, useReachable } from '@/api/connection'
import { useAuth } from '@/features/auth/AuthProvider'
import { discardOp, offlineDb, outboxCounts, pendingOps, recoverInterrupted, updateOp, type OutboxRow } from './db'
import { confirmedPayload, sendOp } from './ops'

/**
 * Uploads entries that were saved on this device, one at a time and oldest
 * first (an account needs its customer). A refused or conflicting entry waits
 * for the user; nothing is overwritten or dropped automatically (SRS §7.2).
 */
export interface SyncStatus {
  online: boolean
  syncing: boolean
  pending: number
  failed: number
  conflicts: number
  lastSyncAt: string | null
}

interface SyncContextValue {
  status: SyncStatus
  flush: () => Promise<void>
  retry: (opId: string) => Promise<void>
  discard: (opId: string) => Promise<void>
  keepMine: (opId: string) => Promise<void>
  listOps: () => Promise<OutboxRow[]>
  refresh: () => Promise<void>
}

const SyncContext = createContext<SyncContextValue | null>(null)

export function SyncProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient()
  const { user, expired } = useAuth()
  const actorId = expired ? undefined : user?.id
  const reachable = useReachable()
  const [network, setNetwork] = useState(() => navigator.onLine)
  const [syncing, setSyncing] = useState(false)
  const [counts, setCounts] = useState({ pending: 0, failed: 0, conflicts: 0 })
  const [lastSyncAt, setLastSyncAt] = useState<string | null>(null)
  const running = useRef(false)

  const refresh = useCallback(async () => {
    try {
      setCounts(await outboxCounts())
    } catch {
      /* storage unavailable: nothing can be waiting */
    }
  }, [])

  const flush = useCallback(async () => {
    if (running.current || !actorId) return
    running.current = true
    setSyncing(true)
    let sent = 0
    try {
      await recoverInterrupted()
      for (const op of await pendingOps(actorId)) {
        await updateOp(op.opId, { syncState: 'syncing', attempts: op.attempts + 1 })
        try {
          await sendOp(op.kind, op.payload as never)
          // Confirmed: keep the line for the history, drop the personal details.
          await updateOp(op.opId, { syncState: 'synced', payload: null, lastError: undefined })
          sent += 1
        } catch (err) {
          const kind = err instanceof ApiError ? err.kind : 'unknown'
          if (kind === 'network' || kind === 'unauthorized' || kind === 'server') {
            await updateOp(op.opId, { syncState: 'pending', lastError: errorMessage(err) })
            break
          }
          await updateOp(op.opId, { syncState: kind === 'conflict' ? 'conflict' : 'failed', lastError: errorMessage(err) })
        }
      }
      if (isReachable()) setLastSyncAt(new Date().toISOString())
    } catch {
      /* storage unavailable */
    } finally {
      running.current = false
      setSyncing(false)
      await refresh()
      if (sent > 0) void qc.invalidateQueries()
    }
  }, [actorId, qc, refresh])

  // On sign-in, after a restart, and whenever the network returns.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- starts an upload, not a render loop
    void flush()
    const on = () => {
      setNetwork(true)
      void flush()
    }
    const off = () => setNetwork(false)
    window.addEventListener('online', on)
    window.addEventListener('offline', off)
    return () => {
      window.removeEventListener('online', on)
      window.removeEventListener('offline', off)
    }
  }, [flush])

  // While the server does not answer, ask again quietly and catch up once it does.
  useEffect(() => {
    if (reachable) return
    const id = window.setInterval(() => {
      void getApi().getMeta().then(() => Promise.all([flush(), qc.invalidateQueries()]), () => {})
    }, 15_000)
    return () => window.clearInterval(id)
  }, [reachable, flush, qc])

  const change = useCallback(async (opId: string, patch: Partial<OutboxRow>) => {
    await updateOp(opId, { syncState: 'pending', lastError: undefined, ...patch })
    await flush()
  }, [flush])

  const value = useMemo<SyncContextValue>(() => ({
    status: { online: network && reachable, syncing, ...counts, lastSyncAt },
    flush,
    refresh,
    retry: (opId) => change(opId, {}),
    keepMine: async (opId) => {
      const row = await offlineDb.outbox.where('opId').equals(opId).first()
      if (row) await change(opId, { payload: confirmedPayload(row.kind, row.payload) })
    },
    discard: async (opId) => {
      await discardOp(opId)
      await refresh()
    },
    listOps: () => offlineDb.outbox.orderBy('localSeq').reverse().toArray(),
  }), [network, reachable, syncing, counts, lastSyncAt, flush, refresh, change])

  return <SyncContext.Provider value={value}>{children}</SyncContext.Provider>
}

export function useSync(): SyncContextValue {
  const ctx = useContext(SyncContext)
  if (!ctx) throw new Error('useSync must be used within SyncProvider')
  return ctx
}
