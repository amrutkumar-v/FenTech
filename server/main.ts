import { isApproved } from './approval.ts'
import { loadConfig } from './config.ts'
import { Clock } from './core.ts'
import { Db } from './db.ts'
import { seedDemo } from './demo.ts'
import { createApp, createHttpServer } from './http.ts'
import { lockDatabase } from './lock.ts'

const config = loadConfig()
// Before the database is opened: a second server must not touch it.
const lock = lockDatabase(config.dbPath)
if (!lock) {
  console.error('The system is already running for this database. Close the other window first.')
  process.exit(1)
}
function open() {
  try {
    const db = new Db(config.dbPath)
    db.assertUndamaged() // better not to start than to write into a damaged file
    return createApp(db, new Clock(config.timeZone), config)
  } catch (err) {
    console.error(`The system did not start. ${(err as Error).message}`)
    process.exit(1)
  }
}
const app = open()

if (config.demo && app.auth.userCount() === 0) seedDemo(app)

const server = createHttpServer(app)
server.on('error', (err) => {
  console.error(`The server could not start: ${err.message}`)
  lock.release()
  process.exit(1)
})
server.listen(config.port, config.host, () => {
  console.log(`Finance Management System${config.demo ? ' (DEMO data)' : ''}: ${config.publicOrigin ?? `http://localhost:${config.port}`}`)
  if (app.auth.userCount() < 2) console.log('No users yet. Run "npm run setup" in another window.')
  if (!config.demo && !isApproved(app.db)) console.log('LOCKED: no real entries until the owner\'s approval is recorded. See docs/BUSINESS-VALIDATION.md.')
  if (!config.demo && !app.backups.status().configured) console.log('WARNING: backups are not set up. See docs/OPERATIONS.md.')
})

const runBackup = () => {
  try {
    const s = app.backups.create(null)
    if (s.lastBackupResult !== 'success') console.error('BACKUP PROBLEM:', s.unresolvedErrors.join('; '))
  } catch (err) {
    console.error('BACKUP PROBLEM:', (err as Error).message)
  }
}
if (config.backupEveryHours > 0) {
  // Checked every 10 minutes, so a computer that was asleep catches up.
  const due = () => Date.now() - Date.parse(app.backups.status().lastBackupAt ?? '1970-01-01') >= config.backupEveryHours * 3_600_000
  setInterval(() => { if (due()) runBackup() }, 600_000).unref()
  if (due()) setTimeout(runBackup, 5000).unref()
}

let stopping = false
const stop = () => {
  if (stopping) return
  stopping = true
  server.close(() => {
    app.db.close()
    lock.release()
    process.exit(0)
  })
  server.closeIdleConnections()
  setTimeout(() => process.exit(0), 5000).unref()
}
process.on('SIGINT', stop)
process.on('SIGTERM', stop)
