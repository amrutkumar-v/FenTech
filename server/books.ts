import type {
  AccountSummary, AgreementVersion, Collateral, Customer, CustomerSummary, DateRange, DueItem, Expense,
  FinanceType, InterestCalculation, InterestPolicy, PhotoRef, Transaction,
} from '@/domain/types'
import {
  addComponents, calculateInterest, fromPaise, matchSchedule, sumOutstanding, toOutstanding, whyNotCalculable, ZERO,
  type Components, type MatchedLine, type PrincipalEvent, type ScheduleLine, type TermsVersion,
} from '../src/finance/engine.ts'
import type { Db } from './db.ts'
import { plainDate, type Clock } from './core.ts'
import { notFound } from './errors.ts'

export const TYPE_LABEL: Record<FinanceType, string> = {
  free_hand: 'Free Hand', gold: 'Gold', papers: 'Papers', property: 'Property', other: 'Other',
}

/* Database rows */

/** Stored when no number was given: the column may not be empty. Never shown. */
export const NO_PHONE = '-'

export interface CustomerRow {
  id: string; name: string; father_name: string | null; phone: string; phone_digits: string; address: string | null; notes: string | null
  photo_id: string | null; status: 'active' | 'inactive'; created_at: string; updated_at: string
}
export interface AccountRow {
  id: string; customer_id: string; finance_type: FinanceType; collateral_backed: number; agreed_principal: number
  start_date: string; status: 'active' | 'closed' | 'cancelled'; closed_at: string | null; notes: string | null
  created_at: string; updated_at: string; customer_name: string; customer_phone: string; father_name: string | null; photo_id: string | null
}
export interface AgreementRow {
  id: string; account_id: string; version_no: number; effective_from: string; principal: number
  interest_method: AgreementVersion['interestMethod']; rate_value: string; rate_unit: AgreementVersion['rateUnit']
  repayment_frequency: AgreementVersion['repaymentFrequency']; interest_policy: string | null
  agreement_terms: string; changed_reason: string | null; user_id: string; created_at: string
}
export interface EntryRow {
  seq: number; id: string; account_id: string; type: Transaction['type']; kind: Transaction['type']; sign: number
  amount: number; principal: number; interest: number; other: number; date: string; method: Transaction['method']
  reference: string | null; notes: string | null; reversal_of: string | null; reversal_reason: string | null
  reversed_by: string | null; actor_id: string; actor_name: string; created_at: string; customer_id: string
  customer_name: string; finance_type: FinanceType; receipt_no: string; period_from: string | null; period_to: string | null
}
interface PhotoRow { id: string; file_name: string; content_type: string; size_bytes: number; uploaded_at: string }
interface LineRow {
  id: string; schedule_id: string; account_id: string; due_date: string; principal: number; interest: number; other: number
  done: number | null; note: string | null; after_txn_seq: number
}
export interface ExpenseRow {
  seq: number; id: string; date: string; amount: number; category: Expense['category']; method: Expense['method']
  notes: string | null; photo_id: string | null; sign: number; reversal_of: string | null; reversal_reason: string | null
  actor_id: string; actor_name: string; created_at: string; reversed_by: string | null
}
type DueLine = ScheduleLine & { row: LineRow }

const opt = <K extends string, V>(key: K, value: V | null | undefined): { [P in K]?: V } =>
  (value === null || value === undefined ? {} : { [key]: value }) as { [P in K]?: V }

export const effectOf = (r: { sign: number } & Components): Components => ({
  principal: r.sign * r.principal, interest: r.sign * r.interest, other: r.sign * r.other,
})

export function toTransaction(r: EntryRow): Transaction {
  const e = effectOf(r)
  return {
    id: r.id, idempotencyKey: r.id, customerId: r.customer_id, accountId: r.account_id, type: r.type,
    amount: fromPaise(r.amount), date: r.date, datetime: r.created_at, method: r.method,
    ...opt('reference', r.reference), ...opt('notes', r.notes),
    allocation: (['principal', 'interest', 'other'] as const)
      .filter((c) => r[c] > 0).map((component) => ({ component, amount: fromPaise(r[component]) })),
    effect: { principal: fromPaise(e.principal), interest: fromPaise(e.interest), other: fromPaise(e.other) },
    receiptNo: r.receipt_no, customerName: r.customer_name, financeType: r.finance_type,
    ...(r.period_from && r.period_to ? { chargePeriod: { from: r.period_from, to: r.period_to } } : {}),
    actorId: r.actor_id, actorName: r.actor_name, syncState: 'synced',
    ...opt('reversalOfId', r.reversal_of), ...opt('reversalReason', r.reversal_reason), ...opt('reversedById', r.reversed_by),
    createdAt: r.created_at,
  }
}

