import { say, useLanguage } from '@/i18n/language'
import { useEffect, useRef, type HTMLAttributes, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft } from 'lucide-react'
import { BigAmount } from './Amount'

export function Card({ className = '', ...rest }: HTMLAttributes<HTMLDivElement>) {
  return <div className={`min-w-0 rounded-xl border border-border-base bg-surface-raised shadow-card ${className}`} {...rest} />
}

export function CardHeader({ title, subtitle, actions, className = '' }: { title: ReactNode; subtitle?: ReactNode; actions?: ReactNode; className?: string }) {
  return (
    <div className={`flex items-start justify-between gap-3 px-4 pb-3 pt-4 sm:px-5 ${className}`}>
      <div className="min-w-0">
        <h2 className="text-[0.9375rem] font-semibold tracking-tight text-text-primary">{title}</h2>
        {subtitle && <p className="mt-0.5 text-xs text-text-muted">{subtitle}</p>}
      </div>
      {actions && <div className="no-print -my-1 flex shrink-0 flex-wrap items-center justify-end gap-2">{actions}</div>}
    </div>
  )
}

export function CardBody({ className = '', children }: { className?: string; children: ReactNode }) {
  return <div className={`p-4 sm:p-5 ${className}`}>{children}</div>
}

const readable = (n: Node): string => (n instanceof Element && n.getAttribute('aria-hidden') === 'true' ? '' : n.nodeType === Node.TEXT_NODE ? n.nodeValue ?? '' : [...n.childNodes].map(readable).join(''))

export function PageHeader({ title, subtitle, actions, back }: { title: ReactNode; subtitle?: ReactNode; actions?: ReactNode; back?: { to: string; label: string } }) {
  // The browser tab, the history and screen readers name the page by this title.
  const heading = useRef<HTMLHeadingElement>(null)
  useLanguage()
  useEffect(() => {
    const text = [...(heading.current?.childNodes ?? [])].map(readable).join('')
    if (text) document.title = `${text} · ${say('Finance')}`
  })
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-x-4 gap-y-3">
      <div className="min-w-0">
        {back && (
          <Link to={back.to} className="no-print -ml-1 mb-1 inline-flex min-h-8 items-center gap-1 rounded-md px-1 text-[0.8125rem] font-medium text-text-muted transition-colors hover:text-text-primary">
            <ArrowLeft className="size-3.5" aria-hidden /> {back.label}
          </Link>
        )}
        <h1 ref={heading} className="text-[1.375rem] font-semibold leading-tight tracking-tight text-text-primary sm:text-2xl">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-text-muted">{subtitle}</p>}
      </div>
      {actions && <div className="no-print flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  )
}

export function Stat({ label, value, sub, tone = 'default', to, className = '' }: {
  label: string; value: ReactNode; sub?: ReactNode; tone?: 'default' | 'positive' | 'warning' | 'danger'; to?: string; className?: string
}) {
  const color = { default: 'text-text-primary', positive: 'text-success', warning: 'text-warning', danger: 'text-error' }[tone]
  const body = (
    <>
      <p className="text-[0.8125rem] font-medium text-text-muted">{label}</p>
      <p className={`mt-1.5 break-words text-[1.0625rem] font-semibold leading-tight tracking-tight @[11rem]:text-[1.375rem] ${color}`}>{typeof value === 'string' && value.includes('₹') ? <BigAmount text={value} /> : value}</p>
      {sub && <p className="mt-1 text-xs leading-snug text-text-muted">{sub}</p>}
    </>
  )
  const cls = `@container avoid-break block min-w-0 rounded-xl border border-border-base bg-surface-raised px-4 py-3.5 shadow-card ${className}`
  return to ? <Link to={to} className={`${cls} transition-colors duration-150 hover:border-accent/50`}>{body}</Link> : <div className={cls}>{body}</div>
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
    <div className={`rounded-xl border px-4 py-3 text-sm ${noticeTone[tone]} ${className}`} role={tone === 'danger' ? 'alert' : undefined}>
      {title && <p className="font-semibold">{title}</p>}
      {children && <div className={`text-text-secondary ${title ? 'mt-1' : ''}`}>{children}</div>}
    </div>
  )
}
