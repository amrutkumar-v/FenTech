import { describe, expect, it } from 'vitest'
import { kit, PHOTO, SIMPLE, type Kit } from './testkit.ts'
import { cashbookDay } from './cashbook.ts'
import { insights, searchRecords } from './insights.ts'

const lines = (n: number, start: string[], principal: string, interest = '0') =>
  start.slice(0, n).map((dueDate) => ({ dueDate, principal, interest, other: '0' }))
const healthy = (k: Kit) => {
  const r = k.app.reports.integrity()
  expect(r.checks.filter((c) => !c.ok)).toEqual([])
}

describe('complete life of an account', () => {
  it('customer → account → schedule → payments → interest → settlement → closure', () => {
    const k = kit('2026-04-01')
    const { app, operator: op } = k
    app.commands.setOpeningCash(op, { date: '2026-04-01', amount: '50000' })
    const acc = k.account({ disbursedAmount: '30000', ...SIMPLE })
    k.disburse(acc, '30000', '2026-04-01')
    app.commands.saveSchedule(op, acc, { id: k.id('sch'), reason: '', lines: lines(3, ['2026-05-01', '2026-06-01', '2026-07-01'], '10000', '600') })

    // Partial payment on 16 April: 10,000 principal.
    k.go('2026-04-16')
    const partial = k.pay(acc, '2026-04-16', { principal: '10000' })
    const receipt = app.commands.receipt(partial)
    expect(receipt).toMatchObject({ receiptNo: 'RCP-20260416-000002', amount: '10000.00', remainingOutstanding: { total: '20000.00' } })
    expect(app.books.dueItems({ accountId: acc })[0]).toMatchObject({ paidAmount: '10000.00', balanceAmount: '600.00', status: 'partially_paid' })

    // By hand: 30,000×2%×15/30 + 20,000×2%×15/30 = 300 + 200 = 500
    k.go('2026-05-01')
    expect(app.books.interest(acc).amount).toBe('500.00')
    app.commands.postInterest(op, acc, { id: k.id('txn'), asOf: '2026-05-01', expectedAmount: '500.00' })
    expect(app.books.account(acc).outstanding).toMatchObject({ principal: '20000.00', interest: '500.00', total: '20500.00' })
    expect(app.books.interest(acc).amount).toBe('0.00')

    // Closure is refused while anything is owed.
    expect(() => app.commands.closeAccount(op, acc, { confirmAllDuesSettled: true })).toThrow(/₹20,000 of principal/)
    k.pay(acc, '2026-05-01', { principal: '20000', interest: '500' }, { method: 'upi', reference: 'U1' })
    expect(app.books.account(acc).status).toBe('settled')
    // ...and without the operator's confirmation.
    expect(() => app.commands.closeAccount(op, acc, {})).toThrow(/Confirm/)
    app.commands.closeAccount(op, acc, { confirmAllDuesSettled: true, note: 'Done' })
    expect(app.commands.settlement(acc)).toMatchObject({
      status: 'final', closedAt: '2026-05-01', disbursedTotal: '30000.00', receivedTotal: '30500.00',
      received: { principal: '30000.00', interest: '500.00', other: '0.00' }, charged: { interest: '500.00' },
    })

    // The closed ledger is frozen, also below the application rules.
    expect(() => k.pay(acc, '2026-05-01', { interest: '1' })).toThrow(/closed/)
    expect(() => app.commands.reverseTransaction(op, partial, { id: k.id('txn'), reason: 'x', date: '2026-05-01' })).toThrow(/closed/)
    expect(() => app.db.run("UPDATE accounts SET status = 'active' WHERE id = ?", acc)).toThrow(/closed account/)
    healthy(k)

    // Cash: 50,000 − 30,000 + 10,000. The UPI payment is not cash.
    expect(cashbookDay(app.books, '2026-05-01').expectedClosingCash).toBe('30000.00')
  })

  it('new interest since the last posting prevents closing until it is posted', () => {
    const k = kit('2026-04-01')
    const acc = k.account(SIMPLE)
    k.disburse(acc, '10000', '2026-04-01')
    k.go('2026-05-01')
    k.pay(acc, '2026-05-01', { principal: '10000' })
    // 10,000 × 2% for April = 200, still to be posted.
    expect(k.app.commands.settlement(acc).blockers).toEqual(['₹200 of calculated interest is not posted yet.'])
    expect(k.app.books.account(acc).status).toBe('active')
  })
})

