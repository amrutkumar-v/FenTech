import type { ReactNode } from 'react'
import type { UseQueryResult } from '@tanstack/react-query'
import { AlertTriangle, Inbox, Lock, RotateCw } from 'lucide-react'
import { errorMessage } from '@/api/errors'
import { Button } from './Button'

/** Pass heading="h1" when this is the whole page. Inside a page it is a message, not a section. */
export function EmptyState({ title, description, action, icon, heading: Title = 'p' }: { heading?: 'p' | 'h1'; title: string; description?: ReactNode; action?: ReactNode; icon?: ReactNode }) {
  return (
    <div className="flex flex-col items-center px-6 py-10 text-center">
      <div className="mb-3 flex size-12 items-center justify-center rounded-full bg-surface-hover text-text-muted [&>svg]:size-5">{icon ?? <Inbox aria-hidden />}</div>
      <Title className="text-sm font-semibold text-text-primary">{title}</Title>
      {description && <p className="mt-1 max-w-md text-sm text-text-secondary">{description}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  )
}

export function ErrorState({ title = 'This could not be loaded', message, onRetry }: { title?: string; message: string; onRetry?: () => void }) {
  return (
    <div role="alert">
      <EmptyState
        icon={<AlertTriangle className="size-8 text-error" aria-hidden />} title={title} description={message}
        action={onRetry && <Button variant="secondary" size="sm" icon={<RotateCw className="size-3.5" aria-hidden />} onClick={onRetry}>Try again</Button>}
      />
    </div>
  )
}

export function PermissionDenied() {
  return <EmptyState heading="h1" icon={<Lock className="size-8" aria-hidden />} title="Only the administrator can open this" description="Ask the administrator if you need something from this page." />
}

export function LoadingState({ label = 'Loading…' }: { label?: string }) {
  return (
    <div className="flex items-center justify-center gap-3 px-4 py-10 text-sm text-text-muted" role="status">
      <span className="inline-block size-5 animate-spin rounded-full border-2 border-border-strong border-t-accent" aria-hidden />
      {label}
    </div>
  )
}

/** Shapes of the coming content, so the page does not jump when it arrives. */
export function Skeleton({ rows = 4 }: { rows?: number }) {
  return (
    <div role="status" data-loading className="space-y-4 p-4 sm:p-5">
      <span className="sr-only">Loading…</span>
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex items-center justify-between gap-6" aria-hidden>
          <div className="flex-1 space-y-2"><div className="skeleton h-3.5" style={{ width: `${58 - (i % 3) * 11}%` }} /><div className="skeleton h-2.5" style={{ width: `${34 - (i % 2) * 9}%` }} /></div>
          <div className="skeleton h-3.5 w-20" />
        </div>
      ))}
    </div>
  )
}

export function PageSkeleton() {
  return (
    <div data-loading>
      <div className="skeleton mb-6 h-7 w-44" aria-hidden />
      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4" aria-hidden>{[0, 1, 2, 3].map((i) => <div key={i} className="skeleton h-24 rounded-xl" />)}</div>
      <div className="rounded-xl border border-border-base bg-surface-raised"><Skeleton rows={6} /></div>
    </div>
  )
}

/** Loading, failed or ready. Data already on screen stays while it is refreshed. */
export function Loaded<T>({ query, children }: { query: UseQueryResult<T>; children: (data: T) => ReactNode }) {
  if (query.data !== undefined) return <div className={query.isPlaceholderData ? 'opacity-60 transition-opacity' : undefined}>{children(query.data)}</div>
  if (query.error) return <ErrorState message={errorMessage(query.error)} onRetry={() => void query.refetch()} />
  return <Skeleton />
}
