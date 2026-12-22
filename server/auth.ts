import { createHash, randomBytes, randomUUID, scryptSync, timingSafeEqual } from 'node:crypto'
import type { DeviceSession, User, UserRole } from '@/domain/types'
import type { Db } from './db.ts'
import { AppError, invalid, notFound, unauthorized } from './errors.ts'
import { audit, type Clock } from './core.ts'

const N = 32_768
const WINDOW_MS = 15 * 60_000
const MAX_PER_EMAIL = 5
const MAX_PER_ADDRESS = 30

function derive(password: string, salt: Buffer, n: number): Buffer {
  return scryptSync(password.normalize('NFKC'), salt, 32, { N: n, r: 8, p: 1, maxmem: 128 * 1024 * 1024 })
}

export function hashPassword(password: string): string {
  const salt = randomBytes(16)
  return `scrypt$${N}$${salt.toString('base64')}$${derive(password, salt, N).toString('base64')}`
}

export function verifyPassword(password: string, stored: string): boolean {
  const [, n, salt, hash] = stored.split('$')
  const expected = Buffer.from(hash!, 'base64')
  return timingSafeEqual(derive(password, Buffer.from(salt!, 'base64'), Number(n)), expected)
}

export function checkPasswordStrength(password: string): void {
  if (password.length < 10) {
    throw invalid('Use at least 10 characters for the password.', { newPassword: 'At least 10 characters' })
  }
  if (password.length > 200) throw invalid('The password is too long.')
  if (/^(.)\1+$/.test(password) || /^(0123456789|1234567890|password\d*)$/i.test(password)) {
    throw invalid('This password is too easy to guess.', { newPassword: 'Too easy to guess' })
  }
}

const sha256 = (s: string) => createHash('sha256').update(s).digest('hex')

interface UserRow {
  id: string
  name: string
  email: string
  phone: string | null
  role: UserRole
  password_hash: string
}

const toUser = (r: UserRow): User => ({
  id: r.id,
  name: r.name,
  email: r.email,
  role: r.role,
  ...(r.phone ? { phone: r.phone } : {}),
})

export interface ActiveSession {
  sessionId: string
  user: User
  expiresAt: string
}

/** Accounts, passwords and device sessions. Tokens are stored only as hashes. */
export class Auth {
  private readonly db: Db
  private readonly clock: Clock
  private readonly idleMs: number
  private readonly maxMs: number
  /** Compared for unknown emails, so timing does not reveal which emails exist. */
  private readonly decoy = hashPassword(randomUUID())

  constructor(db: Db, clock: Clock, idleHours: number, maxDays: number) {
    this.db = db
    this.clock = clock
    this.idleMs = idleHours * 3_600_000
    this.maxMs = maxDays * 86_400_000
  }

  userCount(): number {
    return this.db.get<{ n: number }>('SELECT count(*) n FROM users')!.n
  }

  users(): User[] {
    return this.db.all<UserRow>('SELECT * FROM users ORDER BY role DESC').map(toUser)
  }

  /** Command line only. The unique role column limits the system to two people. */
  createUser(input: { id?: string; name: string; email: string; phone?: string; role: UserRole; password: string }): User {
    checkPasswordStrength(input.password)
    if (!input.name.trim() || !/^[^@\s]+@[^@\s]+$/.test(input.email)) throw invalid('A name and a valid email are required.')
    if (this.db.get('SELECT 1 FROM users WHERE role = ? OR email = ?', input.role, input.email.trim())) {
      throw invalid(`An account for the role "${input.role}" or this email already exists.`)
    }
    const id = input.id ?? `usr_${randomUUID()}`
    this.db.tx(() => {
      this.db.insert('users', {
        id,
        name: input.name.trim(),
        email: input.email.trim(),
        phone: input.phone?.trim() || null,
        role: input.role,
        password_hash: hashPassword(input.password),
        created_at: this.clock.now().toISOString(),
      })
      audit(this.db, this.clock, null, { action: 'user.create', entityType: 'user', entityId: id, change: input.role })
    })
    return this.users().find((u) => u.id === id)!
  }

  private failures(key: string, now: number): number {
    return this.db.get<{ n: number }>('SELECT count(*) n FROM login_failures WHERE key = ? AND at > ?', key, now - WINDOW_MS)!.n
  }

