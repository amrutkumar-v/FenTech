import { useState, type FormEvent, type ReactNode } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { FileText, Gem, HandCoins } from 'lucide-react'
import { getApi } from '@/api/provider'
import { ApiError, errorMessage } from '@/api/errors'
import type { GiveLoanInput } from '@/api/contracts'
import type { CustomerDetail } from '@/domain/types'
import { CustomerPicker } from '@/features/customers/CustomerPicker'
import { isISODate } from '@/finance/calendar'
import { fromPaise, periodBoundary, planLoan, toPaise } from '@/finance/engine'
import { useOfflineAction } from '@/offline/useOfflineAction'
import { formatDate, todayISO } from '@/lib/dates'
import { DIGITAL_METHODS, FINANCE_TYPE_LABELS, formatINR, PAYMENT_METHOD_LABELS, plural } from '@/lib/format'
import { newId } from '@/lib/ids'
import { d, readAmount } from '@/lib/money'
import { Button, ButtonLink } from '@/ui/Button'
import { Card, CardBody, Notice, PageHeader } from '@/ui/Card'
import { Choices, Field, Input, MoneyInput } from '@/ui/Input'
import { PhotoInput } from '@/ui/Photo'
import { Loaded } from '@/ui/States'
import { useToast } from '@/ui/Toast'

type Security = GiveLoanInput['financeType']
const SECURITY = [
  { id: 'gold', label: FINANCE_TYPE_LABELS.gold, icon: <Gem className="size-5" aria-hidden /> },
  { id: 'papers', label: FINANCE_TYPE_LABELS.papers, icon: <FileText className="size-5" aria-hidden /> },
  { id: 'free_hand', label: FINANCE_TYPE_LABELS.free_hand, icon: <HandCoins className="size-5" aria-hidden /> },
] as const satisfies readonly { id: Security; label: string; icon: ReactNode }[]
const METHODS = (['cash', 'upi', 'bank_transfer'] as const).map((id) => ({ id, label: PAYMENT_METHOD_LABELS[id] }))

/** The plan in plain words, the way it would be explained across a table. */
function Explanation({ principal, percent, per, frequency, count, plan }: { principal: string; percent: string; per: 'loan' | 'period'; frequency: 'weekly' | 'monthly'; count: number; plan: ReturnType<typeof planLoan> }) {
  const weekly = frequency === 'weekly'
  const first = plan.lines[0]!
  const last = plan.lines.at(-1)!
  const sum = (l: typeof first) => fromPaise(l.principal + l.interest)
  const row = 'flex items-baseline justify-between gap-4'
  return (
    <section aria-label="What this means" className="dark rounded-2xl border border-border-base bg-surface-raised p-5 text-text-primary shadow-card">
      <p className="text-sm text-text-secondary">{weekly ? 'To collect every week' : 'To collect every month'}</p>
      <p className="num mt-1 text-4xl font-semibold tracking-tight">{formatINR(sum(first))}</p>
      <p className="mt-1 text-text-secondary">{weekly ? plural(count, 'week') : plural(count, 'month')}, {formatDate(first.dueDate)} – {formatDate(last.dueDate)}</p>
      {sum(last) !== sum(first) && <p className="mt-1 text-sm text-text-secondary">Last time: {formatINR(sum(last))}</p>}
      <div className="mt-4 space-y-2 border-t border-border-base pt-4">
        <p className={row}><span>You give</span><span className="num font-medium">{formatINR(principal)}</span></p>
        <p className={row}><span>Interest{plan.interest > 0 && <span className="text-sm text-text-muted"> {per === 'period' ? `${percent}% × ${count}` : `${percent}% once`}</span>}</span><span className="num font-medium">{formatINR(fromPaise(plan.interest))}</span></p>
        <p className={`${row} border-t border-border-base pt-2 text-lg font-semibold`}><span>You get back</span><span className="num">{formatINR(fromPaise(plan.total))}</span></p>
      </div>
      {plan.interest > 0 && <p className="mt-3 text-xs text-text-muted">The whole interest is added on the first day. It does not change if the person pays early or late.</p>}
    </section>
  )
}

