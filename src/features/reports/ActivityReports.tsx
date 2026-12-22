import { Link } from 'react-router-dom'
import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { getApi } from '@/api/provider'
import type { DailyActivityReport, MethodTotals, MonthStats, TrendPoint, WeeklyReport } from '@/domain/types'
import { expenseColumns } from '@/features/cashbook/CashbookPage'
import { TRANSACTION_COLUMNS } from '@/features/transactions/columns'
import { periodLabel } from '@/lib/dates'
import { formatINR, plural } from '@/lib/format'
import { AmountLine } from '@/ui/Amount'
import { Card, CardBody, CardHeader, Stat } from '@/ui/Card'
import { COMPONENT_SERIES, StackedColumns } from '@/ui/Charts'
import { Segmented } from '@/ui/Input'
import { PeriodFilter, usePeriod } from '@/ui/PeriodFilter'
import { EmptyState, Loaded } from '@/ui/States'
import { DataTable, toSheet, type Column } from '@/ui/Table'
import { ReportPage } from './ReportPage'

type Shared = Omit<DailyActivityReport, 'transactions' | 'expenseList'>
interface MethodRow { name: string; count: number; totals: MethodTotals }

const methodRows = (r: Shared): MethodRow[] => [{ name: 'Payments received', ...r.receipts }, { name: 'Disbursed', ...r.disbursements }, { name: 'Expenses', ...r.expenses }]
const METHOD_COLUMNS: Column<MethodRow>[] = [
  { header: 'Movement', value: (r) => r.name }, { header: 'Entries', type: 'number', value: (r) => r.count }, { header: 'Cash', type: 'money', value: (r) => r.totals.cash },
  { header: 'UPI', type: 'money', value: (r) => r.totals.upi }, { header: 'Bank transfer', type: 'money', value: (r) => r.totals.bankTransfer }, { header: 'Other', type: 'money', value: (r) => r.totals.other },
  { header: 'Total', type: 'money', value: (r) => r.totals.total },
]
const cashSheet = (r: Shared) => ({
  title: 'Cash and split', columns: [{ header: 'Item', type: 'text' as const }, { header: 'Amount', type: 'money' as const }],
  rows: [['Opening cash', r.openingCash], ['Cash received', r.cashReceived], ['Cash disbursed', r.cashDisbursed], ['Cash expenses', r.cashExpenses], ['Other cash movements', r.otherCashMovements], ['Expected closing cash', r.expectedClosingCash],
    ['Principal received', r.receivedComponents.principal], ['Interest received', r.receivedComponents.interest], ['Other dues received', r.receivedComponents.other]],
})

function Overview({ r }: { r: Shared }) {
  return (
    <>
      <Card className="overflow-hidden"><CardHeader title="By payment method" subtitle={r.reversalCount ? `After ${plural(r.reversalCount, 'correction')}` : undefined} /><DataTable caption="By payment method" columns={METHOD_COLUMNS} rows={methodRows(r)} rowKey={(x) => x.name} /></Card>
      <div className="grid items-start gap-6 md:grid-cols-2">
        <Card><CardHeader title="What was received" subtitle="Principal coming back is not income." /><CardBody className="pt-0 sm:pt-0"><AmountLine label="Principal" value={r.receivedComponents.principal} /><AmountLine label="Interest" value={r.receivedComponents.interest} /><AmountLine label="Other dues" value={r.receivedComponents.other} /><AmountLine label="Total" value={r.receipts.totals.total} strong /></CardBody></Card>
        <Card><CardHeader title="Cash" /><CardBody className="pt-0 sm:pt-0"><AmountLine label="Opening" value={r.openingCash} /><AmountLine label="Received" value={r.cashReceived} /><AmountLine label="Disbursed" value={r.cashDisbursed} /><AmountLine label="Expenses" value={r.cashExpenses} />{r.otherCashMovements !== '0.00' && <AmountLine label="Other movements" value={r.otherCashMovements} />}<AmountLine label="Expected closing" value={r.expectedClosingCash} strong /></CardBody></Card>
      </div>
    </>
  )
}