describe('ledger rules', () => {
  it('interest received before a charge never reduces the principal owed', () => {
    const k = kit('2026-04-10')
    const acc = k.account({ startDate: '2026-04-01' })
    k.disburse(acc, '10000', '2026-04-01')
    k.pay(acc, '2026-04-10', { interest: '300' })
    expect(k.app.books.account(acc).outstanding).toMatchObject({ total: '10000.00', unmatchedInterest: '300.00' })
  })

  it('refuses a wrong split, too much principal, wrong dates and a wrong customer', () => {
    const k = kit('2026-04-10')
    const acc = k.account({ startDate: '2026-04-01' })
    k.disburse(acc, '10000', '2026-04-05')
    expect(() => k.pay(acc, '2026-04-10', { principal: '100' }, { amount: '150' })).toThrow(/add up/)
    expect(() => k.pay(acc, '2026-04-10', { principal: '10000.01' })).toThrow(/Only 10000\.00/)
    expect(() => k.pay(acc, '2026-04-11', { principal: '1' })).toThrow(/future/)
    expect(() => k.pay(acc, '2026-03-31', { principal: '1' })).toThrow(/before the account started/)
    expect(() => k.pay(acc, '2026-04-04', { principal: '1' })).toThrow(/On this date/)
    expect(() => k.pay(acc, '2026-02-30', { principal: '1' })).toThrow(/valid date/)
    expect(() => k.pay(acc, '2026-04-10', { principal: '1.005' })).toThrow(/valid amount/)
    expect(() => k.pay(acc, '2026-04-10', { principal: '1' }, { customerId: k.customer('Other') })).toThrow(/another customer/)
    expect(k.app.books.position(acc).entries).toBe(1)
  })

  it('a repeated submission is recorded once; the same ID with other details is refused', () => {
    const k = kit('2026-04-10')
    const acc = k.account()
    k.disburse(acc, '10000', '2026-04-10')
    const input = { id: 'txn_retry_0001' }
    k.pay(acc, '2026-04-10', { principal: '500' }, input)
    k.pay(acc, '2026-04-10', { principal: '500' }, input)
    expect(k.app.books.account(acc).outstanding.principal).toBe('9500.00')
    expect(() => k.pay(acc, '2026-04-10', { principal: '700' }, input)).toThrow(/already used/)
    // A new form with the same details asks first.
    expect(() => k.pay(acc, '2026-04-10', { principal: '500' })).toThrow(/Possible duplicate: RCP-20260410-000002/)
    k.pay(acc, '2026-04-10', { principal: '500' }, { confirmDuplicate: true })
    expect(k.app.books.account(acc).outstanding.principal).toBe('9000.00')
  })

  it('a correction cancels in every total, keeps history, and cannot be repeated', () => {
    const k = kit('2026-04-10')
    const { app, operator: op } = k
    app.commands.setOpeningCash(op, { date: '2026-04-01', amount: '20000' })
    const acc = k.account({ startDate: '2026-04-01' })
    k.disburse(acc, '10000', '2026-04-02')
    const wrong = k.pay(acc, '2026-04-05', { principal: '4000', interest: '100' })
    k.go('2026-05-03')
    app.commands.reverseTransaction(op, wrong, { id: k.id('txn'), reason: 'Wrong account', date: '2026-05-03' })
    expect(app.books.account(acc)).toMatchObject({ receivedTotal: '0.00', outstanding: { total: '10000.00', unmatchedInterest: '0.00' }, lastPaymentDate: null })
    // April still shows what was recorded in April; May shows the correction.
    const april = app.reports.daily({ from: '2026-04-01', to: '2026-04-30' })
    const may = app.reports.daily({ from: '2026-05-01', to: '2026-05-31' })
    expect([april.receipts.totals.total, may.receipts.totals.total]).toEqual(['4100.00', '-4100.00'])
    expect([april.expectedClosingCash, may.expectedClosingCash]).toEqual(['14100.00', '10000.00'])
    expect(may.otherCashMovements).toBe('-4100.00')
    expect(app.commands.receipt(wrong).reversedByReceiptNo).toBe('RCP-20260503-000003')
    expect(() => app.commands.reverseTransaction(op, wrong, { id: k.id('txn'), reason: 'again', date: '2026-05-03' })).toThrow(/already reversed/)
    healthy(k)
  })

  it('a disbursement cannot be reversed under payments, nor an older interest charge under a newer one', () => {
    const k = kit('2026-04-01')
    const { app, operator: op } = k
    const acc = k.account(SIMPLE)
    const d = k.disburse(acc, '10000', '2026-04-01')
    k.go('2026-05-01')
    const first = k.id('txn')
    app.commands.postInterest(op, acc, { id: first, asOf: '2026-05-01', expectedAmount: '200' })
    k.pay(acc, '2026-05-01', { principal: '10' })
    k.go('2026-06-01')
    const amount = app.books.interest(acc).amount
    expect(amount).toBe('199.80') // 9,990 × 2%
    expect(() => app.commands.postInterest(op, acc, { id: k.id('txn'), asOf: '2026-06-01', expectedAmount: '200' })).toThrow(/now 199\.80/)
    const second = k.id('txn')
    app.commands.postInterest(op, acc, { id: second, asOf: '2026-06-01', expectedAmount: amount })
    const reverse = (id: string) => app.commands.reverseTransaction(op, id, { id: k.id('txn'), reason: 'test', date: '2026-06-01' })
    expect(() => reverse(first)).toThrow(/latest interest charge first/)
    reverse(second)
    expect(app.books.interest(acc).amount).toBe('199.80')
    expect(() => reverse(d)).toThrow(/already repaid/)
    // Interest typed by hand is refused while the calculator is in charge.
    expect(() => app.commands.createTransaction(op, { id: k.id('txn'), accountId: acc, customerId: app.books.account(acc).customerId, type: 'adjustment', amount: '5', date: '2026-06-01', method: 'non_cash', notes: 'x', allocation: [{ component: 'interest', amount: '5' }] })).toThrow(/Post the calculated/)
  })

  it('points out a backdated payment after interest was posted', () => {
    const k = kit('2026-04-01')
    const acc = k.account(SIMPLE)
    k.disburse(acc, '10000', '2026-04-01')
    k.go('2026-05-01')
    k.app.commands.postInterest(k.operator, acc, { id: k.id('txn'), asOf: '2026-05-01', expectedAmount: '200' })
    k.pay(acc, '2026-04-16', { principal: '5000' })
    expect(k.app.books.interest(acc).notes[0]).toMatch(/1 principal entry was recorded after interest was posted/)
  })

  it('charges interest as if a cancelled payment had never been entered', () => {
    const k = kit('2026-04-01')
    const { app, operator: op } = k
    const acc = k.account(SIMPLE)
    k.disburse(acc, '10000', '2026-04-01')
    const wrong = k.pay(acc, '2026-04-01', { principal: '4000' })
    k.go('2026-05-01')
    expect(app.books.interest(acc).amount).toBe('120.00') // 6,000 × 2%
    app.commands.postInterest(op, acc, { id: k.id('txn'), asOf: '2026-05-01', expectedAmount: '120' })
    app.commands.reverseTransaction(op, wrong, { id: k.id('txn'), reason: 'Another customer paid', date: '2026-05-01' })
    expect(app.books.interest(acc).notes[0]).toMatch(/1 principal entry was recorded after interest was posted/)
    k.go('2026-06-01')
    expect(app.books.interest(acc).amount).toBe('200.00') // 10,000 × 2%
    // Undo the posted charge: both months now count the full 10,000.
    app.commands.reverseTransaction(op, app.books.charges(acc)[0]!.id, { id: k.id('txn'), reason: 'Recalculate', date: '2026-06-01' })
    expect(app.books.interest(acc)).toMatchObject({ amount: '400.00', notes: [] })
    healthy(k)
  })

  it('a full payment entered with the wrong date can be corrected', () => {
    const k = kit('2026-04-20')
    const acc = k.account({ startDate: '2026-04-01' })
    k.disburse(acc, '10000', '2026-04-01')
    const wrong = k.pay(acc, '2026-04-05', { principal: '10000' })
    k.app.commands.reverseTransaction(k.operator, wrong, { id: k.id('txn'), reason: 'Wrong date', date: '2026-04-20' })
    k.pay(acc, '2026-04-15', { principal: '10000' })
    expect(k.app.books.account(acc).outstanding.total).toBe('0.00')
    healthy(k)
  })
})

