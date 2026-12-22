import type { ReactNode } from 'react'

export type BadgeTone =
  | 'neutral'
  | 'success'
  | 'warning'
  | 'danger'
  | 'info'
  | 'pending'

const tones: Record<BadgeTone, string> = {
  neutral: 'bg-obsidian-700 text-obsidian-200 dark:bg-obsidian-700 dark:text-obsidian-200',
  success: 'bg-success/10 text-success dark:bg-success/20 dark:text-success',
  warning: 'bg-warning/10 text-warning dark:bg-warning/20 dark:text-warning',
  danger: 'bg-error/10 text-error dark:bg-error/20 dark:text-error',
  info: 'bg-blue-500/10 text-blue-400 dark:bg-blue-500/20 dark:text-blue-400',
  pending: 'bg-violet-500/10 text-violet-400 dark:bg-violet-500/20 dark:text-violet-400',
}

export function Badge({
  tone = 'neutral',
  children,
  className = '',
  title,
}: {
  tone?: BadgeTone
  children: ReactNode
  className?: string
  title?: string
}) {
  return (
    <span
      title={title}
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold leading-4 whitespace-nowrap ${tones[tone]} ${className}`}
    >
      {children}
    </span>
  )
}

export function StatusBadge({ status }: { status: string }) {
  const tone: BadgeTone =
    status === 'active'
      ? 'success'
      : status === 'overdue'
        ? 'danger'
        : status === 'settled'
          ? 'info'
          : status === 'closed' || status === 'cancelled' || status === 'inactive'
            ? 'neutral'
            : status === 'due_today'
              ? 'warning'
              : status === 'partially_paid'
                ? 'warning'
                : status === 'paid'
                  ? 'success'
                  : status === 'upcoming'
                    ? 'info'
                    : 'neutral'
  const label = status.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())
  return <Badge tone={tone}>{label}</Badge>
}

export function SyncBadge({ state }: { state: string }) {
  if (state === 'synced') return null
  if (state === 'pending')
    return (
      <Badge tone="pending" title="Saved on this device. Not yet confirmed by the server.">
        Pending sync
      </Badge>
    )
  if (state === 'syncing') return <Badge tone="info">Syncing…</Badge>
  if (state === 'failed')
    return (
      <Badge tone="danger" title="Sync failed. Open Sync status to retry.">
        Sync failed
      </Badge>
    )
  if (state === 'conflict')
    return (
      <Badge tone="warning" title="Another device changed this record. Review required.">
        Conflict
      </Badge>
    )
  return <Badge tone="neutral">{state}</Badge>
}
