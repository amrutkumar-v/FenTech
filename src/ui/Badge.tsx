import type { ReactNode } from 'react'

export type BadgeTone = 'neutral' | 'success' | 'warning' | 'danger' | 'info' | 'accent'

const tones: Record<BadgeTone, string> = {
  neutral: 'bg-surface-hover text-text-secondary',
  success: 'bg-success-soft text-success',
  warning: 'bg-warning-soft text-warning',
  danger: 'bg-error-soft text-error',
  info: 'bg-ice-soft text-ice',
  accent: 'bg-accent-soft text-accent',
}

export function Badge({ tone = 'neutral', children, className = '', title }: { tone?: BadgeTone; children: ReactNode; className?: string; title?: string }) {
  return (
    <span title={title} className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold ${tones[tone]} ${className}`}>
      {children}
    </span>
  )
}

const STATUS: Record<string, [string, BadgeTone]> = {
  active: ['Active', 'success'],
  overdue: ['Overdue', 'danger'],
  settled: ['Settled', 'info'],
  closed: ['Closed', 'neutral'],
  cancelled: ['Cancelled', 'neutral'],
  inactive: ['Inactive', 'neutral'],
  due_today: ['Due today', 'warning'],
  partially_paid: ['Partly paid', 'warning'],
  paid: ['Paid', 'success'],
  upcoming: ['Upcoming', 'info'],
  held: ['Held', 'info'],
  released: ['Released', 'neutral'],
}

export function StatusBadge({ status }: { status: string }) {
  const [label, tone] = STATUS[status] ?? [status, 'neutral' as const]
  return <Badge tone={tone}>{label}</Badge>
}
