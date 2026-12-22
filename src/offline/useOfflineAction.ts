import { useCallback, useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { ApiError } from '@/api/errors'
import type { OutboxOpKind } from '@/domain/types'
import { useAuth } from '@/features/auth/AuthProvider'
import { enqueueOp } from './db'
import { opIdOf, sendOp, type OpTypes } from './ops'
import { useSync } from './sync'

export type ActionResult<T> = { pendingSync: false; data: T } | { pendingSync: true; data: null }

/**
 * Save to the server. When it cannot be reached, keep the entry on this device
 * and report `pendingSync`, which the interface must never show as confirmed.
 * An answer lost on the way is harmless: the upload repeats the same ID.
 */
export function useOfflineAction<K extends OutboxOpKind>(kind: K) {
  const [busy, setBusy] = useState(false)
  const inFlight = useRef(false)
  const qc = useQueryClient()
  const { refresh } = useSync()
  const { user } = useAuth()

  const run = useCallback(
    async (input: OpTypes[K]['input'], summary: string): Promise<ActionResult<OpTypes[K]['result']>> => {
      if (inFlight.current) throw new ApiError('validation', 'This entry is already being saved.')
      inFlight.current = true
      setBusy(true)
      try {
        const data = await sendOp(kind, input)
        void qc.invalidateQueries()
        return { pendingSync: false, data }
      } catch (err) {
        if (!(err instanceof ApiError) || err.kind !== 'network' || !user) throw err
        await enqueueOp(kind, input, user.id, opIdOf(input), summary)
        await refresh()
        return { pendingSync: true, data: null }
      } finally {
        inFlight.current = false
        setBusy(false)
      }
    },
    [kind, qc, refresh, user],
  )

  return { run, busy }
}
