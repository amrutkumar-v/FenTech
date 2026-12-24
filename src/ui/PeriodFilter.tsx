import { useState } from 'react'
import type { DateRange, ReportPeriod } from '@/domain/types'
import { resolvePeriod, todayISO } from '@/lib/dates'
import { Field, Input, Segmented } from './Input'

const PERIODS = [
  { id: 'today', label: 'Today' },
  { id: 'this_week', label: 'This week' },
  { id: 'this_month', label: 'This month' },
  { id: 'last_month', label: 'Last month' },
  { id: 'this_year', label: 'This year' },
  { id: 'custom', label: 'Custom' },
] as const

export function usePeriod(initial: ReportPeriod = 'today') {
  const [period, setPeriod] = useState<ReportPeriod>(initial)
  const [custom, setCustom] = useState<DateRange>(() => ({ from: todayISO(), to: todayISO() }))
  const range = resolvePeriod(period, custom)
  const valid = !!range.from && !!range.to && range.from <= range.to
  const [last, setLast] = useState(range)
  // Half-typed dates keep the previous result on screen instead of asking for an impossible range.
  if (valid && (last.from !== range.from || last.to !== range.to)) setLast(range)
  return { period, setPeriod, custom, setCustom, range: valid ? range : last }
}

export function PeriodFilter({ value, children }: { value: ReturnType<typeof usePeriod>; children?: React.ReactNode }) {
  const { period, setPeriod, custom, setCustom } = value
  return (
    <div className="no-print mb-4 flex flex-wrap items-end gap-3">
      <Segmented className="max-sm:flex-wrap" label="Period" value={period} options={PERIODS} onChange={(p) => {
        if (p === 'custom') setCustom(resolvePeriod(period, custom))
        setPeriod(p)
      }} />
      {period === 'custom' && (
        <>
          <Field label="From" htmlFor="period-from" className="w-40"><Input id="period-from" type="date" value={custom.from} max={custom.to} onChange={(e) => setCustom({ ...custom, from: e.target.value })} /></Field>
          <Field label="To" htmlFor="period-to" className="w-40"><Input id="period-to" type="date" value={custom.to} min={custom.from} onChange={(e) => setCustom({ ...custom, to: e.target.value })} /></Field>
        </>
      )}
      {children}
    </div>
  )
}
