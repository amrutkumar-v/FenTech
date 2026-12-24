import { Link } from 'react-router-dom'
import type { PaymentMethod, Transaction } from '@/domain/types'
import { FINANCE_TYPE_LABELS, PAYMENT_METHOD_LABELS, TRANSACTION_TYPE_LABELS } from '@/lib/format'
import { Badge } from '@/ui/Badge'
import type { Column } from '@/ui/Table'

/** The entry, linked to its receipt, with the receipt number below. */
export function EntryName({ t }: { t: Transaction }) {
  return (
    <span><span className="inline-flex flex-wrap items-center gap-1.5">
      <Link to={`/receipts/${t.id}`} className="-my-0.5 inline-flex min-h-6 items-center font-medium underline decoration-border-strong underline-offset-2 hover:decoration-current">{TRANSACTION_TYPE_LABELS[t.type]}</Link>
      {t.reversedById && <Badge tone="warning" title="Cancelled by a correction. Both entries stay in the ledger.">Reversed</Badge>}
    </span><span className="num block whitespace-nowrap text-xs text-text-muted">{t.receiptNo}</span></span>
  )
}

/** Charges move no money, so the method says so without filling three lines. */
export const MethodName = ({ method }: { method: PaymentMethod }) => (
  <span className={`whitespace-nowrap ${method === 'non_cash' ? 'text-text-muted' : ''}`}>{method === 'non_cash' ? 'None' : PAYMENT_METHOD_LABELS[method]}</span>
)

export const entryDescription = (t: Transaction) => `${TRANSACTION_TYPE_LABELS[t.type]}${t.reversedById ? ' (reversed)' : ''}`

export const receiptColumn: Column<Transaction> = { header: 'Receipt', value: (t) => t.receiptNo, exportOnly: true }

export const TRANSACTION_COLUMNS: Column<Transaction>[] = [
  { header: 'Date', type: 'date', value: (t) => t.date },
  { header: 'Customer', value: (t) => t.customerName, render: (t) => <Link to={`/accounts/${t.accountId}`} className="font-medium hover:underline">{t.customerName}</Link> },
  { header: 'Account', value: (t) => FINANCE_TYPE_LABELS[t.financeType] },
  { header: 'Entry', value: entryDescription, render: (t) => <EntryName t={t} /> },
  { header: 'Method', value: (t) => PAYMENT_METHOD_LABELS[t.method], render: (t) => <MethodName method={t.method} /> },
  receiptColumn,
  { header: 'Amount', type: 'money', value: (t) => t.amount },
]