describe('customers, accounts and terms', () => {
  it('one account per finance type; a cancelled one frees the place', () => {
    const k = kit('2026-04-01')
    const customerId = k.customer()
    const acc = k.account({ customerId })
    expect(() => k.account({ customerId })).toThrow(/one account per finance type/)
    k.app.commands.cancelAccount(k.operator, acc, { reason: 'Opened by mistake' })
    const again = k.account({ customerId })
    k.disburse(again, '10', '2026-04-01')
    expect(() => k.app.commands.cancelAccount(k.operator, again, { reason: 'x' })).toThrow(/has entries/)
    expect(() => k.app.commands.closeAccount(k.operator, k.account({ customerId: k.customer('B') }), { confirmAllDuesSettled: true })).toThrow(/Nothing is recorded/)
  })

  it('collateral needs a real photo and saves together with the account', () => {
    const k = kit('2026-04-01')
    const customerId = k.customer()
    const gold = (photos: unknown[]) => k.account({ customerId, financeType: 'gold', collateralBacked: true, collateral: { id: k.id('col'), description: 'Ring', photos } })
    expect(() => gold([])).toThrow(/photo/)
    expect(() => gold([{ name: 'x.png', data: Buffer.from('<script>').toString('base64') }])).toThrow(/JPEG, PNG or WebP/)
    expect(k.app.books.accounts()).toHaveLength(0) // the failed attempt left nothing behind
    gold([PHOTO])
    const c = k.app.books.collaterals()[0]!
    expect(c.photos).toHaveLength(1)
    k.app.commands.releaseCollateral(k.operator, c.id, { note: 'Returned to owner' })
    expect(() => k.app.commands.releaseCollateral(k.operator, c.id, { note: 'again' })).toThrow(/already released/)
  })

  it('new terms never change interest already earned under the old ones', () => {
    const k = kit('2026-04-01')
    const acc = k.account(SIMPLE)
    k.disburse(acc, '10000', '2026-04-01')
    k.go('2026-06-01')
    const change = (o: Record<string, unknown>) => k.app.commands.updateTerms(k.operator, acc, { ...SIMPLE, repaymentFrequency: 'monthly', agreementTerms: 'v2', rateValue: '1', effectiveFrom: '2026-05-01', changedReason: 'Agreed', ...o })
    change({ expectedVersionNo: 1 })
    change({ expectedVersionNo: 1 }) // the same submission again
    expect(k.app.books.terms(acc)).toHaveLength(2)
    expect(k.app.books.interest(acc).amount).toBe('300.00') // April 200 + May 100
    expect(() => change({ expectedVersionNo: 1, rateValue: '3' })).toThrow(/another device/)
    k.app.commands.postInterest(k.operator, acc, { id: k.id('txn'), asOf: '2026-06-01', expectedAmount: '300' })
    expect(() => change({ effectiveFrom: '2026-05-15', rateValue: '3' })).toThrow(/already posted up to 01 Jun 2026/)
    expect(() => change({ effectiveFrom: '2026-07-01' })).toThrow(/future/)
  })

  it('does not overwrite a customer that changed meanwhile', () => {
    const k = kit('2026-04-01')
    const id = k.customer('Old name')
    const base = k.app.books.customerRow(id).updated_at
    k.go('2026-04-02')
    k.app.commands.updateCustomer(k.operator, id, { name: 'New name', baseUpdatedAt: base })
    expect(() => k.app.commands.updateCustomer(k.operator, id, { name: 'Third', baseUpdatedAt: base })).toThrow(/another device/)
    k.app.commands.updateCustomer(k.operator, id, { name: 'New name', baseUpdatedAt: base }) // repeated: no error
    expect(k.app.reports.duplicateCustomers('', '+91 90000 00000')).toHaveLength(1)
    // A name is data, not a search pattern or SQL.
    k.customer("O'Brien 100%_; DROP TABLE customers")
    expect(k.app.reports.customers({ search: '%', page: 1, pageSize: 10 }).total).toBe(1)
    expect(k.app.reports.customers({ search: "o'brien", page: 1, pageSize: 10 }).total).toBe(1)
  })

  it('replacing a schedule counts only later payments', () => {
    const k = kit('2026-05-05')
    const acc = k.account({ startDate: '2026-04-01' })
    k.disburse(acc, '10000', '2026-04-01')
    k.app.commands.saveSchedule(k.operator, acc, { id: k.id('sch'), reason: '', lines: lines(2, ['2026-05-01', '2026-06-01'], '5000') })
    expect(k.app.books.account(acc)).toMatchObject({ status: 'overdue', overdueDays: 4 })
    k.pay(acc, '2026-05-05', { principal: '4000' })
    const next = { id: k.id('sch'), lines: lines(3, ['2026-06-01', '2026-07-01', '2026-08-01'], '2000') }
    expect(() => k.app.commands.saveSchedule(k.operator, acc, { ...next, reason: '' })).toThrow(/why/)
    k.app.commands.saveSchedule(k.operator, acc, { ...next, reason: 'New agreement' })
    expect(k.app.books.dueItems({ accountId: acc }).map((d) => d.paidAmount)).toEqual(['0.00', '0.00', '0.00'])
    expect(k.app.books.account(acc).status).toBe('active')
    k.pay(acc, '2026-05-05', { principal: '2500' })
    expect(k.app.books.dueItems({ accountId: acc }).map((d) => d.status)).toEqual(['paid', 'partially_paid', 'upcoming'])
    const line = k.app.books.dueItems({ accountId: acc })[1]!
    expect(k.app.commands.setFollowUp(k.operator, line.scheduleItemId, { done: true, note: 'Called' })).toMatchObject({ followUpDone: true, followUpNote: 'Called' })
  })
})

