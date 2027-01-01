import { useState, type FormEvent } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { Calculator, Plus } from 'lucide-react'
import { getApi } from '@/api/provider'
import { ApiError, errorMessage } from '@/api/errors'
import type { CashbookDay, Expense, ExpenseCategory } from '@/domain/types'
import { ReportPage } from '@/features/reports/ReportPage'
import { ReverseDialog } from '@/features/transactions/ReverseDialog'
import { useOfflineAction } from '@/offline/useOfflineAction'
import { formatDate, todayISO } from '@/lib/dates'
import { DIGITAL_METHODS, formatINR, PAYMENT_METHOD_LABELS } from '@/lib/format'
import { newId } from '@/lib/ids'
import { addMoney, d, readAmount } from '@/lib/money'
import type { Sheet } from '@/lib/export'
import { AmountLine } from '@/ui/Amount'
import { Badge } from '@/ui/Badge'
import { Button } from '@/ui/Button'
import { Card, CardBody, CardHeader, Notice, Stat } from '@/ui/Card'
import { Field, Input, MoneyInput, Segmented, Select, Textarea } from '@/ui/Input'
import { Modal } from '@/ui/Modal'
import { PhotoInput } from '@/ui/Photo'
import { EmptyState, Loaded } from '@/ui/States'
import { DataTable, toSheet, type Column } from '@/ui/Table'
import { useToast } from '@/ui/Toast'

const CATEGORIES: ExpenseCategory[] = ['rent', 'salary', 'travel', 'supplies', 'utilities', 'fuel', 'food', 'maintenance', 'other']
const METHODS = (['cash', 'upi', 'bank_transfer', 'other'] as const).map((id) => ({ id, label: PAYMENT_METHOD_LABELS[id] }))
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

function CashDialog({ mode, day, onClose }: { mode: 'opening' | 'count'; day: CashbookDay; onClose: () => void }) {
  const toast = useToast()
  const [amount, setAmount] = useState('')
  const [note, setNote] = useState('')
  const [error, setError] = useState<string>()
  const opening = useOfflineAction('set_opening_cash')
  const count = useOfflineAction('record_cash_count')
  async function save(e: FormEvent) {
    e.preventDefault()
    const value = readAmount(amount)
    if (value === null) return setError('Enter an amount with at most two decimals. Zero is allowed.')
    try {
      const extra = { note: note.trim() || undefined }
      const res = mode === 'opening'
        ? await opening.run({ date: day.date, amount: value, ...extra }, `Opening cash ${formatINR(value)} on ${formatDate(day.date)}`)
        : await count.run({ date: day.date, actualCountedCash: value, ...extra }, `Counted cash ${formatINR(value)} on ${formatDate(day.date)}`)
      if (res.pendingSync) toast.warning('Saved on this device only')
      else toast.success(mode === 'opening' ? 'Opening cash saved' : 'Cash count saved')
      onClose()
    } catch (err) {
      setError(errorMessage(err))
    }
  }
  return (
    <Modal open onClose={onClose} title={mode === 'opening' ? 'Opening cash' : 'Count the cash'}
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button type="submit" form="cash-form" loading={opening.busy || count.busy}>Save</Button></>}>
      <form id="cash-form" onSubmit={(e) => void save(e)} noValidate className="space-y-4">
        <p className="text-sm text-text-secondary">{mode === 'opening' ? `Cash in hand at the start of ${formatDate(day.date)}. Later days carry on from it.` : `Count the notes and coins at the end of ${formatDate(day.date)}. Expected: ${formatINR(day.expectedClosingCash)}.`}</p>
        <Field label="Amount (₹)" htmlFor="cash-amount" required error={error}><MoneyInput id="cash-amount" value={amount} onChange={setAmount} /></Field>
        <Field label="Note" htmlFor="cash-note" hint="Optional"><Input id="cash-note" maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
      </form>
    </Modal>
  )
}

