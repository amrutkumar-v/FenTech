import { Decimal } from 'decimal.js'
import type {
  InterestCalculation,
  InterestCalculationLine,
  InterestMethod,
  InterestPolicy,
  OutstandingBreakdown,
  RateUnit,
  RepaymentFrequency,
  RoundingRule,
  DueStatus,
} from '@/domain/types'
import { addDays, addMonths, daysBetween, maxDate, minDate } from './calendar.ts'

/**
 * FINANCIAL CALCULATION ENGINE — the only place money is calculated.
 * -----------------------------------------------------------------------------
 * Pure and deterministic: no clock, no I/O, no hidden defaults. Balances are
 * integer paise. Interest uses exact decimals and is rounded once, at the end.
 *
 * INT-006: the engine holds no rate, penalty, grace period or allocation order.
 * It calculates interest only from a rate, unit and interest policy that the
 * operator recorded on the agreement and confirmed with the business owner.
 * Anything else is reported as "not configured", never guessed.
 */

const D = Decimal.clone({ precision: 60, rounding: Decimal.ROUND_HALF_UP })

/* ------------------------------------------------------------------ */
/* Money                                                               */
/* ------------------------------------------------------------------ */

/** Integer paise. ₹1 = 100. */
export type Paise = number

/** Upper bound for one entry: ₹1,000 crore. Catches typing errors, keeps sums safe. */
export const MAX_ENTRY_PAISE = 1_000_000_000_000

export function toPaise(value: string): Paise {
  const m = /^(-?)(\d{1,13})(?:\.(\d{1,2})0*)?$/.exec(value)
  if (!m) throw new Error(`Invalid amount "${value}". Use rupees with at most two decimals.`)
  const paise = Number(m[2]) * 100 + Number((m[3] ?? '').padEnd(2, '0'))
  if (!Number.isSafeInteger(paise)) throw new Error(`Amount "${value}" is too large.`)
  return m[1] && paise !== 0 ? -paise : paise
}

export function fromPaise(paise: Paise): string {
  if (!Number.isSafeInteger(paise)) throw new Error('Amount is outside the exact range.')
  const abs = Math.abs(paise)
  const text = `${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, '0')}`
  return paise < 0 ? `-${text}` : text
}

/* ------------------------------------------------------------------ */
/* Ledger balances                                                     */
/* ------------------------------------------------------------------ */

export interface Components {
  principal: Paise
  interest: Paise
  other: Paise
}

export const ZERO: Components = { principal: 0, interest: 0, other: 0 }

export function addComponents(a: Components, b: Components): Components {
  return {
    principal: a.principal + b.principal,
    interest: a.interest + b.interest,
    other: a.other + b.other,
  }
}

/**
 * Turn raw ledger sums into what is owed. Components never offset each other:
 * interest received before any interest was charged is held as an unmatched
 * credit, and does NOT reduce the principal or the total owed.
 */
export function toOutstanding(balance: Components): OutstandingBreakdown {
  const interest = Math.max(0, balance.interest)
  const other = Math.max(0, balance.other)
  return {
    principal: fromPaise(balance.principal),
    interest: fromPaise(interest),
    other: fromPaise(other),
    total: fromPaise(balance.principal + interest + other),
    unmatchedInterest: fromPaise(Math.max(0, -balance.interest)),
    unmatchedOther: fromPaise(Math.max(0, -balance.other)),
  }
}

export function sumOutstanding(items: OutstandingBreakdown[]): OutstandingBreakdown {
  const add = (pick: (o: OutstandingBreakdown) => string) =>
    fromPaise(items.reduce((s, o) => s + toPaise(pick(o)), 0))
  return {
    principal: add((o) => o.principal),
    interest: add((o) => o.interest),
    other: add((o) => o.other),
    total: add((o) => o.total),
    unmatchedInterest: add((o) => o.unmatchedInterest),
    unmatchedOther: add((o) => o.unmatchedOther),
  }
}

