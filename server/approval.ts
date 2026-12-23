import { audit, type Clock } from './core.ts'
import type { Db } from './db.ts'
import { invalid } from './errors.ts'
import type { Permission } from '../src/domain/permissions.ts'

/**
 * Real business entries stay locked until somebody records that the owner
 * approved the calculation rules and that the legal points were checked.
 * The server enforces this, so no screen or offline device can get around it.
 *
 * Raise RULES_VERSION whenever a calculation rule in docs/BUSINESS-VALIDATION.md
 * changes. An older approval then no longer counts and the lock returns.
 */
export const RULES_VERSION = 1

export const LOCKED_MESSAGE =
  'Real entries are locked until the business owner has approved the calculation rules and the legal requirements are checked. Nothing was saved.'

/** Everything that creates or changes money, accounts, terms or collateral. Customers, reports and settings stay open. */
const LOCKED: ReadonlySet<Permission> = new Set<Permission>([
  'accounts:write', 'accounts:close', 'terms:write', 'collateral:write', 'collateral:release', 'transactions:record',
  'transactions:reverse', 'collections:manage', 'cashbook:write', 'expenses:write',
])
export const needsApproval = (permission: Permission, path: string) => LOCKED.has(permission) || path === '/import/legacy'

interface Row { kind: 'granted' | 'withdrawn'; rules_version: number }

export function isApproved(db: Db): boolean {
  const last = db.get<Row>('SELECT kind, rules_version FROM owner_approvals ORDER BY seq DESC LIMIT 1')
  return last?.kind === 'granted' && last.rules_version === RULES_VERSION
}

export interface Approval { owner: string; ownerDate: string; adviser: string; adviserDate: string; document: string }

export function grantApproval(db: Db, clock: Clock, a: Approval): void {
  for (const [k, v] of Object.entries(a)) if (!v.trim()) throw invalid(`Not recorded: "${k}" is missing.`)
  for (const d of [a.ownerDate, a.adviserDate]) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || Number.isNaN(Date.parse(d)) || d > clock.today()) throw invalid('Not recorded: enter dates as YYYY-MM-DD, not in the future.')
  }
  write(db, clock, 'granted', a, `Rules version ${RULES_VERSION}. Owner: ${a.owner}, ${a.ownerDate}. Legal check: ${a.adviser}, ${a.adviserDate}. Document: ${a.document}`)
}

export function withdrawApproval(db: Db, clock: Clock, reason: string): void {
  if (!reason.trim()) throw invalid('Give a reason.')
  write(db, clock, 'withdrawn', { reason }, reason)
}

function write(db: Db, clock: Clock, kind: Row['kind'], details: object, change: string): void {
  db.tx(() => {
    db.insert('owner_approvals', { kind, rules_version: RULES_VERSION, details: JSON.stringify(details), created_at: clock.now().toISOString() })
    audit(db, clock, null, { action: `approval.${kind}`, entityType: 'settings', entityId: 'owner-approval', change })
  })
}