function GiveForm({ customer }: { customer: CustomerDetail }) {
  const navigate = useNavigate()
  const toast = useToast()
  const [ids] = useState(() => ({ account: newId('acc'), collateral: newId('col') }))
  const [amount, setAmount] = useState('')
  const [security, setSecurity] = useState<Security | ''>('')
  const [item, setItem] = useState('')
  const [photos, setPhotos] = useState<File[]>([])
  const [frequency, setFrequency] = useState<'weekly' | 'monthly' | ''>('')
  const [count, setCount] = useState('')
  const [percent, setPercent] = useState('')
  const [per, setPer] = useState<'loan' | 'period' | ''>('')
  const [start, setStart] = useState(todayISO())
  const [firstDue, setFirstDue] = useState('') // empty: one week or month after the start
  const [method, setMethod] = useState<(typeof METHODS)[number]['id']>('cash')
  const [reference, setReference] = useState('')
  const [tried, setTried] = useState(false)
  const [refused, setRefused] = useState<Record<string, string>>({}) // by the server
  const [failure, setFailure] = useState<string | null>(null)
  const action = useOfflineAction('give_loan')

  const existing = customer.accounts.find((a) => a.financeType === security && a.status !== 'cancelled')
  const backed = security === 'gold' || security === 'papers'
  const weekly = frequency === 'weekly'
  const principal = readAmount(amount)
  const times = /^\d{1,3}$/.test(count.trim()) ? Number(count) : 0
  const rate = /^\d{1,3}(\.\d{1,3})?$/.test(percent.trim()) ? percent.trim() : null
  const free = rate !== null && Number(rate) === 0
  const firstDueDate = firstDue || (frequency && isISODate(start) ? periodBoundary(start, weekly ? 'per_week' : 'per_month', 1) : '')

  let plan: ReturnType<typeof planLoan> | null = null
  let planProblem = ''
  if (principal !== null && d(principal).gt(0) && frequency && times >= 1 && times <= 520 && rate !== null && (per || free) && isISODate(firstDueDate)) {
    try {
      plan = planLoan({ principal: toPaise(principal), percent: rate, per: per || 'loan', frequency, count: times, firstDueDate })
    } catch (err) {
      planProblem = errorMessage(err)
    }
  }

  const digital = DIGITAL_METHODS.includes(method)
  const found: Record<string, string> = {}
  if (principal === null || d(principal).lte(0)) found.principal = 'Enter how much money you give.'
  if (!security) found.financeType = 'Choose one.'
  if (backed && !item.trim()) found['collateral.description'] = 'Write what you keep.'
  if (backed && photos.length === 0) found['collateral.photos'] = 'Add at least one photo.'
  if (!frequency) found.frequency = 'Choose one.'
  if (times < 1 || times > 520) found.count = 'Enter a number, such as 10.'
  else if (planProblem) found.count = planProblem
  if (rate === null) found.percent = 'Enter a number, such as 2. Enter 0 for no interest.'
  else if (!free && !per) found.per = 'Choose one.'
  if (!isISODate(start) || start > todayISO()) found.startDate = 'Choose today or an earlier day.'
  if (isISODate(start) && isISODate(firstDueDate) && firstDueDate < start) found.firstDueDate = 'It cannot be before the day you give the money.'
  if (digital && !reference.trim()) found.reference = 'Enter the UPI or bank reference.'
  // A message disappears as soon as its answer is right.
  const errors = tried ? { ...refused, ...found } : {}

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    setTried(true)
    setRefused({})
    setFailure(null)
    if (Object.keys(found).length > 0 || !plan || !security || !frequency) {
      requestAnimationFrame(() => document.querySelector('main [role="alert"]')?.scrollIntoView({ block: 'center' }))
      return
    }
    try {
      const res = await action.run({
        id: ids.account, customerId: customer.id, financeType: security, principal: principal!, percent: rate!, per: per || 'loan', frequency, count: times, startDate: start, firstDueDate,
        method, reference: digital ? reference.trim() : undefined, expectedTotal: fromPaise(plan.total),
        collateral: backed ? { id: ids.collateral, description: item.trim(), photoFiles: photos } : undefined,
      }, `${FINANCE_TYPE_LABELS[security]} account for ${customer.name}, ${formatINR(principal)}`)
      if (res.pendingSync) toast.warning('Saved on this device only', 'It is sent when the connection returns.')
      else toast.success('Saved')
      navigate(res.pendingSync ? `/customers/${customer.id}` : `/accounts/${res.data.id}`)
    } catch (err) {
      setRefused(err instanceof ApiError ? err.fieldErrors ?? {} : {})
      setFailure(errorMessage(err))
    }
  }

  const big = 'min-h-13 text-xl! font-semibold'
  return (
    <form onSubmit={(e) => void onSubmit(e)} noValidate className="space-y-4">
      <Card><CardBody className="space-y-5">
        <Field label="How much money? (₹)" htmlFor="principal" error={errors.principal}><MoneyInput id="principal" value={amount} onChange={setAmount} className="py-3! text-3xl! font-semibold" /></Field>
        <Choices label="What do you keep as security?" value={security} options={SECURITY} onChange={setSecurity} error={errors.financeType} />
        {existing && <Notice tone="danger" title={`${customer.name} already has this type of account`}>One account per finance type is allowed. <Link className="underline" to={`/accounts/${existing.id}`}>Open the existing account</Link></Notice>}
        {backed && !existing && (
          <>
            <Field label="What is it?" htmlFor="item" error={errors['collateral.description']}><Input id="item" className="min-h-12" maxLength={1000} placeholder={security === 'gold' ? 'e.g. Necklace, 22 carat, 40 g' : 'e.g. House papers'} value={item} onChange={(e) => setItem(e.target.value)} /></Field>
            <PhotoInput label="Photo of it" multiple files={photos} onChange={setPhotos} error={errors['collateral.photos']} />
          </>
        )}
      </CardBody></Card>

      <Card><CardBody className="space-y-5">
        <Choices label="Weekly or monthly account?" value={frequency} options={[{ id: 'weekly', label: 'Weekly' }, { id: 'monthly', label: 'Monthly' }]} onChange={setFrequency} error={errors.frequency} />
        <div className="grid grid-cols-2 items-start gap-4">
          <Field label={frequency === 'monthly' ? 'How many months?' : frequency === 'weekly' ? 'How many weeks?' : 'How many times?'} htmlFor="count" error={errors.count}><Input id="count" inputMode="numeric" autoComplete="off" className={big} value={count} onChange={(e) => setCount(e.target.value)} /></Field>
          <Field label="Interest (%)" htmlFor="percent" error={errors.percent}><Input id="percent" inputMode="decimal" autoComplete="off" className={big} value={percent} onChange={(e) => setPercent(e.target.value)} /></Field>
        </div>
        {!free && <Choices label="The interest is for" value={per} options={[{ id: 'period', label: frequency === 'monthly' ? 'Every month' : frequency === 'weekly' ? 'Every week' : 'Each time' }, { id: 'loan', label: 'The whole loan, once' }]} onChange={setPer} error={errors.per} />}
      </CardBody></Card>

      {plan && frequency && principal && rate !== null && <Explanation principal={principal} percent={rate} per={per || 'loan'} frequency={frequency} count={times} plan={plan} />}
      {planProblem && <Notice tone="warning">{planProblem}</Notice>}

      <Card><CardBody className="space-y-5">
        <div className="grid items-start gap-4 sm:grid-cols-2">
          <Field label="Money given on" htmlFor="start" error={errors.startDate}><Input id="start" type="date" className="min-h-12" max={todayISO()} value={start} onChange={(e) => setStart(e.target.value)} /></Field>
          <Field label="First collection on" htmlFor="first-due" error={errors.firstDueDate}><Input id="first-due" type="date" className="min-h-12" min={start} value={firstDueDate} onChange={(e) => setFirstDue(e.target.value)} /></Field>
        </div>
        <Choices label="Given by" value={method} options={METHODS} onChange={setMethod} />
        {digital && <Field label="Reference" htmlFor="reference" required error={errors.reference} hint="UPI or bank reference number"><Input id="reference" maxLength={120} value={reference} onChange={(e) => setReference(e.target.value)} /></Field>}
      </CardBody></Card>

      {failure && <Notice tone="danger" title="Not saved">{failure}</Notice>}
      <div className="flex gap-2">
        <Button type="submit" size="lg" className="min-h-13 flex-1" loading={action.busy} disabled={!!existing} icon={<HandCoins className="size-5" aria-hidden />}>Give money</Button>
        <ButtonLink to={`/customers/${customer.id}`} size="lg" variant="secondary" className="min-h-13">Cancel</ButtonLink>
      </div>
      <p className="text-center text-sm text-text-muted"><Link className="inline-flex min-h-10 items-center underline" to={`/accounts/new/detailed?customerId=${customer.id}`}>Other kinds of loan: detailed form</Link></p>
    </form>
  )
}

export default function GiveMoneyPage() {
  const [params, setParams] = useSearchParams()
  const customerId = params.get('customerId')
  const query = useQuery({ queryKey: ['customer', customerId], queryFn: () => getApi().getCustomer(customerId!), enabled: !!customerId })
  return (
    <div className="mx-auto max-w-xl">
      <PageHeader title="Give money" subtitle={query.data && <span translate="no">{query.data.name}</span>} back={customerId ? { to: `/customers/${customerId}`, label: 'Customer' } : { to: '/', label: 'Collection' }} />
      {customerId ? <Loaded query={query}>{(c) => <GiveForm key={c.id} customer={c} />}</Loaded> : (
        <Card><CardBody className="space-y-4">
          <CustomerPicker onPick={(c) => setParams({ customerId: c.id })} />
          <ButtonLink to="/customers/new" variant="secondary" size="lg" className="w-full">New account</ButtonLink>
        </CardBody></Card>
      )}
    </div>
  )
}
