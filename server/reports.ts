import type {
  AccountStatus, AccountSummary, ClosedAccountsReport, CollateralRegisterEntry, CollectionList, CollectionRow, CollectionsReport, CustomerDetail,
  CustomerSummary, DailyActivityReport, DashboardReport, DateRange, DueItem, FinanceType, FinanceTypePerformance,
  FinanceTypeReport, IntegrityReport, MethodTotals, MonthlyComparison, MonthStats, OutstandingReport, Paged, ScheduleReport, Transaction,
  TrendPoint, WeeklyReport, AccountLedger, Expense,
} from '@/domain/types'
import type { SettlementPreview } from '@/api/contracts'
import { addDays, addMonths, daysBetween, isISODate, minDate } from '../src/finance/calendar.ts'
import { addComponents, fromPaise, openParts, sumOutstanding, toOutstanding, toPaise, ZERO, type Components } from '../src/finance/engine.ts'
import { effectOf, toTransaction, TYPE_LABEL, type Books, type CustomerRow, type EntryRow, type ExpenseRow } from './books.ts'
import { cashbookDay, cashRows, openingCash, sumDelta } from './cashbook.ts'
import { findBrokenAudit } from './core.ts'
import { isDamage } from './db.ts'
import { invalid } from './errors.ts'

const FINANCE_TYPES = Object.keys(TYPE_LABEL) as FinanceType[]
const isOpen = (a: AccountSummary) => a.status !== 'closed' && a.status !== 'cancelled'

export function checkRange(from: unknown, to: unknown): DateRange {
  if (!isISODate(from) || !isISODate(to)) throw invalid('Choose a valid start and end date.')
  if (from > to) throw invalid('The start date is after the end date.')
  return { from, to }
}

export function paged<T>(items: T[], page: number, pageSize: number): Paged<T> {
  return { items: items.slice((page - 1) * pageSize, page * pageSize), total: items.length, page, pageSize }
}

/** What an entry adds to a period total: + for the entry itself, − for its later correction. */
const signed = (r: EntryRow) => (r.type === 'reversal' ? -r.amount : r.amount)
const receivedParts = (r: EntryRow): Components => {
  const e = effectOf(r)
  return { principal: -e.principal, interest: -e.interest, other: -e.other }
}

function methodTotals(rows: { method: string; value: number }[]): MethodTotals {
  const t = { cash: 0, upi: 0, bank_transfer: 0, other: 0 }
  for (const r of rows) t[r.method as keyof typeof t] += r.value
  return {
    cash: fromPaise(t.cash), upi: fromPaise(t.upi), bankTransfer: fromPaise(t.bank_transfer), other: fromPaise(t.other),
    total: fromPaise(t.cash + t.upi + t.bank_transfer + t.other),
  }
}

const sum = <T>(rows: T[], pick: (r: T) => number) => rows.reduce((s, r) => s + pick(r), 0)
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const monthStart = (d: string) => `${d.slice(0, 7)}-01`
const monthEnd = (d: string) => addDays(addMonths(monthStart(d), 1), -1)

/** Reports. All totals come from posted entries; nothing is estimated unless the field is called "projected". */
export class Reports {
  private readonly books: Books
  private readonly settlement: (accountId: string) => SettlementPreview

  constructor(books: Books, settlement: (accountId: string) => SettlementPreview) {
    this.books = books
    this.settlement = settlement
  }

  private now() { return this.books.clock.now().toISOString() }
  private today() { return this.books.clock.today() }
  private inRange(r: DateRange): EntryRow[] {
    return this.books.entries('date BETWEEN ? AND ?', [r.from, r.to])
  }
  private expensesIn(r: DateRange): ExpenseRow[] {
    return this.books.expenses('date BETWEEN ? AND ?', [r.from, r.to])
  }

  /* ---------------- lists ---------------- */