/** Lowest end-of-day principal once all entries are placed on their dates. */
export function lowestPrincipal(events: PrincipalEvent[]): Paise {
  let running = 0
  let lowest = 0
  const sorted = [...events].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))
  sorted.forEach((e, i) => {
    running += e.delta
    if (sorted[i + 1]?.date !== e.date) lowest = Math.min(lowest, running)
  })
  return lowest
}

/* ------------------------------------------------------------------ */
/* Interest                                                            */
/* ------------------------------------------------------------------ */

export interface PrincipalEvent {
  date: string
  /** Signed change of outstanding principal. */
  delta: Paise
}

export interface TermsVersion {
  id: string
  versionNo: number
  effectiveFrom: string
  /** Exclusive end, or null for the current version. */
  effectiveTo: string | null
  principal: Paise
  method: InterestMethod
  rateValue: string
  rateUnit: RateUnit
  policy: InterestPolicy | null
}

type PeriodUnit = Exclude<RateUnit, 'fixed'>

/** The k-th period boundary counted from the anchor date. */
export function periodBoundary(anchor: string, unit: PeriodUnit, k: number): string {
  switch (unit) {
    case 'per_day':
      return addDays(anchor, k)
    case 'per_week':
      return addDays(anchor, 7 * k)
    case 'per_month':
      return addMonths(anchor, k)
    case 'per_year':
      return addMonths(anchor, 12 * k)
  }
}

/** Why a set of terms cannot be calculated, or null when it can. */
export function whyNotCalculable(t: Pick<TermsVersion, 'method' | 'rateValue' | 'rateUnit' | 'policy'>): string | null {
  if (t.method === 'unspecified') return 'No interest method is recorded.'
  if (t.method === 'other') return 'The interest method is described in words only.'
  if (t.method === 'compound') {
    return 'Compound interest needs a worked example approved by the business owner (OD-001).'
  }
  if (!/^\d+(\.\d+)?$/.test(t.rateValue) || new D(t.rateValue).lte(0)) return 'No rate is recorded.'
  if (t.method === 'fixed_total') {
    if (t.rateUnit !== 'fixed') return 'A fixed total must use the "fixed amount" unit.'
    try {
      toPaise(t.rateValue)
    } catch {
      return 'The fixed interest amount may have at most two decimals.'
    }
    return t.policy ? null : 'The calculation rules are not confirmed.'
  }
  if (t.rateUnit === 'fixed') return 'Simple interest needs a rate per day, week, month or year.'
  return t.policy ? null : 'The calculation rules are not confirmed.'
}

function roundOnce(rupees: Decimal, rule: RoundingRule): Paise {
  switch (rule) {
    case 'nearest_paisa':
      return rupees.times(100).toDecimalPlaces(0, Decimal.ROUND_HALF_UP).toNumber()
    case 'nearest_rupee':
      return rupees.toDecimalPlaces(0, Decimal.ROUND_HALF_UP).times(100).toNumber()
    case 'rupee_up':
      return rupees.toDecimalPlaces(0, Decimal.ROUND_CEIL).times(100).toNumber()
    case 'rupee_down':
      return rupees.toDecimalPlaces(0, Decimal.ROUND_FLOOR).times(100).toNumber()
  }
}

function principalOn(events: PrincipalEvent[], date: string): Paise {
  return events.reduce((s, e) => (e.date <= date ? s + e.delta : s), 0)
}

/** Split [from, to) wherever the principal changes. */
function principalSlices(events: PrincipalEvent[], from: string, to: string) {
  const cuts = [...new Set(events.filter((e) => e.date > from && e.date < to).map((e) => e.date))].sort()
  const edges = [from, ...cuts, to]
  return edges.slice(0, -1).map((start, i) => ({
    from: start,
    to: edges[i + 1]!,
    principal: principalOn(events, start),
  }))
}

export interface InterestInput {
  versions: TermsVersion[]
  events: PrincipalEvent[]
  /** End of the last posted interest charge, or null when none is posted. */
  chargedThrough: string | null
  /** Fixed-total versions whose amount has already been charged. */
  chargedFixedVersionIds: ReadonlySet<string>
  asOf: string
}

