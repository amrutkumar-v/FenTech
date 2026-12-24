import { existsSync } from 'node:fs'
import { resolve } from 'node:path'

const root = resolve(import.meta.dirname, '..')
const envFile = resolve(root, '.env.local')
if (existsSync(envFile)) process.loadEnvFile(envFile)

export interface Config {
  host: string
  port: number
  dbPath: string
  distDir: string
  /** Public address, e.g. https://finance.example.ts.net. Enables Secure cookies. */
  publicOrigin: string | null
  timeZone: string
  idleHours: number
  maxDays: number
  backupDirs: string[]
  backupPassphrase: string | null
  backupEveryHours: number
  demo: boolean
  /** Extra line for visitors of a hosted demonstration. */
  demoNotice: string | null
  /** Hosted demonstration: visitors share the sign-ins, so nobody may change them. */
  demoShared: boolean
}

function num(name: string, fallback: number): number {
  const raw = process.env[name]
  if (!raw) return fallback
  const n = Number(raw)
  if (!Number.isFinite(n) || n < 0) throw new Error(`${name} must be a positive number.`)
  return n
}

export function loadConfig(): Config {
  const demo = process.env.FMS_DEMO === '1'
  const env = process.env
  return {
    host: env.FMS_HOST ?? '127.0.0.1',
    port: num('FMS_PORT', 8790),
    dbPath: resolve(root, demo ? (env.FMS_DEMO_DB ?? 'data/demo.sqlite') : (env.FMS_DB ?? 'data/finance.sqlite')),
    distDir: resolve(root, 'dist'),
    publicOrigin: env.FMS_PUBLIC_ORIGIN?.replace(/\/$/, '') || null,
    timeZone: env.FMS_TIMEZONE ?? 'Asia/Kolkata',
    idleHours: num('FMS_SESSION_IDLE_HOURS', 12),
    maxDays: num('FMS_SESSION_MAX_DAYS', 7),
    backupDirs: demo
      ? [resolve(root, env.FMS_DEMO_BACKUPS ?? 'data/demo-backups')]
      : (env.FMS_BACKUP_DIRS ?? '').split(';').map((s) => s.trim()).filter(Boolean).map((s) => resolve(root, s)),
    backupPassphrase: demo ? 'demo-only-passphrase' : (env.FMS_BACKUP_PASSPHRASE || null),
    backupEveryHours: num('FMS_BACKUP_EVERY_HOURS', 0),
    demo,
    demoNotice: demo ? env.FMS_DEMO_NOTICE || null : null,
    demoShared: demo && env.FMS_DEMO_SHARED === '1',
  }
}