export interface AccountPosition {
  balance: Components
  /** Net of corrections. */
  disbursed: number
  received: Components
  charged: Components
  entries: number
  lastPaymentDate: string | null
}
const NO_POSITION: AccountPosition = {
  balance: ZERO, disbursed: 0, received: ZERO, charged: ZERO, entries: 0, lastPaymentDate: null,
}

interface Scope { accountId?: string; customerId?: string }

function group<T, K extends string>(rows: T[], key: (r: T) => K): Map<K, T[]> {
  const m = new Map<K, T[]>()
  for (const r of rows) {
    const k = key(r)
    const list = m.get(k)
    if (list) list.push(r)
    else m.set(k, [r])
  }
  return m
}

/** Read side of the ledger. Every figure is derived from posted entries; no balance is stored. */
export class Books {
  readonly db: Db
  readonly clock: Clock

  constructor(db: Db, clock: Clock) {
    this.db = db
    this.clock = clock
  }

  /** SQL condition on accounts "a" for a scope. */
  private scope(s: Scope): { sql: string; params: string[] } {
    if (s.accountId) return { sql: 'a.id = ?', params: [s.accountId] }
    if (s.customerId) return { sql: 'a.customer_id = ?', params: [s.customerId] }
    return { sql: '1 = 1', params: [] }
  }

  /* ---------------- photos ---------------- */

  photo(id: string | null): PhotoRef | undefined {
    if (!id) return undefined
    const p = this.db.get<PhotoRow>('SELECT id, file_name, content_type, size_bytes, uploaded_at FROM photos WHERE id = ?', id)
    return p && {
      id: p.id, url: `/api/photos/${p.id}`, fileName: p.file_name, contentType: p.content_type,
      sizeBytes: p.size_bytes, uploadedAt: p.uploaded_at, pendingSync: false,
    }
  }

  /* ---------------- positions ---------------- */

  /** Ledger position per account, optionally as it stood at the end of a date. */
  positions(s: Scope = {}, asOf?: string): Map<string, AccountPosition> {
    const { sql, params } = this.scope(s)
    const rows = this.db.all<Record<string, number> & { account_id: string; last: string | null }>(
      `SELECT t.account_id, count(*) n,
        sum(t.sign*t.principal) bp, sum(t.sign*t.interest) bi, sum(t.sign*t.other) bo,
        sum(CASE WHEN COALESCE(o.type,t.type)='disbursement' THEN t.sign*t.amount ELSE 0 END) disbursed,
        sum(CASE WHEN COALESCE(o.type,t.type)='receipt' THEN -t.sign*t.principal ELSE 0 END) rp,
        sum(CASE WHEN COALESCE(o.type,t.type)='receipt' THEN -t.sign*t.interest ELSE 0 END) ri,
        sum(CASE WHEN COALESCE(o.type,t.type)='receipt' THEN -t.sign*t.other ELSE 0 END) ro,
        sum(CASE WHEN COALESCE(o.type,t.type)='adjustment' THEN t.sign*t.interest ELSE 0 END) ci,
        sum(CASE WHEN COALESCE(o.type,t.type)='adjustment' THEN t.sign*t.other ELSE 0 END) co,
        max(CASE WHEN t.type='receipt' AND r.id IS NULL THEN t.date END) last
       FROM transactions t JOIN accounts a ON a.id = t.account_id
       LEFT JOIN transactions o ON o.id = t.reversal_of
       LEFT JOIN transactions r ON r.reversal_of = t.id
       WHERE ${sql} ${asOf ? 'AND t.date <= ?' : ''} GROUP BY t.account_id`,
      ...params, ...(asOf ? [asOf] : []),
    )
    return new Map(rows.map((r) => [r.account_id, {
      balance: { principal: r.bp!, interest: r.bi!, other: r.bo! },
      disbursed: r.disbursed!,
      received: { principal: r.rp!, interest: r.ri!, other: r.ro! },
      charged: { principal: 0, interest: r.ci!, other: r.co! },
      entries: r.n!, lastPaymentDate: r.last,
    }]))
  }

