import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Banknote, Calculator, Receipt, UserPlus } from 'lucide-react'
import { useQuery } from '@tanstack/react-query'
import { getApi } from '@/api/provider'
import type { DueItem } from '@/domain/types'
import { chartPoints } from '@/features/reports/ActivityReports'
import { typeColumns } from '@/features/reports/AccountReports'
import { ReportPage } from '@/features/reports/ReportPage'
import { EntryName } from '@/features/transactions/columns'
import { formatDate, periodLabel } from '@/lib/dates'
import type { Sheet } from '@/lib/export'
import { FINANCE_TYPE_LABELS, formatINR, formatSignedINR, plural } from '@/lib/format'
import { subMoney } from '@/lib/money'
import { BigAmount } from '@/ui/Amount'
import { Button, ButtonLink } from '@/ui/Button'
import { Card, CardBody, CardHeader, Notice, Stat } from '@/ui/Card'
import { BarList, COMPONENT_SERIES, SplitBar, StackedColumns } from '@/ui/Charts'
import { PeriodFilter, usePeriod } from '@/ui/PeriodFilter'
import { EmptyState, Loaded } from '@/ui/States'
import { DataTable, toSheet } from '@/ui/Table'

function DueList({ items, late }: { items: DueItem[]; late?: boolean }) {
  return (
    <ul className="divide-y divide-border-base border-t border-border-base">
      {items.map((d) => (
        <li key={d.scheduleItemId}><Link to={`/accounts/${d.accountId}`} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm hover:bg-surface-hover sm:px-5"><span className="min-w-0"><span className="block truncate font-medium">{d.customerName}</span><span className="text-xs text-text-muted">{FINANCE_TYPE_LABELS[d.financeType]} · {late ? `${plural(d.overdueDays, 'day')} late` : formatDate(d.dueDate)}</span></span><span className="num shrink-0 font-medium">{formatINR(d.balanceAmount)}</span></Link></li>
      ))}
    </ul>
  )
}

const ACTIONS = [
  { to: '/payments/receipt', label: 'Record payment', icon: Receipt },
  { to: '/customers/new', label: 'New customer', icon: UserPlus },
  { to: '/cashbook?do=expense', label: 'Add expense', icon: Banknote },
  { to: '/cashbook?do=count', label: 'Count cash', icon: Calculator },
]