  login(email: string, password: string, device: string, address: string): { token: string; session: ActiveSession } {
    const now = this.clock.now().getTime()
    const keys = [`email:${email.trim().toLowerCase()}`, `address:${address}`] as const
    if (this.failures(keys[0], now) >= MAX_PER_EMAIL || this.failures(keys[1], now) >= MAX_PER_ADDRESS) {
      throw new AppError(429, 'Too many failed sign-in attempts. Wait 15 minutes and try again.')
    }
    const row = this.db.get<UserRow>('SELECT * FROM users WHERE email = ?', email.trim())
    const ok = verifyPassword(password, row?.password_hash ?? this.decoy)
    if (!row || !ok) {
      this.db.tx(() => {
        this.db.run('DELETE FROM login_failures WHERE at <= ?', now - WINDOW_MS)
        for (const k of keys) this.db.run('INSERT INTO login_failures VALUES (?, ?)', k, now)
        audit(this.db, this.clock, null, {
          action: 'login.failed',
          entityType: 'user',
          entityId: row?.id ?? 'unknown',
        })
      })
      throw unauthorized('Invalid email or password.')
    }
    const token = randomBytes(32).toString('base64url')
    const user = toUser(row)
    const id = `ses_${randomUUID()}`
    const expiresAt = new Date(now + this.maxMs).toISOString()
    this.db.tx(() => {
      this.db.run('DELETE FROM login_failures WHERE key = ?', keys[0])
      this.db.run('DELETE FROM sessions WHERE expires_at <= ?', new Date(now).toISOString())
      this.db.insert('sessions', {
        id,
        token_hash: sha256(token),
        user_id: row.id,
        device: device.slice(0, 200),
        created_at: new Date(now).toISOString(),
        last_seen_at: new Date(now).toISOString(),
        expires_at: expiresAt,
      })
      audit(this.db, this.clock, user, { action: 'login', entityType: 'user', entityId: row.id })
    })
    return { token, session: { sessionId: id, user, expiresAt } }
  }

  authenticate(token: string | null): ActiveSession {
    if (!token) throw unauthorized('Please sign in.')
    const now = this.clock.now().getTime()
    const s = this.db.get<{ id: string; user_id: string; last_seen_at: string; expires_at: string }>(
      'SELECT * FROM sessions WHERE token_hash = ?',
      sha256(token),
    )
    if (!s) throw unauthorized()
    const seen = Date.parse(s.last_seen_at)
    if (now >= Date.parse(s.expires_at) || now - seen > this.idleMs) {
      this.db.run('DELETE FROM sessions WHERE id = ?', s.id)
      throw unauthorized()
    }
    if (now - seen > 60_000) {
      this.db.run('UPDATE sessions SET last_seen_at = ? WHERE id = ?', new Date(now).toISOString(), s.id)
    }
    const row = this.db.get<UserRow>('SELECT * FROM users WHERE id = ?', s.user_id)!
    return { sessionId: s.id, user: toUser(row), expiresAt: s.expires_at }
  }

  logout(session: ActiveSession): void {
    this.db.run('DELETE FROM sessions WHERE id = ?', session.sessionId)
  }

  /** The administrator sees every device (SEC-003); the operator sees their own. */
  sessions(current: ActiveSession): DeviceSession[] {
    const rows = this.db.all<Record<string, string>>(
      `SELECT s.*, u.name user_name FROM sessions s JOIN users u ON u.id = s.user_id
       WHERE s.expires_at > ? ORDER BY s.last_seen_at DESC`,
      this.clock.now().toISOString(),
    )
    return rows
      .filter((r) => current.user.role === 'admin' || r.user_id === current.user.id)
      .map((r) => ({
        id: r.id!,
        userId: r.user_id!,
        userName: r.user_name!,
        device: r.device!,
        createdAt: r.created_at!,
        lastSeenAt: r.last_seen_at!,
        current: r.id === current.sessionId,
      }))
  }

  revoke(current: ActiveSession, id: string): void {
    const target = this.sessions(current).find((s) => s.id === id)
    if (!target) throw notFound('Session')
    this.db.tx(() => {
      this.db.run('DELETE FROM sessions WHERE id = ?', id)
      audit(this.db, this.clock, current.user, { action: 'session.revoke', entityType: 'user', entityId: target.userId, change: target.device })
    })
  }

  revokeOthers(current: ActiveSession): void {
    this.db.tx(() => {
      for (const s of this.sessions(current)) {
        if (!s.current) this.db.run('DELETE FROM sessions WHERE id = ?', s.id)
      }
      audit(this.db, this.clock, current.user, { action: 'session.revoke_others', entityType: 'user', entityId: current.user.id })
    })
  }

  changePassword(current: ActiveSession, currentPassword: string, newPassword: string): void {
    const row = this.db.get<UserRow>('SELECT * FROM users WHERE id = ?', current.user.id)!
    if (!verifyPassword(currentPassword, row.password_hash)) {
      throw invalid('The current password is not correct.', { currentPassword: 'Not correct' })
    }
    checkPasswordStrength(newPassword)
    this.setPassword(row.id, newPassword, current)
  }

  /** Also used by the command line for a forgotten password. Signs out every other device of the user. */
  setPassword(userId: string, password: string, current: ActiveSession | null): void {
    checkPasswordStrength(password)
    this.db.tx(() => {
      this.db.run('UPDATE users SET password_hash = ? WHERE id = ?', hashPassword(password), userId)
      this.db.run('DELETE FROM sessions WHERE user_id = ? AND id <> ?', userId, current?.sessionId ?? '')
      audit(this.db, this.clock, current?.user ?? null, { action: 'user.password_change', entityType: 'user', entityId: userId })
    })
  }
}
