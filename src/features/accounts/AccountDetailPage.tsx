import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Banknote, CalendarPlus, Pencil, Receipt } from 'lucide-react'
import { getApi } from '@/api/provider'
import type { AccountSummary, LedgerRow } from '@/domain/types'
import { PayDialog } from '@/features/collections/PayDialog'
import { useAuth } from '@/features/auth/AuthProvider'
import { ReportPage } from '@/features/reports/ReportPage'
import { entryDescription, EntryName, MethodName } from '@/features/transactions/columns'
import { formatDate } from '@/lib/dates'
import { FINANCE_TYPE_LABELS, formatINR, PAYMENT_METHOD_LABELS, plural } from '@/lib/format'
import { addMoney } from '@/lib/money'
import { OutstandingView } from '@/ui/Amount'
import { StatusBadge } from '@/ui/Badge'
import { Button, ButtonLink } from '@/ui/Button'
import { Card, CardBody, CardHeader, Facts, Notice, Stat } from '@/ui/Card'
import { Field, Input } from '@/ui/Input'
import { ConfirmDialog } from '@/ui/Modal'
import { PhotoGallery } from '@/ui/Photo'
import { EmptyState, Loaded } from '@/ui/States'
import { DataTable, toSheet, type Column } from '@/ui/Table'
import { useToast } from '@/ui/Toast'
import { dueColumns } from './dueColumns'
import { InstalmentCard } from './InstalmentCard'
import { InterestPanel } from './InterestPanel'
import { BASIS_TEXT, describeRate, FREQUENCY_TEXT, PARTIAL_TEXT, ROUNDING_TEXT } from './TermsFields'

export const LEDGER_COLUMNS: Column<LedgerRow>[] = [
  { header: 'Date', type: 'date', value: (r) => r.transaction.date },
  { header: 'Entry', value: (r) => entryDescription(r.transaction), render: (r) => <EntryName t={r.transaction} /> },
  { header: 'Receipt', value: (r) => r.transaction.receiptNo, exportOnly: true },
  { header: 'Method', value: (r) => PAYMENT_METHOD_LABELS[r.transaction.method], render: (r) => <MethodName method={r.transaction.method} /> },
  { header: 'Principal', type: 'money', value: (r) => r.transaction.effect.principal, quietZero: true },
  { header: 'Interest', type: 'money', value: (r) => r.transaction.effect.interest, quietZero: true },
  { header: 'Other', type: 'money', value: (r) => r.transaction.effect.other, quietZero: true },
  { header: 'Balance', type: 'money', value: (r) => r.balance.total, render: (r) => <strong>{formatINR(r.balance.total)}</strong> },
]

function CancelAccount({ account }: { account: AccountSummary }) {
  const qc = useQueryClient()
  const toast = useToast()
  const [open, setOpen] = useState(false)
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  async function run() {
    setBusy(true)
    try {
      await getApi().cancelAccount(account.id, reason.trim())
      toast.success('Account cancelled')
      setOpen(false)
      void qc.invalidateQueries()
    } catch (err) {
      toast.error('Not cancelled', err)
    }
    setBusy(false)
  }
  return (
    <>
      <Button variant="ghost" size="sm" onClick={() => setOpen(true)}>Opened by mistake? Cancel it</Button>
      <ConfirmDialog open={open} onClose={() => setOpen(false)} onConfirm={() => void run()} loading={busy} danger disabled={!reason.trim()} title="Cancel this account?" confirmLabel="Cancel account">
        <p>Possible only while nothing has been recorded. The account stays in the audit trail.</p>
        <Field label="Reason" htmlFor="cancel-reason" required><Input id="cancel-reason" maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
      </ConfirmDialog>
    </>
  )
}

/** Newest first. The full ledger is in the details. */
function PaymentsSoFar({ rows }: { rows: LedgerRow[] }) {
  const paid = rows.map((r) => r.transaction).filter((t) => t.type === 'receipt').reverse()
  const [all, setAll] = useState(false)
  if (paid.length === 0) return null
  return (
    <Card className="no-print overflow-hidden">
      <CardHeader title="Payments so far" />
      <ul className="divide-y divide-border-base border-t border-border-base">
        {(all ? paid : paid.slice(0, 5)).map((t) => <li key={t.id} className="flex items-center justify-between gap-3 px-4 py-3 sm:px-5"><span className="min-w-0"><span className="font-medium">{formatDate(t.date)}</span><span className="block text-sm"><EntryName t={t} /></span>{t.notes && <span translate="no" className="block break-words text-sm text-text-secondary">{t.notes}</span>}</span><span className={`num shrink-0 text-lg font-semibold ${t.reversedById ? 'text-text-muted line-through' : ''}`}>{formatINR(t.amount)}</span></li>)}
      </ul>
      {paid.length > 5 && !all && <div className="border-t border-border-base p-2"><Button variant="ghost" className="w-full" onClick={() => setAll(true)}>Show all payments</Button></div>}
    </Card>
  )
}