  position(accountId: string): AccountPosition {
    return this.positions({ accountId }).get(accountId) ?? NO_POSITION
  }

  /** Principal movements that still stand. A cancelled entry and its correction both drop out: it never took place. */
  principalEvents(accountId: string, without = ''): PrincipalEvent[] {
    return this.db.all<{ date: string; delta: number }>(
      `SELECT date, sign*principal AS delta FROM transactions t WHERE account_id = ? AND principal > 0 AND id <> ? AND reversal_of IS NULL
       AND NOT EXISTS (SELECT 1 FROM transactions r WHERE r.reversal_of = t.id) ORDER BY date, seq`, accountId, without,
    ).map((e) => ({ date: e.date, delta: e.delta }))
  }

  /* ---------------- terms and interest ---------------- */

  terms(accountId: string): AgreementVersion[] {
    return this.toAgreements(this.db.all<AgreementRow>('SELECT * FROM agreements WHERE account_id = ? ORDER BY version_no', accountId))
  }

  private toAgreements(rows: AgreementRow[]): AgreementVersion[] {
    return rows.map((r, i) => ({
      id: r.id, accountId: r.account_id, versionNo: r.version_no, effectiveFrom: r.effective_from,
      effectiveTo: rows[i + 1]?.effective_from ?? null, principalAmount: fromPaise(r.principal),
      interestMethod: r.interest_method, rateValue: r.rate_value, rateUnit: r.rate_unit,
      repaymentFrequency: r.repayment_frequency,
      interestPolicy: r.interest_policy ? (JSON.parse(r.interest_policy) as InterestPolicy) : null,
      agreementTerms: r.agreement_terms, ...opt('changedReason', r.changed_reason),
      authorizingUserId: r.user_id, createdAt: r.created_at,
    }))
  }

  engineTerms(accountId: string): TermsVersion[] {
    const rows = this.db.all<AgreementRow>('SELECT * FROM agreements WHERE account_id = ? ORDER BY version_no', accountId)
    return rows.map((r, i) => ({
      id: r.id, versionNo: r.version_no, effectiveFrom: r.effective_from,
      effectiveTo: rows[i + 1]?.effective_from ?? null, principal: r.principal, method: r.interest_method,
      rateValue: r.rate_value, rateUnit: r.rate_unit,
      policy: r.interest_policy ? (JSON.parse(r.interest_policy) as InterestPolicy) : null,
    }))
  }

  /** Interest charges in force (not reversed), newest last. */
  charges(accountId: string): { id: string; seq: number; from: string; to: string; versionNos: number[] }[] {
    return this.db.all<{ id: string; seq: number; period_from: string; period_to: string; breakdown: string }>(
      `SELECT t.id, t.seq, c.period_from, c.period_to, c.breakdown FROM interest_charges c
       JOIN transactions t ON t.id = c.transaction_id
       WHERE c.account_id = ? AND NOT EXISTS (SELECT 1 FROM transactions r WHERE r.reversal_of = t.id) ORDER BY t.seq`, accountId,
    ).map((c) => ({
      id: c.id, seq: c.seq, from: c.period_from, to: c.period_to,
      versionNos: (JSON.parse(c.breakdown) as InterestCalculation).lines.map((l) => l.versionNo),
    }))
  }

  chargedThrough(accountId: string): string | null {
    return this.charges(accountId).reduce<string | null>((m, c) => (m === null || c.to > m ? c.to : m), null)
  }

