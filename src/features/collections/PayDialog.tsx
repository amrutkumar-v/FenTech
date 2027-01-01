import { useState } from 'react'
import { Link } from 'react-router-dom'
import { CheckCircle2, CloudUpload } from 'lucide-react'
import { ApiError, errorMessage } from '@/api/errors'
import type { CollectionRow, Transaction } from '@/domain/types'
import { AllocationEditor } from '@/features/payments/AllocationEditor'
import { allocationProblem, COMPONENTS, toAllocationLines, usePaymentSplit } from '@/features/payments/allocation'
import { useOfflineAction } from '@/offline/useOfflineAction'
import { todayISO } from '@/lib/dates'
import { DIGITAL_METHODS, FINANCE_TYPE_LABELS, formatINR, PAYMENT_METHOD_LABELS } from '@/lib/format'
import { newId } from '@/lib/ids'
import { d, readAmount, subMoney } from '@/lib/money'
import { Button, ButtonLink } from '@/ui/Button'
import { Notice } from '@/ui/Card'
import { Choices, Field, Input, MoneyInput, Textarea } from '@/ui/Input'
import { Modal } from '@/ui/Modal'

const METHODS = (['cash', 'upi', 'other'] as const).map((id) => ({ id, label: PAYMENT_METHOD_LABELS[id] }))