  customers(q: { search?: string; status?: string; page: number; pageSize: number }): Paged<CustomerSummary> {
    const where: string[] = []
    const params: string[] = []
    if (q.search?.trim()) {
      const s = q.search.trim()
      const digits = s.replace(/\D/g, '')
      where.push(`(instr(lower(name), lower(?)) > 0 OR instr(lower(coalesce(father_name, '')), lower(?)) > 0 ${digits.length >= 3 ? 'OR instr(phone_digits, ?) > 0' : ''})`)
      params.push(s, s, ...(digits.length >= 3 ? [digits] : []))
    }
    if (q.status === 'active' || q.status === 'inactive') {
      where.push('status = ?')
      params.push(q.status)
    }
    const clause = where.length ? `WHERE ${where.join(' AND ')}` : ''
    const total = this.books.db.get<{ n: number }>(`SELECT count(*) n FROM customers ${clause}`, ...params)!.n
    const rows = this.books.db.all<CustomerRow>(
      `SELECT * FROM customers ${clause} ORDER BY name COLLATE NOCASE, id LIMIT ? OFFSET ?`, ...params, q.pageSize, (q.page - 1) * q.pageSize)
    return { items: this.books.summarise(rows), total, page: q.page, pageSize: q.pageSize }
  }

  /** One line per person with money outstanding, for the collection round. */
  collect(): CollectionList {
    const today = this.today()
    const paid = new Map<string, number>()
    let collected = 0
    for (const e of this.books.entries("date = ? AND kind = 'receipt'", [today])) {
      collected += signed(e)
      if (e.type === 'receipt' && !e.reversed_by) paid.set(e.account_id, (paid.get(e.account_id) ?? 0) + e.amount)
    }
    const people = new Map(this.books.accountRows().map((a) => [a.id, a]))
    const due = new Map<string, DueItem[]>()
    for (const d of this.books.dueItems()) due.set(d.accountId, [...(due.get(d.accountId) ?? []), d])
    const rows = this.books.accounts().filter((a) => a.hasEntries && (paid.has(a.id) || (isOpen(a) && toPaise(a.outstanding.total) > 0))).map((a): CollectionRow => {
      const items = due.get(a.id) ?? []
      const unpaid = items.filter((d) => d.status !== 'paid')
      const owed = { principal: toPaise(a.outstanding.principal), interest: toPaise(a.outstanding.interest), other: toPaise(a.outstanding.other) }
      const parts = openParts(items.map((d) => ({ principal: toPaise(d.expected.principal), interest: toPaise(d.expected.interest), other: toPaise(d.expected.other) })), owed)
      const now = sum(unpaid.filter((d) => d.dueDate <= today), (d) => toPaise(d.balanceAmount))
      const person = people.get(a.id)!
      const photo = this.books.photo(person.photo_id)
      return {
        accountId: a.id, customerId: a.customerId, customerName: a.customerName, customerPhone: a.customerPhone,
        ...(person.father_name ? { fatherName: person.father_name } : {}), ...(photo ? { photo } : {}),
        financeType: a.financeType, frequency: a.currentTerms.repaymentFrequency, outstanding: a.outstanding, receivedTotal: a.receivedTotal,
        dueNow: fromPaise(Math.min(now, toPaise(a.outstanding.total))), overdueDays: a.overdueDays, paidToday: fromPaise(paid.get(a.id) ?? 0),
        next: unpaid[0] ? { scheduleItemId: unpaid[0].scheduleItemId, dueDate: unpaid[0].dueDate, amount: unpaid[0].balanceAmount, followUpDone: unpaid[0].followUpDone, followUpNote: unpaid[0].followUpNote } : null,
        paidCount: items.length - unpaid.length, count: items.length, lastDueDate: items.at(-1)?.dueDate ?? null,
        simple: items.length > 0 && parts.length > 0 && (a.unpostedInterest === null || a.unpostedInterest === '0.00'),
        open: parts.map((l) => ({ principal: fromPaise(l.principal), interest: fromPaise(l.interest), other: fromPaise(l.other) })),
      }
    })
    return { today, collectedToday: fromPaise(collected), rows }
  }

