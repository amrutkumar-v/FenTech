import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { Phone } from 'lucide-react'
import { getApi } from '@/api/provider'
import type { DueItem } from '@/domain/types'
import { useOfflineAction } from '@/offline/useOfflineAction'
import { formatDate, todayISO } from '@/lib/dates'
import { FINANCE_TYPE_LABELS, formatINR, plural } from '@/lib/format'
import { addMoney } from '@/lib/money'
import { addDays } from '@/finance/calendar'
import { StatusBadge } from '@/ui/Badge'
import { Button, ButtonLink } from '@/ui/Button'
import { Card, CardHeader, PageHeader, Stat } from '@/ui/Card'
import { Check, Field, Segmented, Textarea } from '@/ui/Input'
import { Modal } from '@/ui/Modal'
import { EmptyState, Loaded } from '@/ui/States'
import { useToast } from '@/ui/Toast'

function FollowUp({ item, onClose }: { item: DueItem; onClose: () => void }) {
  const toast = useToast()
  const [done, setDone] = useState(item.followUpDone || !item.followUpNote)
  const [note, setNote] = useState(item.followUpNote ?? '')
  const action = useOfflineAction('set_follow_up')
  async function save() {
    try {
      const res = await action.run({ scheduleItemId: item.scheduleItemId, done, note: note.trim() || undefined }, `Follow-up with ${item.customerName}`)
      if (res.pendingSync) toast.warning('Follow-up saved on this device only')
      else toast.success('Follow-up saved')
      onClose()
    } catch (err) {
      toast.error('Not saved', err)
    }
  }
  return (
    <Modal open onClose={onClose} title={`Follow-up with ${item.customerName}`} footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button onClick={() => void save()} loading={action.busy}>Save</Button></>}>
      <div className="space-y-4">
        <Check checked={done} onChange={setDone}>I have contacted the customer</Check>
        <Field label="Note" htmlFor="follow-note" hint="What was agreed"><Textarea id="follow-note" maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
      </div>
    </Modal>
  )
}

function DueRow({ item, onFollowUp }: { item: DueItem; onFollowUp: () => void }) {
  return (
    <li className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3 sm:px-5">
      <div className="min-w-0 flex-1 basis-56">
        <p className="flex flex-wrap items-center gap-2 text-sm font-medium"><Link to={`/accounts/${item.accountId}`} className="inline-flex min-h-6 items-center hover:underline">{item.customerName}</Link><StatusBadge status={item.status} /></p>
        <p className="text-xs text-text-muted">{FINANCE_TYPE_LABELS[item.financeType]} · {formatDate(item.dueDate)}{item.overdueDays > 0 && ` · ${plural(item.overdueDays, 'day')} late`} · instalment {item.instalmentNo} of {item.instalmentCount}</p>
        {(item.followUpDone || item.followUpNote) && <p className="mt-0.5 text-xs text-text-secondary">{item.followUpDone ? 'Contacted' : 'Not contacted'}{item.followUpNote && <span translate="no">: {item.followUpNote}</span>}</p>}
      </div>
      <div className="text-right"><p className="num text-sm font-semibold">{formatINR(item.balanceAmount)}</p>{item.paidAmount !== '0.00' && <p className="num text-xs text-text-muted">{formatINR(item.paidAmount)} paid</p>}</div>
      <div className="flex items-center gap-1.5 max-sm:w-full max-sm:justify-end">
        <a href={`tel:${item.customerPhone.replace(/[^\d+]/g, '')}`} aria-label={`Call ${item.customerName}`} title={item.customerPhone} className="inline-flex size-10 items-center justify-center rounded-lg text-text-secondary hover:bg-surface-hover"><Phone className="size-4" aria-hidden /></a>
        <Button size="sm" variant="ghost" onClick={onFollowUp}>Follow-up</Button>
        <ButtonLink size="sm" variant="secondary" to={`/payments/receipt?accountId=${item.accountId}`}>Payment</ButtonLink>
      </div>
    </li>
  )
}

const sum = (items: DueItem[]) => addMoney('0', ...items.map((i) => i.balanceAmount))

export default function CollectionsPage() {
  const [view, setView] = useState<'now' | 'week' | 'month'>('now')
  const [editing, setEditing] = useState<DueItem | null>(null)
  const today = todayISO()
  const query = useQuery({ queryKey: ['due-items', today], queryFn: () => getApi().listDueItems({ includeUpcoming: true }) })
  const received = useQuery({ queryKey: ['report', 'collections', today], queryFn: () => getApi().getCollectionsReport({ from: today, to: today }, 'day') })
  return (
    <div>
      <PageHeader title="Collections" subtitle="From the saved instalment schedules" actions={<ButtonLink to="/reports/overdue" size="sm" variant="secondary">Overdue report</ButtonLink>} />
      <Loaded query={query}>
        {(all) => {
          const open = all.filter((i) => i.status !== 'paid')
          const overdue = open.filter((i) => i.overdueDays > 0)
          const dueToday = open.filter((i) => i.dueDate === today)
          const until = addDays(today, view === 'week' ? 7 : 30)
          const later = view === 'now' ? [] : open.filter((i) => i.dueDate > today && i.dueDate <= until)
          const groups = [['Overdue', overdue], ['Due today', dueToday], [`Due by ${formatDate(until)}`, later]] as const
          return (
            <>
              <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-3">
                <Stat label="Due today" value={formatINR(sum(dueToday))} sub={plural(dueToday.length, 'instalment')} />
                <Stat label="Overdue" value={formatINR(sum(overdue))} sub={plural(overdue.length, 'instalment')} tone={overdue.length ? 'danger' : 'default'} />
                <Stat label="Received today" value={formatINR(received.data?.total.collected)} className="max-sm:col-span-2" sub={received.data && plural(received.data.total.receipts, 'payment')} to="/reports/daily" />
              </div>
              <Segmented className="mb-4" label="Show" value={view} onChange={setView} options={[{ id: 'now', label: 'Due now' }, { id: 'week', label: 'Next 7 days' }, { id: 'month', label: 'Next 30 days' }]} />
              <div className="space-y-6">
                {groups.map(([title, items]) => items.length > 0 && (
                  <Card key={title} className="overflow-hidden"><CardHeader title={title} subtitle={`${plural(items.length, 'instalment')}, ${formatINR(sum(items))}`} /><ul className="divide-y divide-border-base border-t border-border-base">{items.map((i) => <DueRow key={i.scheduleItemId} item={i} onFollowUp={() => setEditing(i)} />)}</ul></Card>
                ))}
                {groups.every(([, items]) => items.length === 0) && <Card><EmptyState title={view === 'now' ? 'Nothing is due today' : 'Nothing is due in this period'} description="Accounts without a schedule are not listed here." /></Card>}
              </div>
            </>
          )
        }}
      </Loaded>
      {editing && <FollowUp item={editing} onClose={() => setEditing(null)} />}
    </div>
  )
}