/** Money received from one person: see the amount, press Save. The split is filled in and can be changed. */
export function PayDialog({ row, onClose }: { row: CollectionRow; onClose: () => void }) {
  // One ID per form: a second tap or a retry after a lost answer is the same entry.
  const [id] = useState(() => newId('txn'))
  const usual = d(row.dueNow).gt(0) ? row.dueNow : row.next?.amount ?? row.outstanding.total
  const [amount, setAmount] = useState(usual.replace(/\.00$/, ''))
  const [method, setMethod] = useState<(typeof METHODS)[number]['id']>('cash')
  const [reference, setReference] = useState('')
  const [message, setMessage] = useState('')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [failure, setFailure] = useState<string | null>(null)
  const [duplicate, setDuplicate] = useState(false)
  const [saved, setSaved] = useState<Transaction | 'waiting' | null>(null)
  const action = useOfflineAction('create_transaction')
  const value = readAmount(amount)
  const { split, change, refill } = usePaymentSplit(value, row.open)
  const lines = toAllocationLines(split)
  const problem = allocationProblem(value, split)
  // Other dues beyond what is owed do not make the loan smaller.
  const left = lines.reduce((rest, l) => subMoney(rest, d(l.amount).gt(row.outstanding[l.component]) ? row.outstanding[l.component] : l.amount), row.outstanding.total)
  const setTotal = (v: string) => { setAmount(v); refill(); setErrors({}) }

  const quick = [
    row.next && { label: 'One instalment', value: row.next.amount },
    d(row.dueNow).gt(0) && row.dueNow !== row.next?.amount && { label: 'All due till today', value: row.dueNow },
    { label: 'Everything left', value: row.outstanding.total },
  ].filter((q) => !!q)

  async function save(confirmDuplicate: boolean) {
    const found: Record<string, string> = {}
    if (value === null || d(value).lte(0)) found.amount = 'Enter the amount received.'
    else if (problem) found.split = problem
    else {
      const over = COMPONENTS.find((c) => c !== 'other' && d(lines.find((l) => l.component === c)?.amount ?? '0').gt(row.outstanding[c]))
      if (over) found.split = over === 'principal' ? `Only ${formatINR(row.outstanding.principal)} of principal is left.` : `Only ${formatINR(row.outstanding.interest)} of interest is left.`
    }
    const digital = DIGITAL_METHODS.includes(method)
    if (digital && !reference.trim()) found.reference = 'Enter the UPI or bank reference.'
    setErrors(found)
    setFailure(null)
    if (Object.keys(found).length > 0) return
    try {
      const res = await action.run({
        id, customerId: row.customerId, accountId: row.accountId, type: 'receipt', amount: value!, date: todayISO(), method,
        reference: digital ? reference.trim() : undefined, notes: method === 'other' ? message.trim() || undefined : undefined, allocation: lines, confirmDuplicate: confirmDuplicate || undefined,
      }, `Payment of ${formatINR(value)} · ${row.customerName} · ${FINANCE_TYPE_LABELS[row.financeType]}`)
      setSaved(res.pendingSync ? 'waiting' : res.data)
    } catch (err) {
      if (err instanceof ApiError && err.kind === 'conflict' && !confirmDuplicate && err.message.startsWith('Possible duplicate')) return setDuplicate(true)
      setFailure(errorMessage(err))
    }
    setDuplicate(false)
  }

  if (saved) {
    const waiting = saved === 'waiting'
    const Icon = waiting ? CloudUpload : CheckCircle2
    return (
      <Modal open onClose={onClose} title={<span translate="no">{row.customerName}</span>} footer={<>{!waiting && <ButtonLink to={`/receipts/${saved.id}`} variant="secondary" size="lg">Receipt</ButtonLink>}<Button size="lg" onClick={onClose}>Done</Button></>}>
        <div className="py-4 text-center" role="status">
          <Icon className={`mx-auto size-14 ${waiting ? 'text-warning' : 'text-success'}`} aria-hidden />
          <p className="num mt-3 text-3xl font-semibold tracking-tight">{formatINR(value)}</p>
          <p className="mt-1 font-medium">{waiting ? 'Saved on this device only' : 'Payment saved'}</p>
          {waiting ? <p className="mt-2 text-sm text-text-secondary">It is sent when the connection returns. Do not enter it again.</p>
            : <p className="mt-2 text-text-secondary">{d(left).isZero() ? 'Everything is paid.' : `Left to pay: ${formatINR(left)}`}</p>}
        </div>
      </Modal>
    )
  }

  return (
    <Modal
      open onClose={action.busy ? undefined : onClose} title={<span translate="no">{row.customerName}</span>}
      footer={duplicate
        ? <><Button variant="secondary" size="lg" onClick={() => setDuplicate(false)}>No, go back</Button><Button size="lg" loading={action.busy} onClick={() => void save(true)}>Yes, save both</Button></>
        : <><Button variant="secondary" size="lg" onClick={onClose} disabled={action.busy}>Cancel</Button><Button size="lg" loading={action.busy} onClick={() => void save(false)}>Save payment</Button></>}
    >
      {duplicate ? (
        <Notice tone="warning" title="Did this person pay twice today?">{formatINR(value)} from this person is already saved today. Save it again only if it is a second payment.</Notice>
      ) : (
        <form className="space-y-5" onSubmit={(e) => { e.preventDefault(); void save(false) }} noValidate>
          <Field label="Money received (₹)" htmlFor="pay-amount" error={errors.amount}>
            <MoneyInput id="pay-amount" value={amount} onChange={setTotal} className="py-3! text-3xl! font-semibold" />
          </Field>
          <div className="flex flex-wrap gap-2">
            {quick.map((q) => <button key={q.label} type="button" onClick={() => setTotal(q.value.replace(/\.00$/, ''))} className={`min-h-11 rounded-lg border px-3 text-left text-sm ${value !== null && d(value).eq(q.value) ? 'border-accent bg-accent-soft text-accent' : 'border-border-base text-text-secondary hover:bg-surface-hover'}`}><span className="block text-xs">{q.label}</span><span className="num font-semibold">{formatINR(q.value)}</span></button>)}
          </div>
          <div>
            <AllocationEditor title="What the payment is for" amount={value} value={split} onChange={(v) => { change(v); setErrors({}) }} outstanding={row.outstanding} parts={COMPONENTS} error={errors.split} />
            {errors.split && <p role="alert" className="mt-1.5 text-sm font-medium text-error">{errors.split}</p>}
          </div>
          <Choices label="Paid by" value={method} options={METHODS} onChange={setMethod} />
          {DIGITAL_METHODS.includes(method) && <Field label="Reference" htmlFor="pay-reference" required error={errors.reference} hint="UPI or bank reference number"><Input id="pay-reference" maxLength={120} value={reference} onChange={(e) => setReference(e.target.value)} /></Field>}
          {method === 'other' && <Field label="Message" htmlFor="pay-message" hint="Optional. Write anything, such as who brought the money."><Textarea id="pay-message" rows={2} maxLength={1000} value={message} onChange={(e) => setMessage(e.target.value)} /></Field>}
          {!problem && <p className="flex justify-between gap-3 rounded-xl bg-surface-sunken px-4 py-3 text-sm font-medium"><span>Left to pay after this</span><span className="num">{formatINR(left)}</span></p>}
          {failure && <Notice tone="danger" title="Not saved">{failure}</Notice>}
          <p className="text-sm"><Link to={`/payments/receipt?accountId=${row.accountId}`} className="inline-flex min-h-8 items-center text-accent underline">Paid on another day</Link></p>
          <button type="submit" hidden />
        </form>
      )}
    </Modal>
  )
}
