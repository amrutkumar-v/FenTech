import { useState, type FormEvent } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { getApi } from '@/api/provider'
import { ApiError, errorMessage } from '@/api/errors'
import type { CustomerDetail, FinanceType } from '@/domain/types'
import { useOfflineAction } from '@/offline/useOfflineAction'
import { todayISO } from '@/lib/dates'
import { FINANCE_TYPE_LABELS, formatINR } from '@/lib/format'
import { newId } from '@/lib/ids'
import { d, readAmount } from '@/lib/money'
import { Button, ButtonLink } from '@/ui/Button'
import { Card, CardBody, CardHeader, Notice, PageHeader } from '@/ui/Card'
import { Check, Field, Input, MoneyInput, Select, Textarea } from '@/ui/Input'
import { PhotoInput } from '@/ui/Photo'
import { EmptyState, Loaded } from '@/ui/States'
import { useToast } from '@/ui/Toast'
import { EMPTY_TERMS, TermsFields, termsProblems, toTermsInput } from './TermsFields'

const TYPES: FinanceType[] = ['free_hand', 'gold', 'papers', 'property', 'other']

function AccountForm({ customer }: { customer: CustomerDetail }) {
  const navigate = useNavigate()
  const toast = useToast()
  const [ids] = useState(() => ({ account: newId('acc'), collateral: newId('col') }))
  const [type, setType] = useState<FinanceType | ''>('')
  const [backedOther, setBackedOther] = useState(false)
  const [amount, setAmount] = useState('')
  const [startDate, setStartDate] = useState(todayISO())
  const [terms, setTerms] = useState(EMPTY_TERMS)
  const [notes, setNotes] = useState('')
  const [item, setItem] = useState({ description: '', reference: '' })
  const [photos, setPhotos] = useState<File[]>([])
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [failure, setFailure] = useState<string | null>(null)
  const action = useOfflineAction('create_account')

  const existing = customer.accounts.find((a) => a.financeType === type && a.status !== 'cancelled')
  const backed = type === 'gold' || type === 'papers' || type === 'property' || (type === 'other' && backedOther)
  const value = readAmount(amount)

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    const found = termsProblems(terms)
    if (!type) found.financeType = 'Choose a finance type.'
    if (value === null || d(value).lte(0)) found.disbursedAmount = 'Enter an amount above zero.'
    if (!startDate) found.startDate = 'Choose a date.'
    if (backed && !item.description.trim()) found['collateral.description'] = 'Describe the item or document.'
    if (backed && photos.length === 0) found['collateral.photos'] = 'Add at least one photo.'
    setErrors(found)
    setFailure(null)
    if (Object.keys(found).length > 0 || !type) return
    try {
      const res = await action.run({
        id: ids.account, customerId: customer.id, financeType: type, collateralBacked: backed, disbursedAmount: value!, startDate, ...toTermsInput(terms), notes: notes.trim() || undefined,
        collateral: backed ? { id: ids.collateral, description: item.description.trim(), reference: item.reference.trim() || undefined, photoFiles: photos } : undefined,
      }, `${FINANCE_TYPE_LABELS[type]} account for ${customer.name}, ${formatINR(value)}`)
      if (res.pendingSync) {
        toast.warning('Account saved on this device only', 'It is sent when the connection returns.')
        navigate(`/customers/${customer.id}`)
      } else {
        toast.success('Account opened', 'Now record the money you hand over.')
        navigate(`/accounts/${res.data.id}`)
      }
    } catch (err) {
      setErrors(err instanceof ApiError ? err.fieldErrors ?? {} : {})
      setFailure(errorMessage(err))
    }
  }

  return (
    <form onSubmit={(e) => void onSubmit(e)} noValidate className="space-y-4">
      <Card><CardBody className="space-y-4">
        <Field label="Finance type" htmlFor="financeType" required error={errors.financeType}>
          <Select id="financeType" value={type} onChange={(e) => setType(e.target.value as FinanceType)}><option value="">Choose…</option>{TYPES.map((t) => <option key={t} value={t}>{FINANCE_TYPE_LABELS[t]}</option>)}</Select>
        </Field>
        {existing && <Notice tone="danger" title={`${customer.name} already has this type of account`}>One account per finance type is allowed. <Link className="underline" to={`/accounts/${existing.id}`}>Open the existing account</Link></Notice>}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Principal agreed (₹)" htmlFor="disbursedAmount" required error={errors.disbursedAmount}><MoneyInput id="disbursedAmount" value={amount} onChange={setAmount} /></Field>
          <Field label="Start date" htmlFor="startDate" required error={errors.startDate}><Input id="startDate" type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} /></Field>
        </div>
      </CardBody></Card>
      <Card><CardHeader title="Agreement" /><CardBody className="pt-0 sm:pt-0"><TermsFields value={terms} onChange={setTerms} errors={errors} /></CardBody></Card>
      {type && type !== 'free_hand' && (
        <Card>
          <CardHeader title="Collateral" subtitle={backed ? 'A photo is required for this type of account.' : undefined} />
          <CardBody className="space-y-4 pt-0 sm:pt-0">
            {type === 'other' && <Check checked={backedOther} onChange={setBackedOther}>An item or document is kept as security</Check>}
            {backed && (
              <>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <Field label="Description" htmlFor="description" required error={errors['collateral.description']}><Input id="description" value={item.description} placeholder="e.g. Necklace, 22 carat, 40 g" onChange={(e) => setItem({ ...item, description: e.target.value })} /></Field>
                  <Field label="Reference" htmlFor="colReference" hint="Optional document or tag number"><Input id="colReference" value={item.reference} onChange={(e) => setItem({ ...item, reference: e.target.value })} /></Field>
                </div>
                <PhotoInput label="Photos" required multiple files={photos} onChange={setPhotos} error={errors['collateral.photos']} />
              </>
            )}
          </CardBody>
        </Card>
      )}
      <Card><CardBody><Field label="Notes" htmlFor="notes" hint="Optional"><Textarea id="notes" rows={2} value={notes} maxLength={2000} onChange={(e) => setNotes(e.target.value)} /></Field></CardBody></Card>
      {failure && <Notice tone="danger" title="Not saved">{failure}</Notice>}
      <div className="flex gap-2">
        <Button type="submit" loading={action.busy} disabled={!!existing}>Open account</Button>
        <ButtonLink to={`/customers/${customer.id}`} variant="secondary">Cancel</ButtonLink>
      </div>
    </form>
  )
}

export default function AccountFormPage() {
  const customerId = useSearchParams()[0].get('customerId')
  const query = useQuery({ queryKey: ['customer', customerId], queryFn: () => getApi().getCustomer(customerId!), enabled: !!customerId })
  if (!customerId) return <EmptyState heading="h1" title="Choose a customer first" description="Accounts are opened from the customer's page." action={<ButtonLink to="/customers">Customers</ButtonLink>} />
  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title="Open an account" subtitle={query.data?.name} back={{ to: `/customers/${customerId}`, label: 'Customer' }} />
      <Loaded query={query}>{(c) => <AccountForm customer={c} />}</Loaded>
    </div>
  )
}
