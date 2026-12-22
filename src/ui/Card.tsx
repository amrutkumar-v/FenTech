import type { HTMLAttributes, ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft } from 'lucide-react'

export function Card({ className = '', ...rest }: HTMLAttributes<HTMLDivElement>) {
  return <div className={`min-w-0 rounded-lg border border-border-base bg-surface-raised shadow-card ${className}`} {...rest} />
}

export function CardHeader({ title, subtitle, actions, className = '' }: { title: ReactNode; subtitle?: ReactNode; actions?: ReactNode; className?: string }) {
  return (
    <div className={`flex flex-wrap items-start justify-between gap-3 px-4 pb-3 pt-4 sm:px-5 ${className}`}>
      <div className="min-w-0">
        <h2 className="text-sm font-semibold text-text-primary">{title}</h2>
        {subtitle && <p className="mt-0.5 text-xs text-text-muted">{subtitle}</p>}
      </div>
      {actions && <div className="no-print flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  )
}

export function CardBody({ className = '', children }: { className?: string; children: ReactNode }) {
  return <div className={`p-4 sm:p-5 ${className}`}>{children}</div>
}

export function PageHeader({ title, subtitle, actions, back }: { title: ReactNode; subtitle?: ReactNode; actions?: ReactNode; back?: { to: string; label: string } }) {
  return (
    <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0">
        {back && (
          <Link to={back.to} className="no-print mb-2 inline-flex items-center gap-1 text-xs font-medium text-text-muted hover:text-text-primary">
            <ArrowLeft className="size-3.5" aria-hidden /> {back.label}
          </Link>
        )}
        <h1 className="text-xl font-semibold tracking-tight text-text-primary">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-text-muted">{subtitle}</p>}
      </div>
      {actions && <div className="no-print flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  )
}

export function Stat({ label, value, sub, tone = 'default', to }: {
  label: string; value: ReactNode; sub?: ReactNode; tone?: 'default' | 'positive' | 'warning' | 'danger'; to?: string
}) {
  const color = { default: 'text-text-primary', positive: 'text-success', warning: 'text-warning', danger: 'text-error' }[tone]
  const body = (
    <>
      <p className="text-xs font-medium text-text-muted">{label}</p>
      <p className={`mt-1 break-words text-lg font-semibold tracking-tight sm:text-xl ${color}`}>{value}</p>
      {sub && <p className="mt-0.5 text-xs text-text-muted">{sub}</p>}
    </>
  )
  const cls = 'avoid-break block min-w-0 rounded-lg border border-border-base bg-surface-raised p-4 shadow-card'
  return to ? <Link to={to} className={`${cls} transition-colors hover:border-border-strong`}>{body}</Link> : <div className={cls}>{body}</div>
}

/** Label and value pairs. */
export function Facts({ items, className = '' }: { items: ([string, ReactNode] | false | null | undefined)[]; className?: string }) {
  return (
    <dl className={`space-y-1.5 text-sm ${className}`}>
      {items.filter((i): i is [string, ReactNode] => !!i).map(([label, value]) => (
        <div key={label} className="flex justify-between gap-4">
          <dt className="shrink-0 text-text-muted">{label}</dt>
          <dd className="min-w-0 break-words text-right text-text-primary">{value}</dd>
        </div>
      ))}
    </dl>
  )
}

const noticeTone = {
  info: 'border-ice/30 bg-ice-soft text-ice',
  warning: 'border-warning/30 bg-warning-soft text-warning',
  danger: 'border-error/30 bg-error-soft text-error',
  success: 'border-success/30 bg-success-soft text-success',
}

export function Notice({ tone = 'info', title, children, className = '' }: { tone?: keyof typeof noticeTone; title?: ReactNode; children?: ReactNode; className?: string }) {
  return (
    <div className={`rounded-lg border px-4 py-3 text-sm ${noticeTone[tone]} ${className}`} role={tone === 'danger' ? 'alert' : undefined}>
      {title && <p className="font-semibold">{title}</p>}
      {children && <div className={`text-text-secondary ${title ? 'mt-1' : ''}`}>{children}</div>}
    </div>
  )
}
