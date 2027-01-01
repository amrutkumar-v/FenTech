import { lazy, Suspense, type ComponentType } from 'react'
import { createBrowserRouter, isRouteErrorResponse, Navigate, useRouteError, type RouteObject } from 'react-router-dom'
import { LoginPage } from '@/features/auth/LoginPage'
import { Button, ButtonLink } from '@/ui/Button'
import { EmptyState, ErrorState, PageSkeleton } from '@/ui/States'
import { RequireAuth } from './AppLayout'

/** Pages load on demand; `props` select a variant of a shared page. */
function page(path: string, load: () => Promise<{ default: ComponentType<never> }>, props?: { kind: 'receipt' | 'disbursement' | 'adjustment' } | { overdue: true }): RouteObject {
  const Page = lazy(load as () => Promise<{ default: ComponentType<object> }>)
  return { path, element: <Suspense fallback={<PageSkeleton />}><Page {...props} /></Suspense> }
}
const activity = () => import('@/features/reports/ActivityReports')
const accounts = () => import('@/features/reports/AccountReports')
const entry = () => import('@/features/payments/EntryPage')

function RouteError() {
  const error = useRouteError()
  const updated = error instanceof Error && /dynamically imported|module script/i.test(error.message)
  if (isRouteErrorResponse(error) && error.status === 404) return <EmptyState heading="h1" title="Page not found" action={<ButtonLink to="/">Collection</ButtonLink>} />
  return (
    <div>
      <ErrorState title={updated ? 'This page could not be opened' : 'This page has a problem'} message={updated ? 'The connection is missing or the app was updated.' : 'Your saved records are not affected.'} />
      <div className="flex justify-center"><Button onClick={() => window.location.reload()}>Reload</Button></div>
    </div>
  )
}

export const router = createBrowserRouter([
  { path: '/login', element: <LoginPage /> },
  {
    path: '/',
    element: <RequireAuth />,
    errorElement: <RouteError />,
    children: [{
      errorElement: <RouteError />,
      children: [
        page('', () => import('@/features/collections/CollectionsPage')),
        page('dashboard', () => import('@/features/dashboard/DashboardPage')),
        page('customers', () => import('@/features/customers/CustomersPage')),
        page('customers/new', () => import('@/features/customers/CustomerFormPage')),
        page('customers/:id', () => import('@/features/customers/CustomerProfilePage')),
        page('customers/:id/edit', () => import('@/features/customers/CustomerFormPage')),
        page('accounts/new', () => import('@/features/accounts/GiveMoneyPage')),
        page('accounts/new/detailed', () => import('@/features/accounts/AccountFormPage')),
        page('accounts/:id', () => import('@/features/accounts/AccountDetailPage')),
        page('accounts/:id/terms', () => import('@/features/accounts/TermsFormPage')),
        page('accounts/:id/schedule', () => import('@/features/accounts/SchedulePage')),
        page('accounts/:id/close', () => import('@/features/accounts/CloseAccountPage')),
        page('collateral', () => import('@/features/collateral/CollateralRegisterPage')),
        page('payments/receipt', entry, { kind: 'receipt' }),
        page('payments/disburse', entry, { kind: 'disbursement' }),
        page('payments/charge', entry, { kind: 'adjustment' }),
        page('receipts/:txnId', () => import('@/features/receipts/ReceiptPage')),
        page('transactions', () => import('@/features/transactions/TransactionsPage')),
        { path: 'collections', element: <Navigate to="/" replace /> },
        page('cashbook', () => import('@/features/cashbook/CashbookPage')),
        page('insights', () => import('@/features/insights/InsightsPage')),
        page('reports', () => import('@/features/reports/ReportsHubPage')),
        page('reports/daily', () => activity().then((m) => ({ default: m.DailyReportPage }))),
        page('reports/weekly', () => activity().then((m) => ({ default: m.WeeklyReportPage }))),
        page('reports/monthly', () => activity().then((m) => ({ default: m.MonthlyReportPage }))),
        page('reports/collections', () => activity().then((m) => ({ default: m.CollectionsReportPage }))),
        page('reports/outstanding', () => accounts().then((m) => ({ default: m.OutstandingReportPage }))),
        page('reports/finance-types', () => accounts().then((m) => ({ default: m.FinanceTypeReportPage }))),
        page('reports/schedules', () => accounts().then((m) => ({ default: m.ScheduleReportPage }))),
        page('reports/overdue', () => accounts().then((m) => ({ default: m.ScheduleReportPage })), { overdue: true }),
        page('reports/closed', () => accounts().then((m) => ({ default: m.ClosedReportPage }))),
        page('reports/customer', () => accounts().then((m) => ({ default: m.CustomerStatementPage }))),
        page('reports/customer/:id', () => accounts().then((m) => ({ default: m.CustomerStatementPage }))),
        page('reports/audit', () => import('@/features/reports/AuditReportPage')),
        page('settings', () => import('@/features/settings/SettingsPage')),
        page('settings/sync', () => import('@/features/settings/SyncSettingsPage')),
        page('settings/data', () => import('@/features/settings/DataPage')),
      ],
    }],
  },
])
