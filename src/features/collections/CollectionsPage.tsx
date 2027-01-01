import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { Check as Tick, CloudUpload, HandCoins, MessageSquare, Phone, UserPlus } from 'lucide-react'
import { getApi } from '@/api/provider'
import type { CollectionList, CollectionRow } from '@/domain/types'
import { Avatar } from '@/features/customers/CustomersPage'
import { useOfflineAction } from '@/offline/useOfflineAction'
import { useSync } from '@/offline/sync'
import { formatDate } from '@/lib/dates'
import { FINANCE_TYPE_LABELS, formatINR, plural } from '@/lib/format'
import { addMoney, d } from '@/lib/money'
import { BigAmount } from '@/ui/Amount'
import { Button, ButtonLink, IconButton } from '@/ui/Button'
import { Card, CardBody, PageHeader } from '@/ui/Card'
import { Check, Field, Input, Segmented, Textarea } from '@/ui/Input'
import { Modal } from '@/ui/Modal'
import { EmptyState, Loaded } from '@/ui/States'
import { useToast } from '@/ui/Toast'
import { PayDialog } from './PayDialog'

function FollowUp({ row, onClose }: { row: CollectionRow; onClose: () => void }) {
  const toast = useToast()
  const next = row.next!
  const [done, setDone] = useState(next.followUpDone || !next.followUpNote)
  const [note, setNote] = useState(next.followUpNote ?? '')
  const action = useOfflineAction('set_follow_up')
  async function save() {
    try {
      const res = await action.run({ scheduleItemId: next.scheduleItemId, done, note: note.trim() || undefined }, `Follow-up with ${row.customerName}`)
      if (res.pendingSync) toast.warning('Follow-up saved on this device only')
      else toast.success('Follow-up saved')
      onClose()
    } catch (err) {
      toast.error('Not saved', err)
    }
  }
  return (
    <Modal open onClose={onClose} title={`Follow-up with ${row.customerName}`} footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button onClick={() => void save()} loading={action.busy}>Save</Button></>}>
      <div className="space-y-4">
        <Check checked={done} onChange={setDone}>I have contacted the customer</Check>
        <Field label="Note" htmlFor="follow-note" hint="What was agreed"><Textarea id="follow-note" maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
      </div>
    </Modal>
  )
}

function when(row: CollectionRow, today: string): string {
  if (!row.next) return d(row.outstanding.total).gt(0) ? 'No instalments set' : 'Everything is paid'
  if (row.overdueDays > 0) return `${plural(row.overdueDays, 'day')} late`
  return row.next.dueDate === today ? 'Due today' : `Next on ${formatDate(row.next.dueDate)}`
}