export default function AccountDetailPage() {
  const { id = '' } = useParams()
  const { can } = useAuth()
  const ledger = useQuery({ queryKey: ['ledger', id], queryFn: () => getApi().getLedger(id) })
  const schedule = useQuery({ queryKey: ['schedule', id], queryFn: () => getApi().getSchedule(id) })
  const terms = useQuery({ queryKey: ['terms', id], queryFn: () => getApi().listTermsHistory(id) })
  const collateral = useQuery({ queryKey: ['collateral', 'account', id], queryFn: () => getApi().listCollateral({ accountId: id }) })
  const collect = useQuery({ queryKey: ['collect'], queryFn: () => getApi().getCollectionList() })
  const [paying, setPaying] = useState(false)
  const [more, setMore] = useState(false)
  const a = ledger.data?.account
  const open = !!a && a.status !== 'closed' && a.status !== 'cancelled'
  const items = schedule.data ?? []
  const row = collect.data?.rows.find((r) => r.accountId === id && r.count > 0)
  const planned = addMoney('0', ...items.map((i) => i.balanceAmount))

  return (
    <ReportPage
      title={a ? `${FINANCE_TYPE_LABELS[a.financeType]} account` : 'Account'} about={a && `${a.customerName}${a.customerPhone && ` · ${a.customerPhone}`} · since ${formatDate(a.startDate)}`}
      back={a ? { to: `/customers/${a.customerId}`, label: a.customerName } : { to: '/customers', label: 'Customers' }}
      sheets={ledger.data && [toSheet('Ledger', LEDGER_COLUMNS, ledger.data.rows), ...(items.length ? [toSheet('Schedule', dueColumns(false), items)] : [])]}
    >
      <Loaded query={ledger}>
        {({ account: x, rows }) => (
          <div className="space-y-6">
            {row && <InstalmentCard row={row} onPay={open && row.simple && can('transactions:record') ? () => setPaying(true) : undefined} />}
            {row?.simple && <PaymentsSoFar rows={rows} />}
            {row?.simple && <Button variant="secondary" className="no-print w-full" aria-expanded={more} onClick={() => setMore(!more)}>{more ? 'Hide the details' : 'Show all details'}</Button>}
            <div className={`space-y-6 ${row?.simple && !more ? 'hidden print:block' : ''}`}>
            <div className="no-print flex flex-wrap items-center gap-2">
              <StatusBadge status={x.status} />
              {open && can('transactions:record') && (
                <>
                  {x.hasEntries && <ButtonLink to={`/payments/receipt?accountId=${x.id}`} size="sm" variant={row?.simple ? 'secondary' : 'primary'} icon={<Receipt className="size-4" aria-hidden />}>Record payment</ButtonLink>}
                  <ButtonLink to={`/payments/disburse?accountId=${x.id}`} size="sm" variant={x.hasEntries ? 'secondary' : 'primary'} icon={<Banknote className="size-4" aria-hidden />}>Record disbursement</ButtonLink>
                  <ButtonLink to={`/payments/charge?accountId=${x.id}`} size="sm" variant="secondary">Add charge</ButtonLink>
                </>
              )}
              {can('accounts:close') && x.hasEntries && x.status !== 'cancelled' && <ButtonLink to={`/accounts/${x.id}/close`} size="sm" variant="secondary">{x.status === 'closed' ? 'Final statement' : 'Settle and close'}</ButtonLink>}
              {open && !x.hasEntries && <CancelAccount account={x} />}
            </div>
            {open && !x.hasEntries && <Notice title="No money recorded yet">The agreement is for {formatINR(x.disbursedAmount)}. Record the disbursement when you hand it over.</Notice>}

            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <Stat label="Outstanding" value={formatINR(x.outstanding.total)} />
              <Stat label="Disbursed" value={formatINR(x.disbursedTotal)} />
              <Stat label="Received" value={formatINR(x.receivedTotal)} sub={x.lastPaymentDate ? `Last on ${formatDate(x.lastPaymentDate)}` : 'No payment yet'} />
              {x.overdueDays > 0 ? <Stat label="Overdue" value={plural(x.overdueDays, 'day')} tone="danger" /> : <Stat label="Next due" value={x.nextDueDate ? formatDate(x.nextDueDate) : 'None'} />}
            </div>

            <div className="grid items-start gap-6 min-[90rem]:grid-cols-3">
              <div className="min-w-0 space-y-6 min-[90rem]:col-span-2">
                <Card className="overflow-hidden">
                  <CardHeader title="Ledger" subtitle="Corrections are added as new entries. Nothing is removed." />
                  <DataTable caption="Account ledger" columns={LEDGER_COLUMNS} rows={rows} rowKey={(r) => r.transaction.id} empty={<EmptyState title="No entries yet" />} />
                </Card>
                <Card className="overflow-hidden">
                  <CardHeader title="Instalments" subtitle={items.length ? `${formatINR(planned)} still scheduled. Payments are matched to the oldest instalment first.` : undefined}
                    actions={open && can('terms:write') && <ButtonLink to={`/accounts/${x.id}/schedule`} size="sm" variant="secondary" icon={<CalendarPlus className="size-4" aria-hidden />}>{items.length ? 'Replace' : 'Create schedule'}</ButtonLink>} />
                  <Loaded query={schedule}>{(all) => <DataTable caption="Instalments" columns={dueColumns(false)} rows={all} rowKey={(i) => i.scheduleItemId} empty={<EmptyState title="No schedule" description="Without one, this account never shows as due or overdue." />} />}</Loaded>
                </Card>
              </div>
              <div className="grid min-w-0 items-start gap-6 md:grid-cols-2 min-[90rem]:grid-cols-1">
                <Card><CardBody><OutstandingView outstanding={x.outstanding} /></CardBody></Card>
                {open && <div className="no-print"><InterestPanel account={x} canPost={can('transactions:record')} /></div>}
                <Card>
                  <CardHeader title="Agreement" subtitle={`Version ${x.currentTerms.versionNo}, from ${formatDate(x.currentTerms.effectiveFrom)}`}
                    actions={open && can('terms:write') && <ButtonLink to={`/accounts/${x.id}/terms`} size="sm" variant="secondary" icon={<Pencil className="size-3.5" aria-hidden />}>Change</ButtonLink>} />
                  <CardBody className="space-y-3 pt-0 sm:pt-0">
                    <Facts items={[
                      ['Principal agreed', formatINR(x.disbursedAmount)], ['Interest', describeRate(x.currentTerms)], ['Repayment', FREQUENCY_TEXT[x.currentTerms.repaymentFrequency]],
                      x.currentTerms.interestPolicy && x.currentTerms.interestMethod === 'simple' && ['Charged on', BASIS_TEXT[x.currentTerms.interestPolicy.basis]],
                      x.currentTerms.interestPolicy && x.currentTerms.interestMethod === 'simple' && ['Unfinished period', PARTIAL_TEXT[x.currentTerms.interestPolicy.partialPeriod]],
                      x.currentTerms.interestPolicy && ['Rounding', ROUNDING_TEXT[x.currentTerms.interestPolicy.rounding]],
                    ]} />
                    {x.currentTerms.agreementTerms && <p translate="no" className="whitespace-pre-wrap rounded-lg bg-surface-sunken p-3 text-sm text-text-secondary">{x.currentTerms.agreementTerms}</p>}
                    {(terms.data?.length ?? 0) > 1 && (
                      <details className="text-sm"><summary className="font-medium">Earlier versions</summary>
                        <ul className="mt-2 space-y-2 text-text-secondary">{terms.data!.filter((t) => t.id !== x.currentTerms.id).map((t) => <li key={t.id}>Version {t.versionNo}: {formatDate(t.effectiveFrom)} to {formatDate(t.effectiveTo)}<br />{describeRate(t)}{t.changedReason && ` · ${t.changedReason}`}</li>)}</ul>
                        {x.currentTerms.changedReason && <p className="mt-2 text-text-muted">Current version: <span translate="no">{x.currentTerms.changedReason}</span></p>}
                      </details>
                    )}
                    {x.notes && <p translate="no" className="text-sm text-text-secondary">{x.notes}</p>}
                  </CardBody>
                </Card>
                {x.collateralBacked && (
                  <Card>
                    <CardHeader title="Collateral" actions={<Link to="/collateral" className="inline-flex min-h-8 min-w-8 items-center justify-end text-[0.8125rem] font-medium text-accent underline">Register</Link>} />
                    <CardBody className="space-y-4 pt-0 sm:pt-0">
                      {collateral.data?.items.map(({ collateral: c }) => (
                        <div key={c.id} className="space-y-2"><p className="flex items-start justify-between gap-2 text-sm"><span translate="no">{c.description}{c.reference && <span className="text-text-muted"> · {c.reference}</span>}</span><StatusBadge status={c.status} /></p><div className="no-print"><PhotoGallery photos={c.photos} /></div></div>
                      ))}
                    </CardBody>
                  </Card>
                )}
              </div>
            </div>
            </div>
            {paying && row && <PayDialog row={row} onClose={() => setPaying(false)} />}
          </div>
        )}
      </Loaded>
    </ReportPage>
  )
}