/**
 * Interest that the agreement produces but that is not yet posted to the ledger.
 *
 * Conventions (listed in docs/BUSINESS-VALIDATION.md for owner approval):
 *  - Days counted from A to B are B − A. An entry changes the principal from
 *    its own date onward.
 *  - Periods run from the terms' effective date. A date missing in a short
 *    month becomes that month's last day.
 *  - Pro-rata divides by the actual number of days in that period.
 */
export function calculateInterest(input: InterestInput): InterestCalculation {
  const { events, chargedThrough, asOf } = input
  const lines: InterestCalculationLine[] = []
  const notes: string[] = []
  let total: Paise = 0
  let configured = false
  let from: string | null = null
  let to: string | null = null

  const cover = (a: string, b: string) => {
    from = from === null ? a : minDate(from, a)
    to = to === null ? b : maxDate(to, b)
  }

  for (const v of [...input.versions].sort((a, b) => a.versionNo - b.versionNo)) {
    const end = v.effectiveTo === null ? asOf : minDate(v.effectiveTo, asOf)
    if (v.effectiveTo !== null && v.effectiveTo <= v.effectiveFrom) continue // replaced the same day
    if (v.effectiveFrom > asOf) continue

    const reason = whyNotCalculable(v)
    if (reason) {
      notes.push(`Terms v${v.versionNo}: ${reason} Record interest for this period manually.`)
      continue
    }
    configured = true
    const policy = v.policy!

    if (v.method === 'fixed_total') {
      if (input.chargedFixedVersionIds.has(v.id)) continue
      const amount = toPaise(v.rateValue)
      total += amount
      lines.push({
        versionNo: v.versionNo,
        from: v.effectiveFrom,
        to: end,
        principal: fromPaise(v.principal),
        periods: 'Agreed fixed amount',
        rate: fromPaise(amount),
        interest: fromPaise(amount),
      })
      cover(v.effectiveFrom, maxDate(end, v.effectiveFrom))
      continue
    }

    const start = chargedThrough === null ? v.effectiveFrom : maxDate(v.effectiveFrom, chargedThrough)
    if (start >= end) continue

    const unit = v.rateUnit as PeriodUnit
    const unitName = unit.replace('per_', '')
    const rate = new D(v.rateValue)
    const factor = rate.div(100)
    const basis = policy.basis === 'original_principal' ? [{ date: v.effectiveFrom, delta: v.principal }] : events
    let exact = new D(0)
    let coveredTo = start
    let whole: { from: string; to: string; principal: Paise; count: number; interest: Decimal } | null = null

    const flush = () => {
      if (!whole) return
      lines.push({
        versionNo: v.versionNo,
        from: whole.from,
        to: whole.to,
        principal: fromPaise(whole.principal),
        periods: `${whole.count} ${unitName}${whole.count === 1 ? '' : 's'}`,
        rate: `${rate.toString()}% per ${unitName}`,
        interest: whole.interest.toDecimalPlaces(6).toString(),
      })
      whole = null
    }
    const addWhole = (a: string, b: string, principal: Paise) => {
      const interest = new D(principal).div(100).times(factor)
      exact = exact.plus(interest)
      if (whole && whole.principal === principal && whole.to === a) {
        whole.to = b
        whole.count += 1
        whole.interest = whole.interest.plus(interest)
      } else {
        flush()
        whole = { from: a, to: b, principal, count: 1, interest }
      }
    }

    // First period that ends after `start`; estimate, then settle exactly.
    const elapsed = daysBetween(v.effectiveFrom, start)
    const unitDays = { per_day: 1, per_week: 7, per_month: 31, per_year: 366 }[unit]
    let k = Math.max(0, Math.floor(elapsed / unitDays) - 1)
    while (periodBoundary(v.effectiveFrom, unit, k + 1) <= start) k += 1

    for (; ; k += 1) {
      const pStart = periodBoundary(v.effectiveFrom, unit, k)
      const pEnd = periodBoundary(v.effectiveFrom, unit, k + 1)
      if (pStart >= end) break

      if (policy.partialPeriod === 'pro_rata_days') {
        const a = maxDate(pStart, start)
        const b = minDate(pEnd, end)
        const slices = principalSlices(basis, a, b)
        if (a === pStart && b === pEnd && slices.length === 1) {
          addWhole(a, b, slices[0]!.principal)
        } else {
          flush()
          const periodDays = daysBetween(pStart, pEnd)
          for (const s of slices) {
            const days = daysBetween(s.from, s.to)
            const interest = new D(s.principal).div(100).times(factor).times(days).div(periodDays)
            exact = exact.plus(interest)
            lines.push({
              versionNo: v.versionNo,
              from: s.from,
              to: s.to,
              principal: fromPaise(s.principal),
              periods: `${days} of ${periodDays} days`,
              rate: `${rate.toString()}% per ${unitName}`,
              interest: interest.toDecimalPlaces(6).toString(),
            })
          }
        }
        coveredTo = b
      } else {
        if (pEnd > end) {
          if (v.effectiveTo !== null && v.effectiveTo <= asOf) {
            notes.push(`Terms v${v.versionNo} ended part-way through a ${unitName}. That part is not calculated.`)
            break
          }
          if (policy.partialPeriod === 'completed_only') break
        }
        addWhole(pStart, pEnd, principalOn(basis, pStart))
        coveredTo = pEnd
      }
    }
    flush()
    total += roundOnce(exact, policy.rounding)
    if (coveredTo > start) cover(start, coveredTo)
  }

  return { configured, asOf, from, to, amount: fromPaise(total), lines, notes }
}