describe('cashbook and expenses', () => {
  it('carries cash forward, counts, and corrects an expense', () => {
    const k = kit('2026-04-03')
    const { app, operator: op } = k
    expect(cashbookDay(app.books, '2026-04-03').openingRecorded).toBe(false)
    app.commands.setOpeningCash(op, { date: '2026-04-01', amount: '1000' })
    const exp = k.id('exp')
    const input = { id: exp, date: '2026-04-01', amount: '150', category: 'rent', method: 'cash' }
    app.commands.createExpense(op, input)
    app.commands.createExpense(op, input) // repeated
    expect(cashbookDay(app.books, '2026-04-03').openingCash).toBe('850.00')
    expect(app.commands.recordCashCount(op, '2026-04-03', { actualCountedCash: '845' })).toMatchObject({ difference: '-5.00' })
    app.commands.reverseExpense(op, exp, { id: k.id('exp'), reason: 'Paid privately', date: '2026-04-03' })
    expect(cashbookDay(app.books, '2026-04-03')).toMatchObject({ otherMovements: '150.00', expectedClosingCash: '1000.00' })
    expect(app.reports.daily({ from: '2026-04-01', to: '2026-04-03' }).expenses).toMatchObject({ count: 1, totals: { total: '0.00' } })
    // Counting a day at a time or the whole range gives the same closing cash.
    expect(app.reports.daily({ from: '2026-04-01', to: '2026-04-03' }).expectedClosingCash).toBe('1000.00')
  })
})

