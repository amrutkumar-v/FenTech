import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { getApi } from '@/api/provider'
import type { AccountStatus, AccountSummary, ClosedAccountRow, Collateral, CustomerDetail, DateRange, DueItem, FinanceType, FinanceTypePerformance, OutstandingBreakdown, Transaction } from '@/domain/types'
import { dueColumns } from '@/features/accounts/dueColumns'
import { describeRate, FREQUENCY_TEXT } from '@/features/accounts/TermsFields'
import { CustomerPicker } from '@/features/customers/CustomerPicker'
import { entryDescription, EntryName, receiptColumn } from '@/features/transactions/columns'
import { formatDate, periodLabel } from '@/lib/dates'
import { ACCOUNT_STATUS_LABELS, FINANCE_TYPE_LABELS, formatINR, plural } from '@/lib/format'
import { addMoney } from '@/lib/money'
import { StatusBadge } from '@/ui/Badge'
import { Card, CardBody, CardHeader, Stat } from '@/ui/Card'
import { BarList, SplitBar } from '@/ui/Charts'
import { Field, Segmented, Select } from '@/ui/Input'
import { PeriodFilter, usePeriod } from '@/ui/PeriodFilter'
import { EmptyState, Loaded } from '@/ui/States'
import { DataTable, toSheet, type Column } from '@/ui/Table'
import { ReportPage } from './ReportPage'

const sum = (values: string[]) => addMoney('0.00', ...values)

export function accountColumns(total?: OutstandingBreakdown): Column<AccountSummary>[] {
  return [
    { header: 'Customer', value: (a) => a.customerName, render: (a) => <Link className="font-medium hover:underline" to={`/accounts/${a.id}`}>{a.customerName}</Link>, total: total && 'Total' },
    { header: 'Account', value: (a) => FINANCE_TYPE_LABELS[a.financeType] },
    { header: 'Status', value: (a) => ACCOUNT_STATUS_LABELS[a.status], render: (a) => <StatusBadge status={a.status} /> },
    { header: 'Principal', type: 'money', value: (a) => a.outstanding.principal, total: total?.principal }, { header: 'Interest', type: 'money', quietZero: true, value: (a) => a.outstanding.interest, total: total?.interest },
    { header: 'Other dues', type: 'money', quietZero: true, value: (a) => a.outstanding.other, total: total?.other }, { header: 'Outstanding', type: 'money', value: (a) => a.outstanding.total, total: total?.total },
    { header: 'Interest not posted', type: 'money', value: (a) => (a.unpostedInterest === '0.00' ? null : a.unpostedInterest) },
  ]
}

