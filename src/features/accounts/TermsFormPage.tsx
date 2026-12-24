import { useState, type FormEvent } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { getApi } from '@/api/provider'
import { ApiError, errorMessage } from '@/api/errors'
import type { AccountSummary } from '@/domain/types'
import { formatDate, todayISO } from '@/lib/dates'
import { FINANCE_TYPE_LABELS } from '@/lib/format'
import { Button, ButtonLink } from '@/ui/Button'
import { Card, CardBody, Notice, PageHeader } from '@/ui/Card'
import { Field, Input } from '@/ui/Input'
import { Loaded } from '@/ui/States'
import { useToast } from '@/ui/Toast'
import { fromVersion, TermsFields, termsProblems, toTermsInput } from './TermsFields'

function TermsFormInner({ account }: { account: AccountSummary }) {
  const navigate = useNavigate()
  const toast = useToast()
  const qc = useQueryClient()
  const [current] = useState(account.currentTerms) // the version this form was opened with
  const [terms, setTerms] = useState(() => fromVersion(current))
  const [effectiveFrom, setEffectiveFrom] = useState(todayISO())
  const [reason, setReason] = useState('')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [failure, setFailure] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    const found = termsProblems(terms)
    if (!effectiveFrom) found.effectiveFrom = 'Choose a date.'
    if (!reason.trim()) found.changedReason = 'Say why the terms change.'
    setErrors(found)
    setFailure(null)
    if (Object.keys(found).length > 0) return
    setBusy(true)
    try {
      await getApi().updateTerms(account.id, { ...toTermsInput(terms), effectiveFrom, changedReason: reason.trim(), expectedVersionNo: current.versionNo })
      await qc.invalidateQueries()
      toast.success('New terms saved')
      navigate(`/accounts/${account.id}`)
    } catch (err) {
      setErrors(err instanceof ApiError ? err.fieldErrors ?? {} : {})
      setFailure(errorMessage(err))
      setBusy(false)
    }
  }

  return (
    <form onSubmit={(e) => void onSubmit(e)} noValidate>
      <Card><CardBody className="space-y-4">
        <Notice>Version {current.versionNo} (from {formatDate(current.effectiveFrom)}) stays on record. The new terms count from the date below; interest already posted does not change.</Notice>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="New terms from" htmlFor="effectiveFrom" required error={errors.effectiveFrom}><Input id="effectiveFrom" type="date" min={current.effectiveFrom} value={effectiveFrom} onChange={(e) => setEffectiveFrom(e.target.value)} /></Field>
          <Field label="Reason for the change" htmlFor="changedReason" required error={errors.changedReason}><Input id="changedReason" maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
        </div>
        <TermsFields value={terms} onChange={setTerms} errors={errors} />
        {failure && <Notice tone="danger" title="Not saved">{failure}</Notice>}
        <div className="flex gap-2">
          <Button type="submit" loading={busy}>Save new terms</Button>
          <ButtonLink to={`/accounts/${account.id}`} variant="secondary">Cancel</ButtonLink>
        </div>
      </CardBody></Card>
    </form>
  )
}

export default function TermsFormPage() {
  const { id = '' } = useParams()
  const query = useQuery({ queryKey: ['account', id], queryFn: () => getApi().getAccount(id) })
  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title="Change the terms" subtitle={query.data && `${query.data.customerName} · ${FINANCE_TYPE_LABELS[query.data.financeType]}`} back={{ to: `/accounts/${id}`, label: 'Account' }} />
      <Loaded query={query}>{(a) => <TermsFormInner account={a} />}</Loaded>
    </div>
  )
}