  /** Same phone number, or exactly the same name. Shown as a question, never merged automatically. */
  duplicateCustomers(name: string, phone: string): CustomerSummary[] {
    const digits = phone.replace(/\D/g, '').slice(-10)
    const rows = this.books.db.all<CustomerRow>(
      `SELECT * FROM customers WHERE (length(?) >= 7 AND substr(phone_digits, -10) = ?) OR (length(?) > 0 AND lower(trim(name)) = lower(trim(?))) LIMIT 10`,
      digits, digits, name.trim(), name)
    return this.books.summarise(rows)
  }

  customer(id: string, range?: DateRange): CustomerDetail {
    const row = this.books.customerRow(id)
    const entries = range
      ? this.books.entries('customer_id = ? AND date BETWEEN ? AND ?', [id, range.from, range.to])
      : this.books.entries('customer_id = ?', [id])
    return {
      ...this.books.summarise([row])[0]!, transactions: entries.map(toTransaction),
      collaterals: this.books.collaterals({ customerId: id }), scheduleItems: this.books.dueItems({ customerId: id }),
    }
  }

  accounts(q: { customerId?: string; status?: string; financeType?: string; page: number; pageSize: number }): Paged<AccountSummary> {
    const all = this.books.accounts(q.customerId ? { customerId: q.customerId } : {})
      .filter((a) => (!q.status || (q.status === 'open' ? isOpen(a) : a.status === q.status)) && (!q.financeType || a.financeType === q.financeType))
    return paged(all, q.page, q.pageSize)
  }

  collateral(q: { accountId?: string; customerId?: string; status?: string; page: number; pageSize: number }): Paged<CollateralRegisterEntry> {
    const accounts = new Map(this.books.accountRows().map((a) => [a.id, a]))
    const items = this.books.collaterals({ accountId: q.accountId, customerId: q.customerId })
      .filter((c) => !q.status || c.status === q.status)
      .map((collateral) => {
        const a = accounts.get(collateral.accountId)!
        return { collateral, customerName: a.customer_name, accountLabel: TYPE_LABEL[a.finance_type], financeType: a.finance_type }
      })
    return paged(items, q.page, q.pageSize)
  }

  transactions(q: {
    customerId?: string; accountId?: string; type?: string; method?: string; from?: string; to?: string; search?: string; page: number; pageSize: number
  }): Paged<Transaction> {
    const where = ['1 = 1']
    const params: string[] = []
    const add = (sql: string, ...v: (string | undefined)[]) => {
      if (v[0]) { where.push(sql); params.push(...(v as string[])) }
    }
    add('customer_id = ?', q.customerId)
    add('account_id = ?', q.accountId)
    add('type = ?', q.type)
    add('method = ?', q.method)
    add('date >= ?', q.from)
    add('date <= ?', q.to)
    const s = q.search?.trim()
    add(`(instr(lower(customer_name), lower(?)) > 0 OR instr(lower(receipt_no), lower(?)) > 0 OR instr(lower(coalesce(reference,'')), lower(?)) > 0 OR instr(lower(coalesce(notes,'')), lower(?)) > 0)`, s, s, s, s)
    const clause = where.join(' AND ')
    const total = this.books.db.get<{ n: number }>(`SELECT count(*) n FROM entries WHERE ${clause}`, ...params)!.n
    return {
      items: this.books.entries(clause, params, undefined, { size: q.pageSize, offset: (q.page - 1) * q.pageSize }).map(toTransaction),
      total, page: q.page, pageSize: q.pageSize,
    }
  }

  expenses(q: { from?: string; to?: string; category?: string; method?: string; page: number; pageSize: number }): Paged<Expense> {
    const where = ['1 = 1']
    const params: string[] = []
    const add = (sql: string, v?: string) => { if (v) { where.push(sql); params.push(v) } }
    add('date >= ?', q.from)
    add('date <= ?', q.to)
    add('category = ?', q.category)
    add('method = ?', q.method)
    const p = paged(this.books.expenses(where.join(' AND '), params), q.page, q.pageSize)
    return { ...p, items: p.items.map((e) => this.books.toExpense(e)) }
  }

