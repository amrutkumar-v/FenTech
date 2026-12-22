import type { User } from '@/domain/types'
import { isISODate } from '../src/finance/calendar.ts'
import { fromPaise, toPaise } from '../src/finance/engine.ts'
import { Books } from './books.ts'
import { Commands } from './commands.ts'
import { audit } from './core.ts'
import { invalid } from './errors.ts'

/**
 * One-time import of records kept by the first version of the app, which stored
 * them inside one browser ("fms.mockdb.v1"). Everything is replayed through the
 * normal rules, oldest first, in one transaction. Records that break a rule stop
 * the import with an explanation, so nothing is dropped silently.
 */

type Any = Record<string, unknown>
const list = (v: unknown): Any[] => (Array.isArray(v) ? (v as Any[]) : [])
const str = (v: unknown) => (typeof v === 'string' ? v : '')
const money = (v: unknown) => fromPaise(toPaise(str(v).replace(/(\.\d*?)0+$/, '$1').replace(/\.$/, '')))

export function importLegacy(books: Books, actor: User, input: unknown): { customers: number; accounts: number; transactions: number; expenses: number } {
  const src = input as Any
  if (!Array.isArray(src.customers) || !Array.isArray(src.accounts) || !Array.isArray(src.transactions)) {
    throw invalid('This file does not contain records from the earlier version of the app.')
  }
  const { db } = books
  if (db.get('SELECT 1 FROM customers LIMIT 1') || db.get('SELECT 1 FROM expenses LIMIT 1')) {
    throw invalid('Records can only be imported into an empty database.')
  }
  const photos = (src.photos ?? {}) as Record<string, unknown>
  const photoOf = (ref: unknown) => {
    const id = str((ref as Any | undefined)?.id)
    const data = str(photos[id])
    return data.startsWith('data:image/') ? { name: str((ref as Any).fileName) || 'photo.jpg', data: data.slice(data.indexOf(',') + 1) } : null
  }
  // Keep the time an entry was first recorded, so "recorded on" stays true.
  let at = books.clock.now()
  const commands = new Commands(new Books(db, books.clock.at(() => at)))
  const now = books.clock.now()
  const setTime = (v: unknown) => {
    const t = new Date(str(v))
    at = Number.isNaN(t.getTime()) || t > now ? now : t
  }
  const step = <T>(what: string, work: () => T): T => {
    try {
      return work()
    } catch (err) {
      throw invalid(`Import stopped, nothing was saved. ${what}: ${(err as Error).message}`)
    }
  }
  const mine = <T extends Any>(rows: T[], key: string) => rows.filter((r) => !str(r[key]).startsWith('cus_demo_'))

  return db.tx(() => {
    const counts = { customers: 0, accounts: 0, transactions: 0, expenses: 0 }
    for (const c of mine(list(src.customers), 'id')) {
      setTime(c.createdAt)
      step(`Customer ${str(c.name)}`, () => {
        commands.createCustomer(actor, { id: c.id, name: c.name, phone: c.phone, address: c.address, notes: c.notes, photo: photoOf(c.photo) })
        if (c.status === 'inactive') commands.updateCustomer(actor, str(c.id), { status: 'inactive' })
      })
      counts.customers += 1
    }
    const agreements = list(src.agreements)
    const accounts = mine(list(src.accounts), 'customerId')
    for (const a of accounts) {
      setTime(a.createdAt)
      const versions = agreements.filter((g) => g.accountId === a.id).sort((x, y) => Number(x.versionNo) - Number(y.versionNo))
      const first = versions[0] ?? (a.currentTerms as Any)
      const collateral = list(src.collaterals).find((k) => k.accountId === a.id)
      const images = list(collateral?.photos).map(photoOf).filter((p) => p !== null)
      const terms = (g: Any) => ({
        interestMethod: g.interestMethod, rateValue: str(g.rateValue), rateUnit: g.rateUnit, repaymentFrequency: g.repaymentFrequency,
        interestPolicy: null, agreementTerms: str(g.agreementTerms),
      })
      step(`Account of ${str(a.customerId)}`, () => {
        if (a.collateralBacked && images.length === 0) throw new Error('The collateral photos are missing from the file.')
        commands.createAccount(actor, {
          id: a.id, customerId: a.customerId, financeType: a.financeType, collateralBacked: a.collateralBacked === true,
          disbursedAmount: money(a.disbursedAmount), startDate: a.startDate, ...terms(first), notes: a.notes,
          collateral: a.collateralBacked ? { id: collateral!.id, description: collateral!.description, reference: collateral!.reference, photos: images.slice(0, 10) } : null,
        })
        for (const g of versions.slice(1)) {
          setTime(g.createdAt)
          commands.updateTerms(actor, str(a.id), { ...terms(g), effectiveFrom: g.effectiveFrom, changedReason: str(g.changedReason) || 'Imported' })
        }
      })
      counts.accounts += 1
    }
    const known = new Set(accounts.map((a) => a.id))
    const entries = list(src.transactions).filter((t) => known.has(t.accountId))
    const isCorrection = (t: Any) => (t.type === 'reversal' ? 1 : 0)
    entries.sort((x, y) => str(x.date).localeCompare(str(y.date)) || isCorrection(x) - isCorrection(y) || (x.type === 'disbursement' ? -1 : 0) - (y.type === 'disbursement' ? -1 : 0) || str(x.createdAt).localeCompare(str(y.createdAt)))
    for (const t of entries) {
      setTime(t.createdAt)
      step(`Entry of ${str(t.amount)} on ${str(t.date)}`, () => {
        if (!isISODate(t.date)) throw new Error('The date is not valid.')
        if (t.type === 'reversal') {
          commands.reverseTransaction(actor, str(t.reversalOfId), { id: t.id, reason: str(t.reversalReason) || 'Imported correction', date: t.date })
        } else {
          commands.createTransaction(actor, {
            id: t.id, customerId: t.customerId, accountId: t.accountId, type: t.type, amount: money(t.amount), date: t.date, method: t.method,
            reference: t.reference, notes: str(t.notes) || (t.type === 'adjustment' ? 'Imported charge' : ''),
            allocation: list(t.allocation).map((l) => ({ component: l.component, amount: money(l.amount) })), confirmDuplicate: true,
          })
        }
      })
      counts.transactions += 1
    }
    for (const e of list(src.expenses).filter((x) => !str(x.id).startsWith('exp_demo_'))) {
      setTime(e.createdAt)
      step(`Expense of ${str(e.amount)} on ${str(e.date)}`, () =>
        commands.createExpense(actor, { id: e.id, date: e.date, amount: money(e.amount), category: e.category, method: e.method, notes: e.notes, attachment: photoOf(e.attachment) }))
      counts.expenses += 1
    }
    at = now
    for (const k of list(src.collaterals).filter((c) => known.has(c.accountId) && c.status === 'released')) {
      step('Collateral release', () => commands.releaseCollateral(actor, str(k.id), { note: str(k.releaseNote) || 'Imported release' }))
    }
    for (const a of accounts.filter((x) => x.status === 'closed')) {
      step('Closing an account', () => commands.closeAccount(actor, str(a.id), { confirmAllDuesSettled: true, note: 'Closed in the earlier version of the app' }))
    }
    audit(db, books.clock, actor, { action: 'data.import', entityType: 'settings', entityId: 'legacy', change: JSON.stringify(counts) })
    return counts
  })
}
