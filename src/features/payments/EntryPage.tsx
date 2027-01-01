import { useState, type FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useMutation, useQuery } from '@tanstack/react-query'
import { CalendarClock, Receipt } from 'lucide-react'
import { getApi } from '@/api/provider'
import { ApiError, errorMessage } from '@/api/errors'
import type { AccountSummary, PaymentMethod, Transaction } from '@/domain/types'
import { PostDialog } from '@/features/accounts/InterestPanel'
import { CustomerPicker } from '@/features/customers/CustomerPicker'
import { useOfflineAction } from '@/offline/useOfflineAction'
import { todayISO } from '@/lib/dates'
import { DIGITAL_METHODS, FINANCE_TYPE_LABELS, formatINR, PAYMENT_METHOD_LABELS } from '@/lib/format'
import { newId } from '@/lib/ids'
import { d, readAmount } from '@/lib/money'
import { OutstandingView } from '@/ui/Amount'
import { Badge, StatusBadge } from '@/ui/Badge'
import { Button, ButtonLink } from '@/ui/Button'
import { Card, CardBody, Notice, PageHeader } from '@/ui/Card'
import { Field, Input, MoneyInput, Segmented, Textarea } from '@/ui/Input'
import { ConfirmDialog } from '@/ui/Modal'
import { ErrorState, LoadingState } from '@/ui/States'
import { AllocationEditor } from './AllocationEditor'
import { allocationProblem, COMPONENTS, EMPTY_ALLOCATION, toAllocationLines, usePaymentSplit, type Owed } from './allocation'

type Kind = 'receipt' | 'disbursement' | 'adjustment'

const TEXT = {
  receipt: { title: 'Record a payment', amount: 'Amount received (₹)', save: 'Save payment', done: 'Payment recorded', noun: 'Payment', split: 'What the payment is for' },
  disbursement: { title: 'Record a disbursement', amount: 'Amount given (₹)', save: 'Save disbursement', done: 'Disbursement recorded', noun: 'Disbursement', split: '' },
  adjustment: { title: 'Add a charge', amount: 'Amount charged (₹)', save: 'Add charge', done: 'Charge added', noun: 'Charge', split: 'What is being charged' },
} as const

const METHODS = (['cash', 'upi', 'bank_transfer', 'other'] as const).map((id) => ({ id, label: PAYMENT_METHOD_LABELS[id] }))
const RECEIVED = METHODS.filter((m) => m.id !== 'bank_transfer')
const isOpen = (a: AccountSummary) => a.status !== 'closed' && a.status !== 'cancelled'

