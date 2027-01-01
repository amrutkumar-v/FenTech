import { z } from 'zod'
import type {
  AgreementVersion, BusinessProfile, CashbookDay, Collateral, Customer, DueItem, Expense, FinanceAccount, Receipt,
  Transaction, User,
} from '@/domain/types'
import type { SettlementPreview } from '@/api/contracts'
import { isISODate, addMonths } from '../src/finance/calendar.ts'
import {
  boundaryProblem, fromPaise, lowestPrincipal, MAX_ENTRY_PAISE, planLoan, toOutstanding, toPaise, whyNotCalculable,
  type Components, type TermsVersion,
} from '../src/finance/engine.ts'
import { audit, once, plainDate, rupees } from './core.ts'
import { Books, NO_PHONE, toTransaction, TYPE_LABEL, type AccountRow, type EntryRow } from './books.ts'
import { cashbookDay } from './cashbook.ts'
import { conflict, invalid, notFound } from './errors.ts'
import { randomUUID } from 'node:crypto'

/* ------------------------------------------------------------------ */
/* Input validation                                                    */
/* ------------------------------------------------------------------ */

const id = z.string().regex(/^[\w-]{8,80}$/, 'Invalid ID')
const date = z.string().refine((v) => isISODate(v) && v >= '1970-01-01' && v < '2200-01-01', 'Enter a valid date')
const text = (max: number) => z.string().trim().max(max, `At most ${max} characters`)
const need = (max: number, message = 'Required') => text(max).min(1, message)
const optional = (max: number) => text(max).nullish().transform((v) => v || null)
const amount0 = z.string().transform((v, ctx) => {
  try {
    const p = toPaise(v)
    if (p >= 0 && p <= MAX_ENTRY_PAISE) return p
  } catch { /* reported below */ }
  ctx.addIssue({ code: 'custom', message: 'Enter a valid amount with at most two decimals' })
  return z.NEVER
})
const amount = amount0.refine((p) => p > 0, 'The amount must be more than zero')
const photo = z.object({ name: text(200), data: z.string().max(12_000_000) })
const cashMethod = z.enum(['cash', 'upi', 'bank_transfer', 'other'])

const policy = z.object({
  basis: z.enum(['original_principal', 'outstanding_principal']),
  partialPeriod: z.enum(['completed_only', 'pro_rata_days', 'full_period']),
  rounding: z.enum(['nearest_paisa', 'nearest_rupee', 'rupee_up', 'rupee_down']),
}).nullish().transform((v) => v ?? null)

const termsFields = {
  interestMethod: z.enum(['simple', 'compound', 'fixed_total', 'other', 'unspecified']),
  rateValue: z.string().trim().regex(/^(\d{1,12}(\.\d{1,6})?)?$/, 'Enter a number').transform((v) => v || '0'),
  rateUnit: z.enum(['per_day', 'per_week', 'per_month', 'per_year', 'fixed']),
  repaymentFrequency: z.enum(['daily', 'weekly', 'monthly']),
  interestPolicy: policy,
  agreementTerms: text(5000),
}

const collateral = z.object({ id, description: need(1000), reference: optional(200), photos: z.array(photo).min(1, 'Add at least one photo').max(10) })

const schemas = {
  createCustomer: z.object({ id, name: need(120), fatherName: optional(120), phone: text(30).default(''), address: optional(500), notes: optional(2000), photo: photo.nullish() }),
  updateCustomer: z.object({
    name: need(120).optional(), fatherName: text(120).nullish(), phone: text(30).optional(), address: text(500).nullish(), notes: text(2000).nullish(),
    status: z.enum(['active', 'inactive']).optional(), photo: photo.nullish(), removePhoto: z.boolean().optional(), baseUpdatedAt: z.string().optional(),
  }),
  createAccount: z.object({
    id, customerId: id, financeType: z.enum(['free_hand', 'gold', 'papers', 'property', 'other']), collateralBacked: z.boolean(),
    disbursedAmount: amount, startDate: date, ...termsFields, notes: optional(2000),
    collateral: collateral.nullish(),
  }),
  giveLoan: z.object({
    id: z.string().regex(/^[\w-]{8,70}$/, 'Invalid ID'), customerId: id, financeType: z.enum(['free_hand', 'gold', 'papers', 'property']),
    principal: amount, percent: z.string().trim().regex(/^\d{1,3}(\.\d{1,3})?$/, 'Enter a number'), per: z.enum(['loan', 'period']),
    frequency: z.enum(['weekly', 'monthly']), count: z.number().int().min(1, 'At least 1').max(520, 'At most 520'),
    startDate: date, firstDueDate: date, method: cashMethod, reference: optional(120), notes: optional(2000), expectedTotal: amount,
    collateral: collateral.nullish(),
  }),
  updateTerms: z.object({ ...termsFields, effectiveFrom: date, changedReason: need(500), expectedVersionNo: z.number().int().optional() }),
  close: z.object({ confirmAllDuesSettled: z.literal(true, 'Confirm that all dues are settled'), note: optional(1000) }),
  createTransaction: z.object({
    id, customerId: id, accountId: id, type: z.enum(['disbursement', 'receipt', 'adjustment']), amount, date,
    method: z.enum(['cash', 'upi', 'bank_transfer', 'other', 'non_cash']), reference: optional(120), notes: optional(1000),
    allocation: z.array(z.object({ component: z.enum(['principal', 'interest', 'other']), amount: amount0 })).max(3).optional(),
    confirmDuplicate: z.boolean().optional(),
  }),
  reverse: z.object({ id, reason: need(500, 'Give a reason'), date }),
  postInterest: z.object({ id, asOf: date, expectedAmount: amount }),
  schedule: z.object({
    id, reason: text(500),
    lines: z.array(z.object({ dueDate: date, principal: amount0, interest: amount0, other: amount0 })).min(1, 'Add at least one instalment').max(1200),
  }),
  followUp: z.object({ done: z.boolean(), note: optional(500) }),
  opening: z.object({ date, amount: amount0, note: optional(500) }),
  count: z.object({ actualCountedCash: amount0, note: optional(500) }),
  expense: z.object({
    id, date, amount, category: z.enum(['rent', 'salary', 'travel', 'supplies', 'utilities', 'fuel', 'food', 'maintenance', 'other']),
    method: cashMethod, notes: optional(1000), attachment: photo.nullish(),
  }),
  profile: z.object({ businessName: text(120), businessContact: text(200) }),
  photos: z.object({ photos: z.array(photo).min(1).max(10) }),
  note: z.object({ note: need(1000, 'Describe who received it') }),
  reason: z.object({ reason: need(500, 'Give a reason') }),
}