describe('reports agree with the ledger', () => {
  it('holds for 400 random but valid operations', () => {
    const k = kit('2024-01-01')
    const { app, operator: op } = k
    let seed = 7
    const rnd = (n: number) => (seed = (seed * 1103515245 + 12345) % 2147483648) % n
    const accounts: string[] = []
    for (let i = 0; i < 6; i += 1) accounts.push(k.account({ customerId: k.customer(`C${i}`, `90000 0000${i}`), ...(i % 2 ? SIMPLE : {}) }))
    let day = 0
    let refused = 0
    for (let i = 0; i < 400; i += 1) {
      day += rnd(3)
      const today = new Date(Date.UTC(2024, 0, 1 + day)).toISOString().slice(0, 10)
      k.go(today)
      const acc = accounts[rnd(6)]!
      const paise = (rnd(900_000) + 1) / 100
      try {
        const kind = rnd(10)
        if (kind < 3) k.disburse(acc, paise.toFixed(2), today, { method: rnd(2) ? 'cash' : 'upi' })
        else if (kind < 7) k.pay(acc, today, { principal: paise.toFixed(2), interest: (rnd(5000) / 100).toFixed(2) })
        else if (kind < 8) app.commands.postInterest(op, acc, { id: k.id('txn'), asOf: today, expectedAmount: app.books.interest(acc).amount })
        else {
          const all = app.books.entries('account_id = ?', [acc])
          if (all.length) app.commands.reverseTransaction(op, all[rnd(all.length)]!.id, { id: k.id('txn'), reason: 'random', date: today })
        }
      } catch (e) {
        expect((e as Error).name, (e as Error).message).toBe('AppError') // refused by a rule, never by a crash
        refused += 1
      }
    }
    expect(app.books.entries().length).toBeGreaterThan(150)
    expect(refused).toBeGreaterThan(10)
    healthy(k)
    const end = app.clock.today()
    const all = { from: '2024-01-01', to: end }
    const byDay = app.reports.collections({ from: app.books.entries('1=1', [], 'date')[0]!.date, to: end }, 'month').total.collected
    const cents = (v: string) => Math.round(Number(v) * 100)
    const add = (v: string[]) => v.reduce((s, x) => s + cents(x), 0)
    expect(cents(app.reports.daily(all).receipts.totals.total)).toBe(cents(byDay))
    expect(add(app.reports.financeTypes(all).rows.flatMap((r) => [r.principalReceived, r.interestReceived, r.otherReceived]))).toBe(cents(byDay))
    expect(add(app.books.accounts().map((a) => a.receivedTotal))).toBe(cents(byDay))
    const out = app.reports.outstanding({})
    expect(add(out.byFinanceType.map((t) => t.outstanding.total))).toBe(cents(out.total.total))
    expect(add(accounts.map((a) => app.reports.ledger(a).rows.at(-1)?.balance.total ?? '0'))).toBe(cents(out.total.total))
    expect(app.reports.monthly().thisMonth.outstandingTotal).toBe(out.total.total)
    expect(app.reports.dashboard(all)).toMatchObject({ outstanding: { total: out.total.total }, period: { collected: byDay } })
  })

  it('last month shows the balance as it was then', () => {
    const k = kit('2026-04-20')
    const acc = k.account({ startDate: '2026-04-01' })
    k.disburse(acc, '10000', '2026-04-01')
    k.go('2026-05-10')
    k.pay(acc, '2026-05-10', { principal: '4000' })
    const m = k.app.reports.monthly()
    expect([m.lastMonth.outstandingTotal, m.thisMonth.outstandingTotal]).toEqual(['10000.00', '6000.00'])
  })
})