function Person({ row, today, waiting, onPay, onFollowUp }: { row: CollectionRow; today: string; waiting: boolean; onPay: () => void; onFollowUp: () => void }) {
  const due = d(row.dueNow).gt(0)
  const paid = d(row.paidToday).gt(0)
  const open = d(row.outstanding.total).gt(0)
  const amount = due ? row.dueNow : row.next?.amount ?? row.outstanding.total
  return (
    <li><Card className={`h-full ${paid && !due ? 'border-success/40' : ''}`}><CardBody className="flex h-full flex-col gap-3">
      <div className="flex items-start gap-3">
        <Avatar customer={{ name: row.customerName, photo: row.photo }} className="size-14 text-xl" />
        <div className="min-w-0 flex-1">
          <Link to={`/accounts/${row.accountId}`} translate="no" className="block break-words text-lg font-semibold leading-snug hover:underline">{row.customerName}</Link>
          {row.fatherName && <p className="text-sm text-text-secondary">Father: <span translate="no">{row.fatherName}</span></p>}
          <p className="text-sm"><span className={row.overdueDays > 0 ? 'font-medium text-error' : 'text-text-secondary'}>{when(row, today)}</span><span className="text-text-muted"> · {FINANCE_TYPE_LABELS[row.financeType]}</span></p>
        </div>
        {open && <div className="shrink-0 text-right"><p className={`text-xl font-semibold tracking-tight ${due ? '' : 'text-text-muted'}`}><BigAmount text={formatINR(amount)} /></p><p className="text-xs text-text-muted">{due ? 'to collect' : 'each time'}</p></div>}
      </div>
      {row.count > 0 && (
        <div>
          <div aria-hidden className="h-2 overflow-hidden rounded-full bg-surface-hover"><div className="h-full rounded-full bg-success" style={{ width: `${(row.paidCount / row.count) * 100}%` }} /></div>
          <p className="mt-1.5 flex flex-wrap justify-between gap-x-3 text-xs text-text-secondary"><span>{row.paidCount} of {row.count} paid</span><span>{formatINR(row.outstanding.total)} left</span></p>
        </div>
      )}
      {waiting && <p className="flex items-center gap-2 rounded-lg bg-warning-soft px-3 py-2 text-sm text-warning"><CloudUpload className="size-4 shrink-0" aria-hidden />A payment is waiting to be sent. Do not enter it again.</p>}
      {paid && <p className="flex items-center gap-2 rounded-lg bg-success-soft px-3 py-2 text-sm font-medium text-success"><Tick className="size-4 shrink-0" aria-hidden />{formatINR(row.paidToday)} paid today</p>}
      {(row.next?.followUpDone || row.next?.followUpNote) && <p className="text-sm text-text-secondary">{row.next.followUpDone ? 'Contacted' : 'Not contacted'}{row.next.followUpNote && <span translate="no">: {row.next.followUpNote}</span>}</p>}
      {open && (
        <div className="mt-auto flex items-center gap-2">
          {row.simple
            ? <Button size="lg" className="min-h-12! flex-1" variant={due ? 'primary' : 'secondary'} icon={<HandCoins className="size-5" aria-hidden />} onClick={onPay}>Collect money</Button>
            : <ButtonLink size="lg" className="min-h-12! flex-1" variant={due ? 'primary' : 'secondary'} icon={<HandCoins className="size-5" aria-hidden />} to={`/payments/receipt?accountId=${row.accountId}`}>Collect money</ButtonLink>}
          {row.customerPhone && <a href={`tel:${row.customerPhone.replace(/[^\d+]/g, '')}`} aria-label={`Call ${row.customerName}`} title={row.customerPhone} className="inline-flex size-12 shrink-0 items-center justify-center rounded-lg border border-border-base text-text-secondary hover:bg-surface-hover"><Phone className="size-5" aria-hidden /></a>}
          {row.next && <IconButton label={`Follow-up with ${row.customerName}`} className="size-12! border border-border-base" onClick={onFollowUp}><MessageSquare className="size-5" aria-hidden /></IconButton>}
        </div>
      )}
    </CardBody></Card></li>
  )
}

type View = 'due' | 'paid' | 'all'

