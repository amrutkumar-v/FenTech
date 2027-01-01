import type { AllocationComponent, OutstandingBreakdown } from '@/domain/types'
import { addMoney, d, subMoney } from '@/lib/money'
import { formatINR } from '@/lib/format'
import { MoneyInput } from '@/ui/Input'
import { toAllocationLines, type Allocation } from './allocation'

const LABEL: Record<AllocationComponent, string> = { principal: 'Principal', interest: 'Interest', other: 'Other dues' }
const OPTIONAL = 'Other dues (optional)'

/** The operator decides the split. For a payment it starts filled in (rule 15) and every part can be changed. */
export function AllocationEditor({ amount, value, onChange, outstanding, parts, error, title }: {
  amount: string | null; value: Allocation; onChange: (v: Allocation) => void; outstanding?: OutstandingBreakdown
  parts: readonly AllocationComponent[]; error?: string; title: string
}) {
  const total = addMoney('0', ...toAllocationLines(value).map((l) => l.amount))
  const left = amount === null ? null : subMoney(amount, total)
  const done = left !== null && d(left).isZero() && d(total).gt(0)
  return (
    <fieldset className="min-w-0 rounded-xl border border-border-base bg-surface-sunken p-4">
      <legend className="px-1 text-sm font-medium">{title}<span className="ml-0.5 text-error" aria-hidden>*</span></legend>
      <div className={`grid gap-3 ${parts.length === 3 ? 'grid-cols-2 sm:grid-cols-3' : 'sm:grid-cols-2'}`}>
        {parts.map((c) => (
          <div key={c} className={parts.length === 3 && c === 'other' ? 'max-sm:col-span-2' : 'min-w-0'}>
            <label htmlFor={`part-${c}`} className="mb-1 block text-sm text-text-secondary">{parts.length === 3 && c === 'other' ? OPTIONAL : LABEL[c]}</label>
            <MoneyInput id={`part-${c}`} value={value[c]} onChange={(v) => onChange({ ...value, [c]: v })} placeholder="0.00" />
            {outstanding && <p className="mt-1 text-xs text-text-muted">Owed: <span className="num">{formatINR(outstanding[c])}</span></p>}
            {left !== null && d(left).gt(0) && (
              <button type="button" className="mt-1 min-h-8 text-left text-[0.8125rem] font-medium text-accent underline" onClick={() => onChange({ ...value, [c]: addMoney(toAllocationLines({ ...value }).find((l) => l.component === c)?.amount ?? '0', left) })}>
                Put {formatINR(left)} here
              </button>
            )}
          </div>
        ))}
      </div>
      <p role="status" className={`mt-3 text-sm font-medium ${done ? 'text-success' : error ? 'text-error' : 'text-text-secondary'}`}>
        {left === null ? 'Enter the amount first.' : done ? 'Fully allocated' : d(left).lt(0) ? `${formatINR(subMoney('0', left))} too much` : `${formatINR(left)} still to allocate`}
      </p>
    </fieldset>
  )
}