export function DailyReportPage() {
  const period = usePeriod('today')
  const query = useQuery({ queryKey: ['report', 'daily', period.range], queryFn: () => getApi().getDailyReport(period.range), placeholderData: (p) => p })
  const r = query.data
  return (
    <ReportPage title="Daily activity" about={periodLabel(period.range)} generatedAt={r?.generatedAt} filters={<PeriodFilter value={period} />}
      sheets={r && [toSheet('Methods', METHOD_COLUMNS, methodRows(r)), cashSheet(r), toSheet('Entries', TRANSACTION_COLUMNS, r.transactions), toSheet('Expenses', expenseColumns(), r.expenseList)]}>
      <Loaded query={query}>
        {(x) => (
          <div className="space-y-6">
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <Stat label="Received" value={formatINR(x.receipts.totals.total)} sub={plural(x.receipts.count, 'payment')} /><Stat label="Disbursed" value={formatINR(x.disbursements.totals.total)} sub={plural(x.disbursements.count, 'entry', 'entries')} />
              <Stat label="Expenses" value={formatINR(x.expenses.totals.total)} sub={plural(x.expenses.count, 'entry', 'entries')} /><Stat label="Accounts" value={`${x.newAccounts} opened`} sub={`${x.closedAccounts} closed`} />
            </div>
            <Overview r={x} />
            <Card className="overflow-hidden"><CardHeader title="Entries" /><DataTable caption="Entries" columns={TRANSACTION_COLUMNS} rows={x.transactions} rowKey={(t) => t.id} empty={<EmptyState title="No entries in this period" />} /></Card>
            {x.expenseList.length > 0 && <Card className="overflow-hidden"><CardHeader title="Expenses" /><DataTable caption="Expenses" columns={expenseColumns()} rows={x.expenseList} rowKey={(e) => e.id} /></Card>}
          </div>
        )}
      </Loaded>
    </ReportPage>
  )
}

export function WeeklyReportPage() {
  const period = usePeriod('this_week')
  const query = useQuery({ queryKey: ['report', 'weekly', period.range], queryFn: () => getApi().getWeeklyReport(period.range), placeholderData: (p) => p })
  const r = query.data
  const payers = (x: WeeklyReport): Column<WeeklyReport['customersWhoPaid'][number]>[] => [
    { header: 'Customer', value: (c) => c.customerName, render: (c) => <Link className="hover:underline" to={`/customers/${c.customerId}`}>{c.customerName}</Link>, total: 'Total' },
    { header: 'Paid', type: 'money', value: (c) => c.amount, total: x.receipts.totals.total },
  ]
  return (
    <ReportPage title="Weekly collections" about={periodLabel(period.range)} generatedAt={r?.generatedAt} filters={<PeriodFilter value={period} />}
      sheets={r && [toSheet('Customers who paid', payers(r), r.customersWhoPaid), toSheet('Methods', METHOD_COLUMNS, methodRows(r)), cashSheet(r)]}>
      <Loaded query={query}>
        {(x) => (
          <div className="space-y-6">
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <Stat label="Received" value={formatINR(x.receipts.totals.total)} sub={plural(x.receipts.count, 'payment')} /><Stat label="Disbursed" value={formatINR(x.disbursements.totals.total)} sub={plural(x.newAccounts, 'new account')} />
              <Stat label="Still to come" value={formatINR(x.pendingDuesAmount)} sub={`${plural(x.pendingDuesCount, 'instalment')}, scheduled`} /><Stat label="Overdue" value={formatINR(x.overdueDuesAmount)} sub={plural(x.overdueDuesCount, 'instalment')} tone={x.overdueDuesCount ? 'danger' : 'default'} />
            </div>
            <Card className="overflow-hidden"><CardHeader title="Customers who paid" /><DataTable caption="Customers who paid" columns={payers(x)} rows={x.customersWhoPaid} rowKey={(c) => c.customerId} empty={<EmptyState title="No payments in this period" />} /></Card>
            <Overview r={x} />
          </div>
        )}
      </Loaded>
    </ReportPage>
  )
}