  dueItems(q: { date?: string; includeUpcoming?: boolean; onlyOverdue?: boolean }): DueItem[] {
    const day = q.date ?? this.today()
    return this.books.dueItems().filter((d) => {
      if (q.onlyOverdue) return d.overdueDays > 0 && d.status !== 'paid'
      if (d.dueDate === day) return true
      if (d.status === 'paid') return false
      return d.dueDate < day || Boolean(q.includeUpcoming)
    })
  }

  ledger(accountId: string): AccountLedger {
    let running = ZERO
    const rows = this.books.entries('account_id = ?', [accountId], 'date, seq').map((r) => {
      running = addComponents(running, effectOf(r))
      return { transaction: toTransaction(r), balance: toOutstanding(running) }
    })
    return { account: this.books.account(accountId), rows }
  }

  /* ---------------- period reports ---------------- */

  daily(range: DateRange): DailyActivityReport {
    const rows = this.inRange(range)
    const expenses = this.expensesIn(range)
    const of = (kind: string) => rows.filter((r) => r.kind === kind)
    const receipts = of('receipt')
    const disbursements = of('disbursement')
    const parts = receipts.map(receivedParts).reduce(addComponents, ZERO)
    const due = this.books.dueItems()
    const cash = cashRows(this.books, range.from, range.to)
    const opening = openingCash(this.books, range.from).amount
    const closing = toPaise(cashbookDay(this.books, range.to).expectedClosingCash)
    const [received, disbursed, spent] = [sumDelta(cash, 'receipt'), -sumDelta(cash, 'disbursement'), -sumDelta(cash, 'expense')]
    const count = (sql: string) => this.books.db.get<{ n: number }>(sql, range.from, range.to)!.n
    return {
      range, generatedAt: this.now(),
      disbursements: { count: disbursements.filter((r) => r.type === 'disbursement').length, totals: methodTotals(disbursements.map((r) => ({ method: r.method, value: signed(r) }))) },
      receipts: { count: receipts.filter((r) => r.type === 'receipt').length, totals: methodTotals(receipts.map((r) => ({ method: r.method, value: signed(r) }))) },
      expenses: { count: expenses.filter((e) => e.sign === 1).length, totals: methodTotals(expenses.map((e) => ({ method: e.method, value: e.sign * e.amount }))) },
      newAccounts: count("SELECT count(*) n FROM accounts WHERE status <> 'cancelled' AND start_date BETWEEN ? AND ?"),
      closedAccounts: count("SELECT count(*) n FROM accounts WHERE status = 'closed' AND closed_at BETWEEN ? AND ?"),
      dueTodayCount: due.filter((d) => d.dueDate === this.today() && d.status !== 'paid').length,
      overdueCount: due.filter((d) => d.overdueDays > 0).length,
      openingCash: fromPaise(opening), expectedClosingCash: fromPaise(closing), cashReceived: fromPaise(received),
      cashDisbursed: fromPaise(disbursed), cashExpenses: fromPaise(spent),
      otherCashMovements: fromPaise(closing - opening - received + disbursed + spent),
      receivedComponents: { principal: fromPaise(parts.principal), interest: fromPaise(parts.interest), other: fromPaise(parts.other) },
      reversalCount: rows.filter((r) => r.type === 'reversal').length + expenses.filter((e) => e.sign === -1).length,
      transactions: rows.map(toTransaction), expenseList: expenses.map((e) => this.books.toExpense(e)),
    }
  }

  weekly(range: DateRange): WeeklyReport {
    const { transactions: _t, expenseList: _e, ...base } = this.daily(range)
    const paid = new Map<string, { customerName: string; amount: number }>()
    for (const r of this.inRange(range).filter((x) => x.kind === 'receipt')) {
      const p = paid.get(r.customer_id) ?? { customerName: r.customer_name, amount: 0 }
      p.amount += signed(r)
      paid.set(r.customer_id, p)
    }
    const open = this.books.dueItems().filter((d) => d.status !== 'paid')
    const pending = open.filter((d) => d.dueDate >= range.from && d.dueDate <= range.to && d.overdueDays === 0)
    const overdue = open.filter((d) => d.overdueDays > 0)
    const total = (items: DueItem[]) => fromPaise(sum(items, (d) => toPaise(d.balanceAmount)))
    return {
      ...base,
      customersWhoPaid: [...paid].filter(([, p]) => p.amount > 0).sort((a, b) => b[1].amount - a[1].amount)
        .map(([customerId, p]) => ({ customerId, customerName: p.customerName, amount: fromPaise(p.amount) })),
      pendingDuesCount: pending.length, pendingDuesAmount: total(pending), overdueDuesCount: overdue.length, overdueDuesAmount: total(overdue),
    }
  }

