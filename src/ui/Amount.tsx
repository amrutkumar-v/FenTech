import { formatINR, formatSignedINR } from '@/lib/format'
import type { OutstandingBreakdown } from '@/domain/types'

/** Money. Colour is never used to present principal as income (BR-008). */
export function Amount({ value, className = '', signed, muted, strong }: {
  value: string | null | undefined; className?: string; signed?: boolean; muted?: boolean; strong?: boolean
}) {
  return (
    <span className={`num whitespace-nowrap ${strong ? 'font-semibold' : ''} ${muted ? 'text-text-muted' : ''} ${className}`}>
      {signed && value ? formatSignedINR(value) : formatINR(value)}
    </span>
  )
}

/** An amount shown large. The paise are set smaller, so the rupees are read first. */
export function BigAmount({ text }: { text: string }) {
  const dot = text.lastIndexOf('.')
  return dot < 0 ? <span className="num">{text}</span> : <span className="num whitespace-nowrap">{text.slice(0, dot)}<span className="text-[0.7em] font-medium text-text-muted">{text.slice(dot)}</span></span>
}

export function AmountLine({ label, value, strong, signed }: { label: string; value: string | null; strong?: boolean; signed?: boolean }) {
  return (
    <div className={`flex items-baseline justify-between gap-3 py-1 text-sm ${strong ? 'mt-1 border-t border-border-base pt-2 font-semibold' : ''}`}>
      <span className={strong ? 'text-text-primary' : 'text-text-secondary'}>{label}</span>
      <Amount value={value} signed={signed} />
    </div>
  )
}

export function OutstandingView({ outstanding: o, title = 'Outstanding' }: { outstanding: OutstandingBreakdown; title?: string }) {
  const early = [o.unmatchedInterest !== '0.00' && `${formatINR(o.unmatchedInterest)} interest`, o.unmatchedOther !== '0.00' && `${formatINR(o.unmatchedOther)} other dues`].filter(Boolean)
  return (
    <div>
      <p className="mb-1 text-sm font-semibold text-text-primary">{title}</p>
      <AmountLine label="Principal" value={o.principal} />
      <AmountLine label="Interest (posted)" value={o.interest} />
      <AmountLine label="Other dues" value={o.other} />
      <AmountLine label="Total" value={o.total} strong />
      {early.length > 0 && (
        <p className="mt-2 text-xs text-warning">Received before it was charged: {early.join(' and ')}. This does not reduce the total.</p>
      )}
    </div>
  )
}