/**
 * Period boundaries around a date, or null when any date is fine. Terms with
 * whole-period interest can only be replaced on a boundary; otherwise part of
 * a period would have no rule.
 */
export function boundaryProblem(v: TermsVersion, date: string): { before: string; after: string } | null {
  if (whyNotCalculable(v) || v.method !== 'simple' || v.policy!.partialPeriod === 'pro_rata_days') return null
  const unit = v.rateUnit as PeriodUnit
  let k = 0
  while (periodBoundary(v.effectiveFrom, unit, k + 1) <= date) k += 1
  const before = periodBoundary(v.effectiveFrom, unit, k)
  return before === date ? null : { before, after: periodBoundary(v.effectiveFrom, unit, k + 1) }
}

/* ------------------------------------------------------------------ */
/* Instalment schedules                                                */
/* ------------------------------------------------------------------ */

export interface ScheduleLine {
  dueDate: string
  principal: Paise
  interest: Paise
  other: Paise
}

/** Equal shares in whole paise; the last instalment carries the remainder. */
export function splitEqually(total: Paise, count: number): Paise[] {
  if (!Number.isInteger(count) || count < 1) throw new Error('At least one instalment is needed.')
  if (total < 0) throw new Error('The total cannot be negative.')
  const share = Math.floor(total / count)
  return Array.from({ length: count }, (_, i) => (i === count - 1 ? total - share * (count - 1) : share))
}

export function generateSchedule(input: {
  firstDueDate: string
  frequency: RepaymentFrequency
  count: number
  principal: Paise
  interest: Paise
}): ScheduleLine[] {
  const principal = splitEqually(input.principal, input.count)
  const interest = splitEqually(input.interest, input.count)
  const unit = ({ daily: 'per_day', weekly: 'per_week', monthly: 'per_month' } as const)[input.frequency]
  return principal.map((p, i) => ({
    dueDate: periodBoundary(input.firstDueDate, unit, i),
    principal: p,
    interest: interest[i]!,
    other: 0,
  }))
}

export interface LoanPlanInput {
  principal: Paise
  /** As agreed, such as "2" or "1.5". "0" for no interest. */
  percent: string
  /** The percentage counts once for the whole loan, or again for every week or month. */
  per: 'loan' | 'period'
  frequency: RepaymentFrequency
  count: number
  firstDueDate: string
}

