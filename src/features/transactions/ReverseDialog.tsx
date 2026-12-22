import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { errorMessage } from '@/api/errors'
import type { ReverseTransactionInput } from '@/api/contracts'
import { formatDate, todayISO } from '@/lib/dates'
import { formatINR } from '@/lib/format'
import { newId } from '@/lib/ids'
import { Notice } from '@/ui/Card'
import { Field, Input, Textarea } from '@/ui/Input'
import { ConfirmDialog } from '@/ui/Modal'

/** Cancels an entry by adding an opposite one. The original always stays (PAY-008). */
export function ReverseDialog({ what, entry, onClose, submit, onDone }: {
  what: string; entry: { amount: string; date: string; label: string }; onClose: () => void; submit: (input: ReverseTransactionInput) => Promise<unknown>; onDone: () => void
}) {
  const qc = useQueryClient()
  const [id] = useState(() => newId('rev'))
  const [reason, setReason] = useState('')
  const [date, setDate] = useState(todayISO())
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState<string | null>(null)
  async function run() {
    setBusy(true)
    setFailure(null)
    try {
      await submit({ id, reason: reason.trim(), date })
      void qc.invalidateQueries()
      onDone()
    } catch (err) {
      setFailure(errorMessage(err))
      setBusy(false)
    }
  }
  return (
    <ConfirmDialog open onClose={onClose} onConfirm={() => void run()} loading={busy} danger disabled={!reason.trim() || !date} title={`Reverse this ${what}?`} confirmLabel="Reverse it">
      <p>{entry.label}, <strong className="num">{formatINR(entry.amount)}</strong> on {formatDate(entry.date)}. An opposite entry cancels it. Both stay visible, with your name and reason.</p>
      <Field label="Reason" htmlFor="reverse-reason" required><Textarea id="reverse-reason" rows={2} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
      <Field label="Date of the correction" htmlFor="reverse-date" required><Input id="reverse-date" type="date" min={entry.date} max={todayISO()} value={date} onChange={(e) => setDate(e.target.value)} /></Field>
      {failure && <Notice tone="danger">{failure}</Notice>}
    </ConfirmDialog>
  )
}
