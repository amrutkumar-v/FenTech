import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { copyFileSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { decrypt, encrypt, restore, verifyBackup } from './backup.ts'
import { isApproved } from './approval.ts'
import { Db } from './db.ts'
import { lockDatabase } from './lock.ts'
import { importLegacy } from './legacy.ts'
import { kit, PASSWORD, SIMPLE } from './testkit.ts'

let dir: string
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'fms-test-')) })
afterEach(() => rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }))

describe('storage guards', () => {
  it('posted records cannot be changed or deleted, even with direct SQL', () => {
    const k = kit('2026-04-01')
    const acc = k.account()
    k.disburse(acc, '100', '2026-04-01')
    for (const t of ['transactions', 'receipts', 'agreements', 'audit_events']) {
      expect(() => k.app.db.run(`DELETE FROM ${t}`), t).toThrow(/append-only/)
    }
    expect(() => k.app.db.run('UPDATE transactions SET amount = 1, principal = 1')).toThrow(/append-only/)
    expect(() => k.app.db.run('DELETE FROM customers')).toThrow(/cannot be deleted/)
    expect(() => k.app.auth.createUser({ role: 'operator', name: 'Second', email: 's@test.local', password: PASSWORD })).toThrow(/already exists/)
  })

  it('the integrity check finds tampering', () => {
    const k = kit('2026-04-01')
    k.disburse(k.account(), '100', '2026-04-01')
    k.app.db.run('DROP TRIGGER transactions_no_update')
    k.app.db.run('DROP TRIGGER audit_events_no_update')
    k.app.db.run('UPDATE transactions SET amount = 90000, principal = 90000')
    k.app.db.run("UPDATE audit_events SET change = 'forged' WHERE seq = 3")
    const bad = k.app.reports.integrity().checks.filter((c) => !c.ok).map((c) => c.name)
    expect(bad).toContain('Audit history')
    // The receipt still shows what was issued.
    expect(k.app.commands.receipt(k.app.books.entries()[0]!.id).amount).toBe('100.00')
    expect(bad).toContain('Receipt amounts')
  })

  it('a failure half-way leaves nothing behind', () => {
    const k = kit('2026-04-01')
    const acc = k.account()
    const before = JSON.stringify([k.app.db.all('SELECT * FROM transactions'), k.app.db.all('SELECT * FROM audit_events')])
    k.app.db.run("CREATE TRIGGER boom BEFORE INSERT ON receipts BEGIN SELECT RAISE(ABORT, 'disk problem'); END")
    expect(() => k.disburse(acc, '100', '2026-04-01')).toThrow(/disk problem/)
    expect(JSON.stringify([k.app.db.all('SELECT * FROM transactions'), k.app.db.all('SELECT * FROM audit_events')])).toBe(before)
    k.app.db.run('DROP TRIGGER boom')
    k.disburse(acc, '100', '2026-04-01')
    expect(k.app.reports.integrity().ok).toBe(true)
  })

  it('a killed process loses only the unfinished entry', async () => {
    const path = join(dir, 'crash.sqlite')
    const child = spawn(process.execPath, [join(import.meta.dirname, 'testcrash.ts'), path], { stdio: ['ignore', 'pipe', 'inherit'] })
    let out = ''
    child.stdout.on('data', (c: Buffer) => { out += c.toString() })
    while (!out.includes('HALF')) await new Promise((r) => setTimeout(r, 20))
    child.kill('SIGKILL')
    await once(child, 'exit')
    const confirmed = out.split('\n').filter((l) => l.startsWith('SAVED')).length
    expect(confirmed).toBe(25)
    const k = kit('2026-04-02', { path })
    expect(k.app.books.entries()).toHaveLength(confirmed)
    expect(k.app.reports.integrity().checks.filter((c) => !c.ok)).toEqual([])
    k.app.db.close()
  })

  it('upgrades a version 1 database, keeps its entries and a copy, and locks it', () => {
    const path = join(dir, 'v1.sqlite')
    const k = kit('2026-04-01', { path })
    const account = k.account()
    k.disburse(account, '10000', '2026-04-01')
    const before = JSON.stringify(k.app.db.all('SELECT * FROM transactions'))
    k.app.db.run('DROP TABLE owner_approvals')
    k.app.db.run('PRAGMA user_version = 1')
    k.app.db.close()

    const next = kit('2026-04-02', { path })
    expect(JSON.stringify(next.app.db.all('SELECT * FROM transactions'))).toBe(before)
    expect(isApproved(next.app.db)).toBe(false)
    expect(next.app.reports.integrity().ok).toBe(true)
    next.app.db.close()
    expect(readdirSync(dir).filter((f) => f.startsWith('v1.sqlite.before-v2-'))).toHaveLength(1)
  })

  it('allows one server per database, and a killed one leaves no lock behind', async () => {
    const path = join(dir, 'l.sqlite')
    const hold = `const { lockDatabase } = await import(${JSON.stringify(pathToFileURL(join(import.meta.dirname, 'lock.ts')).href)}); globalThis.l = lockDatabase(${JSON.stringify(path)}); console.log('held'); setInterval(() => {}, 1000)`
    const child = spawn(process.execPath, ['--input-type=module', '-e', hold], { stdio: ['ignore', 'pipe', 'inherit'] })
    await once(child.stdout, 'data')
    expect(lockDatabase(path)).toBeNull()
    child.kill('SIGKILL')
    await once(child, 'exit')
    const mine = lockDatabase(path)
    expect(mine).not.toBeNull()
    mine!.release()
  })

  it('refuses a database from a newer version and keeps it unchanged', () => {
    const path = join(dir, 'new.sqlite')
    new Db(path).close()
    const raw = new DatabaseSync(path)
    raw.exec('PRAGMA user_version = 99')
    raw.close()
    expect(() => new Db(path)).toThrow(/newer version/)
  })
})