function EntryForm({ kind, account, owed, onAnother }: { kind: Kind; account: AccountSummary; owed: Owed; onAnother: () => void }) {
  const t = TEXT[kind]
  // One ID per form: a second tap or a retry after a lost answer is the same entry.
  const [id] = useState(() => newId('txn'))
  const [amount, setAmount] = useState(kind === 'disbursement' && !account.hasEntries ? account.disbursedAmount : '')
  const [date, setDate] = useState(todayISO())
  const [method, setMethod] = useState<(typeof METHODS)[number]['id']>('cash')
  const [reference, setReference] = useState('')
  const [notes, setNotes] = useState('')
  const [charge, setCharge] = useState(EMPTY_ALLOCATION)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [failure, setFailure] = useState<string | null>(null)
  const [duplicate, setDuplicate] = useState<string | null>(null)
  const [saved, setSaved] = useState<Transaction | 'waiting' | null>(null)
  const action = useOfflineAction('create_transaction')
  const value = readAmount(amount)
  const payment = usePaymentSplit(value, owed)
  const [allocation, setAllocation] = kind === 'receipt' ? [payment.split, payment.change] : [charge, setCharge]
  const message = kind === 'receipt' && method === 'other'

  async function save(confirmDuplicate: boolean) {
    setFailure(null)
    try {
      const input = {
        id, customerId: account.customerId, accountId: account.id, type: kind, amount: value!, date,
        method: kind === 'adjustment' ? 'non_cash' as const : method, reference: message ? undefined : reference.trim() || undefined, notes: notes.trim() || undefined,
        allocation: kind === 'disbursement' ? undefined : toAllocationLines(allocation), confirmDuplicate: confirmDuplicate || undefined,
      }
      const res = await action.run(input, `${t.noun} of ${formatINR(value)} · ${account.customerName} · ${FINANCE_TYPE_LABELS[account.financeType]}`)
      setSaved(res.pendingSync ? 'waiting' : res.data)
      window.scrollTo(0, 0)
    } catch (err) {
      if (err instanceof ApiError && err.kind === 'conflict' && !confirmDuplicate && err.message.startsWith('Possible duplicate')) return setDuplicate(err.message)
      setErrors(err instanceof ApiError ? err.fieldErrors ?? {} : {})
      setFailure(errorMessage(err))
    }
    setDuplicate(null)
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault()
    const found: Record<string, string> = {}
    if (value === null || d(value).lte(0)) found.amount = 'Enter an amount above zero, with at most two decimals.'
    if (!date) found.date = 'Choose a date.'
    if (kind !== 'disbursement') {
      const problem = allocationProblem(value, allocation)
      if (problem) found.allocation = problem
    }
    if (kind === 'adjustment' && !notes.trim()) found.notes = 'Explain what this charge is for.'
    if (kind !== 'adjustment' && DIGITAL_METHODS.includes(method) && !reference.trim()) found.reference = 'Enter the UPI or bank reference.'
    setErrors(found)
    if (Object.keys(found).length === 0) void save(false)
  }

  if (saved) {
    const waiting = saved === 'waiting'
    return (
      <Card>
        <CardBody className="space-y-4">
          <Notice tone={waiting ? 'warning' : 'success'} title={waiting ? `${t.noun} saved on this device only` : t.done}>
            {waiting
              ? 'The server cannot be reached. The entry is sent automatically when the connection returns. Do not enter it again. A receipt is available after that.'
              : <><span className="num">{formatINR(saved.amount)}</span> · {account.customerName} · {saved.receiptNo}</>}
          </Notice>
          <div className="flex flex-wrap gap-2">
            {!waiting && <ButtonLink to={`/receipts/${saved.id}`} icon={<Receipt className="size-4" aria-hidden />}>Open receipt</ButtonLink>}
            <ButtonLink to={`/accounts/${account.id}`} variant="secondary">Account</ButtonLink>
            {kind === 'receipt' && <ButtonLink to="/" variant="secondary" icon={<CalendarClock className="size-4" aria-hidden />}>Collection</ButtonLink>}
            <Button variant="ghost" onClick={onAnother}>Record another</Button>
          </div>
        </CardBody>
      </Card>
    )
  }

  return (
    <>
      <Card>
        <CardBody>
          <form onSubmit={onSubmit} noValidate className="space-y-5">
            <div className="grid items-start gap-4 sm:grid-cols-2">
              <Field label={t.amount} htmlFor="amount" required error={errors.amount}
                hint={kind === 'disbursement' ? 'All of it becomes principal.' : kind === 'adjustment' ? 'No money moves. The balance goes up.' : 'Part payments are fine.'}>
                <MoneyInput id="amount" value={amount} onChange={(v) => { setAmount(v); payment.refill() }} placeholder="0.00" className="text-xl! font-semibold" />
              </Field>
              <Field label="Date" htmlFor="date" required error={errors.date}><Input id="date" type="date" max={todayISO()} min={account.startDate} value={date} onChange={(e) => setDate(e.target.value)} /></Field>
            </div>
            {kind !== 'disbursement' && (
              <AllocationEditor
                title={t.split} amount={value} value={allocation} onChange={setAllocation} error={errors.allocation}
                outstanding={kind === 'receipt' ? account.outstanding : undefined} parts={kind === 'receipt' ? COMPONENTS : ['interest', 'other']}
              />
            )}
            {errors.allocation && <p role="alert" className="text-sm font-medium text-error">{errors.allocation}</p>}
            {kind !== 'adjustment' && (
              <div className="grid items-start gap-4 sm:grid-cols-2">
                <div className="space-y-1.5"><p className="text-sm font-medium">Paid by</p><Segmented label="Paid by" value={method} options={kind === 'receipt' ? RECEIVED : METHODS} onChange={setMethod} /></div>
                {method !== 'cash' && !message && (
                  <Field label="Reference" htmlFor="reference" required={DIGITAL_METHODS.includes(method as PaymentMethod)} error={errors.reference} hint="UPI or bank reference number">
                    <Input id="reference" value={reference} onChange={(e) => setReference(e.target.value)} maxLength={120} />
                  </Field>
                )}
              </div>
            )}
            <Field label={kind === 'adjustment' ? 'Reason' : message ? 'Message' : 'Notes'} htmlFor="notes" required={kind === 'adjustment'} error={errors.notes} hint={kind === 'adjustment' ? 'Shown on the receipt and in the ledger' : message ? 'Optional. Write anything, such as who brought the money.' : 'Optional'}>
              <Textarea id="notes" rows={2} maxLength={1000} value={notes} onChange={(e) => setNotes(e.target.value)} />
            </Field>
            {failure && <Notice tone="danger" title="Not saved">{failure}</Notice>}
            <div className="flex flex-wrap gap-2">
              <Button type="submit" size="lg" className="max-sm:flex-1" loading={action.busy}>{t.save}{value !== null && d(value).gt(0) && <span className="num">{formatINR(value)}</span>}</Button>
              <ButtonLink to={`/accounts/${account.id}`} size="lg" variant="secondary">Cancel</ButtonLink>
            </div>
          </form>
        </CardBody>
      </Card>
      <ConfirmDialog open={!!duplicate} onClose={() => setDuplicate(null)} onConfirm={() => void save(true)} loading={action.busy} title="Is this a second payment?" confirmLabel="Yes, record both">
        <p>{duplicate}</p>
      </ConfirmDialog>
    </>
  )
}

