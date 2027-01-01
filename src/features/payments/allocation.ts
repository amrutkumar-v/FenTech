import { useState } from 'react'
import type { AllocationComponent, AllocationLine } from '@/domain/types'
import { fromPaise, splitPayment, toPaise } from '@/finance/engine'
import { addMoney, d, readAmount, subMoney } from '@/lib/money'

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

/** What is still owed, oldest instalment first; one entry when there are no instalments. */
export type Owed = readonly Allocation[]
const box = (v: string) => (d(v).isZero() ? '' : v.replace(/\.00$/, ''))
const owedOf = (owed: Owed, c: 'principal' | 'interest') => addMoney('0', ...owed.map((l) => l[c]))

/** Fills principal and interest by rule 15. Other dues are only ever typed; what does not fit stays open. */
export function autoFill(amount: string | null, owed: Owed, other = ''): Allocation {
  const rest = amount === null ? '0' : subMoney(amount, readAmount(other) ?? '0')
  const limit = addMoney(owedOf(owed, 'principal'), owedOf(owed, 'interest'))
  const use = d(rest).lte(0) ? '0' : d(rest).gt(limit) ? limit : rest
  const parts = splitPayment(toPaise(use), owed.map((l) => ({ principal: toPaise(l.principal), interest: toPaise(l.interest), other: 0 })))!
  return { principal: box(fromPaise(parts.principal)), interest: box(fromPaise(parts.interest)), other }
}

/** One part was typed. The other of principal and interest takes the rest, if the person owes that much; otherwise it stays. */
export function rebalance(amount: string | null, owed: Owed, before: Allocation, next: Allocation): Allocation {
  const follows = before.principal !== next.principal ? 'interest' as const : 'principal' as const
  const fixed = COMPONENTS.filter((c) => c !== follows)
  if (amount === null || fixed.some((c) => next[c].trim() !== '' && readAmount(next[c]) === null)) return next
  const rest = subMoney(amount, addMoney('0', ...fixed.map((c) => readAmount(next[c]) ?? '0')))
  return d(rest).lt(0) || d(rest).gt(owedOf(owed, follows)) ? next : { ...next, [follows]: box(rest) }
}

/** The split of a payment: filled in from the amount until someone changes it. */
export function usePaymentSplit(amount: string | null, owed: Owed) {
  const [other, setOther] = useState('')
  const [typed, setTyped] = useState<Allocation | null>(null)
  const split = typed ?? autoFill(amount, owed, other)
  const change = (next: Allocation) => {
    setOther(next.other)
    if (typed || next.principal !== split.principal || next.interest !== split.interest) setTyped(rebalance(amount, owed, split, next))
  }
  return { split, change, /** After a new amount. */ refill: () => setTyped(null) }
}

export function allocationProblem(amount: string | null, value: Allocation): string | null {
  if (COMPONENTS.some((c) => value[c].trim() !== '' && readAmount(value[c]) === null)) return 'Enter amounts with at most two decimals.'
  const total = addMoney('0', ...toAllocationLines(value).map((l) => l.amount))
  return amount !== null && d(total).eq(amount) ? null : 'The parts must add up to the full amount.'
}