export function parse<T extends z.ZodType>(schema: T, input: unknown): z.output<T> {
  const r = schema.safeParse(input)
  if (r.success) return r.data
  const fields: Record<string, string> = {}
  for (const issue of r.error.issues) fields[issue.path.join('.') || 'form'] ??= issue.message
  const [field, message] = Object.entries(fields)[0]!
  throw invalid(`Check the entered details. ${field}: ${message}.`, fields)
}

const MAX_PHOTO_BYTES = 8 * 1024 * 1024

function imageType(b: Buffer): string | null {
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg'
  if (b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png'
  if (b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') return 'image/webp'
  return null
}

const METHOD_LABEL = { cash: 'cash', upi: 'UPI', bank_transfer: 'bank transfer', other: 'other', non_cash: 'no cash' }

/* ------------------------------------------------------------------ */
/* Commands                                                            */
/* ------------------------------------------------------------------ */

/** Write side. Each public method is one atomic transaction: everything is saved, or nothing. */
export class Commands {
  private readonly books: Books

  constructor(books: Books) {
    this.books = books
  }

  private get db() { return this.books.db }
  private get clock() { return this.books.clock }
  private now(): string { return this.clock.now().toISOString() }

  private log(actor: User, action: string, entityType: string, entityId: string, extra: { reason?: string | null; change?: string } = {}): void {
    audit(this.db, this.clock, actor, { action, entityType, entityId, ...extra })
  }

  private notFuture(value: string, field: string): void {
    if (value > this.clock.today()) throw invalid('The date cannot be in the future.', { [field]: 'Not a future date' })
  }

  private savePhoto(p: z.output<typeof photo>): string {
    const data = Buffer.from(p.data, 'base64')
    const type = imageType(data)
    if (!type) throw invalid('Photos must be JPEG, PNG or WebP images.', { photo: 'Unsupported file' })
    if (data.length > MAX_PHOTO_BYTES) throw invalid('The photo is larger than 8 MB.', { photo: 'Too large' })
    const photoId = `pho_${randomUUID()}`
    this.db.insert('photos', { id: photoId, file_name: p.name || 'photo', content_type: type, size_bytes: data.length, data, uploaded_at: this.now() })
    return photoId
  }

  /* ---------------- customers ---------------- */

  createCustomer(actor: User, input: unknown): Customer {
    const v = parse(schemas.createCustomer, input)
    return once(this.db, this.clock, { id: v.id, kind: 'create_customer', payload: v },
      (e) => this.books.toCustomer(this.books.customerRow(e)),
      () => {
        this.db.insert('customers', {
          id: v.id, name: v.name, father_name: v.fatherName, phone: v.phone || NO_PHONE, phone_digits: v.phone.replace(/\D/g, ''), address: v.address, notes: v.notes,
          photo_id: v.photo ? this.savePhoto(v.photo) : null, status: 'active', created_at: this.now(), updated_at: this.now(),
        })
        this.log(actor, 'customer.create', 'customer', v.id, { change: v.name })
        return { entityId: v.id, result: this.books.toCustomer(this.books.customerRow(v.id)) }
      })
  }

  updateCustomer(actor: User, customerId: string, input: unknown): Customer {
    const v = parse(schemas.updateCustomer, input)
    return this.db.tx(() => {
      const row = this.books.customerRow(customerId)
      const next = {
        name: v.name ?? row.name, father_name: v.fatherName === undefined ? row.father_name : v.fatherName || null, phone: v.phone ?? row.phone,
        address: v.address === undefined ? row.address : v.address || null,
        notes: v.notes === undefined ? row.notes : v.notes || null, status: v.status ?? row.status,
      }
      const changes = (Object.keys(next) as (keyof typeof next)[]).filter((k) => next[k] !== row[k])
      const photoChange = Boolean(v.photo) || (v.removePhoto === true && row.photo_id !== null)
      if (changes.length === 0 && !photoChange) return this.books.toCustomer(row)
      if (v.baseUpdatedAt && v.baseUpdatedAt !== row.updated_at) {
        throw conflict('This customer was changed on another device after you opened it. Review the current details first. Nothing was overwritten.')
      }
      this.db.run(
        'UPDATE customers SET name=?, father_name=?, phone=?, phone_digits=?, address=?, notes=?, status=?, photo_id=?, updated_at=? WHERE id=?',
        next.name, next.father_name, next.phone || NO_PHONE, next.phone.replace(/\D/g, ''), next.address, next.notes, next.status,
        v.photo ? this.savePhoto(v.photo) : v.removePhoto ? null : row.photo_id, this.now(), customerId,
      )
      this.log(actor, 'customer.update', 'customer', customerId, {
        change: [...changes.map((k) => `${k}: ${row[k] || '—'} → ${next[k] || '—'}`), ...(photoChange ? ['photo changed'] : [])].join('; '),
      })
      return this.books.toCustomer(this.books.customerRow(customerId))
    })
  }

  /* ---------------- accounts ---------------- */

  private termsVersion(v: { [K in keyof typeof termsFields]: z.output<(typeof termsFields)[K]> }, extra: Pick<TermsVersion, 'id' | 'versionNo' | 'effectiveFrom' | 'principal'>): TermsVersion {
    const t: TermsVersion = {
      ...extra, effectiveTo: null, method: v.interestMethod, rateValue: v.rateValue, rateUnit: v.rateUnit,
      policy: v.interestMethod === 'simple' || v.interestMethod === 'fixed_total' ? v.interestPolicy : null,
    }
    if (t.policy) {
      const why = whyNotCalculable(t)
      if (why) throw invalid(why, { rateValue: why })
    }
    return t
  }

  private insertTerms(actor: User, accountId: string, t: TermsVersion, v: { repaymentFrequency: string; agreementTerms: string }, reason: string | null): void {
    this.db.insert('agreements', {
      id: t.id, account_id: accountId, version_no: t.versionNo, effective_from: t.effectiveFrom, principal: t.principal,
      interest_method: t.method, rate_value: t.rateValue, rate_unit: t.rateUnit, repayment_frequency: v.repaymentFrequency,
      interest_policy: t.policy ? JSON.stringify(t.policy) : null, agreement_terms: v.agreementTerms, changed_reason: reason,
      user_id: actor.id, created_at: this.now(),
    })
  }

  createAccount(actor: User, input: unknown): FinanceAccount {
    const v = parse(schemas.createAccount, input)
    return once(this.db, this.clock, { id: v.id, kind: 'create_account', payload: v }, (e) => this.books.account(e), () => {
      const customer = this.books.customerRow(v.customerId)
      if (v.financeType === 'free_hand' && v.collateralBacked) throw invalid('Free Hand accounts have no collateral.', { collateralBacked: 'Not for Free Hand' })
      if (v.collateralBacked && !v.collateral) throw invalid('Collateral details and at least one photo are required.', { collateral: 'Required' })
      if (v.startDate > addMonths(this.clock.today(), 12)) throw invalid('The start date is more than a year ahead.', { startDate: 'Too far ahead' })
      if (this.db.get("SELECT 1 FROM accounts WHERE customer_id = ? AND finance_type = ? AND status <> 'cancelled'", v.customerId, v.financeType)) {
        throw conflict(`${customer.name} already has a ${TYPE_LABEL[v.financeType]} account. Each customer can have one account per finance type.`)
      }
      const terms = this.termsVersion(v, { id: `agr_${randomUUID()}`, versionNo: 1, effectiveFrom: v.startDate, principal: v.disbursedAmount })
      this.db.insert('accounts', {
        id: v.id, customer_id: v.customerId, finance_type: v.financeType, collateral_backed: v.collateralBacked ? 1 : 0,
        agreed_principal: v.disbursedAmount, start_date: v.startDate, status: 'active', closed_at: null, notes: v.notes,
        created_at: this.now(), updated_at: this.now(),
      })
      this.insertTerms(actor, v.id, terms, v, null)
      if (v.collateralBacked && v.collateral) {
        this.db.insert('collaterals', {
          id: v.collateral.id, account_id: v.id, description: v.collateral.description, reference: v.collateral.reference, status: 'held',
          recorded_at: this.clock.today(), released_at: null, release_note: null, created_at: this.now(),
        })
        for (const p of v.collateral.photos) this.db.insert('collateral_photos', { collateral_id: v.collateral.id, photo_id: this.savePhoto(p) })
        this.log(actor, 'collateral.record', 'collateral', v.collateral.id, { change: v.collateral.description })
      }
      this.log(actor, 'account.create', 'account', v.id, { change: `${customer.name}, ${TYPE_LABEL[v.financeType]}, agreed principal ${fromPaise(v.disbursedAmount)}` })
      return { entityId: v.id, result: this.books.account(v.id) }
    })
  }

  /**
   * Money given in one step: agreement, hand-over, interest and instalments are
   * saved together or not at all, each through its own normal rules.
   */
  giveLoan(actor: User, input: unknown): FinanceAccount {
    const v = parse(schemas.giveLoan, input)
    return once(this.db, this.clock, { id: `${v.id}_loan`, kind: 'give_loan', payload: v }, () => this.books.account(v.id), () => {
      this.notFuture(v.startDate, 'startDate')
      if (v.firstDueDate < v.startDate) throw invalid('The first payment cannot be before the money is given.', { firstDueDate: 'Too early' })
      let plan: ReturnType<typeof planLoan>
      try {
        plan = planLoan(v)
      } catch (err) {
        throw invalid((err as Error).message, { count: (err as Error).message })
      }
      if (plan.total !== v.expectedTotal) throw conflict(`The total to pay back is ${rupees(plan.total)}, not ${rupees(v.expectedTotal)}. Check it again. Nothing was saved.`)
      const unit = v.frequency === 'weekly' ? 'week' : 'month'
      const agreement = plan.interest === 0 ? 'no interest' : `${v.percent}% interest ${v.per === 'loan' ? 'once for the whole loan' : `for each ${unit}`}, ${rupees(plan.interest)} in all`
      this.createAccount(actor, {
        id: v.id, customerId: v.customerId, financeType: v.financeType, collateralBacked: v.financeType !== 'free_hand', disbursedAmount: fromPaise(v.principal), startDate: v.startDate,
        interestMethod: plan.interest ? 'fixed_total' : 'unspecified', rateValue: plan.interest ? fromPaise(plan.interest) : '0', rateUnit: 'fixed', repaymentFrequency: v.frequency,
        interestPolicy: plan.interest ? { basis: 'original_principal', partialPeriod: 'completed_only', rounding: 'nearest_paisa' } : null,
        agreementTerms: `${rupees(v.principal)} given, ${agreement}. ${rupees(plan.total)} to pay back in ${v.count} ${v.frequency} instalment${v.count === 1 ? '' : 's'}.`,
        notes: v.notes, collateral: v.financeType === 'free_hand' ? null : v.collateral,
      })
      this.createTransaction(actor, {
        id: `${v.id}_given`, customerId: v.customerId, accountId: v.id, type: 'disbursement', amount: fromPaise(v.principal), date: v.startDate, method: v.method, reference: v.reference,
      })
      if (plan.interest) this.postInterest(actor, v.id, { id: `${v.id}_interest`, asOf: v.startDate, expectedAmount: fromPaise(plan.interest) })
      this.saveSchedule(actor, v.id, {
        id: `${v.id}_plan`, reason: '', lines: plan.lines.map((l) => ({ dueDate: l.dueDate, principal: fromPaise(l.principal), interest: fromPaise(l.interest), other: '0' })),
      })
      return { entityId: v.id, result: this.books.account(v.id) }
    })
  }

  private openAccount(accountId: string): AccountRow {
    const row = this.books.accountRow(accountId)
    if (row.status !== 'active') throw invalid(`This account is ${row.status}. Its records are kept, but nothing more can be entered.`)
    return row
  }

  updateTerms(actor: User, accountId: string, input: unknown): AgreementVersion {
    const v = parse(schemas.updateTerms, input)
    return this.db.tx(() => {
      const account = this.openAccount(accountId)
      const current = this.books.engineTerms(accountId).at(-1)!
      const before = this.books.terms(accountId).at(-1)!
      const next = this.termsVersion(v, { id: `agr_${randomUUID()}`, versionNo: current.versionNo + 1, effectiveFrom: v.effectiveFrom, principal: account.agreed_principal })
      const same = before.effectiveFrom === v.effectiveFrom && before.interestMethod === next.method && before.rateValue === next.rateValue &&
        before.rateUnit === next.rateUnit && before.repaymentFrequency === v.repaymentFrequency && before.agreementTerms === v.agreementTerms &&
        JSON.stringify(before.interestPolicy) === JSON.stringify(next.policy)
      if (same && before.changedReason === v.changedReason) return before // a repeated submission
      if (v.expectedVersionNo !== undefined && v.expectedVersionNo !== current.versionNo) {
        throw conflict('The terms were changed on another device after you opened them. Review the current terms first. Nothing was overwritten.')
      }
      this.notFuture(v.effectiveFrom, 'effectiveFrom')
      if (v.effectiveFrom < current.effectiveFrom) {
        throw invalid(`New terms cannot start before the current terms (${plainDate(current.effectiveFrom)}).`, { effectiveFrom: `On or after ${plainDate(current.effectiveFrom)}` })
      }
      const through = this.books.chargedThrough(accountId)
      if (through && v.effectiveFrom < through) {
        throw invalid(`Interest is already posted up to ${plainDate(through)}. New terms must start on or after that date.`, { effectiveFrom: `On or after ${plainDate(through)}` })
      }
      const boundary = boundaryProblem(current, v.effectiveFrom)
      if (boundary) {
        throw invalid(
          `The current terms charge whole periods. Start the new terms on ${plainDate(boundary.before)} or ${plainDate(boundary.after)}, so that no period is left without a rule.`,
          { effectiveFrom: `Use ${plainDate(boundary.before)} or ${plainDate(boundary.after)}` },
        )
      }
      this.insertTerms(actor, accountId, next, v, v.changedReason)
      this.db.run('UPDATE accounts SET updated_at = ? WHERE id = ?', this.now(), accountId)
      this.log(actor, 'terms.change', 'account', accountId, {
        reason: v.changedReason,
        change: `${before.interestMethod} ${before.rateValue} ${before.rateUnit} → ${next.method} ${next.rateValue} ${next.rateUnit}, from ${v.effectiveFrom}`,
      })
      return this.books.terms(accountId).at(-1)!
    })
  }

  /* ---------------- ledger ---------------- */

  private receiptSnapshot(row: Omit<EntryRow, 'receipt_no'>, receiptNo: string): Receipt {
    const customer = this.books.customerRow(row.customer_id)
    const profile = this.books.profile()
    const reversed = row.reversal_of ? this.books.entry(row.reversal_of) : null
    const allocation = (['principal', 'interest', 'other'] as const).filter((c) => row[c] > 0).map((component) => ({ component, amount: fromPaise(row[component]) }))
    return {
      receiptNo, transactionId: row.id, generatedAt: row.created_at, businessName: profile.businessName, businessContact: profile.businessContact,
      customerName: customer.name, customerPhone: customer.phone, accountLabel: `${TYPE_LABEL[row.finance_type]} · opened ${plainDate(this.books.accountRow(row.account_id).start_date)}`,
      financeType: row.finance_type, type: row.type, amount: fromPaise(row.amount), method: row.method,
      ...(row.reference ? { reference: row.reference } : {}), date: row.date, allocation,
      remainingOutstanding: toOutstanding(this.books.position(row.account_id).balance), actorName: row.actor_name,
      ...(row.notes ? { notes: row.notes } : {}),
      ...(reversed ? { reversalOfReceiptNo: reversed.receipt_no, reversalReason: row.reversal_reason ?? '' } : {}),
    }
  }

  /** The single place where an entry is written: ledger row, receipt number and receipt snapshot together. */
  private post(actor: User, account: AccountRow, e: {
    id: string; type: Transaction['type']; sign: 1 | -1; parts: Components; date: string; method: Transaction['method']
    reference?: string | null; notes?: string | null; reversalOf?: string; reversalReason?: string
  }): Transaction {
    const at = this.now()
    this.db.insert('transactions', {
      id: e.id, account_id: account.id, type: e.type, sign: e.sign, amount: e.parts.principal + e.parts.interest + e.parts.other,
      principal: e.parts.principal, interest: e.parts.interest, other: e.parts.other, date: e.date, method: e.method,
      reference: e.reference ?? null, notes: e.notes ?? null, reversal_of: e.reversalOf ?? null, reversal_reason: e.reversalReason ?? null,
      actor_id: actor.id, created_at: at,
    })
    const seq = (this.db.get<{ s: number | null }>('SELECT max(seq) s FROM receipts')!.s ?? 0) + 1
    const receiptNo = `RCP-${this.clock.today().replaceAll('-', '')}-${String(seq).padStart(6, '0')}`
    const raw = this.db.get<Omit<EntryRow, 'receipt_no'>>(
      `SELECT t.*, a.customer_id, a.finance_type, u.name actor_name FROM transactions t JOIN accounts a ON a.id = t.account_id
       JOIN users u ON u.id = t.actor_id WHERE t.id = ?`, e.id)!
    this.db.insert('receipts', { seq, receipt_no: receiptNo, transaction_id: e.id, snapshot: JSON.stringify(this.receiptSnapshot(raw, receiptNo)), issued_at: at })
    return toTransaction(this.books.entry(e.id))
  }

  private replayEntry = (entityId: string): Transaction => toTransaction(this.books.entry(entityId))

  createTransaction(actor: User, input: unknown): Transaction {
    const v = parse(schemas.createTransaction, input)
    return once(this.db, this.clock, { id: v.id, kind: 'create_transaction', payload: v }, this.replayEntry, () => {
      const account = this.openAccount(v.accountId)
      if (account.customer_id !== v.customerId) throw invalid('This account belongs to another customer.')
      this.notFuture(v.date, 'date')
      if (v.date < account.start_date) throw invalid(`The date is before the account started (${plainDate(account.start_date)}).`, { date: `On or after ${plainDate(account.start_date)}` })

      let parts: Components
      if (v.type === 'disbursement') {
        parts = { principal: v.amount, interest: 0, other: 0 }
      } else {
        parts = { principal: 0, interest: 0, other: 0 }
        for (const a of v.allocation ?? []) parts[a.component] += a.amount
        if (parts.principal + parts.interest + parts.other !== v.amount) {
          throw invalid('The allocation must add up to the full amount. The system does not split it for you.', { allocation: 'Must equal the amount' })
        }
      }

      if (v.type === 'adjustment') {
        if (parts.principal > 0) throw invalid('A charge can only add interest or other dues.', { allocation: 'No principal' })
        if (!v.notes) throw invalid('Explain what this charge is for.', { notes: 'Required' })
        if (parts.interest > 0) {
          const calc = this.books.interest(account.id)
          if (calc.configured && calc.notes.length === 0) {
            throw invalid('This account calculates interest from its agreed rate. Post the calculated interest instead.')
          }
        }
      } else if (v.method === 'non_cash') {
        throw invalid('Choose how the money was paid.', { method: 'Required' })
      }

      const position = this.books.position(account.id)
      if (v.type === 'receipt') {
        if (parts.principal > position.balance.principal) {
          throw invalid(`Only ${fromPaise(position.balance.principal)} of principal is outstanding.`, { allocation: 'More than the outstanding principal' })
        }
        if (lowestPrincipal([...this.books.principalEvents(account.id), { date: v.date, delta: -parts.principal }]) < 0) {
          throw invalid('On this date the outstanding principal was lower than this payment. Check the date.', { date: 'Before the matching disbursement' })
        }
      }
      if (v.type !== 'adjustment' && !v.confirmDuplicate) {
        const twin = this.books.entries('account_id = ? AND type = ? AND amount = ? AND date = ? AND reversed_by IS NULL', [account.id, v.type, v.amount, v.date])[0]
        if (twin) {
          throw conflict(`Possible duplicate: ${twin.receipt_no} already records ${fromPaise(v.amount)} (${METHOD_LABEL[twin.method]}) for this account on ${plainDate(v.date)}. Record it again only if this is a separate payment.`)
        }
      }

      const result = this.post(actor, account, {
        id: v.id, type: v.type, sign: v.type === 'receipt' ? -1 : 1, parts, date: v.date,
        method: v.type === 'adjustment' ? 'non_cash' : v.method, reference: v.reference, notes: v.notes,
      })
      this.log(actor, `transaction.${v.type}`, 'transaction', v.id, { change: `${result.receiptNo}: ${result.amount}, ${v.date}` })
      return { entityId: v.id, result }
    })
  }

  postInterest(actor: User, accountId: string, input: unknown): Transaction {
    const v = parse(schemas.postInterest, input)
    return once(this.db, this.clock, { id: v.id, kind: 'post_interest', payload: { accountId, ...v } }, this.replayEntry, () => {
      const account = this.openAccount(accountId)
      this.notFuture(v.asOf, 'asOf')
      const calc = this.books.interest(accountId, v.asOf)
      if (!calc.configured || !calc.from || !calc.to) throw invalid('There is no calculated interest to post for this date.')
      if (toPaise(calc.amount) !== v.expectedAmount) {
        throw conflict(`The calculated interest is now ${calc.amount}, not ${fromPaise(v.expectedAmount)}. Review it again before posting.`)
      }
      const result = this.post(actor, account, {
        id: v.id, type: 'adjustment', sign: 1, parts: { principal: 0, interest: v.expectedAmount, other: 0 }, date: v.asOf, method: 'non_cash',
        notes: `Interest for ${plainDate(calc.from)} to ${plainDate(calc.to)}`,
      })
      this.db.insert('interest_charges', { transaction_id: v.id, account_id: accountId, period_from: calc.from, period_to: calc.to, breakdown: JSON.stringify(calc) })
      this.log(actor, 'interest.post', 'transaction', v.id, { change: `${result.receiptNo}: ${calc.amount} for ${calc.from} to ${calc.to}` })
      return { entityId: v.id, result: this.replayEntry(v.id) }
    })
  }

  reverseTransaction(actor: User, transactionId: string, input: unknown): Transaction {
    const v = parse(schemas.reverse, input)
    return once(this.db, this.clock, { id: v.id, kind: 'reverse_transaction', payload: { transactionId, ...v } }, this.replayEntry, () => {
      const original = this.books.entry(transactionId)
      const account = this.openAccount(original.account_id)
      if (original.type === 'reversal') throw invalid('A correction cannot be reversed. Record the entry again instead.')
      if (original.reversed_by) throw conflict('This entry was already reversed.')
      this.notFuture(v.date, 'date')
      if (v.date < original.date) throw invalid(`The correction cannot be dated before the entry (${plainDate(original.date)}).`, { date: `On or after ${plainDate(original.date)}` })
      const charges = this.books.charges(account.id)
      if (charges.some((c) => c.id === transactionId) && charges.at(-1)!.id !== transactionId) {
        throw invalid('Reverse the latest interest charge first. Later charges continue from this one.')
      }
      if (original.type === 'disbursement' &&
        lowestPrincipal(this.books.principalEvents(account.id, transactionId)) < 0) {
        throw invalid('Principal was already repaid against this disbursement. Reverse those payments first.')
      }
      const result = this.post(actor, account, {
        id: v.id, type: 'reversal', sign: original.sign === 1 ? -1 : 1,
        parts: { principal: original.principal, interest: original.interest, other: original.other },
        date: v.date, method: original.method, reversalOf: original.id, reversalReason: v.reason,
      })
      this.log(actor, 'transaction.reverse', 'transaction', original.id, { reason: v.reason, change: `${original.receipt_no} (${result.amount}) reversed by ${result.receiptNo}` })
      return { entityId: v.id, result }
    })
  }

  /** The stored receipt. Later corrections are added as a note; the original never changes. */
  receipt(transactionId: string): Receipt {
    const row = this.db.get<{ snapshot: string }>('SELECT snapshot FROM receipts WHERE transaction_id = ?', transactionId)
    if (!row) throw notFound('Receipt')
    const by = this.books.entry(transactionId).reversed_by
    return { ...(JSON.parse(row.snapshot) as Receipt), ...(by ? { reversedByReceiptNo: this.books.entry(by).receipt_no } : {}) }
  }

  /* ---------------- schedules ---------------- */

  saveSchedule(actor: User, accountId: string, input: unknown): DueItem[] {
    const v = parse(schemas.schedule, input)
    const current = () => this.books.dueItems({ accountId }, true)
    return once(this.db, this.clock, { id: v.id, kind: 'save_schedule', payload: { accountId, ...v } }, current, () => {
      const account = this.openAccount(accountId)
      const version = (this.db.get<{ n: number | null }>('SELECT max(version_no) n FROM schedules WHERE account_id = ?', accountId)!.n ?? 0) + 1
      if (version > 1 && !v.reason) throw invalid('Explain why the schedule is being replaced.', { reason: 'Required' })
      for (const l of v.lines) {
        if (l.principal + l.interest + l.other === 0) throw invalid(`The instalment due ${plainDate(l.dueDate)} has no amount.`)
        if (l.dueDate < account.start_date) throw invalid(`The instalment due ${plainDate(l.dueDate)} is before the account started.`)
      }
      if (new Set(v.lines.map((l) => l.dueDate)).size !== v.lines.length) throw invalid('Two instalments have the same due date.')
      const after = version === 1 ? 0 : (this.db.get<{ s: number | null }>('SELECT max(seq) s FROM transactions')!.s ?? 0)
      this.db.insert('schedules', { id: v.id, account_id: accountId, version_no: version, after_txn_seq: after, reason: v.reason || 'First schedule', user_id: actor.id, created_at: this.now() })
      for (const l of v.lines) {
        this.db.insert('schedule_lines', { id: `due_${randomUUID()}`, schedule_id: v.id, due_date: l.dueDate, principal: l.principal, interest: l.interest, other: l.other })
      }
      const total = v.lines.reduce((s, l) => s + l.principal + l.interest + l.other, 0)
      this.log(actor, 'schedule.save', 'account', accountId, { reason: v.reason || null, change: `Version ${version}: ${v.lines.length} instalments, total ${fromPaise(total)}` })
      return { entityId: accountId, result: current() }
    })
  }

  setFollowUp(actor: User, lineId: string, input: unknown): DueItem {
    const v = parse(schemas.followUp, input)
    return this.db.tx(() => {
      const line = this.db.get<{ account_id: string }>('SELECT s.account_id FROM schedule_lines l JOIN schedules s ON s.id = l.schedule_id WHERE l.id = ?', lineId)
      if (!line) throw notFound('Instalment')
      this.db.run(
        `INSERT INTO follow_ups VALUES (?, ?, ?, ?) ON CONFLICT(line_id) DO UPDATE SET done = excluded.done, note = excluded.note, updated_at = excluded.updated_at`,
        lineId, v.done ? 1 : 0, v.note, this.now())
      this.log(actor, 'collection.follow_up', 'account', line.account_id, { reason: v.note, change: v.done ? 'done' : 'open' })
      const item = this.books.dueItems({ accountId: line.account_id }, true).find((d) => d.scheduleItemId === lineId)
      if (!item) throw conflict('This schedule was replaced. Refresh the list.')
      return item
    })
  }

  /* ---------------- settlement ---------------- */

  settlement(accountId: string): SettlementPreview {
    const stored = this.db.get<{ statement: string }>('SELECT statement FROM settlements WHERE account_id = ?', accountId)
    if (stored) return JSON.parse(stored.statement) as SettlementPreview
    const account = this.books.accountRow(accountId)
    const pos = this.books.position(accountId)
    const outstanding = toOutstanding(pos.balance)
    const calc = this.books.interest(accountId)
    const blockers: string[] = []
    const reminders: string[] = []
    if (account.status !== 'active') blockers.push(`The account is ${account.status}.`)
    if (pos.entries === 0) blockers.push('Nothing is recorded in this ledger yet. Record the disbursement, or cancel the account if it was opened by mistake.')
    for (const c of ['principal', 'interest', 'other'] as const) {
      if (outstanding[c] !== '0.00') blockers.push(`${rupees(outstanding[c])} of ${c === 'other' ? 'other dues' : c} is outstanding.`)
    }
    if (calc.configured && calc.amount !== '0.00') blockers.push(`${rupees(calc.amount)} of calculated interest is not posted yet.`)
    if (!calc.configured && pos.entries > 0 && pos.charged.interest === 0) {
      reminders.push('No interest was charged on this account, and its rate is not set up for calculation. Confirm that no interest is due.')
    }
    if (calc.configured) reminders.push(...calc.notes)
    if (outstanding.unmatchedInterest !== '0.00') reminders.push(`${rupees(outstanding.unmatchedInterest)} of interest was received that was never charged to the ledger.`)
    if (outstanding.unmatchedOther !== '0.00') reminders.push(`${rupees(outstanding.unmatchedOther)} of other dues was received that was never charged to the ledger.`)
    const held = this.books.collaterals({ accountId }).filter((c) => c.status === 'held').length
    if (held > 0) reminders.push(`${held} collateral ${held === 1 ? 'item is' : 'items are'} still held. Record the release when it is returned.`)
    return {
      accountId, generatedAt: this.now(), status: 'preview', outstanding, disbursedTotal: fromPaise(pos.disbursed),
      receivedTotal: fromPaise(pos.received.principal + pos.received.interest + pos.received.other),
      received: { principal: fromPaise(pos.received.principal), interest: fromPaise(pos.received.interest), other: fromPaise(pos.received.other) },
      charged: { interest: fromPaise(pos.charged.interest), other: fromPaise(pos.charged.other) },
      unpostedInterest: calc, canClose: blockers.length === 0, blockers, reminders, terms: this.books.terms(accountId).at(-1)!,
    }
  }

  closeAccount(actor: User, accountId: string, input: unknown): FinanceAccount {
    const v = parse(schemas.close, input)
    return this.db.tx(() => {
      if (this.db.get("SELECT 1 FROM accounts WHERE id = ? AND status = 'closed'", accountId)) return this.books.account(accountId)
      const preview = this.settlement(accountId)
      if (!preview.canClose) throw invalid(`This account cannot be closed. ${preview.blockers.join(' ')}`)
      const today = this.clock.today()
      const final: SettlementPreview = { ...preview, status: 'final', canClose: false, closedAt: today, closedBy: actor.name, ...(v.note ? { note: v.note } : {}) }
      this.db.insert('settlements', { account_id: accountId, closed_at: today, actor_id: actor.id, statement: JSON.stringify(final) })
      this.db.run("UPDATE accounts SET status = 'closed', closed_at = ?, updated_at = ? WHERE id = ?", today, this.now(), accountId)
      this.log(actor, 'account.close', 'account', accountId, { reason: v.note, change: `Received ${final.receivedTotal}, disbursed ${final.disbursedTotal}` })
      return this.books.account(accountId)
    })
  }

  cancelAccount(actor: User, accountId: string, input: unknown): FinanceAccount {
    const v = parse(schemas.reason, input)
    return this.db.tx(() => {
      this.openAccount(accountId)
      if (this.books.position(accountId).entries > 0) throw invalid('This ledger has entries, so the account cannot be cancelled. Settle and close it instead.')
      this.db.run("UPDATE accounts SET status = 'cancelled', closed_at = ?, updated_at = ? WHERE id = ?", this.clock.today(), this.now(), accountId)
      this.log(actor, 'account.cancel', 'account', accountId, { reason: v.reason })
      return this.books.account(accountId)
    })
  }

  /* ---------------- collateral ---------------- */

  private collateral(collateralId: string): Collateral {
    const c = this.books.collaterals({ id: collateralId })[0]
    if (!c) throw notFound('Collateral')
    return c
  }

  addCollateralPhotos(actor: User, collateralId: string, input: unknown): Collateral {
    const v = parse(schemas.photos, input)
    return this.db.tx(() => {
      const c = this.collateral(collateralId)
      if (c.photos.length + v.photos.length > 20) throw invalid('At most 20 photos per collateral item.')
      for (const p of v.photos) this.db.insert('collateral_photos', { collateral_id: collateralId, photo_id: this.savePhoto(p) })
      this.log(actor, 'collateral.photos', 'collateral', collateralId, { change: `${v.photos.length} added` })
      return this.collateral(collateralId)
    })
  }

  releaseCollateral(actor: User, collateralId: string, input: unknown): Collateral {
    const v = parse(schemas.note, input)
    return this.db.tx(() => {
      const c = this.collateral(collateralId)
      if (c.status === 'released') {
        if (c.releaseNote === v.note) return c
        throw conflict('This collateral was already released.')
      }
      this.db.run("UPDATE collaterals SET status = 'released', released_at = ?, release_note = ? WHERE id = ?", this.clock.today(), v.note, collateralId)
      this.log(actor, 'collateral.release', 'collateral', collateralId, { reason: v.note, change: 'held → released' })
      return this.collateral(collateralId)
    })
  }

  /* ---------------- cash ---------------- */

  setOpeningCash(actor: User, input: unknown): CashbookDay {
    const v = parse(schemas.opening, input)
    this.notFuture(v.date, 'date')
    return this.db.tx(() => {
      const before = cashbookDay(this.books, v.date)
      this.db.insert('cash_openings', { date: v.date, amount: v.amount, note: v.note, actor_id: actor.id, created_at: this.now() })
      this.log(actor, 'cashbook.opening', 'cashbook', v.date, { reason: v.note, change: `${before.openingCash} → ${fromPaise(v.amount)}` })
      return cashbookDay(this.books, v.date)
    })
  }

  recordCashCount(actor: User, day: string, input: unknown): CashbookDay {
    const v = parse(schemas.count, input)
    parse(date, day)
    this.notFuture(day, 'date')
    return this.db.tx(() => {
      this.db.insert('cash_counts', { date: day, amount: v.actualCountedCash, note: v.note, actor_id: actor.id, created_at: this.now() })
      const after = cashbookDay(this.books, day)
      this.log(actor, 'cashbook.count', 'cashbook', day, { reason: v.note, change: `counted ${after.actualCountedCash}, expected ${after.expectedClosingCash}` })
      return after
    })
  }

  createExpense(actor: User, input: unknown): Expense {
    const v = parse(schemas.expense, input)
    const read = (e: string) => this.books.toExpense(this.books.expenses('id = ?', [e])[0]!)
    return once(this.db, this.clock, { id: v.id, kind: 'create_expense', payload: v }, read, () => {
      this.notFuture(v.date, 'date')
      this.db.insert('expenses', {
        id: v.id, date: v.date, amount: v.amount, category: v.category, method: v.method, notes: v.notes,
        photo_id: v.attachment ? this.savePhoto(v.attachment) : null, sign: 1, reversal_of: null, reversal_reason: null, actor_id: actor.id, created_at: this.now(),
      })
      this.log(actor, 'expense.create', 'expense', v.id, { change: `${fromPaise(v.amount)}, ${v.category}, ${v.date}` })
      return { entityId: v.id, result: read(v.id) }
    })
  }

  reverseExpense(actor: User, expenseId: string, input: unknown): Expense {
    const v = parse(schemas.reverse, input)
    const read = (e: string) => this.books.toExpense(this.books.expenses('id = ?', [e])[0]!)
    return once(this.db, this.clock, { id: v.id, kind: 'reverse_expense', payload: { expenseId, ...v } }, read, () => {
      const original = this.books.expenses('id = ?', [expenseId])[0]
      if (!original) throw notFound('Expense')
      if (original.reversal_of) throw invalid('A correction cannot be reversed. Record the expense again instead.')
      if (original.reversed_by) throw conflict('This expense was already reversed.')
      this.notFuture(v.date, 'date')
      if (v.date < original.date) throw invalid(`The correction cannot be dated before the expense (${plainDate(original.date)}).`, { date: `On or after ${plainDate(original.date)}` })
      this.db.insert('expenses', {
        id: v.id, date: v.date, amount: original.amount, category: original.category, method: original.method, notes: null, photo_id: null,
        sign: -1, reversal_of: expenseId, reversal_reason: v.reason, actor_id: actor.id, created_at: this.now(),
      })
      this.log(actor, 'expense.reverse', 'expense', expenseId, { reason: v.reason, change: fromPaise(original.amount) })
      return { entityId: v.id, result: read(v.id) }
    })
  }

  saveProfile(actor: User, input: unknown): BusinessProfile {
    const v = parse(schemas.profile, input)
    return this.db.tx(() => {
      const before = this.books.profile()
      this.books.setMeta('business_name', v.businessName)
      this.books.setMeta('business_contact', v.businessContact)
      this.log(actor, 'business.profile', 'settings', 'business', { change: `${before.businessName || '—'} → ${v.businessName || '—'}` })
      return this.books.profile()
    })
  }
}