describe('backup and restore', () => {
  const passphrase = 'synthetic backup phrase'
  const setup = () => {
    const dirs = [join(dir, 'a'), join(dir, 'b')]
    const path = join(dir, 'live.sqlite')
    const k = kit('2026-04-01', { path, config: { backupDirs: dirs, backupPassphrase: passphrase } })
    const acc = k.account(SIMPLE)
    k.disburse(acc, '10000', '2026-04-01')
    return { k, dirs, path, acc }
  }

  it('writes verified, encrypted copies and restores exactly that state', () => {
    const { k, dirs, path, acc } = setup()
    expect(k.app.backups.create(k.admin)).toMatchObject({ lastBackupResult: 'success', unresolvedErrors: [] })
    expect(k.app.backups.restoreTest(k.admin).lastRestoreTestAt).not.toBeNull()
    const file = join(dirs[0]!, readdirSync(dirs[0]!)[0]!)
    expect(readdirSync(dirs[1]!)).toEqual(readdirSync(dirs[0]!))
    expect(readFileSync(file).includes('Test Customer')).toBe(false)
    expect(verifyBackup(file, passphrase).rows).toMatchObject({ customers: 1, transactions: 1 })

    k.pay(acc, '2026-04-01', { principal: '4000' }) // after the backup
    k.app.db.close()
    const { previous } = restore(file, passphrase, path)
    const back = kit('2026-04-02', { path })
    expect(back.app.books.account(acc).outstanding.principal).toBe('10000.00')
    expect(back.app.reports.integrity().ok).toBe(true)
    back.app.db.close()
    // Rollback: the replaced database still holds the later payment.
    copyFileSync(previous!, path)
    const again = kit('2026-04-02', { path })
    expect(again.app.books.account(acc).outstanding.principal).toBe('6000.00')
    again.app.db.close()
  })

  it('reports a failed folder and refuses damaged files or a wrong passphrase', () => {
    const { k, dirs, path } = setup()
    writeFileSync(join(dir, 'b'), 'a file where the folder should be')
    const s = k.app.backups.create(k.admin)
    expect(s.lastBackupResult).toBe('failed')
    expect(s.unresolvedErrors).toHaveLength(1)
    const file = join(dirs[0]!, readdirSync(dirs[0]!)[0]!)
    expect(() => verifyBackup(file, 'another passphrase')).toThrow(/passphrase is wrong/)
    const data = readFileSync(file)
    data[data.length - 100]! ^= 1
    writeFileSync(file, data)
    expect(() => restore(file, passphrase, path)).toThrow(/damaged/)
    expect(existsSync(path)).toBe(true) // the live database was not touched
    expect(k.app.backups.restoreTest(k.admin).unresolvedErrors[0]).toMatch(/damaged/)
    expect(decrypt(encrypt(Buffer.from('x'), 'p'), 'p').toString()).toBe('x')
    k.app.db.close()
  })

  it('refuses to run without a passphrase', () => {
    expect(() => kit('2026-04-01').app.backups.create(null)).toThrow(/not set up/)
  })
})