export function OutstandingReportPage() {
  const [financeType, setType] = useState<FinanceType | ''>('')
  const [status, setStatus] = useState<AccountStatus | ''>('')
  const query = useQuery({ queryKey: ['report', 'outstanding', financeType, status], queryFn: () => getApi().getOutstandingReport({ financeType: financeType || undefined, status: status || undefined }), placeholderData: (p) => p })
  const r = query.data
  return (
    <ReportPage title="Outstanding" about={[financeType && FINANCE_TYPE_LABELS[financeType], status && ACCOUNT_STATUS_LABELS[status]].filter(Boolean).join(', ') || 'All accounts'} generatedAt={r?.generatedAt} sheets={r && [toSheet('Outstanding', accountColumns(r.total), r.accounts)]}
      filters={
        <div className="no-print mb-4 grid max-w-md grid-cols-2 gap-3">
          <Field label="Finance type" htmlFor="o-type"><Select id="o-type" value={financeType} onChange={(e) => setType(e.target.value as FinanceType)}><option value="">All</option>{Object.entries(FINANCE_TYPE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
          <Field label="Status" htmlFor="o-status"><Select id="o-status" value={status} onChange={(e) => setStatus(e.target.value as AccountStatus)}><option value="">All</option>{(['active', 'overdue', 'settled'] as const).map((s) => <option key={s} value={s}>{ACCOUNT_STATUS_LABELS[s]}</option>)}</Select></Field>
        </div>
      }>
      <Loaded query={query}>
        {(x) => (
          <div className="space-y-6">
            <Card className="avoid-break"><CardHeader title={`${formatINR(x.total.total)} outstanding`} subtitle="Posted entries only. Interest that is calculated but not posted is shown apart." /><CardBody className="pt-0 sm:pt-0"><SplitBar values={{ principal: x.total.principal, interest: x.total.interest, other: x.total.other }} /></CardBody></Card>
            <Card className="overflow-hidden"><DataTable caption="Outstanding by account" columns={accountColumns(x.total)} rows={x.accounts} rowKey={(a) => a.id} empty={<EmptyState title="No accounts match" />} /></Card>
          </div>
        )}
      </Loaded>
    </ReportPage>
  )
}

export function typeColumns(rows: FinanceTypePerformance[]): Column<FinanceTypePerformance>[] {
  const money = (header: string, pick: (r: FinanceTypePerformance) => string): Column<FinanceTypePerformance> => ({ header, type: 'money', quietZero: header !== 'Outstanding now', value: pick, total: sum(rows.map(pick)) })
  return [
    { header: 'Finance type', value: (r) => FINANCE_TYPE_LABELS[r.financeType], total: 'Total' }, { header: 'Open', type: 'number', value: (r) => r.openAccounts, total: rows.reduce((s, r) => s + r.openAccounts, 0) }, { header: 'All', type: 'number', value: (r) => r.accounts, total: rows.reduce((s, r) => s + r.accounts, 0) },
    money('Disbursed', (r) => r.disbursed), money('Principal received', (r) => r.principalReceived), money('Interest received', (r) => r.interestReceived), money('Other received', (r) => r.otherReceived), money('Outstanding now', (r) => r.outstanding.total),
  ]
}

export function FinanceTypeReportPage() {
  const period = usePeriod('this_month')
  const query = useQuery({ queryKey: ['report', 'types', period.range], queryFn: () => getApi().getFinanceTypeReport(period.range), placeholderData: (p) => p })
  const r = query.data
  return (
    <ReportPage title="Finance types" about={periodLabel(period.range)} generatedAt={r?.generatedAt} filters={<PeriodFilter value={period} />} sheets={r && [toSheet('Finance types', typeColumns(r.rows), r.rows)]}>
      <Loaded query={query}>
        {(x) => (
          <div className="space-y-6">
            <Card className="overflow-hidden"><DataTable caption="Finance types" columns={typeColumns(x.rows)} rows={x.rows} rowKey={(t) => t.financeType} /></Card>
            <Card className="avoid-break"><CardHeader title="Outstanding now" subtitle="Not limited to the period above" /><CardBody className="pt-0 sm:pt-0"><BarList rows={x.rows.map((t) => ({ key: t.financeType, label: FINANCE_TYPE_LABELS[t.financeType], value: t.outstanding.total }))} /></CardBody></Card>
          </div>
        )}
      </Loaded>
    </ReportPage>
  )
}

const dueTotals = (items: DueItem[]) => ({ expected: sum(items.map((i) => i.expectedAmount)), paid: sum(items.map((i) => i.paidAmount)), balance: sum(items.map((i) => i.balanceAmount)) })

export function ScheduleReportPage({ overdue }: { overdue?: boolean }) {
  const [view, setView] = useState<'open' | 'all'>('open')
  const status = overdue ? 'overdue' : view
  const query = useQuery({ queryKey: ['report', 'schedules', status], queryFn: () => getApi().getScheduleReport({ status }), placeholderData: (p) => p })
  const items = query.data?.items ?? []
  const columns: Column<DueItem>[] = overdue ? [...dueColumns(true, dueTotals(items)), { header: 'Follow-up', value: (d) => (d.followUpDone ? `Contacted${d.followUpNote ? `: ${d.followUpNote}` : ''}` : d.followUpNote) }] : dueColumns(true, dueTotals(items))
  return (
    <ReportPage title={overdue ? 'Overdue instalments' : 'Instalment schedules'} about={query.data && plural(items.length, 'instalment')} generatedAt={query.data?.generatedAt} sheets={query.data && [toSheet(overdue ? 'Overdue' : 'Schedules', columns, items)]}
      filters={!overdue && <Segmented className="no-print mb-4" label="Show" value={view} onChange={setView} options={[{ id: 'open', label: 'Still to be paid' }, { id: 'all', label: 'All' }]} />}>
      <Card className="overflow-hidden"><Loaded query={query}>{(x) => <DataTable caption="Instalments" columns={columns} rows={x.items} rowKey={(d) => d.scheduleItemId} empty={<EmptyState title={overdue ? 'Nothing is overdue' : 'No instalments'} description="Only accounts with a saved schedule appear here." />} />}</Loaded></Card>
    </ReportPage>
  )
}

const CLOSED: Column<ClosedAccountRow>[] = [
  { header: 'Closed', type: 'date', value: (r) => r.closedAt }, { header: 'Customer', value: (r) => r.account.customerName, render: (r) => <Link className="font-medium hover:underline" to={`/accounts/${r.account.id}/close`}>{r.account.customerName}</Link> },
  { header: 'Account', value: (r) => FINANCE_TYPE_LABELS[r.account.financeType] }, { header: 'Opened', type: 'date', value: (r) => r.account.startDate }, { header: 'Days open', type: 'number', value: (r) => r.daysOpen },
  { header: 'Disbursed', type: 'money', value: (r) => r.account.disbursedTotal }, { header: 'Received', type: 'money', value: (r) => r.account.receivedTotal }, { header: 'Closed by', value: (r) => r.closedBy },
]

export function ClosedReportPage() {
  const period = usePeriod('this_year')
  const query = useQuery({ queryKey: ['report', 'closed', period.range], queryFn: () => getApi().getClosedAccountsReport(period.range), placeholderData: (p) => p })
  return (
    <ReportPage title="Closed accounts" about={periodLabel(period.range)} generatedAt={query.data?.generatedAt} filters={<PeriodFilter value={period} />} sheets={query.data && [toSheet('Closed accounts', CLOSED, query.data.rows)]}>
      <Card className="overflow-hidden"><Loaded query={query}>{(x) => <DataTable caption="Closed accounts" columns={CLOSED} rows={x.rows} rowKey={(r) => r.account.id} empty={<EmptyState title="No account was closed in this period" />} />}</Loaded></Card>
    </ReportPage>
  )
}

const STATEMENT_ENTRIES: Column<Transaction>[] = [
  { header: 'Date', type: 'date', value: (t) => t.date }, { header: 'Account', value: (t) => FINANCE_TYPE_LABELS[t.financeType] }, { header: 'Entry', value: entryDescription, render: (t) => <EntryName t={t} /> }, receiptColumn,
  { header: 'Principal', type: 'money', value: (t) => t.effect.principal }, { header: 'Interest', type: 'money', value: (t) => t.effect.interest }, { header: 'Other', type: 'money', value: (t) => t.effect.other },
  { header: 'Amount', type: 'money', value: (t) => t.amount },
]
const statementAccounts = (c: CustomerDetail): Column<AccountSummary>[] => [
  { header: 'Account', value: (a) => FINANCE_TYPE_LABELS[a.financeType], render: (a) => <Link className="inline-flex min-h-6 min-w-8 items-center font-medium hover:underline" to={`/accounts/${a.id}`}>{FINANCE_TYPE_LABELS[a.financeType]}</Link>, total: 'Total' },
  { header: 'Opened', type: 'date', value: (a) => a.startDate }, { header: 'Terms', value: (a) => `${describeRate(a.currentTerms)}; ${FREQUENCY_TEXT[a.currentTerms.repaymentFrequency].toLowerCase()}` },
  { header: 'Status', value: (a) => ACCOUNT_STATUS_LABELS[a.status] }, { header: 'Disbursed', type: 'money', value: (a) => a.disbursedTotal, total: sum(c.accounts.map((a) => a.disbursedTotal)) },
  { header: 'Received', type: 'money', value: (a) => a.receivedTotal, total: sum(c.accounts.map((a) => a.receivedTotal)) }, { header: 'Outstanding', type: 'money', value: (a) => a.outstanding.total, total: c.totalOutstanding.total },
]
const ITEMS: Column<Collateral>[] = [
  { header: 'Item', typed: true, value: (c) => c.description }, { header: 'Reference', value: (c) => c.reference }, { header: 'Recorded', type: 'date', value: (c) => c.recordedAt }, { header: 'Status', value: (c) => (c.status === 'held' ? 'Held' : `Released ${formatDate(c.releasedAt)}`) },
]

export function CustomerStatementPage() {
  const { id } = useParams()
  const navigate = useNavigate()
  const period = usePeriod('this_month')
  const [limit, setLimit] = useState<'all' | 'period'>('all')
  const range: DateRange | undefined = limit === 'all' ? undefined : period.range
  const query = useQuery({ queryKey: ['report', 'statement', id, range], queryFn: () => getApi().getCustomerStatement(id!, range), enabled: !!id, placeholderData: (p) => p })
  if (!id) return <ReportPage title="Customer statement"><Card className="max-w-xl"><CardBody><CustomerPicker onPick={(c) => navigate(`/reports/customer/${c.id}`)} /></CardBody></Card></ReportPage>
  const c = query.data
  return (
    <ReportPage title="Customer statement" about={c && `${c.name} · ${c.phone} · ${range ? `entries ${periodLabel(range)}` : 'all entries'}`}
      sheets={c && [toSheet('Accounts', statementAccounts(c), c.accounts), toSheet('Entries', STATEMENT_ENTRIES, c.transactions), toSheet('Instalments', dueColumns('account', dueTotals(c.scheduleItems)), c.scheduleItems), toSheet('Collateral', ITEMS, c.collaterals)]}
      filters={<div className="no-print"><Segmented className="mb-3" label="Entries" value={limit} onChange={setLimit} options={[{ id: 'all', label: 'All entries' }, { id: 'period', label: 'Choose a period' }]} />{limit === 'period' && <PeriodFilter value={period} />}</div>}>
      <Loaded query={query}>
        {(x) => (
          <div className="space-y-6">
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4"><Stat label="Outstanding" value={formatINR(x.totalOutstanding.total)} sub="As of now" /><Stat label="Principal" value={formatINR(x.totalOutstanding.principal)} /><Stat label="Interest" value={formatINR(x.totalOutstanding.interest)} /><Stat label="Other dues" value={formatINR(x.totalOutstanding.other)} /></div>
            <Card className="overflow-hidden"><CardHeader title="Accounts" /><DataTable caption="Accounts" columns={statementAccounts(x)} rows={x.accounts} rowKey={(a) => a.id} empty={<EmptyState title="No accounts" />} /></Card>
            <Card className="overflow-hidden"><CardHeader title="Entries" subtitle="Principal, interest and other show how each entry changed the balance." /><DataTable caption="Entries" columns={STATEMENT_ENTRIES} rows={x.transactions} rowKey={(t) => t.id} empty={<EmptyState title="No entries in this period" />} /></Card>
            {x.scheduleItems.length > 0 && <Card className="overflow-hidden"><CardHeader title="Instalments" /><DataTable caption="Instalments" columns={dueColumns('account', dueTotals(x.scheduleItems))} rows={x.scheduleItems} rowKey={(d) => d.scheduleItemId} /></Card>}
            {x.collaterals.length > 0 && <Card className="overflow-hidden"><CardHeader title="Collateral" /><DataTable caption="Collateral" columns={ITEMS} rows={x.collaterals} rowKey={(i) => i.id} /></Card>}
          </div>
        )}
      </Loaded>
    </ReportPage>
  )
}
