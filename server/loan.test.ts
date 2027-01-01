import { describe, expect, it } from 'vitest'
import { openParts, planLoan, splitPayment } from '../src/finance/engine.ts'
import { kit, PHOTO, type Kit } from './testkit.ts'

/** Giving money in one step and collecting it: rules 14 and 15 of docs/BUSINESS-VALIDATION.md. */
const loan = (k: Kit, over: Record<string, unknown> = {}) => ({
  id: k.id('acc'), customerId: k.customer(), financeType: 'free_hand', principal: '10000', percent: '2', per: 'period', frequency: 'weekly', count: 10,
  startDate: k.app.clock.today(), firstDueDate: '2027-04-08', method: 'cash', expectedTotal: '12000', ...over,
})
const give = (k: Kit, over: Record<string, unknown> = {}) => k.app.commands.giveLoan(k.operator, loan(k, over)).id
const row = (k: Kit, a: string) => k.app.reports.collect().rows.find((r) => r.accountId === a)!
const paise = (v: string) => Math.round(Number(v) * 100)
/** Pays the way the collection screen does. */
const collect = (k: Kit, a: string, amount: number) => {
  const open = row(k, a).open.map((l) => ({ principal: paise(l.principal), interest: paise(l.interest), other: paise(l.other) }))
  const s = splitPayment(amount * 100, open)!
  return k.pay(a, k.app.clock.today(), { principal: String(s.principal / 100), interest: String(s.interest / 100) })
}

describe('rule 14: percentage and equal instalments', () => {
  const plan = (o: object) => planLoan({ principal: 1_000_000, percent: '2', per: 'period', frequency: 'weekly', count: 10, firstDueDate: '2027-04-08', ...o })
  it('counts the percentage for each period, or once', () => {
    expect(plan({})).toMatchObject({ interest: 200_000, total: 1_200_000 })
    expect(plan({}).lines.every((l) => l.principal === 100_000 && l.interest === 20_000)).toBe(true)
    expect(plan({ per: 'loan', percent: '10' })).toMatchObject({ interest: 100_000, total: 1_100_000 })
    expect(plan({ per: 'loan' })).toMatchObject({ interest: 20_000, total: 1_020_000, lines: Array(10).fill({ principal: 100_000, interest: 2_000 }) })
    expect(plan({ percent: '0' })).toMatchObject({ interest: 0, total: 1_000_000 })
  })
  it('uses whole rupees and puts the rest in the last instalment', () => {
    const { lines } = plan({ per: 'loan', percent: '10', count: 12 })
    expect(lines.map((l) => l.principal + l.interest)).toEqual([...Array<number>(11).fill(91_600), 92_400])
  })
  it('always adds up, and no part is negative', () => {
    for (const principal of [10_000, 99_999, 1_000_000, 123_456_789]) for (const percent of ['0', '0.5', '3', '33.333', '100']) for (const count of [1, 3, 7, 52, 99]) for (const per of ['loan', 'period'] as const) {
      const p = plan({ principal, percent, count, per })
      expect(p.lines.reduce((s, l) => s + l.principal, 0)).toBe(principal)
      expect(p.lines.reduce((s, l) => s + l.interest, 0)).toBe(p.interest)
      expect(p.lines.every((l) => l.principal >= 0 && l.interest >= 0)).toBe(true)
    }
    expect(() => plan({ principal: 1000, count: 50 })).toThrow('Too many')
  })
  it('keeps the day of the month', () => {
    expect(plan({ frequency: 'monthly', count: 3, firstDueDate: '2027-01-31' }).lines.map((l) => l.dueDate)).toEqual(['2027-01-31', '2027-02-28', '2027-03-31'])
  })
})

describe('rule 15: how a collected amount is split', () => {
  const open = [{ principal: 1000, interest: 200, other: 0 }, { principal: 1000, interest: 200, other: 0 }]
  it('oldest instalment first, interest before principal', () => {
    expect(splitPayment(1200, open)).toEqual({ principal: 1000, interest: 200, other: 0 })
    expect(splitPayment(500, open)).toEqual({ principal: 300, interest: 200, other: 0 })
    expect(splitPayment(1300, open)).toEqual({ principal: 1000, interest: 300, other: 0 })
    expect(splitPayment(2401, open)).toBeNull()
  })
  it('the open parts add up to what is owed', () => {
    expect(openParts(open, { principal: 1500, interest: 200, other: 50 })).toEqual([{ principal: 0, interest: 0, other: 50 }, { principal: 500, interest: 0, other: 0 }, { principal: 1000, interest: 200, other: 0 }])
  })
})

