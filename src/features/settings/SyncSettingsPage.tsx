import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { RefreshCw } from 'lucide-react'
import { useAuth } from '@/features/auth/AuthProvider'
import type { OutboxRow } from '@/offline/db'
import { useSync } from '@/offline/sync'
import type { SyncState } from '@/domain/types'
import { formatDateTime } from '@/lib/dates'
import { Badge, type BadgeTone } from '@/ui/Badge'
import { Button } from '@/ui/Button'
import { Card, PageHeader } from '@/ui/Card'
import { ConfirmDialog } from '@/ui/Modal'
import { EmptyState, Loaded } from '@/ui/States'

const STATE: Record<SyncState, [string, BadgeTone]> = { pending: ['Waiting', 'warning'], syncing: ['Sending', 'info'], synced: ['On the server', 'success'], failed: ['Refused', 'danger'], conflict: ['Needs a decision', 'danger'] }

export default function SyncSettingsPage() {
  const { user } = useAuth()
  const { status, flush, retry, keepMine, discard, listOps } = useSync()
  const [dropping, setDropping] = useState<OutboxRow | null>(null)
  const query = useQuery({ queryKey: ['outbox', status], queryFn: listOps, placeholderData: (p) => p, staleTime: 0 })
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title="Entries on this device" back={{ to: '/settings', label: 'Settings' }}
        subtitle={status.online ? (status.lastSyncAt ? `Last checked ${formatDateTime(status.lastSyncAt)}` : 'Connected') : 'No connection. Entries are sent when it returns.'}
        actions={<Button variant="secondary" size="sm" loading={status.syncing} icon={<RefreshCw className="size-4" aria-hidden />} onClick={() => void flush()}>Send now</Button>} />
      <Card className="overflow-hidden">
        <Loaded query={query}>
          {(ops) => ops.length === 0 ? <EmptyState title="Nothing is waiting" description="Entries appear here when they were made without a connection." /> : (
            <ul className="divide-y divide-border-base">
              {ops.map((o) => (
                <li key={o.opId} className="px-4 py-3">
                  <div className="flex flex-wrap items-start justify-between gap-2"><div className="min-w-0"><p className="text-sm font-medium">{o.summary}</p><p className="text-xs text-text-muted">{formatDateTime(o.createdAt)}{o.actorId !== user?.id && ' · entered by the other user, sent when they sign in'}</p></div><Badge tone={STATE[o.syncState][1]}>{STATE[o.syncState][0]}</Badge></div>
                  {o.lastError && o.syncState !== 'synced' && <p className="mt-1 text-sm text-error">{o.lastError}</p>}
                  {(o.syncState === 'failed' || o.syncState === 'conflict') && o.actorId === user?.id && (
                    <div className="mt-2 flex flex-wrap gap-2">
                      {o.syncState === 'conflict' ? <Button size="sm" onClick={() => void keepMine(o.opId)}>Send it anyway</Button> : <Button size="sm" variant="secondary" onClick={() => void retry(o.opId)}>Try again</Button>}
                      <Button size="sm" variant="ghost" onClick={() => setDropping(o)}>Delete</Button>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </Loaded>
      </Card>
      <ConfirmDialog open={!!dropping} onClose={() => setDropping(null)} danger title="Delete this entry?" confirmLabel="Delete" onConfirm={() => { void discard(dropping!.opId); setDropping(null) }}><p><strong>{dropping?.summary}</strong> was never saved on the server. Deleting it cannot be undone.</p></ConfirmDialog>
    </div>
  )
}