function Round({ data }: { data: CollectionList }) {
  const [view, setView] = useState<View>('due')
  const [search, setSearch] = useState('')
  const [paying, setPaying] = useState<CollectionRow | null>(null)
  const [noting, setNoting] = useState<CollectionRow | null>(null)
  const { status, listOps } = useSync()
  const unsent = status.pending + status.failed + status.conflicts
  const waiting = useQuery({
    queryKey: ['waiting-payments', unsent], networkMode: 'always',
    queryFn: async () => (await listOps()).filter((o) => o.kind === 'create_transaction' && o.syncState !== 'synced').map((o) => (o.payload as { accountId: string }).accountId),
  })

  const next = (r: CollectionRow) => r.next?.dueDate ?? '9999'
  const rows = [...data.rows].sort((a, b) => next(a).localeCompare(next(b)) || a.customerName.localeCompare(b.customerName))
  const due = rows.filter((r) => d(r.dueNow).gt(0))
  const paid = rows.filter((r) => d(r.paidToday).gt(0))
  const lists = { due, paid, all: rows }
  const words = search.trim().toLowerCase()
  const digits = words.replace(/\D/g, '')
  const shown = words
    ? rows.filter((r) => r.customerName.toLowerCase().includes(words) || r.fatherName?.toLowerCase().includes(words) || (digits.length >= 3 && r.customerPhone.replace(/\D/g, '').includes(digits)))
    : lists[view]
  const toCollect = addMoney('0', ...due.map((r) => r.dueNow))
  const total = addMoney(toCollect, data.collectedToday)
  const share = d(total).gt(0) ? Math.max(0, d(data.collectedToday).div(total).times(100).toNumber()) : 0
  const empty = { due: 'Nothing left to collect today', paid: 'Nobody has paid yet today', all: 'No money is given yet' }

  return (
    <>
      <div className="dark mb-5 rounded-2xl border border-border-base bg-surface-raised p-5 text-text-primary shadow-card">
        <div className="grid grid-cols-2 gap-4">
          <div className="min-w-0"><p className="text-sm text-text-secondary">Left to collect</p><p className="mt-1 text-2xl font-semibold tracking-tight sm:text-4xl"><BigAmount text={formatINR(toCollect)} /></p><p className="mt-1 text-xs text-text-muted">{plural(due.length, 'person', 'people')}</p></div>
          <div className="min-w-0"><p className="text-sm text-text-secondary">Collected today</p><p className="mt-1 text-2xl font-semibold tracking-tight text-success sm:text-4xl"><BigAmount text={formatINR(data.collectedToday)} /></p><p className="mt-1 text-xs text-text-muted">{plural(paid.length, 'person', 'people')}</p></div>
        </div>
        <div aria-hidden className="mt-4 h-2 overflow-hidden rounded-full bg-surface-hover"><div className="h-full rounded-full bg-success transition-[width]" style={{ width: `${share}%` }} /></div>
      </div>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Input type="search" aria-label="Find a person" placeholder="Find a person" value={search} onChange={(e) => setSearch(e.target.value)} className="min-h-12 sm:max-w-xs" />
        {!words && <Segmented label="Show" className="[&>button]:min-h-10" value={view} onChange={setView} options={[{ id: 'due', label: `To collect ${due.length}` }, { id: 'paid', label: `Paid ${paid.length}` }, { id: 'all', label: `Everyone ${rows.length}` }]} />}
      </div>
      {shown.length === 0
        ? <Card><EmptyState title={words ? 'No one found' : empty[view]} description={words ? 'Only people who still have money to pay are listed here.' : undefined} action={view === 'due' && !words && rows.length > 0 ? <Button variant="secondary" onClick={() => setView('all')}>Show everyone</Button> : undefined} /></Card>
        : <ul className="grid gap-3 lg:grid-cols-2">{shown.map((r) => <Person key={r.accountId} row={r} today={data.today} waiting={!!waiting.data?.includes(r.accountId)} onPay={() => setPaying(r)} onFollowUp={() => setNoting(r)} />)}</ul>}
      {paying && <PayDialog row={paying} onClose={() => setPaying(null)} />}
      {noting?.next && <FollowUp row={noting} onClose={() => setNoting(null)} />}
    </>
  )
}

export default function CollectionsPage() {
  const query = useQuery({ queryKey: ['collect'], queryFn: () => getApi().getCollectionList() })
  return (
    <div>
      <PageHeader title="Collection" subtitle={query.data && formatDate(query.data.today)} actions={
        <>
          <ButtonLink to="/customers/new" variant="secondary" size="lg" icon={<UserPlus className="size-5" aria-hidden />}>New account</ButtonLink>
          <ButtonLink to="/accounts/new" variant="secondary" size="lg" icon={<HandCoins className="size-5" aria-hidden />}>Give money</ButtonLink>
        </>
      } />
      <Loaded query={query}>{(data) => <Round data={data} />}</Loaded>
    </div>
  )
}