  interest(accountId: string, asOf = this.clock.today()): InterestCalculation {
    const versions = this.engineTerms(accountId)
    const events = this.principalEvents(accountId)
    if (events.length === 0) {
      return {
        configured: versions.some((v) => whyNotCalculable(v) === null), asOf, from: null, to: null, amount: '0.00', lines: [],
        notes: ['No disbursement is recorded yet, so there is nothing to charge interest on.'],
      }
    }
    const charges = this.charges(accountId)
    const through = charges.reduce<string | null>((m, c) => (m === null || c.to > m ? c.to : m), null)
    const charged = new Set(charges.flatMap((c) => c.versionNos))
    const result = calculateInterest({
      versions, events, asOf, chargedThrough: through,
      chargedFixedVersionIds: new Set(versions.filter((v) => v.method === 'fixed_total' && charged.has(v.versionNo)).map((v) => v.id)),
    })
    const last = charges.at(-1)
    if (last && through) {
      const late = this.db.get<{ n: number }>(
        // New entries that still stand, and corrections of entries the posted interest had counted.
        `SELECT count(*) n FROM transactions t LEFT JOIN transactions o ON o.id = t.reversal_of
         WHERE t.account_id = ? AND t.principal > 0 AND t.seq > ? AND coalesce(o.date, t.date) < ?
         AND (o.seq < ? OR (o.id IS NULL AND NOT EXISTS (SELECT 1 FROM transactions r WHERE r.reversal_of = t.id)))`,
        accountId, last.seq, through, last.seq,
      )!.n
      if (late > 0) {
        result.notes.push(
          `${late} principal ${late === 1 ? 'entry was' : 'entries were'} recorded after interest was posted up to ${plainDate(through)}, but dated earlier. ` +
          'The posted interest does not include this. To recalculate, reverse the latest interest charge and post it again.',
        )
      }
    }
    return result
  }

  /* ---------------- schedules ---------------- */

  /** Current schedule per account, matched with payments. */
  matched(s: Scope = {}, today = this.clock.today()): Map<string, MatchedLine<DueLine>[]> {
    const { sql, params } = this.scope(s)
    const rows = this.db.all<LineRow>(
      `SELECT l.*, s.account_id, s.after_txn_seq, f.done, f.note FROM schedules s
       JOIN accounts a ON a.id = s.account_id JOIN schedule_lines l ON l.schedule_id = s.id
       LEFT JOIN follow_ups f ON f.line_id = l.id
       WHERE ${sql} AND s.version_no = (SELECT max(version_no) FROM schedules x WHERE x.account_id = s.account_id)
       ORDER BY l.due_date, l.rowid`, ...params,
    )
    const out = new Map<string, MatchedLine<DueLine>[]>()
    if (rows.length === 0) return out
    const received = new Map(this.db.all<{ account_id: string; p: number; i: number; o: number }>(
      `SELECT t.account_id, sum(t.principal) p, sum(t.interest) i, sum(t.other) o FROM transactions t
       JOIN accounts a ON a.id = t.account_id
       JOIN schedules s ON s.account_id = t.account_id AND s.version_no = (SELECT max(version_no) FROM schedules x WHERE x.account_id = t.account_id)
       WHERE ${sql} AND t.type = 'receipt' AND t.seq > s.after_txn_seq
         AND NOT EXISTS (SELECT 1 FROM transactions r WHERE r.reversal_of = t.id)
       GROUP BY t.account_id`, ...params,
    ).map((r) => [r.account_id, { principal: r.p, interest: r.i, other: r.o }]))
    for (const [id, lines] of group(rows, (r) => r.account_id)) {
      out.set(id, matchSchedule<DueLine>(
        lines.map((row) => ({ dueDate: row.due_date, principal: row.principal, interest: row.interest, other: row.other, row })),
        received.get(id) ?? ZERO, today,
      ))
    }
    return out
  }

  dueItems(s: Scope = {}, includeClosed = false): DueItem[] {
    const matched = this.matched(s)
    if (matched.size === 0) return []
    const accounts = new Map(this.accountRows(s).map((a) => [a.id, a]))
    const positions = this.positions(s)
    const items: DueItem[] = []
    for (const [id, lines] of matched) {
      const a = accounts.get(id)!
      if (a.status !== 'active' && !includeClosed) continue
      lines.forEach((m, i) => items.push({
        scheduleItemId: m.line.row.id, accountId: id, customerId: a.customer_id, customerName: a.customer_name,
        customerPhone: a.customer_phone, accountLabel: TYPE_LABEL[a.finance_type], financeType: a.finance_type,
        dueDate: m.line.dueDate, expectedAmount: fromPaise(m.expected), paidAmount: fromPaise(m.paid),
        balanceAmount: fromPaise(m.expected - m.paid), status: m.status, overdueDays: m.overdueDays,
        lastPaymentDate: positions.get(id)?.lastPaymentDate ?? null, followUpDone: m.line.row.done === 1,
        ...opt('followUpNote', m.line.row.note), instalmentNo: i + 1, instalmentCount: lines.length,
        expected: { principal: fromPaise(m.line.principal), interest: fromPaise(m.line.interest), other: fromPaise(m.line.other) },
        freshness: 'confirmed',
      }))
    }
    return items.sort((x, y) => (x.dueDate < y.dueDate ? -1 : x.dueDate > y.dueDate ? 1 : x.customerName.localeCompare(y.customerName)))
  }

