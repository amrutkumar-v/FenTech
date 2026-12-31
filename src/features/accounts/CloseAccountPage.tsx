import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { getApi } from '@/api/provider'
import type { SettlementPreview } from '@/api/contracts'
import { ReportPage } from '@/features/reports/ReportPage'
import { formatDate } from '@/lib/dates'
import type { Sheet } from '@/lib/export'
import { FINANCE_TYPE_LABELS, formatINR } from '@/lib/format'
import { AmountLine, OutstandingView } from '@/ui/Amount'
import { Button, ButtonLink } from '@/ui/Button'
import { Card, CardBody, CardHeader, Facts, Notice } from '@/ui/Card'
import { Check, Field, Input } from '@/ui/Input'
import { Loaded } from '@/ui/States'
import { useToast } from '@/ui/Toast'
import { describeRate } from './TermsFields'

function sheet(s: SettlementPreview): Sheet {
  return {
    title: s.status === 'final' ? 'Final statement' : 'Settlement',
    columns: [{ header: 'Item', type: 'text' }, { header: 'Amount', type: 'money' }],
    rows: [
      ['Principal disbursed', s.disbursedTotal], ['Interest charged', s.charged.interest], ['Other charges', s.charged.other],
      ['Principal received', s.received.principal], ['Interest received', s.received.interest], ['Other dues received', s.received.other], ['Total received', s.receivedTotal],
      ['Outstanding principal', s.outstanding.principal], ['Outstanding interest', s.outstanding.interest], ['Outstanding other dues', s.outstanding.other], ['Total outstanding', s.outstanding.total],
    ],
  }
}

function CloseForm({ accountId }: { accountId: string }) {
  const qc = useQueryClient()
  const toast = useToast()
  const [confirmed, setConfirmed] = useState(false)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  async function close() {
    setBusy(true)
    try {
      await getApi().closeAccount(accountId, { confirmAllDuesSettled: true, note: note.trim() || undefined })
      toast.success('Account closed', 'The final statement is saved.')
    } catch (err) {
      toast.error('Not closed', err)
    }
    await qc.invalidateQueries()
    setBusy(false)
  }
  return (
    <Card className="no-print"><CardHeader title="Close the account" subtitle="Nothing more can be entered afterwards. The history stays." />
      <CardBody className="space-y-4 pt-0 sm:pt-0">
        <Check checked={confirmed} onChange={setConfirmed}>The customer has settled everything, and we agree on these figures</Check>
        <Field label="Note" htmlFor="close-note" hint="Optional"><Input id="close-note" maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
        <Button onClick={() => void close()} loading={busy} disabled={!confirmed}>Close account</Button>
      </CardBody>
    </Card>
  )
}

export default function CloseAccountPage() {
  const { id = '' } = useParams()
  const account = useQuery({ queryKey: ['account', id], queryFn: () => getApi().getAccount(id) })
  const query = useQuery({ queryKey: ['settlement', id], queryFn: () => getApi().getSettlement(id) })
  const a = account.data
  return (
    <ReportPage
      title={query.data?.status === 'final' ? 'Final statement' : 'Settlement'} about={a && `${a.customerName} · ${FINANCE_TYPE_LABELS[a.financeType]} · since ${formatDate(a.startDate)}`}
      back={{ to: `/accounts/${id}`, label: 'Account' }} generatedAt={query.data?.generatedAt} sheets={query.data && [sheet(query.data)]}
    >
      <Loaded query={query}>
        {(s) => (
          <div className="mx-auto max-w-3xl space-y-4">
            {s.status === 'final' && <Notice tone="success" title={`Closed on ${formatDate(s.closedAt)} by ${s.closedBy}`}><span translate="no">{s.note}</span></Notice>}
            {s.status === 'preview' && s.blockers.length > 0 && (
              <Notice tone="warning" title="Not ready to close">
                <ul className="list-disc pl-5">{s.blockers.map((b) => <li key={b}>{b}</li>)}</ul>
                <div className="no-print mt-3 flex flex-wrap gap-2"><ButtonLink size="sm" to={`/payments/receipt?accountId=${id}`}>Record payment</ButtonLink>{s.unpostedInterest.amount !== '0.00' && <ButtonLink size="sm" variant="secondary" to={`/accounts/${id}`}>Post interest</ButtonLink>}</div>
              </Notice>
            )}
            {s.status === 'preview' && s.reminders.map((r) => <Notice key={r}>{r} <Link to="/collateral" className="no-print underline">Collateral register</Link></Notice>)}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Card><CardHeader title="Given and charged" /><CardBody className="pt-0 sm:pt-0"><AmountLine label="Principal disbursed" value={s.disbursedTotal} /><AmountLine label="Interest charged" value={s.charged.interest} /><AmountLine label="Other charges" value={s.charged.other} /></CardBody></Card>
              <Card><CardHeader title="Received" /><CardBody className="pt-0 sm:pt-0"><AmountLine label="Principal" value={s.received.principal} /><AmountLine label="Interest" value={s.received.interest} /><AmountLine label="Other dues" value={s.received.other} /><AmountLine label="Total" value={s.receivedTotal} strong /></CardBody></Card>
              <Card><CardBody><OutstandingView outstanding={s.outstanding} title="Still owed" /></CardBody></Card>
              <Card><CardHeader title="Agreement" /><CardBody className="space-y-2 pt-0 sm:pt-0"><Facts items={[['Version', s.terms.versionNo], ['Interest', describeRate(s.terms)], s.unpostedInterest.amount !== '0.00' && ['Not posted yet', formatINR(s.unpostedInterest.amount)]]} /></CardBody></Card>
            </div>
            {s.status === 'preview' && s.canClose && <CloseForm accountId={id} />}
          </div>
        )}
      </Loaded>
    </ReportPage>
  )
}