/**
 * A loan paid back in equal instalments (rule 14 in docs/BUSINESS-VALIDATION.md).
 * The interest is fixed when the money is given. Instalments are whole rupees;
 * the last one takes the rest, so the total is always exact.
 */
export function planLoan(p: LoanPlanInput): { interest: Paise; total: Paise; lines: ScheduleLine[] } {
  if (!Number.isInteger(p.count) || p.count < 1) throw new Error('At least one instalment is needed.')
  const times = p.per === 'period' ? p.count : 1
  const interest = roundOnce(new D(p.principal).div(100).times(p.percent).div(100).times(times), 'nearest_paisa')
  const total = p.principal + interest
  const share = Math.floor(total / p.count / 100) * 100
  if (share === 0) throw new Error('Too many instalments for this amount.')
  const unit = ({ daily: 'per_day', weekly: 'per_week', monthly: 'per_month' } as const)[p.frequency]
  const interestUpTo = (paid: Paise) => new D(interest).times(paid).div(total).floor().toNumber()
  const lines = Array.from({ length: p.count }, (_, i) => {
    const amount = i === p.count - 1 ? total - share * (p.count - 1) : share
    const part = interestUpTo(share * i + amount) - interestUpTo(share * i)
    return { dueDate: periodBoundary(p.firstDueDate, unit, i), principal: amount - part, interest: part, other: 0 }
  })
  return { interest, total, lines }
}

/**
 * What is still open on each instalment, oldest first. Counted back from the
 * balance, so it always adds up to exactly what is owed. Anything owed beyond
 * the schedule comes first.
 */
export function openParts(lines: Components[], owed: Components): Components[] {
  const left = { ...owed }
  const parts = [...lines].reverse().map((l) => {
    const open = { ...ZERO }
    for (const c of ['principal', 'interest', 'other'] as const) {
      open[c] = Math.min(l[c], left[c])
      left[c] -= open[c]
    }
    return open
  }).reverse()
  return [left, ...parts].filter((l) => l.principal + l.interest + l.other > 0)
}

/**
 * Split a payment over the open instalments: oldest first and, within one,
 * interest before other dues before principal (rule 15). Null when it is more
 * than everything that is owed.
 */
export function splitPayment(amount: Paise, open: Components[]): Components | null {
  const out = { ...ZERO }
  let left = amount
  for (const l of open) {
    for (const c of ['interest', 'other', 'principal'] as const) {
      const use = Math.min(left, l[c])
      out[c] += use
      left -= use
    }
  }
  return left === 0 ? out : null
}

export interface MatchedLine<T extends ScheduleLine> {
  line: T
  expected: Paise
  paid: Paise
  status: DueStatus
  overdueDays: number
}

/**
 * Show which instalments the recorded payments cover, oldest first within each
 * component. This is a tracking view only: it never changes how the operator
 * allocated a payment, and no balance depends on it.
 */
export function matchSchedule<T extends ScheduleLine>(lines: T[], received: Components, today: string): MatchedLine<T>[] {
  const left = {
    principal: Math.max(0, received.principal),
    interest: Math.max(0, received.interest),
    other: Math.max(0, received.other),
  }
  return [...lines]
    .sort((a, b) => (a.dueDate < b.dueDate ? -1 : a.dueDate > b.dueDate ? 1 : 0))
    .map((line) => {
      let paid = 0
      for (const c of ['principal', 'interest', 'other'] as const) {
        const use = Math.min(left[c], line[c])
        left[c] -= use
        paid += use
      }
      const expected = line.principal + line.interest + line.other
      const late = daysBetween(line.dueDate, today)
      const status: DueStatus =
        paid >= expected
          ? 'paid'
          : paid > 0
            ? 'partially_paid'
            : late > 0
              ? 'overdue'
              : late === 0
                ? 'due_today'
                : 'upcoming'
      return { line, expected, paid, status, overdueDays: status === 'paid' ? 0 : Math.max(0, late) }
    })
}