const compare = (a: MonthStats, b: MonthStats): [string, string | number, string | number, 'money' | 'number'][] => [
  ['Collected', a.collected, b.collected, 'money'], ['Disbursed', a.disbursed, b.disbursed, 'money'], ['Expenses', a.expenses, b.expenses, 'money'],
  ['Outstanding at the end', a.outstandingTotal, b.outstandingTotal, 'money'], ['Accounts opened', a.accountsOpened, b.accountsOpened, 'number'], ['Accounts closed', a.accountsClosed, b.accountsClosed, 'number'],
]

export function MonthlyReportPage() {
  const query = useQuery({ queryKey: ['report', 'monthly'], queryFn: () => getApi().getMonthlyComparison() })
  const columns = (a: MonthStats, b: MonthStats): Column<ReturnType<typeof compare>[number]>[] => [
    { header: 'Measure', value: (r) => r[0] },
    { header: `${a.label} (so far)`, type: 'money', value: (r) => r[1], render: (r) => (r[3] === 'money' ? formatINR(String(r[1])) : r[1]) },
    { header: b.label, type: 'money', value: (r) => r[2], render: (r) => (r[3] === 'money' ? formatINR(String(r[2])) : r[2]) },
  ]
  const x = query.data
  return (
    <ReportPage title="Month comparison" about={x && `${x.thisMonth.label} and ${x.lastMonth.label}`} sheets={x && [toSheet('Months', columns(x.thisMonth, x.lastMonth), compare(x.thisMonth, x.lastMonth))]}>
      <Loaded query={query}>{(m) => <Card className="overflow-hidden"><CardHeader title="Side by side" subtitle="The current month is not finished, so its figures are lower by nature." /><DataTable caption="Month comparison" columns={columns(m.thisMonth, m.lastMonth)} rows={compare(m.thisMonth, m.lastMonth)} rowKey={(r) => r[0]} /></Card>}</Loaded>
    </ReportPage>
  )
}

const pointColumns = (total?: TrendPoint): Column<TrendPoint>[] => [
  { header: 'Period', value: (p) => p.label, total: total && 'Total' }, { header: 'Payments', type: 'number', value: (p) => p.receipts, total: total?.receipts },
  { header: 'Principal', type: 'money', value: (p) => p.principal, total: total?.principal }, { header: 'Interest', type: 'money', value: (p) => p.interest, total: total?.interest }, { header: 'Other dues', type: 'money', value: (p) => p.other, total: total?.other },
  { header: 'Collected', type: 'money', value: (p) => p.collected, total: total?.collected }, { header: 'Disbursed', type: 'money', value: (p) => p.disbursed, total: total?.disbursed },
]
export const chartPoints = (points: TrendPoint[]) => points.map((p) => ({ key: p.key, label: p.label, total: p.collected, values: { principal: p.principal, interest: p.interest, other: p.other } }))

export function CollectionsReportPage() {
  const period = usePeriod('this_month')
  const [groupBy, setGroupBy] = useState<'day' | 'month'>('day')
  const query = useQuery({ queryKey: ['report', 'collections', period.range, groupBy], queryFn: () => getApi().getCollectionsReport(period.range, groupBy), placeholderData: (p) => p })
  const r = query.data
  return (
    <ReportPage title="Collections" about={periodLabel(period.range)} generatedAt={r?.generatedAt} sheets={r && [toSheet('Collections', pointColumns(r.total), r.points)]}
      filters={<PeriodFilter value={period}><Segmented label="Group by" value={groupBy} onChange={setGroupBy} options={[{ id: 'day', label: 'By day' }, { id: 'month', label: 'By month' }]} /></PeriodFilter>}>
      <Loaded query={query}>
        {(x) => (
          <div className="space-y-6">
            <Card className="avoid-break"><CardHeader title={`${formatINR(x.total.collected)} collected`} subtitle="Payments recorded, less corrections" /><CardBody className="pt-0 sm:pt-0"><StackedColumns label="Collections by period. The table below has the same figures." points={chartPoints(x.points)} series={COMPONENT_SERIES} /></CardBody></Card>
            <Card className="overflow-hidden"><DataTable caption="Collections" columns={pointColumns(x.total)} rows={x.points} rowKey={(p) => p.key} /></Card>
          </div>
        )}
      </Loaded>
    </ReportPage>
  )
}
