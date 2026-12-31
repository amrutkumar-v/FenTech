import { useState } from 'react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { getApi } from '@/api/provider'
import type { AuditEvent } from '@/domain/types'
import { useAuth } from '@/features/auth/AuthProvider'
import { formatDateTime, periodLabel } from '@/lib/dates'
import { Card } from '@/ui/Card'
import { Field, Select } from '@/ui/Input'
import { Pagination } from '@/ui/Pagination'
import { PeriodFilter, usePeriod } from '@/ui/PeriodFilter'
import { EmptyState, Loaded, PermissionDenied } from '@/ui/States'
import { DataTable, toSheet, type Column } from '@/ui/Table'
import { ReportPage } from './ReportPage'

const ACTIONS: Record<string, string> = {
  login: 'Signed in', 'login.failed': 'Failed sign-in', 'session.revoke': 'Device signed out', 'session.revoke_others': 'Other devices signed out', 'user.create': 'User created', 'user.password_change': 'Password changed',
  'transaction.receipt': 'Payment recorded', 'transaction.disbursement': 'Disbursement recorded', 'transaction.adjustment': 'Charge added', 'transaction.reverse': 'Entry reversed', 'interest.post': 'Interest posted', 'data.import': 'Old data imported',
}
const label = (a: string) => ACTIONS[a] ?? a.replace(/[._]/g, ' ').replace(/^./, (c) => c.toUpperCase())
const COLUMNS: Column<AuditEvent>[] = [
  { header: 'When', value: (e) => formatDateTime(e.timestamp), render: (e) => <span className="num whitespace-nowrap">{formatDateTime(e.timestamp)}</span> }, { header: 'Who', value: (e) => e.actorName }, { header: 'Action', value: (e) => label(e.action) },
  { header: 'Details', value: (e) => e.beforeAfter, render: (e) => (e.beforeAfter ? <span className="break-words">{e.beforeAfter}</span> : null) }, { header: 'Reason', typed: true, value: (e) => e.reason },
]
const PAGE = 100

export default function AuditReportPage() {
  const { can } = useAuth()
  const period = usePeriod('this_month')
  const [entityType, setEntity] = useState('')
  const [state, setPage] = useState({ key: '', no: 1 })
  const key = JSON.stringify([period.range, entityType])
  const page = state.key === key ? state.no : 1
  const query = useQuery({ queryKey: ['audit', key, page], queryFn: () => getApi().listAuditEvents({ page, pageSize: PAGE, entityType: entityType || undefined, range: period.range }), placeholderData: keepPreviousData, enabled: can('audit:read') })
  if (!can('audit:read')) return <PermissionDenied />
  return (
    <ReportPage title="Audit trail" about={periodLabel(period.range)} sheets={query.data && [toSheet('Audit trail', COLUMNS, query.data.items)]}
      filters={<PeriodFilter value={period}><Field label="About" htmlFor="audit-entity" className="w-44"><Select id="audit-entity" value={entityType} onChange={(e) => setEntity(e.target.value)}><option value="">Everything</option>{['customer', 'account', 'transaction', 'collateral', 'expense', 'cashbook', 'user', 'backup', 'settings'].map((x) => <option key={x} value={x}>{label(x)}</option>)}</Select></Field></PeriodFilter>}>
      <Card className="overflow-hidden"><Loaded query={query}>{(d) => <><DataTable caption="Audit trail" columns={COLUMNS} rows={d.items} rowKey={(e) => e.id} empty={<EmptyState title="Nothing recorded in this period" />} /><Pagination page={page} pageSize={PAGE} total={d.total} onPage={(no) => setPage({ key, no })} /></>}</Loaded></Card>
    </ReportPage>
  )
}
