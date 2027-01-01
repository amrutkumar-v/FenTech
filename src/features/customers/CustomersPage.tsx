import { useState } from 'react'
import { Link } from 'react-router-dom'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { Plus } from 'lucide-react'
import { getApi } from '@/api/provider'
import type { Customer } from '@/domain/types'
import { formatINR, plural } from '@/lib/format'
import { useDebounced } from '@/lib/useDebounced'
import { StatusBadge } from '@/ui/Badge'
import { ButtonLink } from '@/ui/Button'
import { Card, PageHeader } from '@/ui/Card'
import { Input, Segmented } from '@/ui/Input'
import { Pagination } from '@/ui/Pagination'
import { EmptyState, Loaded } from '@/ui/States'

export function Avatar({ customer, className = 'size-10' }: { customer: Pick<Customer, 'name' | 'photo'>; className?: string }) {
  return customer.photo ? <img src={customer.photo.url} alt="" className={`${className} shrink-0 rounded-full object-cover`} />
    : <span aria-hidden className={`${className} flex shrink-0 items-center justify-center rounded-full bg-accent-soft font-semibold text-accent`}>{customer.name.charAt(0).toUpperCase()}</span>
}

export default function CustomersPage() {
  const [input, setInput] = useState('')
  const [status, setStatus] = useState<'active' | 'inactive' | 'all'>('active')
  const [page, setPage] = useState(1)
  const search = useDebounced(input.trim())
  const query = useQuery({
    queryKey: ['customers', { search, status, page }],
    queryFn: () => getApi().listCustomers({ search: search || undefined, status: status === 'all' ? undefined : status, page, pageSize: 25 }),
    placeholderData: keepPreviousData,
  })
  return (
    <div>
      <PageHeader title="Customers" subtitle={query.data && plural(query.data.total, 'customer')} actions={<ButtonLink to="/customers/new" icon={<Plus className="size-4" aria-hidden />}>New account</ButtonLink>} />
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Input type="search" aria-label="Search customers" placeholder="Name or phone number" value={input} onChange={(e) => { setInput(e.target.value); setPage(1) }} className="max-w-sm" />
        <Segmented label="Status" value={status} onChange={(s) => { setStatus(s); setPage(1) }} options={[{ id: 'active', label: 'Active' }, { id: 'inactive', label: 'Inactive' }, { id: 'all', label: 'All' }]} />
      </div>
      <Card className="overflow-hidden">
        <Loaded query={query}>
          {(data) => data.items.length === 0
            ? <EmptyState title={search ? 'No customer matches' : 'No customers here'} action={!search && <ButtonLink to="/customers/new">New account</ButtonLink>} />
            : (
              <>
                <ul className="divide-y divide-border-base">
                  {data.items.map((c) => (
                    <li key={c.id}>
                      <Link to={`/customers/${c.id}`} className="flex items-center gap-3 px-4 py-3 transition-colors hover:bg-surface-hover">
                        <Avatar customer={c} />
                        <span className="min-w-0 flex-1">
                          <span className="flex items-center gap-2 font-medium"><span className="truncate" translate="no">{c.name}</span>{c.accounts.some((a) => a.status === 'overdue') && <StatusBadge status="overdue" />}{c.status === 'inactive' && <StatusBadge status="inactive" />}</span>
                          <span className="num block text-xs text-text-muted">{c.fatherName && <><span translate="no">{c.fatherName}</span> · </>}{c.phone && `${c.phone} · `}{plural(c.activeAccountCount, 'open account')}</span>
                        </span>
                        <span className="num shrink-0 text-right text-sm font-semibold">{formatINR(c.totalOutstanding.total)}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
                <Pagination page={data.page} pageSize={data.pageSize} total={data.total} onPage={setPage} />
              </>
            )}
        </Loaded>
      </Card>
    </div>
  )
}
