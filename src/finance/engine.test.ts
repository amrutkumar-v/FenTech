import { describe, expect, it } from 'vitest'
import type { InterestPolicy } from '@/domain/types'
import { addDays, addMonths, daysBetween, isISODate } from './calendar'
import {
  boundaryProblem, calculateInterest, fromPaise, generateSchedule, lowestPrincipal, matchSchedule,
  splitEqually, toOutstanding, toPaise, whyNotCalculable, type PrincipalEvent, type TermsVersion,
} from './engine'

/**
 * Every expected figure below was worked out by hand; the working is in the
 * comment. None was copied from the engine's output.
 */
const proRata: InterestPolicy = { basis: 'outstanding_principal', partialPeriod: 'pro_rata_days', rounding: 'nearest_paisa' }
const completed: InterestPolicy = { ...proRata, partialPeriod: 'completed_only' }
const full: InterestPolicy = { ...proRata, partialPeriod: 'full_period' }

const terms = (o: Partial<TermsVersion>): TermsVersion => ({
  id: 'v1', versionNo: 1, effectiveFrom: '2026-04-01', effectiveTo: null, principal: toPaise('10000'),
  method: 'simple', rateValue: '2', rateUnit: 'per_month', policy: proRata, ...o,
})
const calc = (
  v: TermsVersion | TermsVersion[], asOf: string, events?: PrincipalEvent[],
  chargedThrough: string | null = null, fixed: string[] = [],
) => {
  const versions = Array.isArray(v) ? v : [v]
  return calculateInterest({
    versions, asOf, chargedThrough, chargedFixedVersionIds: new Set(fixed),
    events: events ?? [{ date: versions[0]!.effectiveFrom, delta: versions[0]!.principal }],
  })
}
const ev = (date: string, rupees: string): PrincipalEvent => ({ date, delta: toPaise(rupees) })

describe('money', () => {
  it('converts exactly, including the classic floating point traps', () => {
    expect(toPaise('0.10') + toPaise('0.20')).toBe(30)
    expect(toPaise('1.15')).toBe(115)
    expect(toPaise('4.35')).toBe(435)
    expect(toPaise('-12.5')).toBe(-1250)
    expect(toPaise('100.100')).toBe(10010)
    expect(fromPaise(-5)).toBe('-0.05')
    expect(fromPaise(toPaise('9999999999.99'))).toBe('9999999999.99')
  })
  it.each(['1.005', '1e3', '', '1,000', 'abc', '--1', ' 1', 'NaN', '.5'])('rejects %j', (v) => {
    expect(() => toPaise(v)).toThrow()
  })
  it('refuses to print an inexact amount', () => {
    expect(() => fromPaise(0.5)).toThrow()
    expect(() => fromPaise(Number.MAX_SAFE_INTEGER + 1)).toThrow()
  })
})

describe('calendar', () => {
  it('handles leap years', () => {
    expect(isISODate('2024-02-29')).toBe(true)
    expect(isISODate('2026-02-29')).toBe(false)
    expect(isISODate('2100-02-29')).toBe(false)
    expect(isISODate('2000-02-29')).toBe(true)
    expect(daysBetween('2024-02-28', '2024-03-01')).toBe(2)
    expect(daysBetween('2026-02-28', '2026-03-01')).toBe(1)
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
  })
  it('keeps the anchor day across short months', () => {
    expect([1, 2, 3, 13].map((n) => addMonths('2026-01-31', n))).toEqual(['2026-02-28', '2026-03-31', '2026-04-30', '2027-02-28'])
    expect(addMonths('2024-02-29', 12)).toBe('2025-02-28')
    expect(addMonths('2024-02-29', 48)).toBe('2028-02-29')
    expect(addMonths('2026-01-15', -1)).toBe('2025-12-15')
  })
})

describe('balances', () => {
  it('never lets one component pay for another', () => {
    // Principal 45,000 owed; 3,000 interest received before any was charged.
    expect(toOutstanding({ principal: 4_500_000, interest: -300_000, other: 0 })).toEqual({
      principal: '45000.00', interest: '0.00', other: '0.00', total: '45000.00', unmatchedInterest: '3000.00', unmatchedOther: '0.00',
    })
  })
  it('finds a negative principal at the end of any day, in any entry order', () => {
    expect(lowestPrincipal([ev('2026-01-10', '-60'), ev('2026-01-20', '50'), ev('2026-01-01', '50')])).toBe(-1000)
    // Same day: the order within the day does not matter.
    expect(lowestPrincipal([ev('2026-01-01', '-50'), ev('2026-01-01', '50')])).toBe(0)
  })
})

