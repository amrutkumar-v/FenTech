import { createCipheriv, createDecipheriv, createHash, randomBytes, scryptSync } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'
import { closeSync, existsSync, fsyncSync, mkdirSync, mkdtempSync, openSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import type { BackupStatus, User } from '@/domain/types'
import type { Books } from './books.ts'
import { audit } from './core.ts'
import { isDamage, SCHEMA_VERSION } from './db.ts'
import { invalid } from './errors.ts'

/**
 * Encrypted backups. File layout: magic, 16-byte salt, 12-byte IV, 16-byte tag,
 * then the database encrypted with AES-256-GCM. The key comes from the
 * passphrase; a changed byte or a wrong passphrase makes decryption fail.
 */
const MAGIC = Buffer.from('FMSBACKUP1')
const HEAD = MAGIC.length + 44
const PATTERN = /^finance-\d{8}-\d{6}-\d{3}\.fmsbackup$/

const key = (passphrase: string, salt: Buffer) => scryptSync(passphrase.normalize('NFKC'), salt, 32, { N: 32_768, r: 8, p: 1, maxmem: 128 * 1024 * 1024 })

export function encrypt(data: Buffer, passphrase: string): Buffer {
  const salt = randomBytes(16)
  const iv = randomBytes(12)
  const c = createCipheriv('aes-256-gcm', key(passphrase, salt), iv)
  const body = Buffer.concat([c.update(data), c.final()])
  return Buffer.concat([MAGIC, salt, iv, c.getAuthTag(), body])
}

export function decrypt(file: Buffer, passphrase: string): Buffer {
  const m = MAGIC.length
  if (file.length <= HEAD || !file.subarray(0, m).equals(MAGIC)) throw new Error('This is not a backup file of this application.')
  const d = createDecipheriv('aes-256-gcm', key(passphrase, file.subarray(m, m + 16)), file.subarray(m + 16, m + 28))
  d.setAuthTag(file.subarray(m + 28, HEAD))
  try {
    return Buffer.concat([d.update(file.subarray(HEAD)), d.final()])
  } catch {
    throw new Error('The backup cannot be opened: the passphrase is wrong or the file is damaged.')
  }
}

export interface Contents { schema: number; rows: Record<string, number>; checksum: string }

/** Open a plain database file read-only and describe it. Throws when it is damaged. */
export function inspect(path: string): Contents {
  const db = new DatabaseSync(path, { readOnly: true })
  try {
    const bad = (db.prepare('PRAGMA integrity_check').all() as { integrity_check: string }[]).filter((r) => r.integrity_check !== 'ok')
    if (bad.length) throw new Error(`The database in the backup is damaged: ${bad[0]!.integrity_check}`)
    if (db.prepare('PRAGMA foreign_key_check').all().length) throw new Error('The database in the backup has broken links.')
    const rows: Record<string, number> = {}
    for (const { name } of db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all() as { name: string }[]) {
      rows[name] = Number((db.prepare(`SELECT count(*) n FROM ${name}`).get() as { n: number }).n)
    }
    const hash = createHash('sha256')
    for (const r of db.prepare('SELECT id, account_id, sign, principal, interest, other, date FROM transactions ORDER BY seq').all()) hash.update(JSON.stringify(Object.values(r)))
    return { schema: Number((db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version), rows, checksum: hash.digest('hex') }
  } finally {
    db.close()
  }
}

/** Decrypt into a private temporary folder, use it, and always clean up. */
function withDecrypted<T>(file: string, passphrase: string, read: (path: string) => T): T {
  const dir = mkdtempSync(join(tmpdir(), 'fms-'))
  try {
    const path = join(dir, 'check.sqlite')
    writeFileSync(path, decrypt(readFileSync(file), passphrase), { mode: 0o600 })
    return read(path)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

export const verifyBackup = (file: string, passphrase: string): Contents => withDecrypted(file, passphrase, inspect)

/** Write, flush to disk, then rename, so a half-written file never looks like a backup. */
function writeDurably(path: string, data: Buffer): void {
  const part = `${path}.part`
  const fd = openSync(part, 'w', 0o600)
  try {
    writeFileSync(fd, data)
    fsyncSync(fd)
  } finally {
    closeSync(fd)
  }
  renameSync(part, path)
}

export class Backups {
  private readonly books: Books
  private readonly dirs: string[]
  private readonly passphrase: string | null

  constructor(books: Books, dirs: string[], passphrase: string | null) {
    this.books = books
    this.dirs = dirs
    this.passphrase = passphrase
  }

  private files(dir: string): string[] {
    try {
      return readdirSync(dir).filter((f) => PATTERN.test(f)).sort().reverse()
    } catch {
      return [] // not created yet, or an unplugged drive; create() and restoreTest() report it
    }
  }

  status(): BackupStatus {
    const configured = this.dirs.length > 0 && Boolean(this.passphrase)
    const errors = JSON.parse(this.books.meta('backup_errors') ?? '[]') as string[]
    const result = this.books.meta('backup_result') as 'success' | 'failed' | null
    return {
      lastBackupAt: this.books.meta('backup_at'), lastBackupResult: result ?? 'never', destination: this.dirs.join('; ') || null,
      lastRestoreTestAt: this.books.meta('restore_test_at'), configured,
      unresolvedErrors: configured ? errors : ['Backups are not set up. Set FMS_BACKUP_DIRS and FMS_BACKUP_PASSPHRASE on the server.'],
      files: this.dirs.flatMap((dir) => this.files(dir).slice(0, 10).map((name) => {
        const s = statSync(join(dir, name))
        return { name: this.dirs.length > 1 ? join(dir, name) : name, sizeBytes: s.size, createdAt: s.mtime.toISOString() }
      })),
    }
  }

  private setup(): string {
    if (!this.passphrase || this.dirs.length === 0) throw invalid('Backups are not set up. Set FMS_BACKUP_DIRS and FMS_BACKUP_PASSPHRASE on the server.')
    if (this.passphrase.length < 12) throw invalid('The backup passphrase must have at least 12 characters.')
    return this.passphrase
  }

  private finish(actor: User | null, action: string, errors: string[], meta: Record<string, string>): BackupStatus {
    this.books.db.tx(() => {
      for (const [k, v] of Object.entries(meta)) this.books.setMeta(k, v)
      this.books.setMeta('backup_errors', JSON.stringify(errors))
      audit(this.books.db, this.books.clock, actor, { action, entityType: 'backup', entityId: 'backup', change: errors.length ? `failed: ${errors.join('; ')}` : 'verified' })
    })
    return this.status()
  }

  /** Copy, encrypt, write to every folder, read each file back and compare it with the live data. */
  create(actor: User | null): BackupStatus {
    const passphrase = this.setup()
    const errors: string[] = []
    const now = this.books.clock.now().toISOString()
    const work = mkdtempSync(join(tmpdir(), 'fms-'))
    try {
      const copy = join(work, 'copy.sqlite')
      this.books.db.run('VACUUM INTO ?', copy)
      const expected = JSON.stringify(inspect(copy))
      const data = encrypt(readFileSync(copy), passphrase)
      const name = `finance-${now.slice(0, 10).replaceAll('-', '')}-${now.slice(11, 19).replaceAll(':', '')}-${now.slice(20, 23)}.fmsbackup`
      for (const dir of this.dirs) {
        try {
          mkdirSync(dir, { recursive: true })
          writeDurably(join(dir, name), data)
          if (JSON.stringify(verifyBackup(join(dir, name), passphrase)) !== expected) throw new Error('The written file differs from the database.')
        } catch (err) {
          errors.push(`${dir}: ${(err as Error).message}`)
        }
      }
    } catch (err) {
      errors.push((err as Error).message)
    } finally {
      rmSync(work, { recursive: true, force: true })
    }
    const anyWritten = errors.length < this.dirs.length && this.dirs.length > 0
    return this.finish(actor, 'backup.create', errors, { backup_result: errors.length ? 'failed' : 'success', ...(anyWritten ? { backup_at: now } : {}) })
  }

  /** Open the newest file in every folder as a restore would, without touching the live database. */
  restoreTest(actor: User | null): BackupStatus {
    const passphrase = this.setup()
    const errors: string[] = []
    for (const dir of this.dirs) {
      const newest = this.files(dir)[0]
      try {
        if (!newest) throw new Error('No backup found.')
        const c = verifyBackup(join(dir, newest), passphrase)
        if (c.schema > SCHEMA_VERSION) throw new Error('The backup needs a newer version of the application.')
      } catch (err) {
        errors.push(`${dir}: ${(err as Error).message}`)
      }
    }
    return this.finish(actor, 'backup.restore_test', errors, errors.length ? {} : { restore_test_at: this.books.clock.now().toISOString() })
  }
}

/** Files SQLite keeps next to a database. Left behind, they would be applied to the restored one and damage it. */
const COMPANIONS = ['-wal', '-shm', '-journal']

/** Read-only, so a damaged file stays exactly as it was found. A locked database is an error, not damage. */
function isIntact(path: string): boolean {
  let db: DatabaseSync | null = null
  try {
    db = new DatabaseSync(path, { readOnly: true })
    return (db.prepare('PRAGMA quick_check(1)').get() as { quick_check: string }).quick_check === 'ok'
  } catch (err) {
    if (isDamage(err)) return false
    throw err
  } finally {
    db?.close()
  }
}

/**
 * Replace a database with a backup. Offline only. The current database is kept
 * next to it as a rollback copy; its path is returned. A damaged one is kept
 * unchanged, together with its companion files.
 */
export function restore(file: string, passphrase: string, target: string): { contents: Contents; previous: string | null; damaged: boolean } {
  return withDecrypted(file, passphrase, (path) => {
    const contents = inspect(path)
    if (contents.schema > SCHEMA_VERSION) throw new Error('This backup needs a newer version of the application.')
    mkdirSync(dirname(target), { recursive: true })
    const exists = existsSync(target)
    const damaged = exists && !isIntact(target)
    if (exists && !damaged) {
      // Merge the write-ahead log first, so the rollback copy is one complete file.
      const live = new DatabaseSync(target)
      try {
        live.exec('PRAGMA wal_checkpoint(TRUNCATE); PRAGMA journal_mode = DELETE;')
      } finally {
        live.close()
      }
    }
    const kept = `${target}.replaced-${Date.now()}`
    const moved: string[] = []
    try {
      for (const suffix of ['', ...COMPANIONS]) {
        if (!existsSync(target + suffix)) continue
        renameSync(target + suffix, kept + suffix)
        moved.push(suffix)
      }
      writeDurably(target, readFileSync(path))
    } catch (err) {
      // Put everything back as it was.
      for (const suffix of moved) renameSync(kept + suffix, target + suffix)
      throw err
    }
    return { contents, previous: exists ? kept : null, damaged }
  })
}

