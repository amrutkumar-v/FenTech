import { closeSync, existsSync, openSync, readFileSync, rmSync, writeSync } from 'node:fs'
import { loadConfig } from './config.ts'
import { Clock } from './core.ts'
import { Db } from './db.ts'
import { seedDemo } from './demo.ts'
import { createApp, createHttpServer } from './http.ts'

const config = loadConfig()
const lock = `${config.dbPath}.lock`

const app = createApp(new Db(config.dbPath), new Clock(config.timeZone), config)
if (existsSync(lock)) {
  const pid = Number(readFileSync(lock, 'utf8'))
  let running = false
  try {
    running = pid !== process.pid && process.kill(pid, 0)
  } catch { /* that process is gone */ }
  if (running) {
    console.error(`Another server (process ${pid}) already uses this database. Stop it first, or delete ${lock} if you are sure none is running.`)
    process.exit(1)
  }
}
const fd = openSync(lock, 'w')
writeSync(fd, String(process.pid))
closeSync(fd)

if (config.demo && app.auth.userCount() === 0) seedDemo(app)

const server = createHttpServer(app)
server.on('error', (err) => {
  console.error(`The server could not start: ${err.message}`)
  rmSync(lock, { force: true })
  process.exit(1)
})
server.listen(config.port, config.host, () => {
  console.log(`Finance Management System${config.demo ? ' (DEMO data)' : ''}: ${config.publicOrigin ?? `http://localhost:${config.port}`}`)
  if (app.auth.userCount() < 2) console.log('No users yet. Run "npm run setup" in another window.')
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
    rmSync(lock, { force: true })
    process.exit(0)
  })
  server.closeIdleConnections()
  setTimeout(() => process.exit(0), 5000).unref()
}
process.on('SIGINT', stop)
process.on('SIGTERM', stop)