describe('simple interest', () => {
  it('whole months across short months', () => {
    // 50,000 × 2% = 1,000 a month. 31 Jan → 28 Feb → 31 Mar → 30 Apr = 3 months.
    const v = terms({ effectiveFrom: '2026-01-31', principal: toPaise('50000'), policy: completed })
    expect(calc(v, '2026-04-30').amount).toBe('3000.00')
    expect(calc(v, '2026-04-29').amount).toBe('2000.00')
    expect(calc(v, '2026-02-27').amount).toBe('0.00')
  })
  it('part of a month by days', () => {
    // 10,000 × 1% = 100 for 15 Jan–15 Feb. 15 Feb–1 Mar = 14 of 28 days = 50.
    const v = terms({ effectiveFrom: '2026-01-15', rateValue: '1' })
    expect(calc(v, '2026-03-01').amount).toBe('150.00')
  })
  it('a year has 366 days when it contains 29 February', () => {
    // 100,000 × 12% = 12,000 a year.
    // 2024: 1 Jan–1 Mar = 60 days: 12,000 × 60/366 = 1,967.2131 → 1,967.21
    // 2025: 1 Jan–1 Mar = 59 days: 12,000 × 59/365 = 1,939.7260 → 1,939.73
    const v = (d: string) => terms({ effectiveFrom: d, principal: toPaise('100000'), rateValue: '12', rateUnit: 'per_year' })
    expect(calc(v('2024-01-01'), '2024-03-01').amount).toBe('1967.21')
    expect(calc(v('2025-01-01'), '2025-03-01').amount).toBe('1939.73')
    expect(calc(v('2024-01-01'), '2025-01-01').amount).toBe('12000.00')
    // Starting on 29 February, one year ends on 28 February.
    expect(calc(v('2024-02-29'), '2025-02-28').amount).toBe('12000.00')
  })
  it('daily and weekly rates', () => {
    // 10,000 × 0.1% = 10 a day × 45 days = 450.
    expect(calc(terms({ rateValue: '0.1', rateUnit: 'per_day' }), '2026-05-16').amount).toBe('450.00')
    // 10,000 × 0.5% = 50 a week. 17 days = 2 weeks + 3/7: 100 + 21.428571 = 121.43
    const w = terms({ rateValue: '0.5', rateUnit: 'per_week' })
    expect(calc(w, '2026-04-18').amount).toBe('121.43')
    expect(calc({ ...w, policy: completed }, '2026-04-18').amount).toBe('100.00')
    expect(calc({ ...w, policy: full }, '2026-04-18').amount).toBe('150.00')
  })
  it('follows a principal repayment inside a month', () => {
    // 30,000 for 15 of 30 days: 600/2 = 300. 20,000 for 15 of 30: 400/2 = 200.
    const v = terms({ principal: toPaise('30000') })
    const events = [ev('2026-04-01', '30000'), ev('2026-04-16', '-10000')]
    expect(calc(v, '2026-05-01', events).amount).toBe('500.00')
    // Whole periods use the principal at the start of each: April 600, May 400.
    expect(calc({ ...v, policy: completed }, '2026-06-01', events).amount).toBe('1000.00')
    // Original-principal basis ignores the repayment: 600.
    expect(calc({ ...v, policy: { ...proRata, basis: 'original_principal' } }, '2026-05-01', events).amount).toBe('600.00')
  })
  it('charges nothing before money is given, and continues after an extra disbursement', () => {
    // Terms 1 Apr, money on 11 Apr: 20/30 × 200 = 133.333…; +10,000 on 1 May: May = 400. Total 533.33
    const events = [ev('2026-04-11', '10000'), ev('2026-05-01', '10000')]
    expect(calc(terms({}), '2026-06-01', events).amount).toBe('533.33')
  })
  it('charges only what is new since the last posting', () => {
    const v = terms({})
    // April = 200 posted. 1 May–16 May: 15 of 31 days × 200 = 96.774… → 96.77
    const r = calc(v, '2026-05-16', undefined, '2026-05-01')
    expect(r.amount).toBe('96.77')
    expect([r.from, r.to]).toEqual(['2026-05-01', '2026-05-16'])
    expect(calc(v, '2026-05-01', undefined, '2026-05-01').amount).toBe('0.00')
  })
  it('a full-period charge is not repeated inside the same period', () => {
    const v = terms({ policy: full })
    const first = calc(v, '2026-04-02')
    expect([first.amount, first.to]).toEqual(['200.00', '2026-05-01'])
    expect(calc(v, '2026-04-30', undefined, first.to).amount).toBe('0.00')
    expect(calc(v, '2026-05-02', undefined, first.to).amount).toBe('200.00')
  })
  it('rounds once, at the end, by the agreed rule', () => {
    // 3,333 × 1.5% = 49.995 a month.
    const v = (rounding: InterestPolicy['rounding']) =>
      terms({ principal: toPaise('3333'), rateValue: '1.5', policy: { ...completed, rounding } })
    expect(calc(v('nearest_paisa'), '2026-05-01').amount).toBe('50.00') // half goes up
    // Three months: 149.985 → 149.99. Rounding every month would wrongly give 150.00.
    expect(calc(v('nearest_paisa'), '2026-07-01').amount).toBe('149.99')
    expect(calc(v('rupee_down'), '2026-07-01').amount).toBe('149.00')
    expect(calc(v('rupee_up'), '2026-07-01').amount).toBe('150.00')
    expect(calc(v('nearest_rupee'), '2026-07-01').amount).toBe('150.00')
  })
  it('stays exact over long periods and large sums', () => {
    // 1,000 crore × 0.01% × 3,652 days (10 years from 1 Apr 2016 incl. 2020, 2024) = 100 lakh... =
    // 10,000,000,000 × 0.0001 = 1,000,000 a day × 3,652 = 3,652,000,000
    const v = terms({ effectiveFrom: '2016-04-01', principal: toPaise('10000000000'), rateValue: '0.01', rateUnit: 'per_day' })
    expect(calc(v, '2026-04-01').amount).toBe('3652000000.00')
  })
})

