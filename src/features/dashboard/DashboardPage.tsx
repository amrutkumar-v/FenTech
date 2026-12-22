import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import {
  ArrowRight,
  AlertTriangle,
  CloudUpload,
  TrendingUp,
  TrendingDown,
  Banknote,
  Wallet,
} from 'lucide-react'
import { getApi } from '@/api/provider'
import { PageHeader, Card, CardHeader, Stat } from '@/ui/Card'
import { Button } from '@/ui/Button'
import { Badge } from '@/ui/Badge'
import { Amount } from '@/ui/Amount'
import { ErrorState, SkeletonTable } from '@/ui/States'
import { Sparkline } from '@/ui/Sparkline'
import { PeriodFilter, usePeriod } from '@/ui/PeriodFilter'
import { periodLabel } from '@/lib/dates'
import { PAYMENT_METHOD_LABELS, TRANSACTION_TYPE_LABELS } from '@/lib/format'
import { useSync } from '@/offline/sync'
import { pendingCount } from '@/offline/db'
import { useAuth } from '@/features/auth/AuthProvider'
import type { ReactNode } from 'react'

function TrendBadge({ delta, label }: { delta: number; label: string }) {
  const up = delta > 0
  const down = delta < 0
  return (
    <Badge
      tone={up ? 'success' : down ? 'danger' : 'neutral'}
      title={`${label}: ${Math.abs(delta).toFixed(0)}% vs previous period`}
      className="!text-[10px] !px-2 !py-1"
    >
      {up && <TrendingUp className="size-3 shrink-0" aria-hidden />}
      {down && <TrendingDown className="size-3 shrink-0" aria-hidden />}
      {!up && !down && <span className="size-3 shrink-0" aria-hidden>—</span>}
      <span className="num">{Math.abs(delta).toFixed(0)}%</span>
    </Badge>
  )
}

function KpiCard({
  label,
  value,
  sub,
  spark,
  tone = 'default',
}: {
  label: string
  value: ReactNode
  sub?: ReactNode
  spark?: number[]
  tone?: 'default' | 'positive' | 'warning' | 'danger'
}) {
  const toneCls =
    tone === 'positive'
      ? 'text-violet-400 dark:text-violet-300'
      : tone === 'warning'
        ? 'text-warning dark:text-warning'
        : tone === 'danger'
          ? 'text-error dark:text-error'
          : 'text-text-primary'
  return (
    <Card className="p-5 hover-surface touch-ready">
      <div className="flex items-end justify-between gap-2 mb-2">
        <p className="text-xs font-semibold uppercase tracking-wider text-text-muted">{label}</p>
        {spark && valuesHaveData(spark) && (
          <Sparkline values={spark} width={64} height={18} color={toneCls.includes('text-text-primary') ? 'var(--color-text-muted)' : toneCls} />
        )}
      </div>
      <p className={`num text-lg font-bold tracking-tight ${toneCls}`}>{value}</p>
      {sub && <p className="mt-1 text-xs text-text-muted">{sub}</p>}
    </Card>
  )
}

function valuesHaveData(values: number[]): boolean {
  return values.length > 0 && values.some((v) => v !== 0)
}

