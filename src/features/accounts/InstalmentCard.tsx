import { HandCoins } from 'lucide-react'
import type { CollectionRow } from '@/domain/types'
import { formatDate } from '@/lib/dates'
import { formatINR, plural } from '@/lib/format'
import { d } from '@/lib/money'
import { BigAmount } from '@/ui/Amount'
import { Button } from '@/ui/Button'
import { Card, CardBody } from '@/ui/Card'

const EVERY = { daily: 'Every day', weekly: 'Every week', monthly: 'Every month' } as const

/** Where the loan stands, in plain words: how much each time, how many are paid, how much is left. */
export function InstalmentCard({ row, onPay }: { row: CollectionRow; onPay?: () => void }) {
  const left = row.count - row.paidCount
  return (
    <Card><CardBody className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-4">
        {row.next ? (
          <div>
            <p className="text-sm text-text-secondary">{EVERY[row.frequency]}</p>
            <p className="text-3xl font-semibold tracking-tight"><BigAmount text={formatINR(row.next.amount)} /></p>
            <p className={`text-sm ${row.overdueDays > 0 ? 'font-medium text-error' : 'text-text-secondary'}`}>{row.overdueDays > 0 ? `${formatINR(row.dueNow)} to collect, ${plural(row.overdueDays, 'day')} late` : `Next on ${formatDate(row.next.dueDate)}`}</p>
          </div>
        ) : <p className="text-lg font-semibold text-success">All instalments are paid</p>}
        {onPay && <Button size="lg" className="no-print min-h-12! max-sm:w-full" icon={<HandCoins className="size-5" aria-hidden />} onClick={onPay}>Collect money</Button>}
      </div>
      <div>
        <div aria-hidden className={row.count <= 30 ? 'flex gap-1' : 'h-3 overflow-hidden rounded-full bg-surface-hover'}>
          {row.count <= 30
            ? Array.from({ length: row.count }, (_, i) => <span key={i} className={`h-3 min-w-0 flex-1 rounded-sm ${i < row.paidCount ? 'bg-success' : 'bg-surface-hover ring-1 ring-inset ring-border-base'}`} />)
            : <div className="h-full rounded-full bg-success" style={{ width: `${(row.paidCount / row.count) * 100}%` }} />}
        </div>
        <p className="mt-2 flex flex-wrap justify-between gap-x-4 gap-y-1 text-sm"><span><strong>{row.paidCount} of {row.count} paid</strong></span>{left > 0 && <span>{left} left</span>}</p>
      </div>
      <dl className="grid grid-cols-2 gap-3 border-t border-border-base pt-4 text-sm">
        <div><dt className="text-text-muted">Paid so far</dt><dd className="num text-lg font-semibold text-success">{formatINR(row.receivedTotal)}</dd></div>
        <div><dt className="text-text-muted">Left to pay</dt><dd className="num text-lg font-semibold">{formatINR(row.outstanding.total)}</dd></div>
        {row.lastDueDate && d(row.outstanding.total).gt(0) && <div className="col-span-2 text-text-muted">Last instalment on {formatDate(row.lastDueDate)}</div>}
      </dl>
    </CardBody></Card>
  )
}