export default function DashboardPage() {
  const period = usePeriod('this_month')
  const [more, setMore] = useState(false)
  const query = useQuery({ queryKey: ['dashboard', period.range], queryFn: () => getApi().getDashboard(period.range), placeholderData: (p) => p })
  const r = query.data
  const summary: Sheet | undefined = r && {
    title: 'Summary', columns: [{ header: 'Figure', type: 'text' }, { header: 'Amount', type: 'money' }],
    rows: [['Outstanding principal', r.outstanding.principal], ['Outstanding interest', r.outstanding.interest], ['Outstanding other dues', r.outstanding.other], ['Total outstanding', r.outstanding.total], ['Collected today', r.collectedToday], ['Collected in the period', r.period.collected], ['Disbursed in the period', r.period.disbursed], ['Expenses in the period', r.period.expenses],
      ['Overdue', r.overdue.amount], ['Expected cash in hand', r.expectedCash], ['Scheduled for today (plan)', r.projected.dueToday], ['Scheduled for the next 7 days (plan)', r.projected.next7Days], ['Scheduled for the next 30 days (plan)', r.projected.next30Days], ['Interest not posted (plan)', r.projected.unpostedInterest]],
  }
  return (
    <ReportPage title="Dashboard" about={r && formatDate(r.today)} back={null} generatedAt={r?.generatedAt} sheets={r && summary && [summary, toSheet('Finance types', typeColumns(r.financeTypes), r.financeTypes)]}>
      <Loaded query={query}>
        {(x) => {
          const change = subMoney(x.collectedThisMonth, x.collectedLastMonthSameDays)
          return (
            <div className="space-y-6">
              <section aria-label="Position" className="grid gap-4 lg:grid-cols-3">
                <div className="dark avoid-break flex min-w-0 flex-col justify-between gap-6 rounded-2xl border border-border-base bg-surface-raised p-5 text-text-primary shadow-card sm:p-6 lg:col-span-2">
                  <div>
                    <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1"><p className="text-sm font-medium text-text-secondary">Outstanding now</p><p className="text-xs text-text-muted">{plural(x.activeAccounts, 'open account')}, {plural(x.customersWithDues, 'customer')} with a balance</p></div>
                    <p className="mt-2 text-[2rem] font-semibold leading-none tracking-tight sm:text-5xl"><BigAmount text={formatINR(x.outstanding.total)} /></p>
                  </div>
                  <SplitBar values={{ principal: x.outstanding.principal, interest: x.outstanding.interest, other: x.outstanding.other }} />
                </div>
                <div className="grid grid-cols-2 gap-3 lg:grid-cols-1">
                  <Stat label="Overdue" to="/reports/overdue" value={formatINR(x.overdue.amount)} tone={x.overdue.instalments ? 'danger' : 'default'} sub={`${plural(x.overdue.instalments, 'instalment')} on ${plural(x.overdue.accounts, 'account')}`} />
                  <Stat label="Cash in hand, expected" to="/cashbook" value={formatINR(x.expectedCash)} sub={x.cashOpeningRecorded ? 'From the cashbook' : 'Opening cash is not set'} />
                </div>
              </section>
              {!x.cashOpeningRecorded && <Notice tone="warning" title="Set the opening cash"><Link className="underline" to="/cashbook">Enter the cash you have in hand</Link> so that the cashbook can be checked against a count.</Notice>}
              <nav aria-label="Frequent tasks" className="no-print grid grid-cols-2 gap-2 sm:grid-cols-4 sm:gap-3">
                {ACTIONS.map((a) => <ButtonLink key={a.to} to={a.to} variant="secondary" className="min-h-12 justify-start! px-3! sm:justify-center!" icon={<a.icon className="size-4 shrink-0 text-accent" aria-hidden />}>{a.label}</ButtonLink>)}
              </nav>
              <section aria-label="Collections" className="grid grid-cols-2 gap-3 lg:grid-cols-3">
                <Stat label="Collected today" to="/reports/daily" value={formatINR(x.collectedToday)} />
                <Stat label="Collected this month" to="/reports/collections" value={formatINR(x.collectedThisMonth)} sub={`${formatSignedINR(change)} against the same days last month`} />
                <Stat label="Settled accounts" className="max-lg:hidden" to="/reports/closed" value={x.settlement.closed} sub={x.settlement.averageDaysToClose === null ? 'None closed yet' : `${plural(Math.round(x.settlement.averageDaysToClose), 'day')} open on average`} />
              </section>

              <div className="grid items-start gap-6 lg:grid-cols-2">
                <Card className="overflow-hidden"><CardHeader title="Overdue" actions={<ButtonLink to="/collections" size="sm" variant="ghost">Collections</ButtonLink>} />{x.overdueItems.length ? <DueList items={x.overdueItems.slice(0, 5)} late /> : <EmptyState title="Nothing is overdue" />}</Card>
                <Card className="overflow-hidden"><CardHeader title="Coming up" subtitle="Scheduled" />{x.upcoming.length ? <DueList items={x.upcoming.slice(0, 5)} /> : <EmptyState title="Nothing is scheduled" />}</Card>
              </div>

              <Card className="overflow-hidden"><CardHeader title="Last recorded" actions={<ButtonLink to="/transactions" size="sm" variant="ghost">All transactions</ButtonLink>} />
                {x.recent.length === 0 ? <EmptyState title="Nothing recorded yet" action={<ButtonLink to="/customers/new">Add the first customer</ButtonLink>} /> : (
                  <ul className="divide-y divide-border-base border-t border-border-base text-sm">{x.recent.slice(0, 6).map((t) => <li key={t.id} className="flex items-center justify-between gap-3 px-4 py-2.5 sm:px-5"><span className="min-w-0"><EntryName t={t} /><span className="block truncate text-xs text-text-muted">{t.customerName} · {formatDate(t.date)}</span></span><span className="num shrink-0 font-medium">{formatINR(t.amount)}</span></li>)}</ul>
                )}
              </Card>
              <Button variant="secondary" className="no-print w-full" aria-expanded={more} onClick={() => setMore(!more)}>{more ? 'Show fewer figures' : 'Show more figures'}</Button>
              {more && (
                <>
                    <Card><CardHeader title="Planned, not received" subtitle="From saved schedules and agreed interest. These amounts are not in any balance or collection figure." />
                      <CardBody className="grid grid-cols-2 gap-x-6 gap-y-4 pt-0 sm:pt-0 lg:grid-cols-4">
                        {([['Due today', x.projected.dueToday, ''], ['Next 7 days', x.projected.next7Days, ''], ['Next 30 days', x.projected.next30Days, ''], ['Interest not posted', x.projected.unpostedInterest, x.projected.unpostedInterestAccounts ? `on ${plural(x.projected.unpostedInterestAccounts, 'account')}` : '']] as const).map(([label, value, note]) => (
                          <div key={label} className="border-l-2 border-dashed border-border-strong pl-3"><p className="text-[0.8125rem] text-text-muted">{label}</p><p className="mt-0.5 text-lg font-semibold tracking-tight"><BigAmount text={formatINR(value)} /></p>{note && <p className="text-xs text-text-muted">{note}</p>}</div>
                        ))}
                      </CardBody>
                    </Card>
                    <section aria-label="Analysis" className="space-y-4 pt-2">
                      <div><h2 className="mb-3 text-lg font-semibold tracking-tight">Analysis</h2><PeriodFilter value={period} /></div>
                      <div className="grid gap-3 sm:grid-cols-3"><Stat label="Collected" value={formatINR(x.period.collected)} sub={plural(x.period.receipts, 'payment')} /><div className="grid grid-cols-2 gap-3 sm:contents"><Stat label="Disbursed" value={formatINR(x.period.disbursed)} /><Stat label="Expenses" value={formatINR(x.period.expenses)} /></div></div>
                      <div className="grid items-start gap-6 lg:grid-cols-5">
                        <Card className="lg:col-span-3"><CardHeader title="Collections" subtitle={`${periodLabel(period.range)}, less corrections`} actions={<ButtonLink to="/reports/collections" size="sm" variant="ghost">As a table</ButtonLink>} /><CardBody className="pt-0 sm:pt-0">{x.trend.some((p) => p.collected !== '0.00') ? <StackedColumns label="Collections in the period. The collections report has the same figures as a table." points={chartPoints(x.trend)} series={COMPONENT_SERIES} /> : <EmptyState title="No payments in this period" />}</CardBody></Card>
                        <Card className="lg:col-span-2"><CardHeader title="Largest balances" subtitle="Share of all outstanding" /><CardBody className="pt-0 sm:pt-0">{x.topCustomers.length ? <BarList rows={x.topCustomers.slice(0, 6).map((c) => ({ key: c.customerId, label: c.customerName, value: c.outstanding, note: `${Math.round(c.share * 100)}%`, to: `/customers/${c.customerId}` }))} /> : <EmptyState title="No balances" />}</CardBody></Card>
                      </div>
                      <Card className="overflow-hidden"><CardHeader title="Finance types" subtitle={`Money moved ${periodLabel(period.range)}`} /><DataTable caption="Finance types" columns={typeColumns(x.financeTypes).filter((c) => c.header !== 'All' && c.header !== 'Other received')} rows={x.financeTypes} rowKey={(t) => t.financeType} empty={<EmptyState title="No accounts yet" />} /></Card>
                    </section>
                </>
              )}
            </div>
          )
        }}
      </Loaded>
    </ReportPage>
  )
}
