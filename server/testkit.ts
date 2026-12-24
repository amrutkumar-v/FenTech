import type { Config } from './config.ts'
import { Clock } from './core.ts'
import { Db } from './db.ts'
import { createApp, type App } from './http.ts'
import type { User } from '@/domain/types'

/** Test support: an application on an empty database, with a clock that tests can move. */
export const PASSWORD = 'synthetic-password-1'
export const PHOTO = { name: 'p.png', data: 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mOsr6//DwAFhAKAjM1mJgAAAABJRU5ErkJggg==' }

export interface Kit {
  app: App
  operator: User
  admin: User
  /** Move "today" (12:00 in India). */
  go: (date: string) => void
  customer: (name?: string, phone?: string) => string
  account: (o?: Record<string, unknown>) => string
  disburse: (accountId: string, amount: string, date: string, o?: Record<string, unknown>) => string
  pay: (accountId: string, date: string, parts: { principal?: string; interest?: string; other?: string }, o?: Record<string, unknown>) => string
  id: (prefix?: string) => string
}

export function kit(today: string, o: { path?: string; config?: Partial<Config> } = {}): Kit {
  let now = new Date(`${today}T12:00:00+05:30`)
  let n = 0
  const id = (prefix = 'tst') => `${prefix}_${String((n += 1)).padStart(8, '0')}`
  const config: Config = {
    host: '127.0.0.1', port: 0, dbPath: o.path ?? ':memory:', distDir: '/nonexistent', publicOrigin: null, timeZone: 'Asia/Kolkata',
    idleHours: 12, maxDays: 7, backupDirs: [], backupPassphrase: null, backupEveryHours: 0, demo: false, demoNotice: null, demoShared: false, ...o.config,
  }
  const app = createApp(new Db(config.dbPath), new Clock('Asia/Kolkata', () => now), config)
  const existing = app.auth.users()
  const user = (role: 'operator' | 'admin') =>
    existing.find((u) => u.role === role) ?? app.auth.createUser({ role, name: `Test ${role}`, email: `${role}@test.local`, password: PASSWORD })
  const operator = user('operator')
  const admin = user('admin')
  const cents = (v = '0') => Math.round(Number(v) * 100)
  const k: Kit = {
    app, operator, admin, id,
    go: (date) => { now = new Date(`${date}T12:00:00+05:30`) },
    customer: (name = 'Test Customer', phone = '90000 00000') => app.commands.createCustomer(operator, { id: id('cus'), name, phone }).id,
    account: (over = {}) => app.commands.createAccount(operator, {
      id: id('acc'), customerId: over.customerId ?? k.customer(), financeType: 'free_hand', collateralBacked: false, disbursedAmount: '10000',
      startDate: app.clock.today(), interestMethod: 'unspecified', rateValue: '', rateUnit: 'per_month', repaymentFrequency: 'monthly',
      interestPolicy: null, agreementTerms: 'Test', ...over,
    }).id,
    disburse: (accountId, amount, date, over = {}) => app.commands.createTransaction(operator, {
      id: id('txn'), accountId, customerId: app.books.account(accountId).customerId, type: 'disbursement', amount, date, method: 'cash', ...over,
    }).id,
    pay: (accountId, date, parts, over = {}) => app.commands.createTransaction(operator, {
      id: id('txn'), accountId, customerId: app.books.account(accountId).customerId, type: 'receipt', date, method: 'cash',
      amount: ((cents(parts.principal) + cents(parts.interest) + cents(parts.other)) / 100).toFixed(2),
      allocation: Object.entries(parts).map(([component, amount]) => ({ component, amount })), ...over,
    }).id,
  }
  return k
}

export const SIMPLE = {
  interestMethod: 'simple', rateValue: '2', rateUnit: 'per_month',
  interestPolicy: { basis: 'outstanding_principal', partialPeriod: 'pro_rata_days', rounding: 'nearest_paisa' },
} as const
