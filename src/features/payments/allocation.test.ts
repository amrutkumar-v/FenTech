import { describe, expect, it } from 'vitest'
import { allocationProblem, autoFill, EMPTY_ALLOCATION, rebalance, toAllocationLines } from './allocation'

/** The operator decides the split (PAY-005). */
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

describe('filling in the split', () => {
  const owed = [{ principal: '1000', interest: '200', other: '0' }, { principal: '1000', interest: '200', other: '50' }]
  it('fills principal and interest, oldest instalment and interest first', () => {
    expect(autoFill('1200.00', owed)).toEqual({ principal: '1000', interest: '200', other: '' })
    expect(autoFill('500.50', owed)).toEqual({ principal: '300.50', interest: '200', other: '' })
    expect(autoFill('1300.00', owed)).toEqual({ principal: '1000', interest: '300', other: '' })
  })
  it('never fills other dues, and leaves open what does not fit', () => {
    expect(autoFill('2450.00', owed)).toEqual({ principal: '2000', interest: '400', other: '' })
    expect(autoFill('1250.00', owed, '50')).toEqual({ principal: '1000', interest: '200', other: '50' })
    expect(autoFill(null, owed)).toEqual(EMPTY_ALLOCATION)
    expect(autoFill('100.00', [])).toEqual(EMPTY_ALLOCATION)
    expect(autoFill('100.00', owed, '150')).toEqual({ principal: '', interest: '', other: '150' })
  })
  it('lets the other part take the rest', () => {
    const now = { principal: '1000', interest: '200', other: '' }
    expect(rebalance('1200.00', owed, now, { ...now, interest: '100' })).toEqual({ principal: '1100', interest: '100', other: '' })
    expect(rebalance('1200.00', owed, now, { ...now, principal: '900' })).toEqual({ principal: '900', interest: '300', other: '' })
    expect(rebalance('1200.00', owed, now, { ...now, other: '50' })).toEqual({ principal: '950', interest: '200', other: '50' })
  })
  it('does not overwrite a part when the rest is more than is owed, negative or unreadable', () => {
    const now = { principal: '1000', interest: '200', other: '' }
    for (const next of [{ ...now, principal: '5' }, { ...now, interest: '1300' }, { ...now, interest: 'x' }]) expect(rebalance('1200.00', owed, now, next)).toEqual(next)
  })
})