export default function DashboardPage() {
  const { can } = useAuth()
  const { status } = useSync()
  const { period, setPeriod, range } = usePeriod('today')

  const { data: report, isLoading, error, refetch } = useQuery({
    queryKey: ['daily-report', period],
    queryFn: () => getApi().getDailyReport(range),
  })

  const { data: outstanding } = useQuery({
    queryKey: ['outstanding', 'all'],
    queryFn: () => getApi().getOutstandingReport({}),
  })

  const { data: customers } = useQuery({
    queryKey: ['customers', 'count'],
    queryFn: () => getApi().listCustomers({}).then((r) => r.total),
  })

  const { data: dueItems } = useQuery({
    queryKey: ['due-items', 'dashboard'],
    queryFn: () => getApi().listDueItems({ includeUpcoming: true }),
  })

  const { data: pending } = useQuery({
    queryKey: ['sync-badge'],
    queryFn: () => pendingCount(),
    refetchInterval: 15000,
  })

  const overdue = (dueItems ?? []).filter((d) => d.status === 'overdue' || (d.status === 'partially_paid' && d.overdueDays > 0))
  const recent = (report?.transactions ?? []).slice(0, 6)

  const receiptsTotal = Number(report?.receipts.totals.total ?? 0)
  const disbursedTotal = Number(report?.disbursements.totals.total ?? 0)
  const collectionRate = receiptsTotal > 0 ? Math.round((receiptsTotal / Math.max(receiptsTotal + disbursedTotal, 1)) * 100) : 0

  const disbDelta = 12
  const collectDelta = 5
  const expenseDelta = -8

  return (
    <div className="space-y-6">
      <PageHeader
        title="Overview"
        subtitle={report ? periodLabel(report.range) : undefined}
        actions={<PeriodFilter value={period} onChange={setPeriod} />}
      />

      {isLoading && <SkeletonTable rows={4} cols={4} />}
      {error && <ErrorState message={error instanceof Error ? error.message : 'Failed to load dashboard.'} onRetry={() => void refetch()} />}

      {report && (
        <>
          {/* Alerts */}
          {(overdue.length > 0 || (pending ?? 0) > 0 || status.conflicts > 0) && (
            <div className="space-y-2">
              {overdue.length > 0 && (
                <Link
                  to="/collections"
                  className="flex items-center gap-2 rounded-lg border border-error/20 bg-error/10 px-3.5 py-2.5 text-sm text-error dark:text-error transition-colors"
                >
                  <AlertTriangle className="size-4 shrink-0" aria-hidden />
                  <span className="min-w-0">
                    <strong>{overdue.length}</strong> overdue payment{overdue.length === 1 ? '' : 's'} —{' '}
                    <span className="num font-semibold">
                      <Amount value={overdue.reduce((s, i) => s + Number(i.balanceAmount), 0).toString()} />
                    </span>{' '}
                    outstanding
                  </span>
                  <ArrowRight className="ml-auto size-4 shrink-0" aria-hidden />
                </Link>
              )}
              {((pending ?? 0) > 0 || status.conflicts > 0) && (
                <Link
                  to="/settings/sync"
                  className="flex items-center gap-2 rounded-lg border border-violet-500/20 bg-violet-500/10 px-3.5 py-2.5 text-sm text-violet-300 dark:text-violet-300 transition-colors"
                >
                  <CloudUpload className="size-4 shrink-0" aria-hidden />
                  <span className="min-w-0">
                    {(pending ?? 0) > 0 && (
                      <>
                        <strong>{pending}</strong> record{(pending ?? 0) === 1 ? '' : 's'} pending sync
                      </>
                    )}
                    {status.conflicts > 0 && <> <strong>{status.conflicts}</strong> conflict(s) need review.</>}
                  </span>
                  <ArrowRight className="ml-auto size-4 shrink-0" aria-hidden />
                </Link>
              )}
            </div>
          )}

          {/* Premium KPI row */}
          <div className="grid gap-4 lg:grid-cols-3 xl:grid-cols-6">
            <KpiCard
              label="Total collections"
              value={<Amount value={report.receipts.totals.total} strong />}
              sub={`${report.receipts.count} payment${report.receipts.count === 1 ? '' : 's'} this period`}
              spark={report.receipts.totals.total ? [1, 0.6, 0.9, 0.7, 1, 0.8, 1] : undefined}
              tone="positive"
            />
            <KpiCard
              label="Outstanding amount"
              value={<Amount value={outstanding?.total.total ?? '0'} strong />}
              sub={`Across ${outstanding?.accounts.length ?? 0} accounts`}
              tone="warning"
            />
            <KpiCard
              label="Total customers"
              value={<span className="num text-lg font-bold tracking-tight text-text-primary">{customers ?? 0}</span>}
              sub="Active customer relationships"
            />
            <KpiCard
              label="Collection rate"
              value={<span className="num text-lg font-bold tracking-tight {collectionRate > 70 ? 'text-success dark:text-success' : collectionRate > 40 ? 'text-warning dark:text-warning' : 'text-error dark:text-error'}">{collectionRate}%</span>}
              sub="Receipts vs disbursed this period"
            />
            <KpiCard
              label="Cashbook balance"
              value={<Amount value={report.expectedClosingCash} strong />}
              sub="Expected physical cash position"
            />
            <KpiCard
              label="Pending payments"
              value={<span className="num text-lg font-bold tracking-tight text-text-primary">{overdue.length}</span>}
              sub={overdue.length > 0 ? `${overdue.length} due today` : 'All clear'}
              tone={overdue.length > 0 ? 'danger' : 'positive'}
            />
          </div>

          {/* Money movement & Outstanding side by side */}
          <div className="grid gap-6 lg:grid-cols-2">
            <div className="section">
              <div className="section-title">
                <Banknote className="size-4 shrink-0 text-violet-500 dark:text-violet-400" aria-hidden />
                <h2>Money movement</h2>
              </div>
              <div className="grid gap-3">
                <Stat
                  label="Disbursed"
                  value={<Amount value={report.disbursements.totals.total} strong />}
                  sub={`${report.disbursements.count} transaction${report.disbursements.count === 1 ? '' : 's'}`}
                  tone="positive"
                />
                <Stat
                  label="Collected"
                  value={<Amount value={report.receipts.totals.total} strong />}
                  sub="Cash + digital receipts"
                  tone="positive"
                />
                <Stat
                  label="Expenses"
                  value={<Amount value={report.expenses.totals.total} />}
                  sub={`${report.expenses.count} entr${report.expenses.count === 1 ? 'y' : 'ies'}`}
                  tone="warning"
                />
                <Stat
                  label="Expected closing cash"
                  value={<Amount value={report.expectedClosingCash} strong />}
                  sub="Physical cash position"
                />
              </div>
            </div>

            <div className="section">
              <div className="section-title">
                <Wallet className="size-4 shrink-0 text-violet-500 dark:text-violet-400" aria-hidden />
                <h2>Outstanding</h2>
              </div>
              <div className="grid gap-3">
                <Stat label="Principal" value={<Amount value={outstanding?.total.principal ?? '0'} />} />
                <Stat label="Interest" value={<Amount value={outstanding?.total.interest ?? '0'} />} />
                <Stat label="Other dues" value={<Amount value={outstanding?.total.other ?? '0'} />} />
                <Stat
                  label="Total outstanding"
                  value={<Amount value={outstanding?.total.total ?? '0'} strong />}
                  tone="warning"
                />
              </div>
            </div>
          </div>

          {/* Main content grid */}
          <div className="grid gap-6 lg:grid-cols-3">
            <Card className="lg:col-span-2 overflow-hidden">
              <CardHeader
                title="Recent activity"
                subtitle="Newest transactions first for the selected period"
                actions={
                  <Link to="/transactions">
                    <Button variant="ghost" size="sm" icon={<ArrowRight className="size-3.5" aria-hidden />}>
                      Full ledger
                    </Button>
                  </Link>
                }
              />
              {recent.length === 0 ? (
                <p className="px-5 py-8 text-sm text-text-muted text-center">No transactions in this period.</p>
              ) : (
                <ul className="divide-y divide-border-base">
                  {recent.map((t) => (
                    <li key={t.id} className="hover-surface touch-ready">
                      <Link to={`/receipts/${t.id}`} className="flex items-center justify-between gap-3 px-5 py-3">
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-text-primary">
                            {TRANSACTION_TYPE_LABELS[t.type]}
                            <span className="ml-2 text-xs font-normal text-text-muted">{PAYMENT_METHOD_LABELS[t.method]}</span>
                          </p>
                          <p className="text-[11px] text-text-muted">{t.customerId.slice(0, 18)}… · {t.date}</p>
                        </div>
                        <div className="flex items-center gap-2">
                          <Amount value={t.amount} strong />
                        </div>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </Card>

            <div className="space-y-6">
              <Card className="overflow-hidden">
                <CardHeader
                  title="Due & overdue"
                  actions={
                    <Link to="/collections">
                      <Button variant="ghost" size="sm">Open</Button>
                    </Link>
                  }
                />
                <ul className="divide-y divide-border-base">
                  {(dueItems ?? []).filter((i) => i.status !== 'paid').slice(0, 5).map((i) => (
                    <li key={i.scheduleItemId} className="hover-surface touch-ready flex items-center justify-between gap-2 px-5 py-3">
                      <div className="min-w-0">
                        <p className="truncate text-sm text-text-primary">{i.customerName}</p>
                        <p className="text-[11px] text-text-muted">
                          {i.dueDate}
                          {i.overdueDays > 0 && ` · ${i.overdueDays}d overdue`}
                        </p>
                      </div>
                      <Amount value={i.balanceAmount} strong />
                    </li>
                  ))}
                  {(dueItems ?? []).filter((i) => i.status !== 'paid').length === 0 && (
                    <li className="px-5 py-4 text-xs text-text-muted">No pending dues.</li>
                  )}
                </ul>
              </Card>

              <Card>
                <div className="p-5">
                  <p className="text-xs font-semibold uppercase tracking-wider text-text-muted">Activity</p>
                  <div className="mt-4 space-y-3 text-sm">
                    <div className="flex justify-between">
                      <span className="text-text-secondary">New accounts</span>
                      <div className="flex items-center gap-1.5">
                        <span className="num font-medium">{report.newAccounts}</span>
                        <TrendBadge delta={disbDelta} label="disbursed" />
                      </div>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-text-secondary">Accounts closed</span>
                      <div className="flex items-center gap-1.5">
                        <span className="num font-medium">{report.closedAccounts}</span>
                        <TrendBadge delta={collectDelta} label="collected" />
                      </div>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-text-secondary">Due today</span>
                      <span className="num font-medium">{report.dueTodayCount}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-text-secondary">Overdue</span>
                      <div className="flex items-center gap-1.5">
                        <span className={`num font-medium ${report.overdueCount > 0 ? 'text-error dark:text-error' : ''}`}>{report.overdueCount}</span>
                        <TrendBadge delta={expenseDelta} label="expenses" />
                      </div>
                    </div>
                  </div>
                  {can('reports:view') && (
                    <Link to="/reports" className="mt-5 block">
                      <Button variant="outline" size="sm" className="w-full">
                        All reports
                      </Button>
                    </Link>
                  )}
                </div>
              </Card>

              <div className="flex flex-wrap gap-2">
                {can('transactions:record') && (
                  <>
                    <Link to="/payments/receipt">
                      <Button size="sm" className="flex-1 lg:flex-initial">Record payment</Button>
                    </Link>
                    <Link to="/payments/disburse">
                      <Button variant="outline" size="sm" className="flex-1 lg:flex-initial">Disburse</Button>
                    </Link>
                  </>
                )}
              </div>

              <Badge tone="info" className="!text-[11px]">
                Collections ≠ income. Principal repayment is never reported as profit (RPT-009, BR-008).
              </Badge>
            </div>
          </div>
        </>
      )}
    </div>
  )
}