function ExpenseDialog({ date: initial, onClose }: { date: string; onClose: () => void }) {
  const toast = useToast()
  const [id] = useState(() => newId('exp'))
  const [amount, setAmount] = useState('')
  const [date, setDate] = useState(initial > todayISO() ? todayISO() : initial)
  const [category, setCategory] = useState<ExpenseCategory | ''>('')
  const [method, setMethod] = useState<(typeof METHODS)[number]['id']>('cash')
  const [notes, setNotes] = useState('')
  const [files, setFiles] = useState<File[]>([])
  const [errors, setErrors] = useState<Record<string, string>>({})
  const action = useOfflineAction('create_expense')
  async function save(e: FormEvent) {
    e.preventDefault()
    const value = readAmount(amount)
    const found: Record<string, string> = {}
    if (value === null || d(value).lte(0)) found.amount = 'Enter an amount above zero.'
    if (!category) found.category = 'Choose one.'
    if (!date) found.date = 'Choose a date.'
    if (DIGITAL_METHODS.includes(method) && !notes.trim()) found.notes = 'Enter the payment reference.'
    setErrors(found)
    if (Object.keys(found).length || !category) return
    try {
      const res = await action.run({ id, date, amount: value!, category, method, notes: notes.trim() || undefined, attachmentFile: files[0] }, `${cap(category)} expense of ${formatINR(value)}`)
      if (res.pendingSync) toast.warning('Expense saved on this device only')
      else toast.success('Expense recorded')
      onClose()
    } catch (err) {
      setErrors({ ...(err instanceof ApiError ? err.fieldErrors : {}), form: errorMessage(err) })
    }
  }
  return (
    <Modal open onClose={onClose} title="Record an expense" footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button type="submit" form="expense-form" loading={action.busy}>Save expense</Button></>}>
      <form id="expense-form" onSubmit={(e) => void save(e)} noValidate className="space-y-4">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Amount (₹)" htmlFor="exp-amount" required error={errors.amount}><MoneyInput id="exp-amount" value={amount} onChange={setAmount} /></Field>
          <Field label="Date" htmlFor="exp-date" required error={errors.date}><Input id="exp-date" type="date" max={todayISO()} value={date} onChange={(e) => setDate(e.target.value)} /></Field>
        </div>
        <Field label="Category" htmlFor="exp-category" required error={errors.category}><Select id="exp-category" value={category} onChange={(e) => setCategory(e.target.value as ExpenseCategory)}><option value="">Choose…</option>{CATEGORIES.map((c) => <option key={c} value={c}>{cap(c)}</option>)}</Select></Field>
        <div className="space-y-1.5"><p className="text-sm font-medium">Paid by</p><Segmented label="Paid by" value={method} options={METHODS} onChange={setMethod} /></div>
        <Field label="Notes or reference" htmlFor="exp-notes" error={errors.notes}><Textarea id="exp-notes" rows={2} maxLength={1000} value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
        <PhotoInput label="Bill" hint="Optional photo" files={files} onChange={setFiles} />
        {errors.form && <Notice tone="danger">{errors.form}</Notice>}
      </form>
    </Modal>
  )
}

export function expenseColumns(onReverse?: (e: Expense) => void): Column<Expense>[] {
  const cols: Column<Expense>[] = [
    { header: 'Date', type: 'date', value: (e) => e.date },
    { header: 'Category', value: (e) => `${cap(e.category)}${e.reversalOfId ? ' (correction)' : e.reversedById ? ' (reversed)' : ''}`, render: (e) => <span className="inline-flex flex-wrap items-center gap-1.5">{cap(e.category)}{e.reversedById && <Badge tone="warning">Reversed</Badge>}{e.reversalOfId && <Badge>Correction</Badge>}</span> },
    { header: 'Method', value: (e) => PAYMENT_METHOD_LABELS[e.method] },
    { header: 'Notes', value: (e) => e.reversalReason ?? e.notes, render: (e) => (e.notes || e.reversalReason || e.attachment ? <span><span translate="no">{e.reversalReason ?? e.notes}</span> {e.attachment && <a className="no-print text-accent underline" href={e.attachment.url} target="_blank" rel="noreferrer">Bill</a>}</span> : null) },
    { header: 'Amount', type: 'money', value: (e) => (e.reversalOfId ? `-${e.amount}` : e.amount) },
  ]
  if (onReverse) cols.push({ header: '', value: () => null, render: (e) => (e.reversalOfId || e.reversedById ? null : <Button size="sm" variant="ghost" className="no-print" onClick={() => onReverse(e)}>Reverse</Button>) })
  return cols
}

function daySheet(c: CashbookDay): Sheet {
  return {
    title: 'Cash day', columns: [{ header: 'Item', type: 'text' }, { header: 'Amount', type: 'money' }],
    rows: [['Opening cash', c.openingCash], ['Cash received', c.cashReceived], ['Cash disbursed', c.cashDisbursed], ['Expenses paid in cash', c.expensesPaidInCash], ['Corrections', c.otherMovements], ['Expected closing cash', c.expectedClosingCash], ['Counted cash', c.actualCountedCash], ['Difference', c.difference]],
  }
}