  private outstandingAsOf(date: string) {
    return sumOutstanding([...this.books.positions({}, date).values()].map((p) => toOutstanding(p.balance)))
  }

  private month(range: DateRange): MonthStats {
    const d = this.daily(range)
    return {
      label: `${MONTHS[Number(range.from.slice(5, 7)) - 1]} ${range.from.slice(0, 4)}`, range,
      disbursed: d.disbursements.totals.total, collected: d.receipts.totals.total, expenses: d.expenses.totals.total,
      accountsOpened: d.newAccounts, accountsClosed: d.closedAccounts, outstandingTotal: this.outstandingAsOf(range.to).total,
    }
  }

  monthly(): MonthlyComparison {
    const from = monthStart(this.today())
    const last = addMonths(from, -1)
    return { thisMonth: this.month({ from, to: this.today() }), lastMonth: this.month({ from: last, to: monthEnd(last) }) }
  }

  outstanding(q: { financeType?: string; status?: string }): OutstandingReport {
    const accounts = this.books.accounts().filter((a) =>
      a.status !== 'cancelled' && (!q.financeType || a.financeType === q.financeType) &&
      (q.status ? a.status === q.status : a.status !== 'closed'))
    const by = <K extends string>(key: (a: AccountSummary) => K) => {
      const m = new Map<K, AccountSummary[]>()
      for (const a of accounts) m.set(key(a), [...(m.get(key(a)) ?? []), a])
      return [...m]
    }
    return {
      generatedAt: this.now(), total: sumOutstanding(accounts.map((a) => a.outstanding)),
      byFinanceType: by((a) => a.financeType).map(([financeType, l]) => ({ financeType, outstanding: sumOutstanding(l.map((a) => a.outstanding)), accountCount: l.length })),
      byStatus: by((a) => a.status).map(([status, l]) => ({ status: status as AccountStatus, outstanding: sumOutstanding(l.map((a) => a.outstanding)), accountCount: l.length })),
      accounts: accounts.sort((a, b) => toPaise(b.outstanding.total) - toPaise(a.outstanding.total)),
    }
  }

  collections(range: DateRange, groupBy: 'day' | 'month'): CollectionsReport {
    if (groupBy === 'day' && daysBetween(range.from, range.to) > 400) throw invalid('Daily figures cover at most 400 days. Group by month for longer periods.')
    if (daysBetween(range.from, range.to) > 366 * 50) throw invalid('The period is too long.')
    const keyOf = (d: string) => (groupBy === 'day' ? d : d.slice(0, 7))
    const labelOf = (k: string) => (groupBy === 'day' ? `${Number(k.slice(8))} ${MONTHS[Number(k.slice(5, 7)) - 1]}` : `${MONTHS[Number(k.slice(5, 7)) - 1]} ${k.slice(0, 4)}`)
    type Acc = Components & { disbursed: number; receipts: number }
    const buckets = new Map<string, Acc>()
    for (let d = groupBy === 'day' ? range.from : monthStart(range.from); d <= range.to; d = groupBy === 'day' ? addDays(d, 1) : addMonths(d, 1)) {
      buckets.set(keyOf(d), { ...ZERO, disbursed: 0, receipts: 0 })
    }
    const total: Acc = { ...ZERO, disbursed: 0, receipts: 0 }
    for (const r of this.inRange(range)) {
      const b = buckets.get(keyOf(r.date))!
      for (const t of [b, total]) {
        if (r.kind === 'disbursement') t.disbursed += signed(r)
        if (r.kind === 'receipt') {
          Object.assign(t, addComponents(t, receivedParts(r)))
          if (r.type === 'receipt') t.receipts += 1
        }
      }
    }
    const point = (key: string, label: string, a: Acc): TrendPoint => ({
      key, label, collected: fromPaise(a.principal + a.interest + a.other), principal: fromPaise(a.principal), interest: fromPaise(a.interest),
      other: fromPaise(a.other), disbursed: fromPaise(a.disbursed), receipts: a.receipts,
    })
    return { range, groupBy, generatedAt: this.now(), points: [...buckets].map(([k, a]) => point(k, labelOf(k), a)), total: point('total', 'Total', total) }
  }

