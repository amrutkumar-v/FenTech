import type { HTMLAttributes, ReactNode } from 'react'

export type CardVariant = 'default' | 'elevated'

export function Card({
  className = '',
  children,
  variant = 'default',
  ...rest
}: HTMLAttributes<HTMLDivElement> & { variant?: CardVariant }) {
  const base =
    'rounded-lg border border-border-base bg-surface-raised shadow-sm transition-colors duration-200 hover-surface touch-ready'
  const variantCls =
    variant === 'elevated' ? 'shadow-lg border-border-strong' : ''
  return (
    <div
      className={`${base} ${variantCls} ${className}`}
      {...rest}
    >
      {children}
    </div>
  )
}

export function CardHeader({
  title,
  subtitle,
  actions,
  className = '',
}: {
  title: ReactNode
  subtitle?: ReactNode
  actions?: ReactNode
  className?: string
}) {
  return (
    <div className={`flex flex-wrap items-start justify-between gap-3 border-b border-border-base px-5 py-4 ${className}`}>
      <div className="min-w-0">
        <h2 className="text-sm font-semibold tracking-tight text-text-primary">{title}</h2>
        {subtitle && <p className="mt-0.5 text-xs text-text-muted">{subtitle}</p>}
      </div>
      {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
    </div>
  )
}

export function CardBody({ className = '', children }: { className?: string; children: ReactNode }) {
  return <div className={`px-5 py-5 ${className}`}>{children}</div>
}

export function PageHeader({
  title,
  subtitle,
  actions,
  back,
}: {
  title: ReactNode
  subtitle?: ReactNode
  actions?: ReactNode
  back?: ReactNode
}) {
  return (
    <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0">
        {back && <div className="mb-2">{back}</div>}
        <h1 className="text-xl font-semibold tracking-tight text-text-primary">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-text-muted">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  )
}

export function Stat({
  label,
  value,
  sub,
  tone = 'default',
  variant = 'default',
}: {
  label: string
  value: ReactNode
  sub?: ReactNode
  tone?: 'default' | 'positive' | 'warning' | 'danger'
  variant?: CardVariant
}) {
  const toneCls =
    tone === 'positive'
      ? 'text-violet-400 dark:text-violet-300'
      : tone === 'warning'
        ? 'text-warning dark:text-warning'
        : tone === 'danger'
          ? 'text-error dark:text-error'
          : 'text-text-primary'
  return (
    <Card className={`p-5 hover-surface touch-ready`} variant={variant}>
      <p className="text-xs font-semibold uppercase tracking-wider text-text-muted">{label}</p>
      <p className={`num mt-1 text-lg font-semibold ${toneCls}`}>{value}</p>
      {sub && <p className="mt-0.5 text-xs text-text-muted">{sub}</p>}
    </Card>
  )
}
