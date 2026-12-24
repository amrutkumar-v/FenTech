import { useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { getApi } from '@/api/provider'
import { ApiError, errorMessage } from '@/api/errors'
import type { CustomerDetail } from '@/domain/types'
import { useOfflineAction } from '@/offline/useOfflineAction'
import { newId } from '@/lib/ids'
import { useDebounced } from '@/lib/useDebounced'
import { plural } from '@/lib/format'
import { Button, ButtonLink } from '@/ui/Button'
import { Card, CardBody, Notice, PageHeader } from '@/ui/Card'
import { Check, Field, Input, Textarea } from '@/ui/Input'
import { PhotoInput } from '@/ui/Photo'
import { Loaded } from '@/ui/States'
import { useToast } from '@/ui/Toast'

function CustomerForm({ customer }: { customer?: CustomerDetail }) {
  const navigate = useNavigate()
  const toast = useToast()
  const [id] = useState(() => customer?.id ?? newId('cus'))
  const [base] = useState(customer?.updatedAt) // detects a change made by the other user meanwhile
  const [form, setForm] = useState({ name: customer?.name ?? '', phone: customer?.phone ?? '', address: customer?.address ?? '', notes: customer?.notes ?? '' })
  const [active, setActive] = useState(customer?.status !== 'inactive')
  const [photo, setPhoto] = useState<File[]>([])
  const [removePhoto, setRemovePhoto] = useState(false)
  const [reviewed, setReviewed] = useState(false)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [failure, setFailure] = useState<string | null>(null)
  const create = useOfflineAction('create_customer')
  const update = useOfflineAction('update_customer')
  const set = (key: keyof typeof form) => (e: { target: { value: string } }) => setForm({ ...form, [key]: e.target.value })

  const name = useDebounced(form.name.trim())
  const phone = useDebounced(form.phone.trim())
  const twins = useQuery({
    queryKey: ['customers', 'duplicates', name, phone],
    queryFn: () => getApi().findDuplicateCustomers(name, phone),
    enabled: name.length >= 3 || phone.replace(/\D/g, '').length >= 7,
    select: (all) => all.filter((c) => c.id !== id),
  })
  const similar = customer && form.name === customer.name && form.phone === customer.phone ? [] : twins.data ?? []

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    const found: Record<string, string> = {}
    if (!form.name.trim()) found.name = 'Enter the name.'
    if (form.phone.replace(/\D/g, '').length < 7) found.phone = 'Enter a phone number.'
    setErrors(found)
    setFailure(null)
    if (Object.keys(found).length > 0) return
    try {
      const fields = { name: form.name.trim(), phone: form.phone.trim(), address: form.address.trim(), notes: form.notes.trim(), photoFile: photo[0] }
      const res = customer
        ? await update.run({ customerId: id, ...fields, status: active ? 'active' : 'inactive', removePhoto: removePhoto || undefined, baseUpdatedAt: base }, `Changes to ${fields.name}`)
        : await create.run({ id, ...fields }, `New customer ${fields.name}`)
      if (res.pendingSync) toast.warning('Saved on this device only', 'It is sent when the connection returns.')
      else toast.success(customer ? 'Customer updated' : 'Customer added')
      navigate(res.pendingSync && !customer ? '/customers' : `/customers/${id}`)
    } catch (err) {
      setErrors(err instanceof ApiError ? err.fieldErrors ?? {} : {})
      setFailure(errorMessage(err))
    }
  }

  return (
    <Card><CardBody>
      <form onSubmit={(e) => void onSubmit(e)} noValidate className="space-y-4">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Name" htmlFor="name" required error={errors.name}><Input id="name" autoComplete="off" maxLength={120} value={form.name} onChange={set('name')} /></Field>
          <Field label="Phone" htmlFor="phone" required error={errors.phone}><Input id="phone" type="tel" autoComplete="off" maxLength={30} value={form.phone} onChange={set('phone')} /></Field>
        </div>
        {similar.length > 0 && (
          <Notice tone="warning" title="Is this customer already here?">
            <ul className="mb-2">{similar.slice(0, 4).map((c) => <li key={c.id}><Link to={`/customers/${c.id}`} className="font-medium underline">{c.name}</Link> · {c.phone} · {plural(c.accounts.length, 'account')}</li>)}</ul>
            <Check checked={reviewed} onChange={setReviewed}>No, this is a different person</Check>
          </Notice>
        )}
        <Field label="Address" htmlFor="address" hint="Optional"><Input id="address" autoComplete="off" maxLength={500} value={form.address} onChange={set('address')} /></Field>
        <Field label="Notes" htmlFor="notes" hint="Optional"><Textarea id="notes" maxLength={2000} value={form.notes} onChange={set('notes')} /></Field>
        <PhotoInput label="Photo" hint="Optional" files={photo} onChange={setPhoto} />
        {customer?.photo && photo.length === 0 && <Check checked={removePhoto} onChange={setRemovePhoto}>Remove the current photo</Check>}
        {customer && <Check checked={active} onChange={setActive}>Active customer</Check>}
        {failure && <Notice tone="danger" title="Not saved">{failure}</Notice>}
        <div className="flex gap-2">
          <Button type="submit" loading={create.busy || update.busy} disabled={similar.length > 0 && !reviewed}>{customer ? 'Save changes' : 'Add customer'}</Button>
          <ButtonLink to={customer ? `/customers/${id}` : '/customers'} variant="secondary">Cancel</ButtonLink>
        </div>
      </form>
    </CardBody></Card>
  )
}

export default function CustomerFormPage() {
  const { id } = useParams()
  const query = useQuery({ queryKey: ['customer', id], queryFn: () => getApi().getCustomer(id!), enabled: !!id })
  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title={id ? 'Edit customer' : 'New customer'} back={id ? { to: `/customers/${id}`, label: 'Customer' } : { to: '/customers', label: 'Customers' }} />
      {id ? <Loaded query={query}>{(c) => <CustomerForm customer={c} />}</Loaded> : <CustomerForm />}
    </div>
  )
}
