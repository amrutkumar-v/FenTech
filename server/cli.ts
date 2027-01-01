import { stdin, stdout } from 'node:process'
import { resolve } from 'node:path'
import type { UserRole } from '@/domain/types'
import { grantApproval, isApproved, withdrawApproval } from './approval.ts'
import { restore, verifyBackup } from './backup.ts'
import { loadConfig } from './config.ts'
import { Clock } from './core.ts'
import { Db } from './db.ts'
import { createApp } from './http.ts'
import { lockDatabase } from './lock.ts'

const config = loadConfig()
const [command, argument] = process.argv.slice(2)

/** One line from the terminal, or from piped input. Secrets are not shown while typing. */
let piped: string[] | null = null
async function ask(question: string, secret = false): Promise<string> {
  stdout.write(question)
  if (!stdin.isTTY) {
    if (!piped) {
      const chunks: Buffer[] = []
      for await (const c of stdin) chunks.push(c as Buffer)
      piped = Buffer.concat(chunks).toString('utf8').split(/\r?\n/)
    }
    stdout.write('\n')
    return piped.shift() ?? ''
  }
  return new Promise((done) => {
    let text = ''
    stdin.setRawMode(true)
    stdin.resume()
    stdin.setEncoding('utf8')
    const onData = (chunk: string) => {
      for (const ch of chunk) {
        if (ch === '\r' || ch === '\n') {
          stdin.setRawMode(false)
          stdin.pause()
          stdin.off('data', onData)
          stdout.write('\n')
          done(text)
          return
        }
        if (ch === '\u0003') process.exit(130)
        if (ch === '\u007f' || ch === '\b') {
          if (text && !secret) stdout.write('\b \b')
          text = text.slice(0, -1)
        } else if (ch >= ' ') {
          text += ch
          if (!secret) stdout.write(ch)
        }
      }
    }
    stdin.on('data', onData)
  })
}

async function newPassword(): Promise<string> {
  const first = await ask('Password (at least 10 characters, not shown): ', true)
  if (first !== (await ask('Repeat the password: ', true))) throw new Error('The passwords are not the same.')
  return first
}

const open = () => createApp(new Db(config.dbPath), new Clock(config.timeZone), config)

async function main(): Promise<void> {
  switch (command) {
    case 'setup': {
      const app = open()
      const have = new Set(app.auth.users().map((u) => u.role))
      const create = async (role: UserRole) => {
        const name = await ask('Name: ')
        const email = await ask('Email for sign-in: ')
        app.auth.createUser({ role, name, email, password: await newPassword() })
        console.log('Created.')
      }
      // One person can do everything with the first sign-in. The second one can only do the daily work.
      if (have.has('admin')) console.log('Your sign-in already exists.')
      else {
        console.log('\nCreate your sign-in. It can do everything.')
        await create('admin')
      }
      if (have.has('operator')) console.log('The helper sign-in already exists.')
      else if (/^y/i.test(await ask('\nWill a second person record payments with an own sign-in? (y/N): '))) await create('operator')
      app.db.close()
      return
    }
    case 'password': {
      const app = open()
      const email = await ask('Email of the account: ')
      const user = app.auth.users().find((u) => u.email?.toLowerCase() === email.trim().toLowerCase())
      if (!user) throw new Error('No account has this email.')
      app.auth.setPassword(user.id, await newPassword(), null)
      app.db.close()
      console.log('The password was changed. All devices of this user are signed out.')
      return
    }
    case 'backup': {
      const app = open()
      const s = app.backups.create(null)
      app.db.close()
      if (s.lastBackupResult !== 'success') throw new Error(s.unresolvedErrors.join('; '))
      console.log(`Backup written and verified: ${s.destination}`)
      return
    }
    case 'verify': {
      const c = verifyBackup(resolve(argument ?? ''), config.backupPassphrase ?? (await ask('Backup passphrase: ', true)))
      console.log('The backup is readable and complete:', c.rows)
      return
    }
    case 'restore': {
      if (!argument) throw new Error('Usage: npm run restore -- <backup file>')
      const lock = lockDatabase(config.dbPath)
      if (!lock) throw new Error('The server is running. Stop it before restoring.')
      const passphrase = config.backupPassphrase ?? (await ask('Backup passphrase: ', true))
      const c = verifyBackup(resolve(argument), passphrase)
      console.log('This backup contains:', { customers: c.rows.customers, accounts: c.rows.accounts, entries: c.rows.transactions, expenses: c.rows.expenses })
      if ((await ask(`Replace ${config.dbPath} with it? The current database is kept as a copy. Type RESTORE: `)) !== 'RESTORE') throw new Error('Cancelled. Nothing was changed.')
      const r = restore(resolve(argument), passphrase, config.dbPath)
      const app = open()
      app.db.run('DELETE FROM sessions')
      const check = app.reports.integrity()
      app.db.close()
      console.log(`Restored. ${check.ok ? 'All integrity checks passed.' : `PROBLEMS: ${check.checks.filter((x) => !x.ok).map((x) => x.detail).join('; ')}`}`)
      if (r.previous) console.log(`The previous database was ${r.damaged ? 'damaged. It was kept unchanged' : 'kept'}: ${r.previous}`)
      return
    }
    case 'check': {
      const app = open()
      const r = app.reports.integrity()
      app.db.close()
      for (const c of r.checks) console.log(`${c.ok ? 'OK  ' : 'FAIL'} ${c.name}: ${c.detail}`)
      if (!r.ok) process.exitCode = 1
      return
    }
    case 'approve': {
      console.log('This unlocks REAL entries. Continue only with the signed checklist from docs/BUSINESS-VALIDATION.md in your hand.\n')
      for (const q of [
        'Did the owner approve all 15 calculation rules exactly as written?',
        'Did the owner answer all 20 decisions, and does the system already work that way?',
        'Did a qualified adviser confirm that the legal requirements are met?',
      ]) if ((await ask(`${q} Type yes: `)).trim().toLowerCase() !== 'yes') throw new Error('Nothing was recorded. Real entries stay locked.')
      const a = {
        owner: await ask('Name of the owner who signed: '), ownerDate: await ask('Date signed (YYYY-MM-DD): '),
        adviser: await ask('Name of the adviser: '), adviserDate: await ask('Date of the legal check (YYYY-MM-DD): '),
        document: await ask('Where is the signed checklist kept: '),
      }
      const app = open()
      grantApproval(app.db, app.clock, a)
      app.db.close()
      console.log('Recorded. Real entries are unlocked.')
      return
    }
    case 'lock': {
      const app = open()
      if (!isApproved(app.db)) console.log('Real entries are already locked.')
      else {
        withdrawApproval(app.db, app.clock, await ask('Reason for locking real entries: '))
        console.log('Recorded. Real entries are locked.')
      }
      app.db.close()
      return
    }
    default:
      throw new Error('Commands: setup, password, approve, lock, backup, verify <file>, restore <file>, check')
  }
}

main().catch((err: unknown) => {
  console.error((err as Error).message)
  process.exitCode = 1
})
