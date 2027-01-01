import { Link, useParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { FileText, HandCoins, Pencil, Phone, Receipt } from 'lucide-react'
import { getApi } from '@/api/provider'
import { useAuth } from '@/features/auth/AuthProvider'
import { dueColumns } from '@/features/accounts/dueColumns'
import { TRANSACTION_COLUMNS } from '@/features/transactions/columns'
import { formatDate } from '@/lib/dates'
import { FINANCE_TYPE_LABELS, formatINR, plural } from '@/lib/format'
import { OutstandingView } from '@/ui/Amount'
import { StatusBadge } from '@/ui/Badge'
import { ButtonLink } from '@/ui/Button'
import { Card, CardBody, CardHeader, Facts, PageHeader } from '@/ui/Card'
import { EmptyState, Loaded } from '@/ui/States'
import { DataTable } from '@/ui/Table'
import { Avatar } from './CustomersPage'

export default function CustomerProfilePage() {
  const { id = '' } = useParams()
  const { can } = useAuth()
  const query = useQuery({ queryKey: ['customer', id], queryFn: () => getApi().getCustomer(id) })
  return (
    <Loaded query={query}>
      {(c) => {
        const due = c.scheduleItems.filter((i) => i.status !== 'paid').slice(0, 6)
        const recent = c.transactions.slice(0, 15)
        return (
          <div>
            <PageHeader
              back={{ to: '/customers', label: 'Customers' }}
              title={<span className="flex items-center gap-3"><Avatar customer={c} className="size-12" />{c.name}{c.status === 'inactive' && <StatusBadge status="inactive" />}</span>}
              subtitle={<>{c.fatherName && <span className="block">Father: <span translate="no">{c.fatherName}</span></span>}{c.phone && <a href={`tel:${c.phone.replace(/[^\d+]/g, '')}`} className="num inline-flex min-h-8 items-center gap-1.5 underline"><Phone className="size-3.5" aria-hidden />{c.phone}</a>}</>}
              actions={
                <>
                  {can('accounts:write') && c.status === 'active' && <ButtonLink to={`/accounts/new?customerId=${c.id}`} size="sm" icon={<HandCoins className="size-4" aria-hidden />}>Give money</ButtonLink>}
                  {c.activeAccountCount > 0 && <ButtonLink variant="secondary" to={`/payments/receipt?customerId=${c.id}`} size="sm" icon={<Receipt className="size-4" aria-hidden />}>Record payment</ButtonLink>}
                  <ButtonLink to={`/reports/customer/${c.id}`} size="sm" variant="secondary" icon={<FileText className="size-4" aria-hidden />}>Statement</ButtonLink>
                  {can('customers:write') && <ButtonLink to={`/customers/${c.id}/edit`} size="sm" variant="secondary" icon={<Pencil className="size-4" aria-hidden />}>Edit</ButtonLink>}
                </>
              }
            />
            <div className="grid items-start gap-6 min-[84rem]:grid-cols-3">
              <div className="min-w-0 space-y-6 min-[84rem]:col-span-2">
                <Card className="overflow-hidden">
                  <CardHeader title="Money given" />
                  {c.accounts.length === 0 ? <EmptyState title="No money is given yet" action={can('accounts:write') && c.status === 'active' && <ButtonLink size="lg" to={`/accounts/new?customerId=${c.id}`} icon={<HandCoins className="size-5" aria-hidden />}>Give money</ButtonLink>} /> : (
                    <ul className="divide-y divide-border-base border-t border-border-base">
                      {c.accounts.map((a) => (
                        <li key={a.id}>
                          <Link to={`/accounts/${a.id}`} className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-surface-hover sm:px-5">
                            <span className="min-w-0">
                              <span className="flex items-center gap-2 text-sm font-medium">{FINANCE_TYPE_LABELS[a.financeType]} <StatusBadge status={a.status} /></span>
                              <span className="text-xs text-text-muted">{a.overdueDays > 0 ? `${plural(a.overdueDays, 'day')} overdue` : a.nextDueDate ? `Next due ${formatDate(a.nextDueDate)}` : `Since ${formatDate(a.startDate)}`}</span>
                            </span>
                            <span className="num text-sm font-semibold">{formatINR(a.outstanding.total)}</span>
                          </Link>
                        </li>
                      ))}
                    </ul>
                  )}
                </Card>
                <Card className="overflow-hidden">
                  <CardHeader title="Latest entries" subtitle={c.transactions.length > recent.length ? `${recent.length} of ${c.transactions.length}. The statement has all of them.` : undefined} />
                  <DataTable caption="Latest entries" columns={TRANSACTION_COLUMNS.filter((x) => x.header !== 'Customer')} rows={recent} rowKey={(t) => t.id} empty={<EmptyState title="No entries yet" />} />
                </Card>
              </div>
              <div className="min-w-0 space-y-6">
                <Card><CardBody><OutstandingView outstanding={c.totalOutstanding} /></CardBody></Card>
                {due.length > 0 && <Card className="overflow-hidden"><CardHeader title="Next instalments" /><DataTable caption="Next instalments" columns={dueColumns(false).filter((x) => ['Due', 'Remaining', 'Status'].includes(x.header))} rows={due} rowKey={(i) => i.scheduleItemId} /></Card>}
                <Card><CardHeader title="Details" /><CardBody className="space-y-3 pt-0 sm:pt-0"><Facts items={[['Added', formatDate(c.createdAt)], ['Address', c.address || 'None'], ['Collateral held', plural(c.collaterals.filter((x) => x.status === 'held').length, 'item')]]} />{c.notes && <p className="whitespace-pre-wrap text-sm text-text-secondary">{c.notes}</p>}</CardBody></Card>
              </div>
            </div>
          </div>
        )
      }}
    </Loaded>
  )
}
