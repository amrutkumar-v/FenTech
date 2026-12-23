import { createHash, randomUUID } from 'node:crypto'
import type { AuditEvent, User } from '@/domain/types'
import { fromPaise } from '../src/finance/engine.ts'
import type { Db } from './db.ts'
import { conflict } from './errors.ts'

/** Injected time, so tests can place "today" on any date. */
export class Clock {
  private readonly format: Intl.DateTimeFormat
  private readonly source: () => Date

  constructor(timeZone: string, source: () => Date = () => new Date()) {
    this.source = source
    this.format = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' })
  }

  /** The same time zone with another source of time. */
  at(source: () => Date): Clock {
    return new Clock(this.format.resolvedOptions().timeZone, source)
  }

  now(): Date {
    return this.source()
  }

  /** Business date (yyyy-MM-dd) in the configured time zone. */
  today(): string {
    return this.dateOf(this.now().toISOString())
  }

  dateOf(timestamp: string): string {
    return this.format.format(new Date(timestamp))
  }
}

export interface AuditInput {
  action: string
  entityType: string
  entityId: string
  reason?: string | null
  /** "before → after" where that helps a reviewer. */
  change?: string | null
}

interface AuditRow {
  seq: number
  id: string
  actor_id: string | null
  actor_name: string
  action: string
  entity_type: string
  entity_id: string
  at: string
  local_date: string
  reason: string | null
  change: string | null
  prev_hash: string
  hash: string
}

function auditHash(r: Omit<AuditRow, 'seq' | 'hash'>): string {
  return createHash('sha256')
    .update(
      JSON.stringify([
        r.prev_hash, r.id, r.actor_id, r.actor_name, r.action, r.entity_type, r.entity_id, r.at, r.local_date, r.reason, r.change,
      ]),
    )
    .digest('hex')
}

/** Append one audit event. Each event includes the previous hash, so edits made outside the app show up. */
export function audit(db: Db, clock: Clock, actor: User | null, input: AuditInput): void {
  const at = clock.now().toISOString()
  const row = {
    id: `aud_${randomUUID()}`,
    actor_id: actor?.id ?? null,
    actor_name: actor?.name ?? 'System',
    action: input.action,
    entity_type: input.entityType,
    entity_id: input.entityId,
    at,
    local_date: clock.dateOf(at),
    reason: input.reason?.trim() || null,
    change: input.change ?? null,
    prev_hash: db.get<{ hash: string }>('SELECT hash FROM audit_events ORDER BY seq DESC LIMIT 1')?.hash ?? '',
  }
  db.insert('audit_events', { ...row, hash: auditHash(row) })
}

/** The id of the first event that does not match the chain, or null. */
export function findBrokenAudit(db: Db): string | null {
  let prev = ''
  for (const row of db.all<AuditRow>('SELECT * FROM audit_events ORDER BY seq')) {
    if (row.prev_hash !== prev || auditHash(row) !== row.hash) return row.id
    prev = row.hash
  }
  return null
}

export function listAudit(
  db: Db,
  q: { page: number; pageSize: number; entityType?: string; actorId?: string; from?: string; to?: string },
): { items: AuditEvent[]; total: number } {
  const where: string[] = []
  const params: string[] = []
  const add = (sql: string, v?: string) => {
    if (v) {
      where.push(sql)
      params.push(v)
    }
  }
  add('entity_type = ?', q.entityType)
  add('actor_id = ?', q.actorId)
  add('local_date >= ?', q.from)
  add('local_date <= ?', q.to)
  const clause = where.length ? `WHERE ${where.join(' AND ')}` : ''
  const total = db.get<{ n: number }>(`SELECT count(*) n FROM audit_events ${clause}`, ...params)!.n
  const rows = db.all<AuditRow>(
    `SELECT * FROM audit_events ${clause} ORDER BY seq DESC LIMIT ? OFFSET ?`,
    ...params,
    q.pageSize,
    (q.page - 1) * q.pageSize,
  )
  return {
    total,
    items: rows.map((r) => ({
      id: r.id,
      actorId: r.actor_id ?? 'system',
      actorName: r.actor_name,
      action: r.action,
      entityType: r.entity_type,
      entityId: r.entity_id,
      timestamp: r.at,
      ...(r.reason ? { reason: r.reason } : {}),
      ...(r.change ? { beforeAfter: r.change } : {}),
    })),
  }
}

/* ------------------------------------------------------------------ */
/* Idempotency                                                         */
/* ------------------------------------------------------------------ */

function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical)
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value)
        .filter(([k, v]) => v !== undefined && k !== 'confirmDuplicate' && k !== '_forceResolution')
        .sort(([a], [b]) => (a < b ? -1 : 1))
        .map(([k, v]) => [k, canonical(v)]),
    )
  }
  return value
}

/**
 * Run `work` once per operation ID. A retry returns the first result; the same
 * ID with different content is refused instead of being dropped (BR-011).
 */
export function once<T>(
  db: Db,
  clock: Clock,
  op: { id: string; kind: string; payload: unknown },
  replay: (entityId: string) => T,
  work: () => { entityId: string; result: T },
): T {
  const hash = createHash('sha256').update(JSON.stringify(canonical(op.payload))).digest('hex')
  return db.tx(() => {
    const seen = db.get<{ kind: string; entity_id: string; request_hash: string }>('SELECT * FROM applied_ops WHERE op_id = ?', op.id)
    if (seen) {
      if (seen.kind !== op.kind || seen.request_hash !== hash) {
        throw conflict('This record ID was already used for different details. Nothing was changed. Start a new entry.')
      }
      return replay(seen.entity_id)
    }
    const { entityId, result } = work()
    db.insert('applied_ops', {
      op_id: op.id,
      kind: op.kind,
      entity_id: entityId,
      request_hash: hash,
      applied_at: clock.now().toISOString(),
    })
    return result
  })
}

/** Amount for a sentence, with Indian digit grouping. */
export const rupees = (v: string | number) => {
  const text = typeof v === 'number' ? fromPaise(v) : v
  const [whole, dec] = text.split('.') as [string, string]
  return `₹${new Intl.NumberFormat('en-IN').format(BigInt(whole))}${dec === '00' ? '' : `.${dec}`}`
}

/** 2026-10-13 → 13 Oct 2026, as on the screens. */
export function plainDate(iso: string): string {
  const [y, m, d] = iso.split('-')
  return `${d} ${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][Number(m) - 1]} ${y}`
}
