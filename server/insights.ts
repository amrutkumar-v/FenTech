import { rupees } from './core.ts'
import type { DateRange, Insight, InsightsReport, RecordSearchResult } from '@/domain/types'
import { addDays, addMonths, daysBetween } from '../src/finance/calendar.ts'
import { fromPaise, toPaise } from '../src/finance/engine.ts'
import { toTransaction, TYPE_LABEL, type Books, type CustomerRow } from './books.ts'
import { cashbookDay } from './cashbook.ts'
import type { Reports } from './reports.ts'

/**
 * Read-only help: fixed rules over recorded data. No AI service is called and
 * nothing here writes. Every result names the rule that produced it.
 */

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`
const DAY_NAMES = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
const day = (iso: string) => DAY_NAMES.format(new Date(`${iso}T00:00:00Z`))

export function insights(books: Books, reports: Reports): InsightsReport {
  const today = books.clock.today()
  const items: Insight[] = []
  const add = (i: Insight) => items.push(i)
  const accounts = books.accounts().filter((a) => a.status !== 'closed' && a.status !== 'cancelled')
  const dash = reports.dashboard({ from: `${today.slice(0, 7)}-01`, to: today })

  add({
    id: 'month', kind: 'summary', title: `${rupees(dash.collectedThisMonth)} collected this month`,
    detail: `Up to the same day last month it was ${rupees(dash.collectedLastMonthSameDays)}. ${plural(dash.period.receipts, 'payment')} recorded this month.`,
    rule: 'Payments less corrections, from the 1st to today.', link: '/reports/collections',
  })
  if (dash.outstanding.total !== '0.00') {
    const top = dash.topCustomers[0]
    add({
      id: 'outstanding', kind: 'summary', title: `${rupees(dash.outstanding.total)} outstanding across ${plural(dash.activeAccounts, 'open account')}`,
      detail: `${rupees(dash.outstanding.principal)} is principal and ${rupees(dash.outstanding.interest)} is posted interest.` +
        (top && dash.topCustomers.length > 1 ? ` The largest balance is ${top.customerName} with ${Math.round(top.share * 100)}%.` : ''),
      rule: 'Sum of the balances of all open accounts.', link: '/reports/outstanding',
    })
  }

  for (const d of books.db.all<{ account_id: string; customer_id: string; customer_name: string; date: string; amount: number; n: number; nos: string }>(
    `SELECT account_id, customer_id, customer_name, date, amount, count(*) n, group_concat(receipt_no, ', ') nos FROM entries
     WHERE type = 'receipt' AND reversed_by IS NULL AND date >= ? GROUP BY account_id, date, amount HAVING count(*) > 1 ORDER BY date DESC LIMIT 20`, addDays(today, -180))) {
    add({
      id: `dup-${d.account_id}-${d.date}-${d.amount}`, kind: 'duplicate', title: `${d.customer_name}: ${d.n} payments of ${rupees(d.amount)} on ${day(d.date)}`,
      detail: `Receipts ${d.nos}. Check whether one of them was entered twice.`,
      rule: 'Same account, date and amount, in the last 180 days.', link: `/accounts/${d.account_id}`,
    })
  }
  for (const c of books.db.all<{ names: string; n: number; id: string }>(
    `SELECT group_concat(name, ', ') names, count(*) n, min(id) id FROM customers WHERE length(phone_digits) >= 7
     GROUP BY substr(phone_digits, -10) HAVING count(*) > 1 LIMIT 20`)) {
    add({ id: `phone-${c.id}`, kind: 'duplicate', title: `${c.n} customers share one phone number`, detail: `${c.names}. They may be the same person or one family.`, rule: 'Same last 10 digits.', link: `/customers/${c.id}` })
  }

  const receipts = books.entries("type = 'receipt' AND reversed_by IS NULL", [], 'date, seq')
  const history = new Map<string, number[]>()
  for (const r of receipts) {
    const past = history.get(r.account_id) ?? []
    if (past.length >= 4 && r.date >= addDays(today, -60)) {
      const median = [...past].sort((a, b) => a - b)[Math.floor(past.length / 2)]!
      if (r.amount >= median * 5) {
        add({
          id: `large-${r.id}`, kind: 'pattern', title: `${r.customer_name} paid ${rupees(r.amount)}, usually about ${rupees(median)}`,
          detail: `${r.receipt_no} on ${day(r.date)}. A large payment can be right; check for an extra zero.`,
          rule: 'At least 5 times the middle value of 4 or more earlier payments.', link: `/receipts/${r.id}`,
        })
      }
    }
    past.push(r.amount)
    history.set(r.account_id, past)
  }
  const reversals = books.db.get<{ n: number }>("SELECT count(*) n FROM transactions WHERE type = 'reversal' AND date >= ?", addDays(today, -30))!.n
  if (reversals >= 3) add({ id: 'reversals', kind: 'pattern', title: `${reversals} entries were corrected in the last 30 days`, detail: 'Review the reasons in the transaction list.', rule: '3 or more reversals in 30 days.', link: '/transactions?type=reversal' })
  const back = books.entries("type IN ('receipt','disbursement') AND created_at >= ?", [addDays(today, -30)], 'seq DESC').filter((r) => daysBetween(r.date, books.clock.dateOf(r.created_at)) > 7)
  if (back.length > 0) {
    add({
      id: 'backdated', kind: 'pattern', title: `${plural(back.length, 'entry', 'entries')} dated more than a week before recording`,
      detail: `${back.slice(0, 3).map((r) => `${r.receipt_no} (${r.customer_name}, ${day(r.date)})`).join('; ')}${back.length > 3 ? '; …' : ''}.`,
      rule: 'Entry date more than 7 days before the day it was recorded, in the last 30 days.', link: '/transactions',
    })
  }
  const cash = books.db.all<{ date: string }>('SELECT DISTINCT date FROM cash_counts WHERE date >= ? ORDER BY date DESC', addDays(today, -14))
    .map((c) => cashbookDay(books, c.date)).filter((c) => c.difference !== null && c.difference !== '0.00')
  if (cash[0]) add({ id: `cash-${cash[0].date}`, kind: 'pattern', title: `Counted cash differed by ${rupees(cash[0].difference!)} on ${day(cash[0].date)}`, detail: `Expected ${rupees(cash[0].expectedClosingCash)}, counted ${rupees(cash[0].actualCountedCash!)}.`, rule: 'Latest count that does not match the cashbook, last 14 days.', link: `/cashbook?date=${cash[0].date}` })

  const due = books.dueItems().filter((d) => d.status !== 'paid')
  const next = due.filter((d) => d.dueDate >= today && d.dueDate <= addDays(today, 7))
  if (next.length > 0) {
    add({
      id: 'next7', kind: 'upcoming', title: `${plural(next.length, 'instalment')} due in the next 7 days`,
      detail: `${rupees(next.reduce((s, d) => s + toPaise(d.balanceAmount), 0))} is scheduled. This is a plan, not money received. First: ${next[0]!.customerName}, ${day(next[0]!.dueDate)}.`,
      rule: 'Unpaid instalments from the current schedules.', link: '/collections',
    })
  }
  const silent = due.filter((d) => d.overdueDays > 0 && !d.followUpDone)
  if (silent.length > 0) {
    const worst = silent.reduce((a, b) => (b.overdueDays > a.overdueDays ? b : a))
    add({
      id: 'overdue', kind: 'action', title: `${plural(silent.length, 'overdue instalment')} without a follow-up`,
      detail: `${rupees(silent.reduce((s, d) => s + toPaise(d.balanceAmount), 0))} in total. Longest: ${worst.customerName}, ${plural(worst.overdueDays, 'day')}.`,
      rule: 'Due date passed, not fully paid, follow-up not marked.', link: '/collections',
    })
  }
  const interest = accounts.filter((a) => a.unpostedInterest && a.unpostedInterest !== '0.00')
  if (interest.length > 0) {
    add({
      id: 'interest', kind: 'action', title: `Calculated interest is waiting on ${plural(interest.length, 'account')}`,
      detail: `${rupees(interest.reduce((s, a) => s + toPaise(a.unpostedInterest!), 0))} up to today. It counts as owed only after you post it.`,
      rule: 'Confirmed calculation rules, less interest already posted.', link: interest.length === 1 ? `/accounts/${interest[0]!.id}` : '/reports/outstanding',
    })
  }
  const empty = accounts.filter((a) => !a.hasEntries)
  if (empty.length > 0) add({ id: 'empty', kind: 'action', title: `${plural(empty.length, 'account')} without a recorded disbursement`, detail: `${empty.slice(0, 4).map((a) => `${a.customerName} (${TYPE_LABEL[a.financeType]})`).join(', ')}.`, rule: 'Open account with an empty ledger.', link: `/accounts/${empty[0]!.id}` })
  const ready = accounts.filter((a) => a.status === 'settled')
  if (ready.length > 0) add({ id: 'ready', kind: 'action', title: `${plural(ready.length, 'account')} fully paid and still open`, detail: `${ready.slice(0, 4).map((a) => `${a.customerName} (${TYPE_LABEL[a.financeType]})`).join(', ')}. Close it to store the final statement.`, rule: 'Balance is zero and no calculated interest is waiting.', link: `/accounts/${ready[0]!.id}` })

  return { generatedAt: books.clock.now().toISOString(), items }
}

/* ------------------------------------------------------------------ */
/* Search in plain words                                               */
/* ------------------------------------------------------------------ */

const MONTH_WORDS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december']
const FILLER = new Set(`a about account accounts all amount and any are at been between by customer customers did do entries entry every find for from
  get give given has have how i in is list made many me money much my of on or our please record recorded records rs rupee rupees
  show since tell than that the their them there till to total transaction transactions until up upto was we were what when which who whom whose
  with within worth`.split(/\s+/))

export function searchRecords(books: Books, question: string): RecordSearchResult {
  const today = books.clock.today()
  let q = ` ${question.toLowerCase().replace(/[?!,;"“”]|\.(?!\d)/g, (m) => (m === ',' ? '' : ' ')).replace(/₹/g, ' ').replace(/\s+/g, ' ')} `
  const said: string[] = []
  /** Remove a phrase once understood, so what is left can only be a name. */
  const take = (re: RegExp): RegExpExecArray | null => {
    const m = re.exec(q)
    if (m) q = `${q.slice(0, m.index)} ${q.slice(m.index + m[0].length)}`.replace(/\s+/g, ' ')
    return m
  }

  /* dates */
  let range: DateRange | null = null
  const monday = addDays(today, -((new Date(`${today}T00:00:00Z`).getUTCDay() + 6) % 7))
  const first = `${today.slice(0, 7)}-01`
  const year = Number(today.slice(0, 4))
  let m: RegExpExecArray | null
  if ((m = take(/ (?:from |between )?(\d{4}-\d\d-\d\d) (?:to|and|until|till) (\d{4}-\d\d-\d\d) /))) range = { from: m[1]!, to: m[2]! }
  else if ((m = take(/ (?:on )?(\d{4}-\d\d-\d\d) /))) range = { from: m[1]!, to: m[1]! }
  else if (take(/ today('s)? /)) range = { from: today, to: today }
  else if (take(/ yesterday('s)? /)) range = { from: addDays(today, -1), to: addDays(today, -1) }
  else if (take(/ tomorrow('s)? /)) range = { from: addDays(today, 1), to: addDays(today, 1) }
  else if (take(/ this week /)) range = { from: monday, to: addDays(monday, 6) }
  else if (take(/ last week /)) range = { from: addDays(monday, -7), to: addDays(monday, -1) }
  else if (take(/ next week /)) range = { from: addDays(monday, 7), to: addDays(monday, 13) }
  else if (take(/ this month /)) range = { from: first, to: addDays(addMonths(first, 1), -1) }
  else if (take(/ last month /)) range = { from: addMonths(first, -1), to: addDays(first, -1) }
  else if (take(/ next month /)) range = { from: addMonths(first, 1), to: addDays(addMonths(first, 2), -1) }
  else if (take(/ this year /)) range = { from: `${year}-01-01`, to: `${year}-12-31` }
  else if (take(/ last year /)) range = { from: `${year - 1}-01-01`, to: `${year - 1}-12-31` }
  else if ((m = take(/ (?:in )?(?:the )?(last|past|next) (\d{1,3}) (day|week|month)s? /))) {
    const n = Number(m[2])
    const shift = (sign: 1 | -1) => (m![3] === 'month' ? addMonths(today, sign * n) : addDays(today, sign * n * (m![3] === 'week' ? 7 : 1)))
    range = m[1] === 'next' ? { from: today, to: shift(1) } : { from: addDays(shift(-1), 1), to: today }
  } else if ((m = take(new RegExp(` (?:in )?(${MONTH_WORDS.map((w) => `${w}|${w.slice(0, 3)}`).join('|')})(?: (\\d{4}))? `)))) {
    const month = MONTH_WORDS.findIndex((w) => w.startsWith(m![1]!.slice(0, 3)))
    const y = m[2] ? Number(m[2]) : month + 1 > Number(today.slice(5, 7)) ? year - 1 : year
    const from = `${y}-${String(month + 1).padStart(2, '0')}-01`
    range = { from, to: addDays(addMonths(from, 1), -1) }
  } else if ((m = take(/ (?:in )?(20\d\d) /))) range = { from: `${m[1]}-01-01`, to: `${m[1]}-12-31` }

  /* amounts */
  const number = (text: string, unit?: string) =>
    Math.round(Number(text) * 100 * (unit?.startsWith('l') ? 100_000 : unit?.startsWith('c') ? 10_000_000 : unit ? 1000 : 1))
  const N = '(?:rs )?(\\d+(?:\\.\\d+)?) ?(k|thousand|lakhs?|lacs?|crores?)?'
  let min: number | null = null
  let max: number | null = null
  if ((m = take(new RegExp(` (?:above|over|more than|greater than|at least|minimum|exceeding) ${N} `)))) min = number(m[1]!, m[2])
  if ((m = take(new RegExp(` (?:below|under|less than|at most|maximum) ${N} `)))) max = number(m[1]!, m[2])
  if (min === null && max === null && (m = take(new RegExp(` ${N} `)))) min = max = number(m[1]!, m[2])

  /* filters */
  const method = take(/ (?:in |by |through |via )?cash /) ? 'cash' : take(/ (?:by |through |via )?upi /) ? 'upi' : take(/ (?:by |through |via )?bank(?: transfers?)? /) ? 'bank_transfer' : null
  const type = take(/ gold(?: loans?)? /) ? 'gold' : take(/ papers?(?: loans?)? /) ? 'papers' : take(/ property(?: loans?)? /) ? 'property' : take(/ free ?-?hand(?: loans?)? /) ? 'free_hand' : null

  /* subject */
  const subject =
    take(/ (?:not paid|unpaid|overdue|late|missed|defaulted|delayed) /) ? 'overdue'
    : take(/ (?:upcoming|due|dues|instal?lments?|schedules?|scheduled) /) ? 'due'
    : take(/ (?:reversed|reversals?|corrections?|corrected|cancelled) /) ? 'reversal'
    : take(/ (?:disbursed|disbursements?|lent|loaned|given out|gave) /) ? 'disbursement'
    : take(/ (?:closed|settled|completed) /) ? 'closed'
    : take(/ (?:outstanding|owes?|owed|owing|balances?|pending|remaining) /) ? 'outstanding'
    : take(/ (?:interest charged|charges?|interest posted) /) ? 'adjustment'
    : take(/ (?:payments?|paid|pays?|received|collected|collections?|receipts?) /) ? 'receipt'
    : null

  /* whatever is left may be a customer name */
  const words = q.trim().split(' ').filter((w) => w && !FILLER.has(w.replace(/'s$/, '')) && w !== 'loan' && w !== 'loans')
  const rows = books.db.all<CustomerRow>('SELECT * FROM customers')
  const known = words.map((w) => w.replace(/'s$/, '')).filter((w) => rows.some((r) => r.name.toLowerCase().includes(w) || (w.length >= 4 && /^\d+$/.test(w) && r.phone_digits.includes(w))))
  const ignored = words.filter((w) => !known.includes(w.replace(/'s$/, '')))
  const who = known.length ? rows.filter((r) => known.every((w) => r.name.toLowerCase().includes(w) || r.phone_digits.includes(w))) : null
  const ids = who && new Set(who.map((c) => c.id))

  const inAmount = (v: number) => (min === null || v >= min) && (max === null || v <= max)
  const amountText = min !== null && min === max ? `of ${rupees(min)}` : [min !== null ? `from ${rupees(min)}` : '', max !== null ? `up to ${rupees(max)}` : ''].filter(Boolean).join(' ')
  const tail = [
    type ? `on ${TYPE_LABEL[type]} accounts` : '', amountText, method ? `by ${method === 'bank_transfer' ? 'bank transfer' : method === 'upi' ? 'UPI' : 'cash'}` : '',
    who ? (who.length === 1 ? `for ${who[0]!.name}` : `for customers named “${known.join(' ')}”`) : '',
    range ? (range.from === range.to ? `on ${day(range.from)}` : `from ${day(range.from)} to ${day(range.to)}`) : '',
  ].filter(Boolean).join(' ')
  if (ignored.length) said.push(`Not understood: ${ignored.map((w) => `“${w}”`).join(', ')}.`)

  const empty: RecordSearchResult = { understoodAs: '', kind: 'none', transactions: [], accounts: [], dues: [], customers: [], total: 0, amount: null }
  const say = (what: string) => [`${what}${tail ? ` ${tail}` : ''}.`, ...said].join(' ')

  // A total for everyone would be a wrong answer to a question about someone we could not find.
  if (ignored.length && !who) {
    return { ...empty, understoodAs: `No customer or known word matches ${ignored.map((w) => `“${w}”`).join(', ')}. Nothing is shown, so that no total is misread.` }
  }

  if (subject === 'overdue' || subject === 'due') {
    const dues = books.dueItems().filter((d) =>
      (subject === 'overdue' ? d.overdueDays > 0 : d.status !== 'paid') && (!ids || ids.has(d.customerId)) && (!type || d.financeType === type) &&
      (!range || (d.dueDate >= range.from && d.dueDate <= range.to)) && inAmount(toPaise(d.balanceAmount)))
    return { ...empty, understoodAs: say(subject === 'overdue' ? 'Overdue instalments' : 'Unpaid instalments'), kind: 'dues', dues: dues.slice(0, 200), total: dues.length, amount: fromPaise(dues.reduce((s, d) => s + toPaise(d.balanceAmount), 0)) }
  }
  if (subject === 'outstanding' || subject === 'closed' || (subject === null && type && !range && !method)) {
    const list = books.accounts().filter((a) =>
      (subject === 'closed' ? a.status === 'closed' && (!range || (a.closedAt! >= range.from && a.closedAt! <= range.to)) : a.status !== 'closed' && a.status !== 'cancelled') &&
      (subject !== 'outstanding' || a.outstanding.total !== '0.00') &&
      (!ids || ids.has(a.customerId)) && (!type || a.financeType === type) && inAmount(toPaise(a.outstanding.total)))
      .sort((a, b) => toPaise(b.outstanding.total) - toPaise(a.outstanding.total))
    if (subject === 'outstanding' && range) said.push('The dates were ignored: balances are as of now.')
    return { ...empty, understoodAs: say(subject === 'closed' ? 'Closed accounts' : subject === 'outstanding' ? 'Accounts with an outstanding balance' : 'Open accounts'), kind: 'accounts', accounts: list.slice(0, 200), total: list.length, amount: subject === 'closed' ? null : fromPaise(list.reduce((s, a) => s + toPaise(a.outstanding.total), 0)) }
  }
  if (subject === null && who && !range && !method && min === null && max === null) {
    return { ...empty, understoodAs: say('Customers').replace('Customers for customers', 'Customers').replace('Customers for ', 'Customer '), kind: 'customers', customers: books.summarise(who.slice(0, 50)), total: who.length }
  }
  if (subject || range || method || min !== null || max !== null) {
    const where = ['1 = 1']
    const params: (string | number)[] = []
    if (subject) { where.push('type = ?'); params.push(subject) }
    if (range) { where.push('date BETWEEN ? AND ?'); params.push(range.from, range.to) }
    if (method) { where.push('method = ?'); params.push(method) }
    if (type) { where.push('finance_type = ?'); params.push(type) }
    const list = books.entries(where.join(' AND '), params).filter((r) => (!ids || ids.has(r.customer_id)) && inAmount(r.amount))
    const single = subject === 'receipt' || subject === 'disbursement'
    const live = list.filter((r) => r.reversed_by === null)
    if (single && live.length !== list.length) said.push(`${list.length - live.length} reversed and not counted in the total.`)
    const label = { receipt: 'Payments received', disbursement: 'Disbursements', reversal: 'Corrections', adjustment: 'Charges' } as const
    return { ...empty, understoodAs: say(subject ? label[subject as keyof typeof label] : 'All entries'), kind: 'transactions', transactions: list.slice(0, 200).map(toTransaction), total: list.length, amount: single ? fromPaise(live.reduce((s, r) => s + r.amount, 0)) : null }
  }
  return { ...empty, understoodAs: 'Ask about payments, dues, balances or a customer name.' }
}
