import type { ReactNode } from 'react'
import { Inbox, AlertTriangle, RotateCw, Lock } from 'lucide-react'
import { Button } from './Button'

export function EmptyState({
  title,
  description,
  action,
  icon,
}: {
  title: string
  description?: ReactNode
  action?: ReactNode
  icon?: ReactNode
}) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-20 text-center">
      <div className="mb-6 rounded-xl bg-surface-raised p-6 text-text-muted">
        {icon ?? <Inbox className="size-12" aria-hidden />}
      </div>
      <h3 className="text-base font-semibold tracking-tight text-text-primary">{title}</h3>
      {description && (
        <p className="mt-3 max-w-sm text-xs text-text-secondary leading-relaxed">{description}</p>
      )}
      {action && <div className="mt-8">{action}</div>}
    </div>
  )
}

export function ErrorState({
  title = 'Something went wrong',
  message,
  onRetry,
}: {
  title?: string
  message: string
  onRetry?: () => void
}) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-20 text-center">
      <div className="mb-6 rounded-xl bg-error/10 dark:bg-error/20 p-6 text-error dark:text-error">
        <AlertTriangle className="size-12" aria-hidden />
      </div>
      <h3 className="text-base font-semibold tracking-tight text-text-primary">{title}</h3>
      <p className="mt-3 max-w-md text-xs text-text-secondary leading-relaxed">{message}</p>
      {onRetry && (
        <Button variant="outline" size="sm" className="mt-8" icon={<RotateCw className="size-3.5" aria-hidden />} onClick={onRetry}>
          Try again
        </Button>
      )}
    </div>
  )
}

export function PermissionDenied({ message }: { message?: string }) {
  return (
    <EmptyState
      icon={<Lock className="size-12" aria-hidden />}
      title="You do not have permission for this area"
      description={message ?? 'This section is restricted by your role. Ask the administrator if you need access.'}
    />
  )
}

export function LoadingState({ label = 'Loading…' }: { label?: string }) {
  return (
    <div className="flex items-center justify-center gap-3 px-4 py-10 text-sm text-text-muted" role="status">
      <span className="inline-block size-5 animate-spin rounded-full border-2 border-border-strong border-t-violet-500" aria-hidden />
      <span className="font-medium">{label}</span>
    </div>
  )
}

export function Skeleton({ className = '' }: { className?: string }) {
  return <div className={`animate-pulse rounded-md bg-surface-raised ${className}`} aria-hidden />
}

export function SkeletonTable({ rows = 5, cols = 4 }: { rows?: number; cols?: number }) {
  return (
    <div className="space-y-2 p-6" role="status" aria-label="Loading">
      {Array.from({ length: rows }).map((_, r) => (
        <div key={r} className="flex gap-4">
          {Array.from({ length: cols }).map((__, c) => (
            <Skeleton key={c} className="h-5 flex-1" />
          ))}
        </div>
      ))}
    </div>
  )
}