  private typeRows(range: DateRange, accounts: AccountSummary[]): FinanceTypePerformance[] {
    const rows = this.inRange(range)
    return FINANCE_TYPES.map((financeType) => {
      const own = accounts.filter((a) => a.financeType === financeType && a.status !== 'cancelled')
      const mine = rows.filter((r) => r.finance_type === financeType)
      const parts = mine.filter((r) => r.kind === 'receipt').map(receivedParts).reduce(addComponents, ZERO)
      return {
        financeType, accounts: own.length, openAccounts: own.filter(isOpen).length,
        disbursed: fromPaise(sum(mine.filter((r) => r.kind === 'disbursement'), signed)),
        principalReceived: fromPaise(parts.principal), interestReceived: fromPaise(parts.interest), otherReceived: fromPaise(parts.other),
        outstanding: sumOutstanding(own.map((a) => a.outstanding)),
      }
    }).filter((r) => r.accounts > 0)
  }

  financeTypes(range: DateRange): FinanceTypeReport {
    return { range, generatedAt: this.now(), rows: this.typeRows(range, this.books.accounts()) }
  }

  schedules(q: { customerId?: string; status?: string }): ScheduleReport {
    const items = this.books.dueItems(q.customerId ? { customerId: q.customerId } : {}).filter((d) =>
      q.status === 'overdue' ? d.overdueDays > 0 : q.status === 'open' ? d.status !== 'paid' : true)
    return { generatedAt: this.now(), items }
  }

  closed(range: DateRange): ClosedAccountsReport {
    const rows = this.books.accounts().filter((a) => a.status === 'closed' && a.closedAt! >= range.from && a.closedAt! <= range.to)
      .map((account) => ({
        account, closedAt: account.closedAt!, closedBy: this.settlement(account.id).closedBy ?? '',
        daysOpen: Math.max(0, daysBetween(account.startDate, account.closedAt!)),
      }))
      .sort((a, b) => (a.closedAt < b.closedAt ? 1 : -1))
    return { generatedAt: this.now(), range, rows }
  }

  /* ---------------- dashboard ---------------- */