export default function CashbookPage() {
  const toast = useToast()
  const [params, setParams] = useSearchParams()
  const [picked, setDate] = useState(params.get('date') ?? todayISO())
  const date = picked || todayISO()
  const [dialog, setDialog] = useState<'opening' | 'count' | 'expense' | null>(() => {
    const asked = params.get('do') // from a shortcut on the dashboard
    return asked === 'expense' || asked === 'count' ? asked : null
  })
  const close = () => {
    setDialog(null)
    if (params.has('do')) setParams({}, { replace: true }) // a reload must not open it again
  }
  const [reversing, setReversing] = useState<Expense | null>(null)
  const query = useQuery({ queryKey: ['cashbook', date], queryFn: () => getApi().getCashbook(date), placeholderData: (p) => p })
  const expenses = useQuery({ queryKey: ['expenses', date], queryFn: () => getApi().listExpenses({ range: { from: date, to: date }, pageSize: 500 }), placeholderData: (p) => p })
  const day = query.data
  return (
    <ReportPage title="Cashbook" about={formatDate(date)} back={{ to: '/dashboard', label: 'Dashboard' }}
      sheets={day && expenses.data && [daySheet(day), toSheet('Expenses', expenseColumns(), expenses.data.items)]}
      filters={
        <div className="no-print mb-4 flex flex-wrap items-end gap-3">
          <Field label="Day" htmlFor="cb-date" className="w-44"><Input id="cb-date" type="date" max={todayISO()} value={picked} onChange={(e) => setDate(e.target.value)} /></Field>
          <Button variant="secondary" disabled={!day} onClick={() => setDialog('opening')}>Opening cash</Button>
          <Button variant="secondary" disabled={!day} icon={<Calculator className="size-4" aria-hidden />} onClick={() => setDialog('count')}>Count cash</Button>
          <Button icon={<Plus className="size-4" aria-hidden />} onClick={() => setDialog('expense')}>Expense</Button>
        </div>
      }>
      <Loaded query={query}>
        {(c) => (
          <div className="space-y-6">
            {!c.openingRecorded && <Notice tone="warning" title="Opening cash is not set">The expected cash starts from zero until you enter what you had in hand.</Notice>}
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <Stat label="Opening" value={formatINR(c.openingCash)} />
              <Stat label="Expected closing" value={formatINR(c.expectedClosingCash)} />
              <Stat label="Counted" value={c.actualCountedCash === null ? 'Not counted' : formatINR(c.actualCountedCash)} />
              <Stat label="Difference" value={c.difference === null ? '—' : c.difference === '0.00' ? 'None' : formatINR(c.difference)} tone={c.difference === null ? 'default' : c.difference === '0.00' ? 'positive' : 'danger'} sub={c.note && <span translate="no">{c.note}</span>} />
            </div>
            <div className="grid items-start gap-6 lg:grid-cols-2">
              <Card><CardHeader title="Cash of the day" subtitle="Notes and coins only. UPI and bank payments are not included." />
                <CardBody className="pt-0 sm:pt-0">
                  <AmountLine label="Opening cash" value={c.openingCash} /><AmountLine label="Received" value={c.cashReceived} /><AmountLine label="Disbursed" value={addMoney('0', d(c.cashDisbursed).neg())} /><AmountLine label="Expenses" value={addMoney('0', d(c.expensesPaidInCash).neg())} />
                  {c.otherMovements !== '0.00' && <AmountLine label="Corrections" value={c.otherMovements} />}
                  <AmountLine label="Expected closing cash" value={c.expectedClosingCash} strong />
                </CardBody>
              </Card>
              <Card className="overflow-hidden"><CardHeader title="Movements" />
                {c.movements.length === 0 ? <EmptyState title="No cash moved on this day" /> : (
                  <ul className="divide-y divide-border-base border-t border-border-base text-sm">
                    {c.movements.map((m) => <li key={m.id} className="flex justify-between gap-3 px-4 py-2.5"><span className="min-w-0">{m.note ?? 'Opening cash'}</span><span className="num shrink-0 font-medium">{m.kind.endsWith('out') ? '−' : ''}{formatINR(m.amount)}</span></li>)}
                  </ul>
                )}
              </Card>
            </div>
            <Card className="overflow-hidden"><CardHeader title="Expenses" subtitle="Business costs, kept apart from customer accounts" />
              <Loaded query={expenses}>{(x) => <DataTable caption="Expenses" columns={expenseColumns(setReversing)} rows={x.items} rowKey={(e) => e.id} empty={<EmptyState title="No expenses on this day" />} />}</Loaded>
            </Card>
          </div>
        )}
      </Loaded>
      {day && (dialog === 'opening' || dialog === 'count') && <CashDialog mode={dialog} day={day} onClose={close} />}
      {dialog === 'expense' && <ExpenseDialog date={date} onClose={close} />}
      {reversing && <ReverseDialog what="expense" entry={{ amount: reversing.amount, date: reversing.date, label: cap(reversing.category) }} onClose={() => setReversing(null)} submit={(i) => getApi().reverseExpense(reversing.id, i)} onDone={() => { setReversing(null); toast.success('Expense reversed') }} />}
    </ReportPage>
  )
}
