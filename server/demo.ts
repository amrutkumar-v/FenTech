import type { User } from '@/domain/types'
import { addDays, addMonths } from '../src/finance/calendar.ts'
import { fromPaise, planLoan } from '../src/finance/engine.ts'
import type { App } from './http.ts'
import { Books } from './books.ts'
import { Commands } from './commands.ts'

/** Sign-in details for the demonstration database only. They are never created anywhere else. */
export const DEMO_LOGINS = {
  operator: { name: 'Demo Operator', email: 'operator@demo.local', password: 'demo-operator' },
  admin: { name: 'Demo Administrator', email: 'admin@demo.local', password: 'demo-administrator' },
} as const

/** 1×1 grey PNG, so collateral has a photo. */
const PHOTO = { name: 'demo.png', data: 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mOsr6//DwAFhAKAjM1mJgAAAABJRU5ErkJggg==' }

/** Fill an empty demonstration database with invented records, entered through the normal rules. */
export function seedDemo(app: App): void {
  const users = Object.fromEntries((['operator', 'admin'] as const).map((role) => [role, app.auth.createUser({ role, ...DEMO_LOGINS[role] })])) as Record<string, User>
  const op = users.operator!
  const today = app.clock.today()
  let at = app.clock.now()
  const cmd = new Commands(new Books(app.db, app.clock.at(() => at)))
  const ago = (days: number) => addDays(today, -days)
  const on = (date: string, hour = 11) => {
    const t = new Date(`${date}T${String(hour).padStart(2, '0')}:15:00+05:30`)
    at = t > app.clock.now() ? app.clock.now() : t
    return date
  }
  let n = 0
  const id = (p: string) => `${p}_demo_${String((n += 1)).padStart(4, '0')}`

  app.db.tx(() => {
    cmd.saveProfile(users.admin!, { businessName: 'Demo Finance', businessContact: 'Demo Street 1 · 90000 00000' })
    const customer = (name: string, phone: string, address: string, date: string) => {
      on(date, 9)
      return cmd.createCustomer(op, { id: id('cus'), name, phone, address, notes: 'Invented demo record' }).id
    }
    const account = (customerId: string, financeType: string, principal: string, date: string, o: Record<string, unknown> = {}) => {
      on(date, 10)
      const accountId = id('acc')
      cmd.createAccount(op, {
        id: accountId, customerId, financeType, collateralBacked: financeType !== 'free_hand', disbursedAmount: principal, startDate: date,
        interestMethod: 'unspecified', rateValue: '0', rateUnit: 'per_month', repaymentFrequency: 'monthly', interestPolicy: null, agreementTerms: 'Demo agreement',
        collateral: financeType === 'free_hand' ? null : { id: id('col'), description: `Demo ${financeType} item`, reference: `DEMO-${n}`, photos: [PHOTO] }, ...o,
      })
      cmd.createTransaction(op, { id: id('txn'), customerId, accountId, type: 'disbursement', amount: principal, date, method: Number(principal) >= 100_000 ? 'bank_transfer' : 'cash' })
      return accountId
    }
    const pay = (customerId: string, accountId: string, date: string, principal: number, interest: number, method = 'cash') => {
      on(date, 17)
      return cmd.createTransaction(op, {
        id: id('txn'), customerId, accountId, type: 'receipt', amount: String(principal + interest), date, method, confirmDuplicate: true,
        ...(method === 'upi' ? { reference: `DEMO-UPI-${n}` } : {}),
        allocation: [{ component: 'principal', amount: String(principal) }, { component: 'interest', amount: String(interest) }].filter((l) => l.amount !== '0'),
      })
    }
    const interest = (accountId: string, date: string) => {
      on(date, 16)
      const calc = new Books(app.db, app.clock.at(() => at)).interest(accountId, date)
      cmd.postInterest(op, accountId, { id: id('txn'), asOf: date, expectedAmount: calc.amount })
      return Number(calc.amount)
    }
    const policy = { basis: 'outstanding_principal', partialPeriod: 'pro_rata_days', rounding: 'nearest_rupee' }
    const monthly = (rate: string) => ({ interestMethod: 'simple', rateValue: rate, rateUnit: 'per_month', interestPolicy: policy })

    on(ago(170), 8)
    cmd.setOpeningCash(op, { date: ago(170), amount: '400000', note: 'Demo opening cash' })

    const asha = customer('Asha Demo', '90000 10001', 'Demo Nagar', ago(165))
    const gold = account(asha, 'gold', '60000', ago(160), monthly('2'))
    const goldLines = Array.from({ length: 6 }, (_, i) => ({ dueDate: addMonths(ago(160), i + 1), principal: '10000', interest: String(1200 - i * 200), other: '0' }))
    cmd.saveSchedule(op, gold, { id: id('sch'), lines: goldLines, reason: 'As agreed' })
    for (const l of goldLines.slice(0, 4)) pay(asha, gold, l.dueDate, 10_000, interest(gold, l.dueDate), 'cash')

    const free = account(asha, 'free_hand', '12000', ago(70), { repaymentFrequency: 'weekly' })
    cmd.saveSchedule(op, free, { id: id('sch'), reason: 'As agreed', lines: Array.from({ length: 12 }, (_, i) => ({ dueDate: addDays(ago(70), 7 * (i + 1)), principal: '1000', interest: '0', other: '0' })) })
    for (let i = 1; i <= 9; i += 1) pay(asha, free, addDays(ago(70), 7 * i), 1000, 0, i % 3 === 0 ? 'upi' : 'cash')

    const bala = customer('Bala Demo', '90000 10002', 'Demo Puram', ago(150))
    const property = account(bala, 'property', '200000', ago(148), monthly('1.5'))
    cmd.saveSchedule(op, property, { id: id('sch'), reason: 'As agreed', lines: Array.from({ length: 10 }, (_, i) => ({ dueDate: addMonths(ago(148), i + 1), principal: '20000', interest: String(3000 - i * 300), other: '0' })) })
    for (const k of [1, 2]) { const d = addMonths(ago(148), k); pay(bala, property, d, 20_000, interest(property, d), 'bank_transfer') }

    const chitra = customer('Chitra Demo', '90000 10003', 'Demo Market', ago(60))
    const daily = account(chitra, 'other', '30000', ago(40), { repaymentFrequency: 'daily' })
    cmd.saveSchedule(op, daily, { id: id('sch'), reason: 'As agreed', lines: Array.from({ length: 60 }, (_, i) => ({ dueDate: addDays(ago(40), i + 1), principal: '500', interest: '0', other: '0' })) })
    for (let i = 1; i <= 39; i += 1) pay(chitra, daily, addDays(ago(40), i), 500, 0, i % 4 === 0 ? 'upi' : 'cash')

    const deva = customer('Deva Demo', '90000 10004', 'Demo Road', ago(140))
    const papers = account(deva, 'papers', '40000', ago(138), monthly('2'))
    const mid = ago(90)
    pay(deva, papers, mid, 15_000, interest(papers, mid))
    const wrong = pay(deva, papers, ago(60), 5000, 0)
    on(ago(59), 10)
    cmd.reverseTransaction(op, wrong.id, { id: id('txn'), reason: 'Entered on the wrong account', date: ago(59) })
    const end = ago(20)
    pay(deva, papers, end, 25_000, interest(papers, end))
    on(end, 18)
    cmd.closeAccount(op, papers, { confirmAllDuesSettled: true, note: 'Demo settlement' })

    // Loans given and collected the simple way, as on the collection screen.
    const person = (name: string, fatherName: string, phone: string, date: string) => {
      on(date, 9)
      return cmd.createCustomer(op, { id: id('cus'), name, fatherName, phone, notes: 'Invented demo record' }).id
    }
    const loan = (customerId: string, date: string, o: { principal: number; percent: string; per: 'loan' | 'period'; frequency: 'weekly' | 'monthly'; count: number; financeType?: string }, paid: string[]) => {
      on(date, 10)
      const firstDueDate = o.frequency === 'weekly' ? addDays(date, 7) : addMonths(date, 1)
      const plan = planLoan({ ...o, principal: o.principal * 100, firstDueDate })
      const loanId = id('acc')
      const financeType = o.financeType ?? 'free_hand'
      cmd.giveLoan(op, {
        id: loanId, customerId, ...o, financeType, principal: String(o.principal), startDate: date, firstDueDate, method: 'cash', expectedTotal: fromPaise(plan.total),
        collateral: financeType === 'free_hand' ? null : { id: id('col'), description: `Demo ${financeType} item`, photos: [PHOTO] },
      })
      paid.forEach((day, i) => { const l = plan.lines[i]!; pay(customerId, loanId, day, l.principal / 100, l.interest / 100) })
    }
    const weeks = (from: number, n: number) => Array.from({ length: n }, (_, i) => ago(from - 7 * (i + 1)))
    loan(person('Ganesh Demo', 'Mahadev Demo', '90000 10005', ago(28)), ago(28), { principal: 10_000, percent: '2', per: 'period', frequency: 'weekly', count: 10 }, weeks(28, 3))
    loan(person('Harish Demo', 'Nagaraj Demo', '', ago(35)), ago(35), { principal: 5000, percent: '10', per: 'loan', frequency: 'weekly', count: 10 }, weeks(35, 3))
    loan(person('Indira Demo', 'Basappa Demo', '90000 10007', ago(75)), ago(75), { principal: 24_000, percent: '2', per: 'period', frequency: 'monthly', count: 12, financeType: 'gold' }, [addMonths(ago(75), 1), addMonths(ago(75), 2)])
    loan(person('Jaya Demo', 'Kariyappa Demo', '90000 10008', ago(21)), ago(21), { principal: 8000, percent: '1', per: 'period', frequency: 'weekly', count: 8 }, [...weeks(21, 2), today])

    for (const [d, amount, category] of [[95, '1500', 'rent'], [64, '1500', 'rent'], [33, '1500', 'rent'], [12, '450', 'travel'], [5, '320', 'supplies'], [2, '1500', 'rent']] as const) {
      on(ago(d), 12)
      cmd.createExpense(op, { id: id('exp'), date: ago(d), amount, category, method: 'cash', notes: 'Demo expense' })
    }
  })
}
