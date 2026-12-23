import { DatabaseSync, type SQLInputValue } from 'node:sqlite'
import { existsSync, mkdirSync } from 'node:fs'
import { dirname } from 'node:path'

/**
 * SQLite storage.
 *
 *  - All money is INTEGER paise.
 *  - Posted entries, terms, charges, receipts, settlements and audit events are
 *    append-only. Triggers reject UPDATE and DELETE, whatever the caller does.
 *  - WAL with synchronous=FULL: a committed entry survives a power cut, and an
 *    interrupted one disappears completely.
 */

const APPEND_ONLY = [
  'transactions',
  'agreements',
  'interest_charges',
  'receipts',
  'settlements',
  'expenses',
  'cash_openings',
  'cash_counts',
  'schedules',
  'schedule_lines',
  'audit_events',
]

const appendOnlyTriggers = APPEND_ONLY.map(
  (t) => `
  CREATE TRIGGER ${t}_no_update BEFORE UPDATE ON ${t} BEGIN SELECT RAISE(ABORT, '${t} is append-only'); END;
  CREATE TRIGGER ${t}_no_delete BEFORE DELETE ON ${t} BEGIN SELECT RAISE(ABORT, '${t} is append-only'); END;`,
).join('')

/** Each entry upgrades the schema by one version. Never edit a released entry; add a new one. */
const MIGRATIONS: string[] = [
  `
  CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL) STRICT;

  CREATE TABLE users (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    email TEXT NOT NULL COLLATE NOCASE UNIQUE,
    phone TEXT,
    role TEXT NOT NULL UNIQUE CHECK (role IN ('operator','admin')),
    password_hash TEXT NOT NULL,
    created_at TEXT NOT NULL
  ) STRICT;

  CREATE TABLE sessions (
    id TEXT PRIMARY KEY,
    token_hash TEXT NOT NULL UNIQUE,
    user_id TEXT NOT NULL REFERENCES users(id),
    device TEXT NOT NULL,
    created_at TEXT NOT NULL,
    last_seen_at TEXT NOT NULL,
    expires_at TEXT NOT NULL
  ) STRICT;

  CREATE TABLE login_failures (key TEXT NOT NULL, at INTEGER NOT NULL) STRICT;
  CREATE INDEX login_failures_key ON login_failures(key, at);

  CREATE TABLE photos (
    id TEXT PRIMARY KEY,
    file_name TEXT NOT NULL,
    content_type TEXT NOT NULL,
    size_bytes INTEGER NOT NULL,
    data BLOB NOT NULL,
    uploaded_at TEXT NOT NULL
  ) STRICT;

  CREATE TABLE customers (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL CHECK (length(trim(name)) > 0),
    phone TEXT NOT NULL CHECK (length(trim(phone)) > 0),
    phone_digits TEXT NOT NULL,
    address TEXT,
    notes TEXT,
    photo_id TEXT REFERENCES photos(id),
    status TEXT NOT NULL CHECK (status IN ('active','inactive')),
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  ) STRICT;
  CREATE INDEX customers_phone ON customers(phone_digits);

  CREATE TABLE accounts (
    id TEXT PRIMARY KEY,
    customer_id TEXT NOT NULL REFERENCES customers(id),
    finance_type TEXT NOT NULL CHECK (finance_type IN ('free_hand','gold','papers','property','other')),
    collateral_backed INTEGER NOT NULL CHECK (collateral_backed IN (0,1)),
    agreed_principal INTEGER NOT NULL CHECK (agreed_principal > 0),
    start_date TEXT NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('active','closed','cancelled')),
    closed_at TEXT,
    notes TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  ) STRICT;
  CREATE UNIQUE INDEX one_account_per_type ON accounts(customer_id, finance_type) WHERE status <> 'cancelled';

  CREATE TABLE agreements (
    id TEXT PRIMARY KEY,
    account_id TEXT NOT NULL REFERENCES accounts(id),
    version_no INTEGER NOT NULL,
    effective_from TEXT NOT NULL,
    principal INTEGER NOT NULL,
    interest_method TEXT NOT NULL CHECK (interest_method IN ('simple','compound','fixed_total','other','unspecified')),
    rate_value TEXT NOT NULL,
    rate_unit TEXT NOT NULL CHECK (rate_unit IN ('per_day','per_week','per_month','per_year','fixed')),
    repayment_frequency TEXT NOT NULL CHECK (repayment_frequency IN ('daily','weekly','monthly')),
    interest_policy TEXT,
    agreement_terms TEXT NOT NULL,
    changed_reason TEXT,
    user_id TEXT NOT NULL REFERENCES users(id),
    created_at TEXT NOT NULL,
    UNIQUE (account_id, version_no)
  ) STRICT;

  CREATE TABLE collaterals (
    id TEXT PRIMARY KEY,
    account_id TEXT NOT NULL REFERENCES accounts(id),
    description TEXT NOT NULL,
    reference TEXT,
    status TEXT NOT NULL CHECK (status IN ('held','released')),
    recorded_at TEXT NOT NULL,
    released_at TEXT,
    release_note TEXT,
    created_at TEXT NOT NULL
  ) STRICT;
  CREATE TABLE collateral_photos (
    collateral_id TEXT NOT NULL REFERENCES collaterals(id),
    photo_id TEXT NOT NULL REFERENCES photos(id),
    PRIMARY KEY (collateral_id, photo_id)
  ) STRICT;

  CREATE TABLE transactions (
    seq INTEGER PRIMARY KEY AUTOINCREMENT,
    id TEXT NOT NULL UNIQUE,
    account_id TEXT NOT NULL REFERENCES accounts(id),
    type TEXT NOT NULL CHECK (type IN ('disbursement','receipt','adjustment','reversal')),
    sign INTEGER NOT NULL CHECK (sign IN (1,-1)),
    amount INTEGER NOT NULL CHECK (amount > 0),
    principal INTEGER NOT NULL CHECK (principal >= 0),
    interest INTEGER NOT NULL CHECK (interest >= 0),
    other INTEGER NOT NULL CHECK (other >= 0),
    date TEXT NOT NULL,
    method TEXT NOT NULL CHECK (method IN ('cash','upi','bank_transfer','other','non_cash')),
    reference TEXT,
    notes TEXT,
    reversal_of TEXT UNIQUE REFERENCES transactions(id),
    reversal_reason TEXT,
    actor_id TEXT NOT NULL REFERENCES users(id),
    created_at TEXT NOT NULL,
    CHECK (amount = principal + interest + other),
    CHECK ((type = 'reversal') = (reversal_of IS NOT NULL)),
    CHECK (type <> 'disbursement' OR sign = 1),
    CHECK (type <> 'receipt' OR sign = -1),
    CHECK (type <> 'adjustment' OR (sign = 1 AND method = 'non_cash' AND principal = 0))
  ) STRICT;
  CREATE INDEX transactions_account ON transactions(account_id, date);
  CREATE INDEX transactions_date ON transactions(date);

  CREATE TABLE interest_charges (
    transaction_id TEXT PRIMARY KEY REFERENCES transactions(id),
    account_id TEXT NOT NULL REFERENCES accounts(id),
    period_from TEXT NOT NULL,
    period_to TEXT NOT NULL,
    breakdown TEXT NOT NULL
  ) STRICT;

  CREATE TABLE receipts (
    seq INTEGER PRIMARY KEY AUTOINCREMENT,
    receipt_no TEXT NOT NULL UNIQUE,
    transaction_id TEXT NOT NULL UNIQUE REFERENCES transactions(id),
    snapshot TEXT NOT NULL,
    issued_at TEXT NOT NULL
  ) STRICT;

  CREATE TABLE schedules (
    seq INTEGER PRIMARY KEY AUTOINCREMENT,
    id TEXT NOT NULL UNIQUE,
    account_id TEXT NOT NULL REFERENCES accounts(id),
    version_no INTEGER NOT NULL,
    after_txn_seq INTEGER NOT NULL,
    reason TEXT NOT NULL,
    user_id TEXT NOT NULL REFERENCES users(id),
    created_at TEXT NOT NULL,
    UNIQUE (account_id, version_no)
  ) STRICT;
  CREATE TABLE schedule_lines (
    id TEXT PRIMARY KEY,
    schedule_id TEXT NOT NULL REFERENCES schedules(id),
    due_date TEXT NOT NULL,
    principal INTEGER NOT NULL CHECK (principal >= 0),
    interest INTEGER NOT NULL CHECK (interest >= 0),
    other INTEGER NOT NULL CHECK (other >= 0),
    CHECK (principal + interest + other > 0)
  ) STRICT;
  CREATE INDEX schedule_lines_schedule ON schedule_lines(schedule_id, due_date);
  CREATE TABLE follow_ups (
    line_id TEXT PRIMARY KEY REFERENCES schedule_lines(id),
    done INTEGER NOT NULL,
    note TEXT,
    updated_at TEXT NOT NULL
  ) STRICT;

  CREATE TABLE expenses (
    seq INTEGER PRIMARY KEY AUTOINCREMENT,
    id TEXT NOT NULL UNIQUE,
    date TEXT NOT NULL,
    amount INTEGER NOT NULL CHECK (amount > 0),
    category TEXT NOT NULL,
    method TEXT NOT NULL CHECK (method IN ('cash','upi','bank_transfer','other')),
    notes TEXT,
    photo_id TEXT REFERENCES photos(id),
    sign INTEGER NOT NULL CHECK (sign IN (1,-1)),
    reversal_of TEXT UNIQUE REFERENCES expenses(id),
    reversal_reason TEXT,
    actor_id TEXT NOT NULL REFERENCES users(id),
    created_at TEXT NOT NULL,
    CHECK ((sign = -1) = (reversal_of IS NOT NULL))
  ) STRICT;
  CREATE INDEX expenses_date ON expenses(date);

  -- The newest row for a date is the current one; earlier rows stay on record.
  CREATE TABLE cash_openings (
    seq INTEGER PRIMARY KEY AUTOINCREMENT, date TEXT NOT NULL, amount INTEGER NOT NULL CHECK (amount >= 0),
    note TEXT, actor_id TEXT NOT NULL REFERENCES users(id), created_at TEXT NOT NULL
  ) STRICT;
  CREATE INDEX cash_openings_date ON cash_openings(date);
  CREATE TABLE cash_counts (
    seq INTEGER PRIMARY KEY AUTOINCREMENT, date TEXT NOT NULL, amount INTEGER NOT NULL CHECK (amount >= 0),
    note TEXT, actor_id TEXT NOT NULL REFERENCES users(id), created_at TEXT NOT NULL
  ) STRICT;
  CREATE INDEX cash_counts_date ON cash_counts(date);

  CREATE TABLE settlements (
    account_id TEXT PRIMARY KEY REFERENCES accounts(id),
    closed_at TEXT NOT NULL,
    actor_id TEXT NOT NULL REFERENCES users(id),
    statement TEXT NOT NULL
  ) STRICT;

  -- Idempotency: one row per client operation, with a hash of what was sent.
  CREATE TABLE applied_ops (
    op_id TEXT PRIMARY KEY, kind TEXT NOT NULL, entity_id TEXT NOT NULL,
    request_hash TEXT NOT NULL, applied_at TEXT NOT NULL
  ) STRICT;

  CREATE TABLE audit_events (
    seq INTEGER PRIMARY KEY AUTOINCREMENT,
    id TEXT NOT NULL UNIQUE,
    actor_id TEXT, actor_name TEXT NOT NULL,
    action TEXT NOT NULL, entity_type TEXT NOT NULL, entity_id TEXT NOT NULL,
    at TEXT NOT NULL, local_date TEXT NOT NULL,
    reason TEXT, change TEXT,
    prev_hash TEXT NOT NULL, hash TEXT NOT NULL
  ) STRICT;
  CREATE INDEX audit_entity ON audit_events(entity_type, entity_id);
  CREATE INDEX audit_date ON audit_events(local_date);

  -- One row per ledger entry with everything a list or report needs.
  -- "kind" is what the entry is about: a reversed payment counts as a payment.
  CREATE VIEW entries AS
    SELECT t.*, COALESCE(o.type, t.type) AS kind, r.id AS reversed_by,
           a.customer_id, a.finance_type, c.name AS customer_name, u.name AS actor_name,
           rc.receipt_no, ic.period_from, ic.period_to
    FROM transactions t
    JOIN accounts a ON a.id = t.account_id
    JOIN customers c ON c.id = a.customer_id
    JOIN users u ON u.id = t.actor_id
    JOIN receipts rc ON rc.transaction_id = t.id
    LEFT JOIN transactions o ON o.id = t.reversal_of
    LEFT JOIN transactions r ON r.reversal_of = t.id
    LEFT JOIN interest_charges ic ON ic.transaction_id = t.id;

  CREATE TRIGGER customers_no_delete BEFORE DELETE ON customers BEGIN SELECT RAISE(ABORT, 'customers cannot be deleted'); END;
  CREATE TRIGGER accounts_no_delete BEFORE DELETE ON accounts BEGIN SELECT RAISE(ABORT, 'accounts cannot be deleted'); END;
  CREATE TRIGGER accounts_stay_closed BEFORE UPDATE ON accounts WHEN OLD.status <> 'active'
    BEGIN SELECT RAISE(ABORT, 'a closed account cannot be changed'); END;
  CREATE TRIGGER collaterals_no_delete BEFORE DELETE ON collaterals BEGIN SELECT RAISE(ABORT, 'collateral cannot be deleted'); END;
  CREATE TRIGGER transactions_open_account BEFORE INSERT ON transactions
    WHEN (SELECT status FROM accounts WHERE id = NEW.account_id) <> 'active'
    BEGIN SELECT RAISE(ABORT, 'the account is closed'); END;
  ${appendOnlyTriggers}
  `,
  `
  -- The newest row counts. See server/approval.ts.
  CREATE TABLE owner_approvals (
    seq INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT NOT NULL CHECK (kind IN ('granted','withdrawn')),
    rules_version INTEGER NOT NULL, details TEXT NOT NULL, created_at TEXT NOT NULL
  ) STRICT;
  CREATE TRIGGER owner_approvals_no_update BEFORE UPDATE ON owner_approvals BEGIN SELECT RAISE(ABORT, 'owner_approvals is append-only'); END;
  CREATE TRIGGER owner_approvals_no_delete BEFORE DELETE ON owner_approvals BEGIN SELECT RAISE(ABORT, 'owner_approvals is append-only'); END;
  `,
]

