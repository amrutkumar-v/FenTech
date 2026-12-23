import { describe, expect, it } from 'vitest'
import { kit, SIMPLE, type Kit } from './testkit.ts'

/**
 * The worked examples of docs/BUSINESS-VALIDATION.md, run through the real
 * application. Every expected amount was worked out by hand on that page.
 * If one changes, the owner has to approve the rule again (RULES_VERSION).
 */
const POLICY = SIMPLE.interestPolicy
/** ₹1,00,000 given on the start date. */
function loan(start: string, over: Record<string, unknown> = {}, amount = '100000'): { k: Kit; a: string } {
  const k = kit(start)
  const a = k.account({ ...SIMPLE, startDate: start, disbursedAmount: amount, ...over })
  k.disburse(a, amount, start)
  return { k, a }
}
const interest = (k: Kit, a: string, on: string) => { k.go(on); return k.app.books.interest(a, on).amount }
const post = (k: Kit, a: string, on: string) => {
  const expectedAmount = interest(k, a, on)
  k.app.commands.postInterest(k.operator, a, { id: k.id('int'), asOf: on, expectedAmount })
  return expectedAmount
}

describe('worked examples for the owner', () => {
  it('rule 1: the last day is not counted', () => {
    const { k, a } = loan('2027-03-01', { rateValue: '0.1', rateUnit: 'per_day' })
    expect(interest(k, a, '2027-03-31')).toBe('3000.00')
  })
  it('rule 2: a payment lowers the principal from its own date', () => {
    const { k, a } = loan('2027-04-01')
    k.go('2027-04-16'); k.pay(a, '2027-04-16', { principal: '40000' })
    expect(interest(k, a, '2027-05-01')).toBe('1600.00')
  })
  it('rule 3: months run from the start date', () => {
    const { k, a } = loan('2027-01-15')
    expect(interest(k, a, '2027-03-15')).toBe('4000.00')
  })
  it('rule 4: part periods by actual days', () => {
    const a = loan('2027-01-31')
    expect(interest(a.k, a.a, '2027-02-10')).toBe('714.29')
    const yearly = { rateValue: '12', rateUnit: 'per_year' }
    const normal = loan('2027-01-01', yearly)
    expect(interest(normal.k, normal.a, '2027-03-01')).toBe('1939.73')
    const leap = loan('2028-01-01', yearly)
    expect(interest(leap.k, leap.a, '2028-03-01')).toBe('1967.21')
  })
  it('rule 5: whole periods use the principal on their first day', () => {
    for (const [partialPeriod, on20th] of [['full_period', '2000.00'], ['completed_only', '0.00']] as const) {
      const { k, a } = loan('2027-04-01', { interestPolicy: { ...POLICY, partialPeriod } })
      k.go('2027-04-16'); k.pay(a, '2027-04-16', { principal: '40000' })
      expect(interest(k, a, '2027-04-20'), partialPeriod).toBe(on20th)
      expect(interest(k, a, '2027-05-01'), partialPeriod).toBe('2000.00')
    }
  })
  it('rule 6: unpaid interest earns no interest', () => {
    const { k, a } = loan('2027-04-01')
    expect(post(k, a, '2027-05-01')).toBe('2000.00')
    expect(interest(k, a, '2027-06-01')).toBe('2000.00')
  })
  it('rule 7: early interest never lowers the principal', () => {
    const { k, a } = loan('2027-04-01')
    k.pay(a, '2027-04-01', { interest: '500' })
    expect(k.app.books.account(a).outstanding).toMatchObject({ principal: '100000.00', interest: '0.00', total: '100000.00', unmatchedInterest: '500.00' })
  })
  it('rule 8: new terms apply from their date', () => {
    const { k, a } = loan('2027-04-01')
    k.go('2027-05-01')
    k.app.commands.updateTerms(k.operator, a, { ...SIMPLE, rateValue: '3', repaymentFrequency: 'monthly', agreementTerms: 'Test', effectiveFrom: '2027-05-01', changedReason: 'agreed' })
    expect(interest(k, a, '2027-06-01')).toBe('5000.00')
  })
  it('rule 9: a cancelled payment never happened', () => {
    const { k, a } = loan('2027-04-01')
    k.go('2027-04-16')
    const p = k.pay(a, '2027-04-16', { principal: '40000' })
    k.go('2027-04-25')
    k.app.commands.reverseTransaction(k.operator, p, { id: k.id('rev'), reason: 'wrong customer', date: '2027-04-25' })
    expect(interest(k, a, '2027-05-01')).toBe('2000.00')
    expect(k.app.books.account(a).outstanding.principal).toBe('100000.00')
  })
  it('rule 10: a late entry leaves posted interest alone and says so', () => {
    const { k, a } = loan('2027-04-01')
    post(k, a, '2027-05-01')
    k.pay(a, '2027-04-16', { principal: '40000' })
    expect(k.app.books.account(a).outstanding.interest).toBe('2000.00')
    const next = k.app.books.interest(a, '2027-05-01')
    expect([next.amount, next.notes.length]).toEqual(['0.00', 1])
    expect(interest(k, a, '2027-06-01')).toBe('1200.00')
  })
  it('rules 11 and 12: equal instalments, oldest covered first', () => {
    const { k, a } = loan('2027-04-01', {}, '1000')
    const lines = [['2027-05-01', '333.33'], ['2027-06-01', '333.33'], ['2027-07-01', '333.34']].map(([dueDate, principal]) => ({ dueDate, principal, interest: '0', other: '0' }))
    k.app.commands.saveSchedule(k.operator, a, { id: k.id('sch'), reason: '', lines })
    k.go('2027-05-01'); k.pay(a, '2027-05-01', { principal: '500' })
    expect(k.app.books.dueItems({ accountId: a }).map((d) => [d.paidAmount, d.status])).toEqual([['333.33', 'paid'], ['166.67', 'partially_paid'], ['0.00', 'upcoming']])
  })
  it('rule 13: collected money is not profit', () => {
    const { k, a } = loan('2027-04-01')
    k.go('2027-05-01'); k.pay(a, '2027-05-01', { principal: '10000', interest: '600' })
    expect(k.app.reports.collections({ from: '2027-05-01', to: '2027-05-01' }, 'day').total).toMatchObject({ collected: '10600.00', principal: '10000.00', interest: '600.00' })
  })
  it('rounding: the four choices for ₹714.2857…', () => {
    for (const [rounding, expected] of [['nearest_paisa', '714.29'], ['nearest_rupee', '714.00'], ['rupee_up', '715.00'], ['rupee_down', '714.00']] as const) {
      const { k, a } = loan('2027-01-31', { interestPolicy: { ...POLICY, rounding } })
      expect(interest(k, a, '2027-02-10'), rounding).toBe(expected)
    }
  })
  it('choices: agreed principal and fixed total', () => {
    const k = kit('2027-04-01')
    const a = k.account({ ...SIMPLE, disbursedAmount: '100000', interestPolicy: { ...POLICY, basis: 'original_principal' } })
    k.go('2027-04-16'); k.disburse(a, '60000', '2027-04-16')
    expect(interest(k, a, '2027-05-01')).toBe('2000.00')

    const f = loan('2027-04-01', { interestMethod: 'fixed_total', rateValue: '5000', rateUnit: 'fixed' })
    expect(post(f.k, f.a, '2027-04-01')).toBe('5000.00')
    expect(interest(f.k, f.a, '2028-04-01')).toBe('0.00')
  })
  it('a whole loan: part payment, correction, settlement and closure', () => {
    const { k, a } = loan('2027-01-10', { rateValue: '1.5', interestPolicy: { ...POLICY, rounding: 'nearest_rupee' } }, '50000')
    expect(post(k, a, '2027-02-10')).toBe('750.00')
    const wrong = k.pay(a, '2027-02-10', { principal: '2000', interest: '750' })
    k.app.commands.reverseTransaction(k.operator, wrong, { id: k.id('rev'), reason: 'typed 2,000 for 20,000', date: '2027-02-10' })
    k.pay(a, '2027-02-10', { principal: '20000', interest: '750' })
    expect(post(k, a, '2027-03-10')).toBe('450.00')
    expect(post(k, a, '2027-03-25')).toBe('218.00')
    expect(k.app.books.account(a).outstanding).toMatchObject({ principal: '30000.00', interest: '668.00', total: '30668.00' })
    const close = () => k.app.commands.closeAccount(k.operator, a, { confirmAllDuesSettled: true })
    expect(close).toThrow(/outstanding/)
    k.pay(a, '2027-03-25', { principal: '30000', interest: '668' })
    expect(close().status).toBe('closed')
    expect(k.app.commands.settlement(a)).toMatchObject({ disbursedTotal: '50000.00', receivedTotal: '51418.00', received: { principal: '50000.00', interest: '1418.00' } })
    expect(k.app.reports.integrity().ok).toBe(true)
  })
})