  dashboard(range: DateRange): DashboardReport {
    const today = this.today()
    const accounts = this.books.accounts()
    const open = accounts.filter(isOpen)
    const outstanding = sumOutstanding(open.map((a) => a.outstanding))
    const due = this.books.dueItems().filter((d) => d.status !== 'paid')
    const overdue = due.filter((d) => d.overdueDays > 0)
    const balance = (items: DueItem[]) => fromPaise(sum(items, (d) => toPaise(d.balanceAmount)))
    const within = (days: number) => due.filter((d) => d.dueDate > today && d.dueDate <= addDays(today, days))
    const collected = (from: string, to: string) => fromPaise(sum(this.inRange({ from, to }).filter((r) => r.kind === 'receipt'), signed))
    const thisMonth = monthStart(today)
    const lastMonth = addMonths(thisMonth, -1)
    const byCustomer = new Map<string, { customerName: string; accounts: number; total: number }>()
    for (const a of open) {
      const c = byCustomer.get(a.customerId) ?? { customerName: a.customerName, accounts: 0, total: 0 }
      c.accounts += 1
      c.total += toPaise(a.outstanding.total)
      byCustomer.set(a.customerId, c)
    }
    const total = toPaise(outstanding.total)
    const withInterest = open.filter((a) => a.unpostedInterest !== null && a.unpostedInterest !== '0.00')
    const closed = accounts.filter((a) => a.status === 'closed')
    const collection = this.collections(range, daysBetween(range.from, range.to) <= 62 ? 'day' : 'month')
    const cash = cashbookDay(this.books, today)
    return {
      generatedAt: this.now(), today, range, outstanding, activeAccounts: open.length,
      customersWithDues: [...byCustomer.values()].filter((c) => c.total > 0).length,
      collectedToday: collected(today, today), collectedThisMonth: collected(thisMonth, today),
      collectedLastMonthSameDays: collected(lastMonth, minDate(addDays(lastMonth, daysBetween(thisMonth, today)), monthEnd(lastMonth))),
      period: {
        collected: collection.total.collected, disbursed: collection.total.disbursed, receipts: collection.total.receipts,
        expenses: fromPaise(sum(this.expensesIn(range), (e) => e.sign * e.amount)),
      },
      expectedCash: cash.expectedClosingCash, cashOpeningRecorded: cash.openingRecorded,
      overdue: { accounts: new Set(overdue.map((d) => d.accountId)).size, instalments: overdue.length, amount: balance(overdue) },
      projected: {
        dueToday: balance(due.filter((d) => d.dueDate === today)), next7Days: balance(within(7)), next30Days: balance(within(30)),
        unpostedInterest: fromPaise(sum(withInterest, (a) => toPaise(a.unpostedInterest!))), unpostedInterestAccounts: withInterest.length,
      },
      upcoming: due.filter((d) => d.dueDate >= today).slice(0, 6), overdueItems: overdue.slice(0, 6),
      topCustomers: [...byCustomer].filter(([, c]) => c.total > 0).sort((a, b) => b[1].total - a[1].total).slice(0, 6)
        .map(([customerId, c]) => ({ customerId, customerName: c.customerName, accounts: c.accounts, outstanding: fromPaise(c.total), share: total > 0 ? c.total / total : 0 })),
      financeTypes: this.typeRows(range, accounts), trend: collection.points,
      settlement: {
        closed: closed.length, closedInRange: closed.filter((a) => a.closedAt! >= range.from && a.closedAt! <= range.to).length,
        averageDaysToClose: closed.length ? Math.round(sum(closed, (a) => Math.max(0, daysBetween(a.startDate, a.closedAt!))) / closed.length) : null,
      },
      recent: this.books.entries('1 = 1', [], 'seq DESC', { size: 8, offset: 0 }).map(toTransaction),
    }
  }

  /* ---------------- integrity ---------------- */

