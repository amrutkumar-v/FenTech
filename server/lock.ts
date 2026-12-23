import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

/**
 * One server per database. The lock is an open SQLite transaction on a small
 * file next to it, so the operating system frees it when the process ends in
 * any way, also after a crash or power cut. Returns null when it is taken.
 * Keep the result for as long as the lock is needed.
 */
export function lockDatabase(dbPath: string): { release: () => void } | null {
  mkdirSync(dirname(dbPath), { recursive: true })
  const db = new DatabaseSync(`${dbPath}.running`, { timeout: 0 })
  try {
    db.exec('BEGIN EXCLUSIVE')
    return { release: () => db.close() }
  } catch (err) {
    db.close()
    if (/locked|busy/i.test((err as Error).message)) return null
    throw err
  }
}
