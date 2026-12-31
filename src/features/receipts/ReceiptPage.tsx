import { useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { Printer, Undo2 } from 'lucide-react'
import { getApi } from '@/api/provider'
import { useAuth } from '@/features/auth/AuthProvider'
import { ReverseDialog } from '@/features/transactions/ReverseDialog'
import { formatDate, formatDateTime } from '@/lib/dates'
import { formatINR, PAYMENT_METHOD_LABELS, TRANSACTION_TYPE_LABELS } from '@/lib/format'
import { AmountLine } from '@/ui/Amount'
import { Button } from '@/ui/Button'
import { Card, CardBody, Facts, Notice, PageHeader } from '@/ui/Card'
import { Loaded } from '@/ui/States'
import { useToast } from '@/ui/Toast'

const HEADING = { receipt: 'Payment receipt', disbursement: 'Disbursement voucher', adjustment: 'Charge note', reversal: 'Correction note' } as const
const PART = { principal: 'Principal', interest: 'Interest', other: 'Other dues' } as const

export default function ReceiptPage() {
  const { txnId = '' } = useParams()
  const navigate = useNavigate()
  const toast = useToast()
  const { can } = useAuth()
  const [reversing, setReversing] = useState(false)
  const query = useQuery({ queryKey: ['receipt', txnId], queryFn: () => getApi().getReceipt(txnId) })
  const r = query.data
  return (
    <div className="print-flat mx-auto max-w-xl">
      <div className="no-print">
        <PageHeader
          title="Receipt" back={{ to: '/transactions', label: 'Transactions' }}
          actions={r && (
            <>
              <Button size="sm" icon={<Printer className="size-4" aria-hidden />} onClick={() => window.print()}>Print or PDF</Button>
              {can('transactions:reverse') && r.type !== 'reversal' && !r.reversedByReceiptNo && <Button variant="secondary" size="sm" icon={<Undo2 className="size-4" aria-hidden />} onClick={() => setReversing(true)}>Reverse</Button>}
            </>
          )}
        />
      </div>
      <Loaded query={query}>
        {(x) => (
          <Card><CardBody className="space-y-4 sm:p-8">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border-base pb-4">
              <div><p className="text-base font-semibold">{x.businessName || 'Finance Management System'}</p>{x.businessContact && <p className="text-xs text-text-muted">{x.businessContact}</p>}</div>
              <div className="text-right"><p className="text-sm font-semibold">{HEADING[x.type]}</p><p className="num text-xs text-text-muted">{x.receiptNo}</p></div>
            </div>
            {x.reversedByReceiptNo && <Notice tone="warning" title="Reversed">Cancelled by {x.reversedByReceiptNo}. This receipt is no longer valid.</Notice>}
            {x.reversalOfReceiptNo && <Notice title={`Cancels ${x.reversalOfReceiptNo}`}>Reason: <span translate="no">{x.reversalReason}</span></Notice>}
            <div><p className="text-xs text-text-muted">{TRANSACTION_TYPE_LABELS[x.type]}</p><p className="text-3xl font-semibold tracking-tight">{formatINR(x.amount)}</p></div>
            <Facts items={[
              ['Date', formatDate(x.date)], ['Customer', x.customerName], ['Phone', x.customerPhone], ['Account', x.accountLabel],
              x.method !== 'non_cash' && ['Paid by', PAYMENT_METHOD_LABELS[x.method]], !!x.reference && ['Reference', x.reference], !!x.notes && ['Notes', <span key="n" translate="no">{x.notes}</span>], ['Recorded by', x.actorName],
            ]} />
            {x.allocation.length > 0 && x.type !== 'disbursement' && (
              <div className="border-t border-border-base pt-3"><p className="mb-1 text-sm font-semibold">Split</p>{x.allocation.map((a) => <AmountLine key={a.component} label={PART[a.component]} value={a.amount} />)}</div>
            )}
            {x.remainingOutstanding && (
              <div className="border-t border-border-base pt-3">
                <p className="mb-1 text-sm font-semibold">Still owed after this entry</p>
                <AmountLine label="Principal" value={x.remainingOutstanding.principal} /><AmountLine label="Interest" value={x.remainingOutstanding.interest} /><AmountLine label="Other dues" value={x.remainingOutstanding.other} />
                <AmountLine label="Total" value={x.remainingOutstanding.total} strong />
              </div>
            )}
            <div className="print-only pt-12"><div className="flex justify-between text-xs"><span className="border-t border-border-strong pt-1">Customer signature</span><span className="border-t border-border-strong pt-1">Authorised signature</span></div></div>
            <p className="text-xs text-text-muted">Recorded {formatDateTime(x.generatedAt)}.</p>
          </CardBody></Card>
        )}
      </Loaded>
      {reversing && r && (
        <ReverseDialog
          what="entry" entry={{ amount: r.amount, date: r.date, label: r.receiptNo }} onClose={() => setReversing(false)} submit={(i) => getApi().reverseTransaction(txnId, i).then((t) => navigate(`/receipts/${t.id}`))}
          onDone={() => { setReversing(false); toast.success('Entry reversed') }}
        />
      )}
    </div>
  )
}
