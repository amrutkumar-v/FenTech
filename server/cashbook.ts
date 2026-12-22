import type { CashbookDay, CashMovement } from '@/domain/types'
import { fromPaise } from '../src/finance/engine.ts'
import type { Books } from './books.ts'

interface CashRow { id: string; date: string; delta: number; kind: 'receipt' | 'disbursement' | 'expense' | 'correction'; note: string; created_at: string }

/** Cash that moved on [from, to], from posted entries and expenses. `delta` is positive when cash came in. */
export function cashRows(books: Books, from: string, to: string): CashRow[] {
  return books.db.all<CashRow>(
    `SELECT id, date, -sign*amount AS delta, CASE type WHEN 'reversal' THEN 'correction' ELSE type END AS kind,
            customer_name || CASE type WHEN 'reversal' THEN ' (correction)' ELSE '' END AS note, created_at
     FROM entries WHERE method = 'cash' AND date BETWEEN ? AND ?
     UNION ALL
     SELECT id, date, -sign*amount, CASE sign WHEN 1 THEN 'expense' ELSE 'correction' END,
            category || CASE sign WHEN 1 THEN ' expense' ELSE ' expense (correction)' END, created_at
     FROM expenses WHERE method = 'cash' AND date BETWEEN ? AND ?
     ORDER BY date, created_at`, from, to, from, to)
}

export const sumDelta = (rows: CashRow[], kind?: CashRow['kind']) =>
  rows.reduce((s, r) => (kind === undefined || r.kind === kind ? s + r.delta : s), 0)

/** Cash in hand at the start of a date: the last opening entered, plus everything that moved since. */
export function openingCash(books: Books, date: string): { amount: number; recorded: boolean; explicit: boolean } {
  const base = books.db.get<{ date: string; amount: number }>(
    'SELECT date, amount FROM cash_openings WHERE date <= ? ORDER BY date DESC, seq DESC LIMIT 1', date)
  const from = base?.date ?? '0000-01-01'
  const moved = sumDelta(cashRows(books, from, date).filter((r) => r.date < date))
  return { amount: (base?.amount ?? 0) + moved, recorded: base !== undefined, explicit: base?.date === date }
}

export function cashbookDay(books: Books, date: string): CashbookDay {
  const opening = openingCash(books, date)
  const rows = cashRows(books, date, date)
  const expected = opening.amount + sumDelta(rows)
  const count = books.db.get<{ amount: number; note: string | null; created_at: string }>(
    'SELECT amount, note, created_at FROM cash_counts WHERE date = ? ORDER BY seq DESC LIMIT 1', date)
  const movements: CashMovement[] = rows.map((r) => ({
    id: r.id, date: r.date, amount: fromPaise(Math.abs(r.delta)), note: r.note, linkedTransactionId: r.id, createdAt: r.created_at,
    kind: r.kind === 'correction' ? (r.delta > 0 ? 'correction_in' : 'correction_out') : r.delta > 0 ? 'cash_in' : 'cash_out',
  }))
  return {
    date, openingCash: fromPaise(opening.amount), openingRecorded: opening.recorded,
    cashReceived: fromPaise(sumDelta(rows, 'receipt')), cashDisbursed: fromPaise(-sumDelta(rows, 'disbursement')),
    expensesPaidInCash: fromPaise(-sumDelta(rows, 'expense')), otherMovements: fromPaise(sumDelta(rows, 'correction')),
    expectedClosingCash: fromPaise(expected),
    actualCountedCash: count ? fromPaise(count.amount) : null, difference: count ? fromPaise(count.amount - expected) : null,
    ...(count ? { countedAt: count.created_at } : {}), ...(count?.note ? { note: count.note } : {}), movements,
  }
}