  /* ---------------- accounts ---------------- */

  accountRows(s: Scope = {}): AccountRow[] {
    const { sql, params } = this.scope(s)
    return this.db.all<AccountRow>(
      `SELECT a.*, c.name customer_name, CASE c.phone WHEN '${NO_PHONE}' THEN '' ELSE c.phone END customer_phone, c.father_name, c.photo_id FROM accounts a JOIN customers c ON c.id = a.customer_id
       WHERE ${sql} ORDER BY a.created_at DESC, a.rowid DESC`, ...params,
    )
  }

  accountRow(id: string): AccountRow {
    const row = this.accountRows({ accountId: id })[0]
    if (!row) throw notFound('Account')
    return row
  }

  accounts(s: Scope = {}): AccountSummary[] {
    const { sql, params } = this.scope(s)
    const rows = this.accountRows(s)
    if (rows.length === 0) return []
    const agreements = group(this.db.all<AgreementRow>(
      `SELECT g.* FROM agreements g JOIN accounts a ON a.id = g.account_id WHERE ${sql} ORDER BY g.version_no`, ...params,
    ), (g) => g.account_id)
    const positions = this.positions(s)
    const matched = this.matched(s)
    return rows.map((a) => {
      const pos = positions.get(a.id) ?? NO_POSITION
      const outstanding = toOutstanding(pos.balance)
      const versions = this.toAgreements(agreements.get(a.id)!)
      const unpaid = (matched.get(a.id) ?? []).filter((m) => m.status !== 'paid')
      const open = a.status === 'active'
      const calculable = open && this.engineReady(agreements.get(a.id)!)
      const unposted = calculable ? this.interest(a.id).amount : null
      const overdueDays = open ? Math.max(0, ...unpaid.map((m) => m.overdueDays)) : 0
      const cleared = pos.entries > 0 && outstanding.total === '0.00' && (unposted === null || unposted === '0.00')
      return {
        id: a.id, customerId: a.customer_id, financeType: a.finance_type, collateralBacked: a.collateral_backed === 1,
        disbursedAmount: fromPaise(a.agreed_principal), startDate: a.start_date,
        status: !open ? a.status : cleared ? 'settled' : overdueDays > 0 ? 'overdue' : 'active',
        currentTerms: versions.at(-1)!, ...opt('notes', a.notes), ...opt('closedAt', a.closed_at),
        createdAt: a.created_at, updatedAt: a.updated_at, syncState: 'synced',
        customerName: a.customer_name, customerPhone: a.customer_phone, outstanding,
        disbursedTotal: fromPaise(pos.disbursed),
        receivedTotal: fromPaise(pos.received.principal + pos.received.interest + pos.received.other),
        unpostedInterest: unposted, hasEntries: pos.entries > 0, lastPaymentDate: pos.lastPaymentDate,
        nextDueDate: open ? (unpaid[0]?.line.dueDate ?? null) : null, overdueDays,
      }
    })
  }

  private engineReady(rows: AgreementRow[]): boolean {
    return rows.some((r) => whyNotCalculable({
      method: r.interest_method, rateValue: r.rate_value, rateUnit: r.rate_unit,
      policy: r.interest_policy ? (JSON.parse(r.interest_policy) as InterestPolicy) : null,
    }) === null)
  }

  account(id: string): AccountSummary {
    const a = this.accounts({ accountId: id })[0]
    if (!a) throw notFound('Account')
    return a
  }

  /* ---------------- customers ---------------- */

  toCustomer(r: CustomerRow): Customer {
    return {
      id: r.id, name: r.name, ...opt('fatherName', r.father_name), phone: r.phone === NO_PHONE ? '' : r.phone, ...opt('photo', this.photo(r.photo_id)), ...opt('address', r.address),
      ...opt('notes', r.notes), status: r.status, createdAt: r.created_at, updatedAt: r.updated_at, syncState: 'synced',
    }
  }

  customerRow(id: string): CustomerRow {
    const row = this.db.get<CustomerRow>('SELECT * FROM customers WHERE id = ?', id)
    if (!row) throw notFound('Customer')
    return row.phone === NO_PHONE ? { ...row, phone: '' } : row
  }

