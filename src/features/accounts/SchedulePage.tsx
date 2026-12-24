import { useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Plus, Trash2 } from 'lucide-react'
import { getApi } from '@/api/provider'
import { errorMessage } from '@/api/errors'
import type { AccountSummary, DueItem } from '@/domain/types'
import { isISODate } from '@/finance/calendar'
import { fromPaise, generateSchedule, toPaise } from '@/finance/engine'
import { FINANCE_TYPE_LABELS, formatINR } from '@/lib/format'
import { newId } from '@/lib/ids'
import { addMoney, d, readAmount, subMoney } from '@/lib/money'
import { Button, ButtonLink, IconButton } from '@/ui/Button'
import { Card, CardBody, CardHeader, Notice, PageHeader } from '@/ui/Card'
import { Field, Input, MoneyInput } from '@/ui/Input'
import { Loaded } from '@/ui/States'
import { useToast } from '@/ui/Toast'
import { FREQUENCY_TEXT } from './TermsFields'

interface Row { key: string; dueDate: string; principal: string; interest: string; other: string }

function ScheduleForm({ account, current }: { account: AccountSummary; current: DueItem[] }) {
  const navigate = useNavigate()
  const toast = useToast()
  const qc = useQueryClient()
  const [id] = useState(() => newId('sch'))
  const [first, setFirst] = useState('')
  const [count, setCount] = useState('')
  const [principal, setPrincipal] = useState(account.hasEntries ? account.outstanding.principal : account.disbursedAmount)
  const [interest, setInterest] = useState('')
  const [rows, setRows] = useState<Row[]>([])
  const [reason, setReason] = useState('')
  const [failure, setFailure] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const frequency = account.currentTerms.repaymentFrequency

  function build() {
    const p = readAmount(principal)
    const i = interest.trim() === '' ? '0.00' : readAmount(interest)
    const n = Number(count)
    if (!isISODate(first)) return setFailure('Choose the first due date.')
    if (!Number.isInteger(n) || n < 1 || n > 1200) return setFailure('Enter how many instalments, from 1 to 1200.')
    if (p === null || i === null || (d(p).isZero() && d(i).isZero())) return setFailure('Enter the principal or interest to spread.')
    setFailure(null)
    setRows(generateSchedule({ firstDueDate: first, frequency, count: n, principal: toPaise(p), interest: toPaise(i) })
      .map((l) => ({ key: newId('row'), dueDate: l.dueDate, principal: fromPaise(l.principal), interest: fromPaise(l.interest), other: '0.00' })))
  }
  const edit = (key: string, change: Partial<Row>) => setRows((all) => all.map((r) => (r.key === key ? { ...r, ...change } : r)))
  const total = (part: 'principal' | 'interest' | 'other') => addMoney('0', ...rows.map((r) => readAmount(r[part] || '0') ?? '0'))
  const gap = subMoney(account.outstanding.principal, total('principal'))

  async function save() {
    const lines = rows.map((r) => ({ dueDate: r.dueDate, principal: readAmount(r.principal || '0'), interest: readAmount(r.interest || '0'), other: readAmount(r.other || '0') }))
    if (lines.some((l) => !isISODate(l.dueDate) || l.principal === null || l.interest === null || l.other === null)) return setFailure('Check the dates and amounts in the table.')
    if (current.length > 0 && !reason.trim()) return setFailure('Say why the schedule is replaced.')
    setBusy(true)
    setFailure(null)
    try {
      await getApi().saveSchedule(account.id, { id, reason: reason.trim(), lines: lines as { dueDate: string; principal: string; interest: string; other: string }[] })
      void qc.invalidateQueries()
      toast.success('Schedule saved')
      navigate(`/accounts/${account.id}`)
    } catch (err) {
      setFailure(errorMessage(err))
      setBusy(false)
    }
  }

  return (
    <div className="space-y-4">
      {current.length > 0 && <Notice title="This replaces the current schedule">The old one stays on record. Payments made from now on are matched to the new one, so enter only what is still to be paid.</Notice>}
      <Card>
        <CardHeader title="Spread equally" subtitle={`${FREQUENCY_TEXT[frequency]} instalments, as agreed. The last one takes any paise left over.`} />
        <CardBody className="space-y-4 pt-0 sm:pt-0">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Field label="First due date" htmlFor="first"><Input id="first" type="date" min={account.startDate} value={first} onChange={(e) => setFirst(e.target.value)} /></Field>
            <Field label="Instalments" htmlFor="count"><Input id="count" inputMode="numeric" value={count} onChange={(e) => setCount(e.target.value)} /></Field>
            <Field label="Principal (₹)" htmlFor="sp"><MoneyInput id="sp" value={principal} onChange={setPrincipal} /></Field>
            <Field label="Interest (₹)" htmlFor="si" hint="Total agreed, if any"><MoneyInput id="si" value={interest} onChange={setInterest} /></Field>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant={rows.length ? 'secondary' : 'primary'} onClick={build}>{rows.length ? 'Build again' : 'Build schedule'}</Button>
            <Button variant="ghost" icon={<Plus className="size-4" aria-hidden />} onClick={() => setRows([...rows, { key: newId('row'), dueDate: '', principal: '', interest: '', other: '' }])}>Add one instalment</Button>
          </div>
        </CardBody>
      </Card>
      {rows.length > 0 && (
        <Card>
          <CardHeader title="Check each instalment" subtitle={`${rows.length} in all: ${formatINR(total('principal'))} principal, ${formatINR(total('interest'))} interest, ${formatINR(total('other'))} other`} />
          <ul className="divide-y divide-border-base border-t border-border-base">
            {rows.map((r, n) => (
              <li key={r.key} className="flex items-start gap-2 px-4 py-2">
                <span className="num w-7 shrink-0 pt-2.5 text-xs text-text-muted">{n + 1}</span>
                <div className="grid min-w-0 flex-1 grid-cols-2 gap-2 sm:grid-cols-4">
                  <Input type="date" aria-label={`Due date ${n + 1}`} value={r.dueDate} onChange={(e) => edit(r.key, { dueDate: e.target.value })} />
                  {(['principal', 'interest', 'other'] as const).map((c) => (
                    <div key={c}><MoneyInput aria-label={`${c} ${n + 1}`} placeholder={c === 'principal' ? 'Principal' : c === 'interest' ? 'Interest' : 'Other'} value={r[c]} onChange={(v) => edit(r.key, { [c]: v })} /><span className="text-[11px] capitalize text-text-muted sm:hidden">{c}</span></div>
                  ))}
                </div>
                <IconButton label={`Remove instalment ${n + 1}`} onClick={() => setRows(rows.filter((x) => x.key !== r.key))}><Trash2 className="size-4" aria-hidden /></IconButton>
              </li>
            ))}
          </ul>
        </Card>
      )}
      {rows.length > 0 && account.hasEntries && !d(gap).isZero() && <Notice tone="warning">{d(gap).gt(0) ? `${formatINR(gap)} of the outstanding principal is not in this schedule.` : `The schedule has ${formatINR(subMoney('0', gap))} more principal than is outstanding.`}</Notice>}
      {current.length > 0 && <Field label="Reason for replacing the schedule" htmlFor="sch-reason" required><Input id="sch-reason" maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} /></Field>}
      {failure && <Notice tone="danger">{failure}</Notice>}
      <div className="flex gap-2">
        <Button onClick={() => void save()} loading={busy} disabled={rows.length === 0}>Save schedule</Button>
        <ButtonLink to={`/accounts/${account.id}`} variant="secondary">Cancel</ButtonLink>
      </div>
    </div>
  )
}

export default function SchedulePage() {
  const { id = '' } = useParams()
  const query = useQuery({
    queryKey: ['account', id, 'schedule-form'],
    queryFn: async () => {
      const [account, current] = await Promise.all([getApi().getAccount(id), getApi().getSchedule(id)])
      return { account, current }
    },
    staleTime: Infinity, gcTime: 0, // the form must not change underneath the operator
  })
  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader title="Instalment schedule" subtitle={query.data && `${query.data.account.customerName} · ${FINANCE_TYPE_LABELS[query.data.account.financeType]}`} back={{ to: `/accounts/${id}`, label: 'Account' }} />
      <Loaded query={query}>{(x) => <ScheduleForm account={x.account} current={x.current} />}</Loaded>
    </div>
  )
}