describe('giving money and collecting it', () => {
  it('saves agreement, money, interest and instalments in one step, and a repeat changes nothing', () => {
    const k = kit('2027-04-01')
    const input = loan(k)
    const a = k.app.commands.giveLoan(k.operator, input)
    expect(a).toMatchObject({ disbursedTotal: '10000.00', outstanding: { principal: '10000.00', interest: '2000.00', total: '12000.00' }, nextDueDate: '2027-04-08', unpostedInterest: '0.00' })
    k.app.commands.giveLoan(k.operator, input)
    expect(k.app.books.entries()).toHaveLength(2)
    expect(k.app.books.dueItems()).toHaveLength(10)
  })
  it('the list follows every payment until the loan is paid', () => {
    const k = kit('2027-04-01')
    const a = give(k)
    expect(row(k, a)).toMatchObject({ dueNow: '0.00', paidCount: 0, count: 10, simple: true })
    k.go('2027-04-15')
    expect(row(k, a)).toMatchObject({ dueNow: '2400.00', overdueDays: 7, next: { amount: '1200.00' } })
    const wrong = collect(k, a, 1500)
    expect(row(k, a)).toMatchObject({ dueNow: '900.00', paidToday: '1500.00', paidCount: 1, outstanding: { total: '10500.00' } })
    k.app.commands.reverseTransaction(k.operator, wrong, { id: k.id('rev'), reason: 'typed wrong', date: '2027-04-15' })
    expect(row(k, a)).toMatchObject({ dueNow: '2400.00', paidToday: '0.00', outstanding: { total: '12000.00' } })
    expect(k.app.reports.collect().collectedToday).toBe('0.00')
    collect(k, a, 12000)
    expect(row(k, a)).toMatchObject({ dueNow: '0.00', paidCount: 10, simple: false, outstanding: { total: '0.00' } })
    k.go('2027-04-16')
    expect(k.app.reports.collect().rows).toHaveLength(0)
    expect(k.app.commands.closeAccount(k.operator, a, { confirmAllDuesSettled: true }).status).toBe('closed')
    expect(k.app.reports.integrity().ok).toBe(true)
  })
  it('a loan without interest works too', () => {
    const k = kit('2027-04-01')
    const a = give(k, { percent: '0', expectedTotal: '10000' })
    expect(k.app.books.account(a)).toMatchObject({ outstanding: { total: '10000.00' }, unpostedInterest: null })
    k.go('2027-04-08')
    collect(k, a, 1000)
    expect(row(k, a)).toMatchObject({ paidCount: 1, dueNow: '0.00' })
  })
  it('saves nothing at all when one part is refused', () => {
    const k = kit('2027-04-01')
    const refused = (o: Record<string, unknown>, why: RegExp) => expect(() => give(k, o)).toThrow(why)
    refused({ expectedTotal: '11000' }, /12,000/)
    refused({ startDate: '2027-04-02' }, /future/)
    refused({ firstDueDate: '2027-03-31' }, /before the money/)
    refused({ financeType: 'gold' }, /photo/)
    refused({ principal: '5', count: 100, percent: '0', expectedTotal: '5' }, /Too many/)
    expect(k.app.books.accounts()).toHaveLength(0)
    expect(k.app.books.entries()).toHaveLength(0)
    give(k, { financeType: 'gold', collateral: { id: k.id('col'), description: 'Chain', photos: [PHOTO] } })
  })
  it('a person needs only a name; father and phone are kept when given', () => {
    const k = kit('2027-04-01')
    const c = k.app.commands.createCustomer(k.operator, { id: k.id('cus'), name: 'Ramesh', fatherName: 'Krishnappa' })
    expect(c).toMatchObject({ name: 'Ramesh', fatherName: 'Krishnappa', phone: '' })
    expect(k.app.commands.updateCustomer(k.operator, c.id, { phone: '90000 1', fatherName: '' })).toMatchObject({ phone: '90000 1' })
    expect(k.app.commands.updateCustomer(k.operator, c.id, { phone: '' })).toMatchObject({ phone: '' })
    k.app.commands.updateCustomer(k.operator, c.id, { fatherName: 'Krishnappa' })
    expect(k.app.reports.customers({ search: 'krish', page: 1, pageSize: 5 }).total).toBe(1)
    const a = give(k, { customerId: c.id })
    expect(row(k, a)).toMatchObject({ fatherName: 'Krishnappa', customerPhone: '' })
  })
})
