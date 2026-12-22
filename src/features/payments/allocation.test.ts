import { describe, expect, it } from 'vitest'
import { allocationProblem, EMPTY_ALLOCATION, toAllocationLines } from './allocation'

/** Manual allocation (PAY-005): the operator decides the split; nothing is guessed. */
describe('payment allocation', () => {
  it('drops blank and zero parts', () => {
    expect(toAllocationLines({ principal: '3500', interest: '', other: '0' })).toEqual([{ component: 'principal', amount: '3500.00' }])
  })

  it('keeps the order and writes exact amounts', () => {
    expect(toAllocationLines({ principal: '3,500', interest: '₹1,500', other: '0.50' })).toEqual([
      { component: 'principal', amount: '3500.00' },
      { component: 'interest', amount: '1500.00' },
      { component: 'other', amount: '0.50' },
    ])
  })

  it('ignores input it cannot read', () => {
    expect(toAllocationLines({ principal: 'abc', interest: '.', other: '-5' })).toEqual([])
  })

  it('accepts only an exact match with the payment', () => {
    expect(allocationProblem('0.30', { principal: '0.10', interest: '0.20', other: '' })).toBeNull()
    expect(allocationProblem('5000.00', { principal: '4999.99', interest: '', other: '' })).toMatch(/add up/)
    expect(allocationProblem('5000.00', EMPTY_ALLOCATION)).toMatch(/add up/)
    expect(allocationProblem('1.00', { principal: '1.001', interest: '', other: '' })).toMatch(/two decimals/)
  })
})
