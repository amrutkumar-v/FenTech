import type { AllocationComponent, AllocationLine } from '@/domain/types'
import { addMoney, d, readAmount } from '@/lib/money'

export type Allocation = Record<AllocationComponent, string>
export const EMPTY_ALLOCATION: Allocation = { principal: '', interest: '', other: '' }
export const COMPONENTS = ['principal', 'interest', 'other'] as const

/** Lines with an amount. Blank and zero parts are left out; unreadable input is never guessed. */
export function toAllocationLines(value: Allocation): AllocationLine[] {
  return COMPONENTS.flatMap((component) => {
    const amount = readAmount(value[component])
    return amount && d(amount).gt(0) ? [{ component, amount }] : []
  })
}

export function allocationProblem(amount: string | null, value: Allocation): string | null {
  if (COMPONENTS.some((c) => value[c].trim() !== '' && readAmount(value[c]) === null)) return 'Enter amounts with at most two decimals.'
  const total = addMoney('0', ...toAllocationLines(value).map((l) => l.amount))
  return amount !== null && d(total).eq(amount) ? null : 'The parts must add up to the full amount.'
}
