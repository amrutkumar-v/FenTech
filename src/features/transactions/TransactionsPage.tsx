import { useState } from 'react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { getApi } from '@/api/provider'
import type { PaymentMethod, TransactionType } from '@/domain/types'
import { ReportPage } from '@/features/reports/ReportPage'
import { PAYMENT_METHOD_LABELS, plural, TRANSACTION_TYPE_LABELS } from '@/lib/format'
import { periodLabel } from '@/lib/dates'
import { useDebounced } from '@/lib/useDebounced'
import { Card } from '@/ui/Card'
import { Field, Input, Select } from '@/ui/Input'
import { Pagination } from '@/ui/Pagination'
import { PeriodFilter, usePeriod } from '@/ui/PeriodFilter'
import { EmptyState, Loaded } from '@/ui/States'
import { DataTable, toSheet } from '@/ui/Table'
import { TRANSACTION_COLUMNS } from './columns'

const PAGE = 100

export default function TransactionsPage() {
  const period = usePeriod('this_month')
  const [search, setSearch] = useState('')
  const [type, setType] = useState<TransactionType | ''>('')
  const [method, setMethod] = useState<PaymentMethod | ''>('')
  const filter = { range: period.range, search: useDebounced(search.trim()) || undefined, type: type || undefined, method: method || undefined }
  const key = JSON.stringify(filter)
  const [page, setPage] = useState({ key, no: 1 })
  const no = page.key === key ? page.no : 1
  const query = useQuery({ queryKey: ['transactions', filter, no], queryFn: () => getApi().listTransactions({ ...filter, page: no, pageSize: PAGE }), placeholderData: keepPreviousData })
  const data = query.data

  return (
    <ReportPage
      title="Transactions" about={periodLabel(period.range)} back={{ to: '/dashboard', label: 'Dashboard' }}
      sheets={data && [toSheet('Transactions', TRANSACTION_COLUMNS, data.items, data.total > PAGE ? [`Page ${no} of ${Math.ceil(data.total / PAGE)}, ${data.total} entries in all`] : undefined)]}
      filters={
        <>
          <PeriodFilter value={period} />
          <div className="no-print mb-4 grid gap-3 sm:grid-cols-3">
            <Field label="Search" htmlFor="tx-search"><Input id="tx-search" type="search" placeholder="Customer, receipt or reference" value={search} onChange={(e) => setSearch(e.target.value)} /></Field>
            <Field label="Entry" htmlFor="tx-type"><Select id="tx-type" value={type} onChange={(e) => setType(e.target.value as TransactionType)}><option value="">All</option>{Object.entries(TRANSACTION_TYPE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
            <Field label="Method" htmlFor="tx-method"><Select id="tx-method" value={method} onChange={(e) => setMethod(e.target.value as PaymentMethod)}><option value="">All</option>{Object.entries(PAYMENT_METHOD_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
          </div>
        </>
      }
    >
      <Card className="overflow-hidden">
        <Loaded query={query}>
          {(d) => (
            <>
              <p className="px-4 py-3 text-xs text-text-muted">{plural(d.total, 'entry', 'entries')}</p>
              <DataTable caption="Transactions" columns={TRANSACTION_COLUMNS} rows={d.items} rowKey={(t) => t.id} empty={<EmptyState title="No entries match" description="Choose a longer period or fewer filters." />} />
              <Pagination page={no} pageSize={PAGE} total={d.total} onPage={(n) => setPage({ key, no: n })} />
            </>
          )}
        </Loaded>
      </Card>
    </ReportPage>
  )
}
