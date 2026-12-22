import type { FinanceType, PaymentMethod, TransactionType, AccountStatus } from '@/domain/types'

const inr = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' })

const MONEY = /^-?\d+(\.\d+)?$/

/** Exact ₹ text with Indian grouping. The decimal string is never turned into a JS number (INT-004). */
export function formatINR(value: string | null | undefined): string {
  if (!value || !MONEY.test(value)) return '—'
  return inr.format(value as `${number}`)
}

/** "+₹1,200.00" / "-₹500.00" */
export function formatSignedINR(value: string): string {
  const text = formatINR(value)
  return text === '—' || text.startsWith('-') || /^0+(\.0+)?$/.test(value) ? text : `+${text}`
}

const compact = new Intl.NumberFormat('en-IN', { notation: 'compact', maximumFractionDigits: 1 })
/** Short axis labels only (₹1.2L). Exact figures are always available beside a chart. */
export const formatCompactINR = (n: number) => `${n < 0 ? '-' : ''}₹${compact.format(Math.abs(n))}`

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

export const FINANCE_TYPE_LABELS: Record<FinanceType, string> = {
  free_hand: 'Free Hand',
  gold: 'Gold',
  papers: 'Papers',
  property: 'Property',
  other: 'Other',
}

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  cash: 'Cash',
  upi: 'UPI',
  bank_transfer: 'Bank transfer',
  other: 'Other',
  non_cash: 'No money moved',
}

export const TRANSACTION_TYPE_LABELS: Record<TransactionType, string> = {
  disbursement: 'Disbursement',
  receipt: 'Payment received',
  adjustment: 'Charge',
  reversal: 'Correction',
}

export const ACCOUNT_STATUS_LABELS: Record<AccountStatus, string> = {
  active: 'Active',
  overdue: 'Overdue',
  settled: 'Settled',
  closed: 'Closed',
  cancelled: 'Cancelled',
}

/** Short account label used across the UI: "Gold • ACC-1001" */
export function accountLabel(financeType: FinanceType, id: string): string {
  return `${FINANCE_TYPE_LABELS[financeType]} · ${shortId(id)}`
}

export function shortId(id: string): string {
  return id.length > 10 ? `${id.slice(0, 8)}…` : id
}

export const DIGITAL_METHODS: readonly PaymentMethod[] = ['upi', 'bank_transfer']

export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`
