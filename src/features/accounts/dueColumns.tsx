import { Link } from 'react-router-dom'
import type { DueItem } from '@/domain/types'
import { FINANCE_TYPE_LABELS, plural } from '@/lib/format'
import { StatusBadge } from '@/ui/Badge'
import type { Column } from '@/ui/Table'

const STATUS_TEXT = { due_today: 'Due today', upcoming: 'Upcoming', partially_paid: 'Partly paid', paid: 'Paid', overdue: 'Overdue' } as const

/** Instalments; `who` adds the customer and account, or only the account. */
export function dueColumns(who: boolean | 'account', totals?: { expected: string; paid: string; balance: string }): Column<DueItem>[] {
  return [
    { header: 'Due', type: 'date', value: (d) => d.dueDate, total: totals && 'Total' },
    ...(who === 'account' ? [{ header: 'Account', value: (d: DueItem) => FINANCE_TYPE_LABELS[d.financeType] }] : who ? [
      { header: 'Customer', value: (d: DueItem) => d.customerName, render: (d: DueItem) => <Link to={`/accounts/${d.accountId}`} className="font-medium hover:underline">{d.customerName}<span className="num block whitespace-nowrap text-xs font-normal text-text-muted">{FINANCE_TYPE_LABELS[d.financeType]} · {d.customerPhone}</span></Link> },
      { header: 'Phone', value: (d: DueItem) => d.customerPhone, exportOnly: true },
      { header: 'Account', value: (d: DueItem) => FINANCE_TYPE_LABELS[d.financeType], exportOnly: true },
    ] : []),
    { header: 'No.', value: (d) => `${d.instalmentNo} of ${d.instalmentCount}`, render: (d) => <span className="num whitespace-nowrap">{d.instalmentNo} of {d.instalmentCount}</span> },
    { header: 'Scheduled', type: 'money', value: (d) => d.expectedAmount, total: totals?.expected },
    { header: 'Paid', type: 'money', value: (d) => d.paidAmount, total: totals?.paid },
    { header: 'Remaining', type: 'money', value: (d) => d.balanceAmount, total: totals?.balance },
    {
      header: 'Status', value: (d) => STATUS_TEXT[d.status],
      render: (d) => <span className="inline-flex flex-wrap items-center gap-1.5"><StatusBadge status={d.status} />{d.overdueDays > 0 && <span className="text-xs text-text-muted">{plural(d.overdueDays, 'day')}</span>}</span>,
    },
    { header: 'Days late', type: 'number', value: (d) => d.overdueDays, exportOnly: true },
  ]
}