export const SCHEMA_VERSION = MIGRATIONS.length

export type Row = Record<string, SQLInputValue>

export class Db {
  readonly path: string
  private readonly raw: DatabaseSync
  private depth = 0

  constructor(path: string) {
    if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true })
    const existed = path !== ':memory:' && existsSync(path)
    this.path = path
    this.raw = new DatabaseSync(path, { timeout: 5000 })
    this.raw.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = FULL; PRAGMA foreign_keys = ON;')
    this.migrate(existed)
  }

  private migrate(existed: boolean): void {
    const current = Number(this.get<{ user_version: number }>('PRAGMA user_version')!.user_version)
    if (current > SCHEMA_VERSION) {
      this.raw.close()
      throw new Error(
        `This database (schema ${current}) was written by a newer version of the application (supports ${SCHEMA_VERSION}). Update the application first.`,
      )
    }
    if (current === SCHEMA_VERSION) return
    if (existed && current > 0) {
      // Rollback point: a complete copy next to the database, taken before any change.
      this.raw.prepare('VACUUM INTO ?').run(`${this.path}.before-v${SCHEMA_VERSION}-${Date.now()}`)
    }
    this.tx(() => {
      for (let v = current; v < SCHEMA_VERSION; v += 1) this.raw.exec(MIGRATIONS[v]!)
      this.raw.exec(`PRAGMA user_version = ${SCHEMA_VERSION}`)
    })
  }

  get<T>(sql: string, ...params: SQLInputValue[]): T | undefined {
    return this.raw.prepare(sql).get(...params) as T | undefined
  }

  all<T>(sql: string, ...params: SQLInputValue[]): T[] {
    return this.raw.prepare(sql).all(...params) as T[]
  }

  run(sql: string, ...params: SQLInputValue[]): number {
    return Number(this.raw.prepare(sql).run(...params).changes)
  }

  insert(table: string, row: Row): void {
    const keys = Object.keys(row)
    this.run(
      `INSERT INTO ${table} (${keys.join(',')}) VALUES (${keys.map(() => '?').join(',')})`,
      ...keys.map((k) => row[k]!),
    )
  }

  /** All or nothing. Nested calls use savepoints, so an inner failure can be caught safely. */
  tx<T>(work: () => T): T {
    const level = this.depth
    const name = `s${level}`
    this.raw.exec(level === 0 ? 'BEGIN IMMEDIATE' : `SAVEPOINT ${name}`)
    this.depth = level + 1
    try {
      const result = work()
      this.raw.exec(level === 0 ? 'COMMIT' : `RELEASE ${name}`)
      return result
    } catch (err) {
      // SQLite may already have rolled back by itself (for example, disk full).
      if (this.raw.isTransaction) this.raw.exec(level === 0 ? 'ROLLBACK' : `ROLLBACK TO ${name}; RELEASE ${name}`)
      throw err
    } finally {
      this.depth = level
    }
  }

  close(): void {
    this.raw.close()
  }
}