describe('import from the first version of the app', () => {
  const legacy = () => ({
    version: 1,
    customers: [{ id: 'cus_demo_ramesh', name: 'Demo', phone: '1' }, { id: 'cus_legacy_01', name: 'Legacy', phone: '90000 1', status: 'active', createdAt: '2026-01-01T05:00:00Z' }],
    accounts: [{ id: 'acc_legacy_01', customerId: 'cus_legacy_01', financeType: 'free_hand', collateralBacked: false, disbursedAmount: '5000', startDate: '2026-01-01', status: 'active', createdAt: '2026-01-01T05:00:00Z' }],
    agreements: [{ accountId: 'acc_legacy_01', versionNo: 1, effectiveFrom: '2026-01-01', interestMethod: 'simple', rateValue: '3', rateUnit: 'per_month', repaymentFrequency: 'monthly', agreementTerms: 'paper' }],
    transactions: [
      { id: 'txn_legacy_03', customerId: 'cus_legacy_01', accountId: 'acc_legacy_01', type: 'reversal', reversalOfId: 'txn_legacy_02', reversalReason: 'typo', amount: '500', date: '2026-01-10', method: 'cash', allocation: [], createdAt: '2026-01-10T06:00:00Z' },
      { id: 'txn_legacy_02', customerId: 'cus_legacy_01', accountId: 'acc_legacy_01', type: 'receipt', amount: '500', date: '2026-01-10', method: 'cash', allocation: [{ component: 'principal', amount: '500' }], createdAt: '2026-01-10T05:00:00Z' },
      { id: 'txn_legacy_01', customerId: 'cus_legacy_01', accountId: 'acc_legacy_01', type: 'disbursement', amount: '5000', date: '2026-01-01', method: 'cash', allocation: [{ component: 'principal', amount: '5000' }], createdAt: '2026-01-01T05:00:00Z' },
    ],
    expenses: [{ id: 'exp_legacy_01', date: '2026-01-05', amount: '12.5', category: 'fuel', method: 'cash', createdAt: '2026-01-05T05:00:00Z' }],
    collaterals: [], photos: {},
  })
  it('replays real records and skips the demo ones', () => {
    const k = kit('2026-04-01')
    expect(importLegacy(k.app.books, k.admin, legacy())).toEqual({ customers: 1, accounts: 1, transactions: 3, expenses: 1 })
    expect(k.app.books.account('acc_legacy_01').outstanding.total).toBe('5000.00')
    expect(k.app.books.account('acc_legacy_01').unpostedInterest).toBeNull() // no confirmed rules, so nothing is calculated
    expect(k.app.reports.integrity().ok).toBe(true)
    expect(() => importLegacy(k.app.books, k.admin, legacy())).toThrow(/empty database/)
  })
  it('saves nothing when one record is invalid', () => {
    const k = kit('2026-04-01')
    const data = legacy()
    data.transactions[1]!.allocation[0]!.amount = '400'
    expect(() => importLegacy(k.app.books, k.admin, data)).toThrow(/nothing was saved.*add up/i)
    expect(k.app.books.accounts()).toHaveLength(0)
  })
})