describe('terms versions and other methods', () => {
  it('applies each version to its own dates', () => {
    // April at 2% = 200; May at 1% = 100.
    const vs = [terms({ effectiveTo: '2026-05-01' }), terms({ id: 'v2', versionNo: 2, effectiveFrom: '2026-05-01', rateValue: '1' })]
    expect(calc(vs, '2026-06-01').amount).toBe('300.00')
    expect(calc(vs, '2026-06-01', undefined, '2026-05-01').amount).toBe('100.00')
  })
  it('ignores a version replaced on the day it began', () => {
    const vs = [terms({ effectiveTo: '2026-04-01', rateValue: '9' }), terms({ id: 'v2', versionNo: 2 })]
    expect(calc(vs, '2026-05-01').amount).toBe('200.00')
  })
  it('charges a fixed total once', () => {
    const v = terms({ method: 'fixed_total', rateUnit: 'fixed', rateValue: '2500' })
    expect(calc(v, '2026-04-10').amount).toBe('2500.00')
    expect(calc(v, '2026-09-10', undefined, '2026-04-10', ['v1']).amount).toBe('0.00')
  })
  it('never guesses when rules are missing', () => {
    expect(whyNotCalculable(terms({ policy: null }))).toMatch(/not confirmed/)
    expect(whyNotCalculable(terms({ method: 'compound' }))).toMatch(/OD-001/)
    expect(whyNotCalculable(terms({ rateValue: '0' }))).toMatch(/No rate/)
    const r = calc(terms({ policy: null }), '2027-04-01')
    expect([r.configured, r.amount, r.notes.length]).toEqual([false, '0.00', 1])
  })
  it('allows whole-period terms to change only on a boundary', () => {
    const v = terms({ policy: completed, effectiveFrom: '2026-01-31' })
    expect(boundaryProblem(v, '2026-02-28')).toBeNull()
    expect(boundaryProblem(v, '2026-03-10')).toEqual({ before: '2026-02-28', after: '2026-03-31' })
    expect(boundaryProblem({ ...v, policy: proRata }, '2026-03-10')).toBeNull()
  })
})

describe('schedules', () => {
  it('splits without losing a paisa', () => {
    expect(splitEqually(10_000, 3)).toEqual([3333, 3333, 3334])
    expect(splitEqually(2, 3)).toEqual([0, 0, 2])
  })
  it('builds monthly dates from the first due date', () => {
    const s = generateSchedule({ firstDueDate: '2028-01-31', frequency: 'monthly', count: 3, principal: 10_000, interest: 100 })
    expect(s.map((l) => l.dueDate)).toEqual(['2028-01-31', '2028-02-29', '2028-03-31'])
    expect(s.map((l) => l.interest)).toEqual([33, 33, 34])
  })
  it('covers the oldest instalment first, per component', () => {
    const lines = [
      { dueDate: '2026-04-01', principal: 1000, interest: 100, other: 0 },
      { dueDate: '2026-05-01', principal: 1000, interest: 100, other: 0 },
      { dueDate: '2026-06-01', principal: 1000, interest: 100, other: 0 },
    ]
    // Received 1,500 principal and 100 interest.
    const m = matchSchedule(lines, { principal: 1500, interest: 100, other: 0 }, '2026-05-04')
    expect(m.map((x) => [x.status, x.paid, x.overdueDays])).toEqual([['paid', 1100, 0], ['partially_paid', 500, 3], ['upcoming', 0, 0]])
    expect(matchSchedule(lines, { principal: 0, interest: 0, other: 0 }, '2026-04-01').map((x) => x.status)).toEqual(['due_today', 'upcoming', 'upcoming'])
    // An advance payment covers later instalments.
    expect(matchSchedule(lines, { principal: 3000, interest: 300, other: 0 }, '2026-04-01').every((x) => x.status === 'paid')).toBe(true)
  })
})
