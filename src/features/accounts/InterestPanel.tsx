import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { getApi } from '@/api/provider'
import type { AccountSummary, InterestCalculation } from '@/domain/types'
import { formatDate, todayISO } from '@/lib/dates'
import { formatINR } from '@/lib/format'
import { newId } from '@/lib/ids'
import { Button, ButtonLink } from '@/ui/Button'
import { Card, CardBody, CardHeader, Notice } from '@/ui/Card'
import { Field, Input } from '@/ui/Input'
import { ConfirmDialog } from '@/ui/Modal'
import { Loaded } from '@/ui/States'
import { useToast } from '@/ui/Toast'
import { addDays } from '@/finance/calendar'

export function PostDialog({ account, calc, onClose }: { account: AccountSummary; calc: InterestCalculation; onClose: () => void }) {
  const toast = useToast()
  const qc = useQueryClient()
  const [id] = useState(() => newId('int'))
  const [busy, setBusy] = useState(false)
  async function post() {
    setBusy(true)
    try {
      const t = await getApi().postInterest(account.id, { id, asOf: calc.asOf, expectedAmount: calc.amount })
      toast.success(`${formatINR(t.amount)} interest posted`, t.receiptNo)
    } catch (err) {
      toast.error('Interest not posted', err)
    }
    void qc.invalidateQueries()
    onClose()
  }
  return (
    <ConfirmDialog open onClose={onClose} onConfirm={() => void post()} loading={busy} title="Post this interest?" confirmLabel={`Post ${formatINR(calc.amount)}`}>
      <p><strong className="num">{formatINR(calc.amount)}</strong> for {formatDate(calc.from)} to {formatDate(calc.to && addDays(calc.to, -1))} is added to what {account.customerName} owes.</p>
    </ConfirmDialog>
  )
}

/** Shows how the interest was worked out. Nothing is owed until it is posted. */
export function InterestPanel({ account, canPost }: { account: AccountSummary; canPost: boolean }) {
  const [asOf, setAsOf] = useState(todayISO())
  const [posting, setPosting] = useState<InterestCalculation | null>(null)
  const query = useQuery({ queryKey: ['interest', account.id, asOf], queryFn: () => getApi().getInterest(account.id, asOf), enabled: !!asOf, placeholderData: (p) => p })
  return (
    <Card>
      <CardHeader title="Interest" subtitle="Calculated from the agreed terms. It is owed only after you post it." />
      <CardBody className="space-y-3 pt-0 sm:pt-0">
        <Loaded query={query}>
          {(calc) => !calc.configured ? (
            <div className="space-y-3 text-sm text-text-secondary">
              <p>The system does not calculate interest for this account. {calc.notes.join(' ')}</p>
              {canPost && <ButtonLink to={`/payments/charge?accountId=${account.id}`} variant="secondary" size="sm">Add a charge</ButtonLink>}
            </div>
          ) : (
            <div className="space-y-3">
              <div className="flex flex-wrap items-end justify-between gap-3">
                <Field label="Up to" htmlFor="as-of" className="w-44"><Input id="as-of" type="date" max={todayISO()} value={asOf} onChange={(e) => setAsOf(e.target.value)} /></Field>
                <p className="text-right"><span className="block text-xs text-text-muted">Not posted yet</span><span className="text-xl font-semibold">{formatINR(calc.amount)}</span></p>
              </div>
              {calc.lines.length > 0 && (
                <ul className="divide-y divide-border-base rounded-lg border border-border-base text-xs">
                  {calc.lines.map((l, i) => (
                    <li key={i} className="px-3 py-2">
                      <span className="flex justify-between gap-3"><span>{formatDate(l.from)} to {formatDate(addDays(l.to, -1))}</span><span className="num font-medium">₹{l.interest}</span></span>
                      <span className="num text-text-muted">{formatINR(l.principal)} · {l.rate} · {l.periods}</span>
                    </li>
                  ))}
                </ul>
              )}
              {calc.notes.map((n) => <Notice key={n} tone="warning">{n}</Notice>)}
              {canPost && calc.amount !== '0.00' && <Button size="sm" onClick={() => setPosting(calc)}>Post interest…</Button>}
            </div>
          )}
        </Loaded>
      </CardBody>
      {posting && <PostDialog account={account} calc={posting} onClose={() => setPosting(null)} />}
    </Card>
  )
}