/** Interest must be posted before a payment can cover it. Doing it here keeps the operator on the page. */
function UnpostedInterest({ account }: { account: AccountSummary }) {
  const calc = useMutation({ mutationFn: () => getApi().getInterest(account.id, todayISO()) })
  return (
    <div className="mt-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-lg bg-warning-soft px-3 py-2.5">
      <p className="min-w-0 flex-1 basis-56 text-[0.8125rem] text-warning"><strong className="num">{formatINR(account.unpostedInterest)}</strong> of interest is calculated but not posted. Post it first if this payment covers it.</p>
      <Button size="sm" variant="secondary" loading={calc.isPending} onClick={() => calc.mutate()}>Post interest…</Button>
      {calc.error && <p role="alert" className="w-full text-xs text-error">{errorMessage(calc.error)}</p>}
      {calc.data && <PostDialog account={account} calc={calc.data} onClose={() => calc.reset()} />}
    </div>
  )
}

export default function EntryPage({ kind }: { kind: Kind }) {
  const [params, setParams] = useSearchParams()
  const accountId = params.get('accountId')
  const customerId = params.get('customerId')
  const [round, setRound] = useState(0)

  const account = useQuery({ queryKey: ['account', accountId], queryFn: () => getApi().getAccount(accountId!), enabled: !!accountId })
  const customer = useQuery({ queryKey: ['customer', customerId], queryFn: () => getApi().getCustomer(customerId!), enabled: !!customerId && !accountId })
  const collect = useQuery({ queryKey: ['collect'], queryFn: () => getApi().getCollectionList(), enabled: kind === 'receipt' })
  const open = collect.data?.rows.find((r) => r.accountId === accountId)?.open
  const choices = customer.data?.accounts.filter(isOpen) ?? []

  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title={TEXT[kind].title} back={accountId ? { to: `/accounts/${accountId}`, label: 'Account' } : { to: '/', label: 'Collection' }} />
      {accountId ? (
        account.error ? <ErrorState message={errorMessage(account.error)} onRetry={() => void account.refetch()} />
        : !account.data ? <LoadingState />
        : !isOpen(account.data) ? <Notice tone="warning" title={`This account is ${account.data.status}`}>Nothing more can be entered. <Link className="underline" to={`/accounts/${accountId}`}>Open the account</Link></Notice>
        : (
          <div className="space-y-4">
            <Card><CardBody>
              <div className="mb-3 flex flex-wrap items-center gap-2">
                <p className="font-semibold">{account.data.customerName}</p><Badge tone="accent">{FINANCE_TYPE_LABELS[account.data.financeType]}</Badge><StatusBadge status={account.data.status} />
                <button type="button" className="ml-auto min-h-8 text-sm font-medium text-accent underline" onClick={() => setParams({})}>Change</button>
              </div>
              <OutstandingView outstanding={account.data.outstanding} />
              {account.data.unpostedInterest && account.data.unpostedInterest !== '0.00' && kind === 'receipt' && <UnpostedInterest account={account.data} />}
            </CardBody></Card>
            <EntryForm key={round} kind={kind} account={account.data} owed={open?.length ? open : [account.data.outstanding]} onAnother={() => { setRound(round + 1); setParams({}) }} />
          </div>
        )
      ) : customerId ? (
        customer.error ? <ErrorState message={errorMessage(customer.error)} onRetry={() => void customer.refetch()} /> : !customer.data ? <LoadingState /> : (
          <Card>
            <CardBody>
              <p className="mb-3 text-sm">Which account of <strong>{customer.data.name}</strong>? <button type="button" className="min-h-8 font-medium text-accent underline" onClick={() => setParams({})}>Another customer</button></p>
              {choices.length === 0 ? <Notice tone="warning">This customer has no open account.</Notice> : (
                <ul className="space-y-2">
                  {choices.map((a) => (
                    <li key={a.id}>
                      <button type="button" onClick={() => setParams({ accountId: a.id })} className="flex min-h-12 w-full items-center justify-between gap-3 rounded-lg border border-border-base px-4 py-2 text-left hover:border-border-strong hover:bg-surface-hover">
                        <span className="flex items-center gap-2 text-sm font-medium">{FINANCE_TYPE_LABELS[a.financeType]} <StatusBadge status={a.status} /></span>
                        <span className="num text-sm">{formatINR(a.outstanding.total)}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </CardBody>
          </Card>
        )
      ) : (
        <Card><CardBody>
          <CustomerPicker onPick={(c) => {
            const open = c.accounts.filter(isOpen)
            setParams(open.length === 1 ? { accountId: open[0]!.id } : { customerId: c.id })
          }} />
        </CardBody></Card>
      )}
    </div>
  )
}