describe('insights and search only read', () => {
  it('finds duplicates and answers plain questions', () => {
    const k = kit('2026-05-20')
    const { app } = k
    const asha = k.customer('Asha Rao', '90000 11111')
    const acc = k.account({ customerId: asha, startDate: '2026-04-01', financeType: 'free_hand' })
    k.disburse(acc, '10000', '2026-04-01')
    k.pay(acc, '2026-05-05', { principal: '500' })
    k.pay(acc, '2026-05-05', { principal: '500' }, { confirmDuplicate: true })
    k.pay(acc, '2026-05-19', { principal: '2000' }, { method: 'upi' })
    k.app.commands.saveSchedule(k.operator, acc, { id: k.id('sch'), reason: '', lines: lines(2, ['2026-05-01', '2026-06-01'], '5000') })
    const before = app.db.all('SELECT * FROM audit_events').length
    const found = insights(app.books, app.reports).items
    expect(found.map((i) => i.kind)).toEqual(expect.arrayContaining(['summary', 'duplicate', 'action']))
    const ask = (q: string) => searchRecords(app.books, q)
    expect(ask('How much did Asha pay this month?')).toMatchObject({ kind: 'transactions', total: 3, amount: '3000.00' })
    expect(ask('UPI payments above 1k')).toMatchObject({ kind: 'transactions', total: 1 })
    expect(ask('who has not paid')).toMatchObject({ kind: 'dues', total: 1, amount: '2000.00' })
    expect(ask('outstanding over 2 lakh')).toMatchObject({ kind: 'accounts', total: 0 })
    expect(ask('asha')).toMatchObject({ kind: 'customers', total: 1 })
    expect(ask('payments from Zubin')).toMatchObject({ kind: 'none', total: 0, amount: null })
    expect(ask('received yesterday')).toMatchObject({ total: 1, amount: '2000.00' })
    expect(app.db.all('SELECT * FROM audit_events')).toHaveLength(before)
  })
})