  summarise(rows: CustomerRow[]): CustomerSummary[] {
    const all = rows.length > 1 ? group(this.accounts(), (a) => a.customerId) : null
    return rows.map((r) => {
      const accounts = all ? (all.get(r.id) ?? []) : this.accounts({ customerId: r.id })
      return {
        ...this.toCustomer(r), accounts, totalOutstanding: sumOutstanding(accounts.map((a) => a.outstanding)),
        activeAccountCount: accounts.filter((a) => a.status !== 'closed' && a.status !== 'cancelled').length,
      }
    })
  }

  collaterals(s: Scope & { id?: string } = {}): Collateral[] {
    const { sql, params } = this.scope(s)
    const rows = this.db.all<Record<string, string | null> & { status: Collateral['status'] }>(
      `SELECT k.*, a.customer_id FROM collaterals k JOIN accounts a ON a.id = k.account_id
       WHERE ${sql} ${s.id ? 'AND k.id = ?' : ''} ORDER BY k.created_at DESC`, ...params, ...(s.id ? [s.id] : []),
    )
    const photos = group(this.db.all<{ collateral_id: string; photo_id: string }>('SELECT * FROM collateral_photos ORDER BY rowid'), (p) => p.collateral_id)
    return rows.map((k) => ({
      id: k.id!, accountId: k.account_id!, customerId: k.customer_id!, description: k.description!, ...opt('reference', k.reference),
      photos: (photos.get(k.id!) ?? []).map((p) => this.photo(p.photo_id)!), status: k.status, recordedAt: k.recorded_at!,
      ...opt('releasedAt', k.released_at), ...opt('releaseNote', k.release_note), createdAt: k.created_at!, syncState: 'synced',
    }))
  }

  /* ---------------- entries ---------------- */

  entries(where = '1 = 1', params: (string | number)[] = [], order = 'date DESC, seq DESC', limit?: { size: number; offset: number }): EntryRow[] {
    return this.db.all<EntryRow>(
      `SELECT * FROM entries WHERE ${where} ORDER BY ${order} ${limit ? 'LIMIT ? OFFSET ?' : ''}`,
      ...params, ...(limit ? [limit.size, limit.offset] : []),
    )
  }

  entry(id: string): EntryRow {
    const row = this.entries('id = ?', [id])[0]
    if (!row) throw notFound('Transaction')
    return row
  }

  /** Balance per component just before a date. */
  balanceBefore(accountId: string, date: string): Components {
    return this.db.all<{ sign: number } & Components>(
      'SELECT sign, principal, interest, other FROM transactions WHERE account_id = ? AND date < ?', accountId, date,
    ).reduce((s, r) => addComponents(s, effectOf(r)), ZERO)
  }

  /* ---------------- expenses ---------------- */

  expenses(where = '1 = 1', params: (string | number)[] = []): ExpenseRow[] {
    return this.db.all<ExpenseRow>(
      `SELECT * FROM (SELECT e.*, u.name actor_name, r.id reversed_by FROM expenses e JOIN users u ON u.id = e.actor_id
       LEFT JOIN expenses r ON r.reversal_of = e.id) WHERE ${where} ORDER BY date DESC, seq DESC`, ...params,
    )
  }

  toExpense(r: ExpenseRow): Expense {
    return {
      id: r.id, idempotencyKey: r.id, date: r.date, amount: fromPaise(r.amount), category: r.category, method: r.method,
      ...opt('notes', r.notes), ...opt('attachment', this.photo(r.photo_id)), ...opt('reversalOfId', r.reversal_of),
      ...opt('reversalReason', r.reversal_reason), ...opt('reversedById', r.reversed_by),
      actorId: r.actor_id, actorName: r.actor_name, syncState: 'synced', createdAt: r.created_at,
    }
  }

  meta(key: string): string | null {
    return this.db.get<{ value: string }>('SELECT value FROM meta WHERE key = ?', key)?.value ?? null
  }

  setMeta(key: string, value: string): void {
    this.db.run('INSERT INTO meta VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', key, value)
  }

  profile(): { businessName: string; businessContact: string } {
    return { businessName: this.meta('business_name') ?? '', businessContact: this.meta('business_contact') ?? '' }
  }
}

export type { DateRange }