  /** Independent re-checks of what is stored. Reads only. */
  integrity(): IntegrityReport {
    const db = this.books.db
    const checks: IntegrityReport['checks'] = []
    const check = (name: string, bad: number | string, good: string, problem: string) =>
      checks.push({ name, ok: !bad, detail: bad ? `${problem} (${bad})` : good })
    const n = (sql: string) => db.get<{ n: number }>(`SELECT count(*) n FROM (${sql})`)!.n
    let structure: string[]
    try {
      structure = db.all<{ integrity_check: string }>('PRAGMA integrity_check').map((r) => r.integrity_check).filter((m) => m !== 'ok')
    } catch (err) {
      if (!isDamage(err)) throw err
      structure = [(err as Error).message]
    }
    check('Database file', structure.slice(0, 3).join('; '), 'The file structure is intact.', 'The file is damaged')
    if (structure.length) return { checkedAt: this.now(), ok: false, checks } // nothing read from it can be trusted
    check('Links between records', db.all('PRAGMA foreign_key_check').length, 'Every record points to an existing record.', 'Broken links')
    check('Entry totals', n('SELECT 1 FROM transactions WHERE amount <> principal + interest + other'), 'Every entry equals the sum of its parts.', 'Entries that do not add up')
    check('Corrections', n(`SELECT 1 FROM transactions r JOIN transactions o ON o.id = r.reversal_of WHERE r.sign <> -o.sign OR r.account_id <> o.account_id
      OR r.principal <> o.principal OR r.interest <> o.interest OR r.other <> o.other OR r.date < o.date OR o.type = 'reversal'`),
      'Every correction exactly cancels its original.', 'Corrections that do not match')
    const entries = n('SELECT 1 FROM transactions')
    check('Receipts', n('SELECT 1 FROM transactions t LEFT JOIN receipts r ON r.transaction_id = t.id WHERE r.seq IS NULL') +
      Math.abs((db.get<{ m: number | null }>('SELECT max(seq) m FROM receipts')!.m ?? 0) - entries),
      `${entries} entries, ${entries} receipts, no gaps in numbering.`, 'Missing receipts or number gaps')

    const altered = db.all<{ snapshot: string; amount: number; date: string }>('SELECT r.snapshot, t.amount, t.date FROM receipts r JOIN transactions t ON t.id = r.transaction_id')
      .filter((r) => { const s = JSON.parse(r.snapshot) as { amount: string; date: string }; return toPaise(s.amount) !== r.amount || s.date !== r.date }).length
    check('Receipt amounts', altered, 'Every receipt shows the amount and date in the ledger.', 'Receipts that differ from the ledger')

    // Recompute every balance entry by entry, separately from the SQL sums the app uses.
    const running = new Map<string, Components>()
    let negative = 0
    for (const r of this.books.entries('1 = 1', [], 'date, seq')) running.set(r.account_id, addComponents(running.get(r.account_id) ?? ZERO, effectOf(r)))
    const positions = this.books.positions()
    let mismatch = 0
    for (const [accountId, b] of running) {
      const p = positions.get(accountId)
      if (!p || p.balance.principal !== b.principal || p.balance.interest !== b.interest || p.balance.other !== b.other) mismatch += 1
      if (b.principal < 0) negative += 1
      if (p && b.principal !== p.disbursed - p.received.principal) mismatch += 1
    }
    check('Account balances', mismatch, 'Balances match a separate entry-by-entry count.', 'Accounts with a different balance')
    check('Principal', negative, 'No account has more principal repaid than given.', 'Accounts with negative principal')
    check('Closed accounts', n(`SELECT a.id FROM accounts a LEFT JOIN settlements s ON s.account_id = a.id WHERE a.status = 'closed' AND s.account_id IS NULL`) +
      this.books.accounts().filter((a) => a.status === 'closed' && a.outstanding.total !== '0.00').length,
      'Every closed account is fully settled and has its final statement.', 'Closed accounts with a problem')
    const all = this.collections({ from: '2000-01-01', to: '2049-12-31' }, 'month').total
    const direct = db.get<{ v: number | null }>(`SELECT sum(-t.sign*t.amount) v FROM transactions t LEFT JOIN transactions o ON o.id = t.reversal_of
      WHERE COALESCE(o.type, t.type) = 'receipt' AND t.date BETWEEN '2000-01-01' AND '2049-12-31'`)!.v ?? 0
    check('Collections report', toPaise(all.collected) === direct ? 0 : `${all.collected} against ${fromPaise(direct)}`, 'The report total equals the ledger.', 'The report differs from the ledger')
    check('Account status', n(`SELECT 1 FROM accounts a WHERE a.status <> CASE
      WHEN EXISTS (SELECT 1 FROM settlements s WHERE s.account_id = a.id) THEN 'closed'
      WHEN EXISTS (SELECT 1 FROM audit_events e WHERE e.entity_id = a.id AND e.action = 'account.cancel') THEN 'cancelled' ELSE 'active' END`), 'Every account is open or closed as recorded.', 'Accounts whose status differs from the records')
    check('Collateral status', n(`SELECT 1 FROM collaterals c WHERE (c.status = 'released') <>
      EXISTS (SELECT 1 FROM audit_events e WHERE e.entity_id = c.id AND e.action = 'collateral.release')`), 'Every item is held or released as recorded.', 'Items whose status differs from the records')
    check('Changes outside the app', db.brokenSeals().map((t) => t.replaceAll('_', ' ')).join(', '), 'Entries, terms, expenses, approvals and history are exactly as the app saved them.', 'Records were changed, added or removed outside the app')
    check('Audit history', findBrokenAudit(db) ?? '', 'The history is complete and unchanged.', 'The history was altered at event')
    return { checkedAt: this.now(), ok: checks.every((c) => c.ok), checks }
  }
}
