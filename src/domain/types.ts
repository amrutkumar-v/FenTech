/**
 * Core domain types for the Finance Management System.
 *
 * Money is represented as a decimal STRING end-to-end (never JS number) to
 * satisfy SRS INT-004 (safe decimal arithmetic). All arithmetic goes through
 * decimal.js (see lib/money.ts).
 *
 * Business dates are 'yyyy-MM-dd'; timestamps are ISO-8601 UTC strings.
 */

export type Money = string

export type ISODate = string // yyyy-MM-dd
export type ISODateTime = string // ISO-8601

export type FinanceType = 'free_hand' | 'gold' | 'papers' | 'property' | 'other'

/**
 * Account lifecycle statuses (SRS ACC-006). 'settled' means dues are cleared
 * but the record is retained; 'closed' is the final archived state after a
 * confirmed settlement (ACC-007/009).
 */
export type AccountStatus =
  | 'active'
  | 'overdue'
  | 'settled'
  | 'closed'
  | 'cancelled'

export type RepaymentFrequency = 'daily' | 'weekly' | 'monthly'

/**
 * Explicit rate unit required by INT-003. No conversion is performed by the
 * frontend; the unit is stored exactly as agreed (OD-002 TBD).
 */
export type RateUnit = 'per_day' | 'per_week' | 'per_month' | 'per_year' | 'fixed'

/**
 * Interest method is free-text-with-known-options. The set of actually
 * supported formulas is an open business decision (OD-001 TBD); the frontend
 * NEVER computes accrued interest — it only stores and displays what the
 * operator/backend provides.
 */
export type InterestMethod =
  | 'simple'
  | 'compound'
  | 'fixed_total'
  | 'other'
  | 'unspecified'

/** 'non_cash' marks charges posted to a ledger without any money moving. */
export type PaymentMethod = 'cash' | 'upi' | 'bank_transfer' | 'other' | 'non_cash'

export type TransactionType =
  | 'disbursement'
  | 'receipt'
  | 'adjustment'
  | 'reversal'

/**
 * Payment allocation components (OD-004 TBD for the definitive list).
 * Allocation is always MANUAL (PAY-005); the frontend never auto-assigns a
 * priority order.
 */
export type AllocationComponent = 'principal' | 'interest' | 'other'

/**
 * How a simple-interest agreement is calculated. Every choice is recorded per
 * agreement version and must be confirmed with the business owner (OD-001,
 * OD-003, OD-007). There are deliberately no defaults (INT-006).
 */
export interface InterestPolicy {
  /** Charge on the principal first agreed, or on the principal still owed. */
  basis: 'original_principal' | 'outstanding_principal'
  /** What happens to a period that is not complete yet. */
  partialPeriod: 'completed_only' | 'pro_rata_days' | 'full_period'
  rounding: RoundingRule
}

export type RoundingRule = 'nearest_paisa' | 'nearest_rupee' | 'rupee_up' | 'rupee_down'

export interface InterestCalculationLine {
  versionNo: number
  from: ISODate
  /** Exclusive end date. */
  to: ISODate
  principal: Money
  periods: string
  rate: string
  /** Exact amount before the single final rounding. */
  interest: string
}

/** Calculated, not yet posted. Nothing is owed until the operator posts it. */
export interface InterestCalculation {
  configured: boolean
  asOf: ISODate
  from: ISODate | null
  to: ISODate | null
  amount: Money
  lines: InterestCalculationLine[]
  notes: string[]
}

export type SyncState = 'synced' | 'pending' | 'syncing' | 'failed' | 'conflict'

export type CollateralStatus = 'held' | 'released'

export type ExpenseCategory =
  | 'rent'
  | 'salary'
  | 'travel'
  | 'supplies'
  | 'utilities'
  | 'fuel'
  | 'food'
  | 'maintenance'
  | 'other'

export type UserRole = 'operator' | 'admin'

/* ------------------------------------------------------------------ */
/* Entities (SRS §5)                                                   */
/* ------------------------------------------------------------------ */

export interface User {
  id: string
  name: string
  role: UserRole
  phone?: string
  email?: string
}

export interface Session {
  user: User
  expiresAt: ISODateTime
}

export interface PhotoRef {
  id: string
  /** Local object URL or remote URL. Remote only after sync. */
  url: string
  fileName: string
  contentType: string
  sizeBytes: number
  uploadedAt: ISODateTime
  /** true until the binary has been accepted by the server */
  pendingSync: boolean
}

export interface Customer {
  id: string
  name: string
  /** Father or guardian. Tells two people with the same name apart. */
  fatherName?: string
  phone: string
  photo?: PhotoRef
  address?: string
  notes?: string
  status: 'active' | 'inactive'
  createdAt: ISODateTime
  updatedAt: ISODateTime
  syncState: SyncState
}

export interface AllocationLine {
  component: AllocationComponent
  amount: Money
}

/**
 * Agreement terms version (SRS ACC-008, INT-005). Terms changes create a NEW
 * version with effectiveFrom — they never rewrite history.
 */
export interface AgreementVersion {
  id: string
  accountId: string
  versionNo: number
  effectiveFrom: ISODate
  /** null while still current */
  effectiveTo: ISODate | null
  principalAmount: Money
  interestMethod: InterestMethod
  rateValue: string
  rateUnit: RateUnit
  repaymentFrequency: RepaymentFrequency
  /** Confirmed calculation rules, or null when interest is entered manually. */
  interestPolicy: InterestPolicy | null
  /** Free-text agreement notes exactly as written on paper, if any. */
  agreementTerms: string
  changedReason?: string
  authorizingUserId: string
  createdAt: ISODateTime
}

export interface FinanceAccount {
  id: string
  customerId: string
  financeType: FinanceType
  /** Collateral-backed flag (COL-001). Free Hand is never collateral-backed. */
  collateralBacked: boolean
  disbursedAmount: Money
  startDate: ISODate
  status: AccountStatus
  currentTerms: AgreementVersion
  notes?: string
  closedAt?: ISODate
  createdAt: ISODateTime
  updatedAt: ISODateTime
  syncState: SyncState
}

export interface OutstandingBreakdown {
  principal: Money
  interest: Money
  other: Money
  total: Money
  /** Interest received before any matching interest was charged. Never offsets the total. */
  unmatchedInterest: Money
  unmatchedOther: Money
}

export interface Collateral {
  id: string
  accountId: string
  customerId: string
  description: string
  reference?: string
  photos: PhotoRef[]
  status: CollateralStatus
  recordedAt: ISODate
  releasedAt?: ISODate
  releaseNote?: string
  createdAt: ISODateTime
  syncState: SyncState
}

export interface Transaction {
  id: string
  /** Idempotency key assigned client-side before any network call (BR-011). */
  idempotencyKey: string
  customerId: string
  accountId: string
  type: TransactionType
  amount: Money
  date: ISODate
  datetime: ISODateTime
  method: PaymentMethod
  reference?: string
  notes?: string
  allocation: AllocationLine[]
  /** Signed change this entry makes to each balance. */
  effect: { principal: Money; interest: Money; other: Money }
  receiptNo: string
  customerName: string
  financeType: FinanceType
  /** Period covered, for interest charges posted from a calculation. */
  chargePeriod?: { from: ISODate; to: ISODate }
  actorId: string
  actorName: string
  syncState: SyncState
  /** For reversals: the original transaction that is being corrected (PAY-008). */
  reversalOfId?: string
  reversalReason?: string
  /** Set when this transaction was itself reversed. */
  reversedById?: string
  createdAt: ISODateTime
}

export type DueStatus =
  | 'due_today'
  | 'upcoming'
  | 'partially_paid'
  | 'paid'
  | 'overdue'

export interface Expense {
  id: string
  idempotencyKey: string
  date: ISODate
  amount: Money
  category: ExpenseCategory
  method: PaymentMethod
  notes?: string
  attachment?: PhotoRef
  /** Set on a correction entry: the expense it cancels. */
  reversalOfId?: string
  reversalReason?: string
  /** Set when a correction cancelled this expense. */
  reversedById?: string
  actorId: string
  actorName: string
  syncState: SyncState
  createdAt: ISODateTime
}

export interface CashMovement {
  id: string
  date: ISODate
  kind: 'opening' | 'cash_in' | 'cash_out' | 'correction_in' | 'correction_out'
  amount: Money
  note?: string
  linkedTransactionId?: string
  createdAt: ISODateTime
}

export interface CashbookDay {
  date: ISODate
  openingCash: Money
  cashReceived: Money
  cashDisbursed: Money
  expensesPaidInCash: Money
  otherMovements: Money
  expectedClosingCash: Money
  actualCountedCash: Money | null
  difference: Money | null
  countedAt?: ISODateTime
  note?: string
  /** False until an opening balance has been entered on or before this date. */
  openingRecorded: boolean
  movements: CashMovement[]
}

export interface Receipt {
  receiptNo: string
  transactionId: string
  generatedAt: ISODateTime
  businessName: string
  businessContact?: string
  customerName: string
  customerPhone: string
  accountLabel: string
  financeType: FinanceType
  type: TransactionType
  amount: Money
  method: PaymentMethod
  reference?: string
  date: ISODate
  allocation: AllocationLine[]
  remainingOutstanding?: OutstandingBreakdown
  actorName: string
  notes?: string
  reversalOfReceiptNo?: string
  reversalReason?: string
  reversedByReceiptNo?: string
}

export interface AuditEvent {
  id: string
  actorId: string
  actorName: string
  action: string
  entityType: string
  entityId: string
  timestamp: ISODateTime
  reason?: string
  beforeAfter?: string
}

export interface BackupStatus {
  lastBackupAt: ISODateTime | null
  lastBackupResult: 'success' | 'failed' | 'never' | null
  destination: string | null
  lastRestoreTestAt: ISODateTime | null
  unresolvedErrors: string[]
  /** False until a backup passphrase is configured on the server. */
  configured: boolean
  files: { name: string; sizeBytes: number; createdAt: ISODateTime }[]
}

export interface DeviceSession {
  id: string
  userId: string
  userName: string
  device: string
  createdAt: ISODateTime
  lastSeenAt: ISODateTime
  current: boolean
}

export interface BusinessProfile {
  businessName: string
  businessContact: string
}

export interface AppMeta {
  demo: boolean
  /** Real entries are refused until the owner's approval is recorded. */
  locked: boolean
  setupRequired: boolean
  /** Published sign-in details of the demonstration. Never sent by a real installation. */
  /** An extra line for the demonstration banner, set by the hosted demonstration. */
  notice?: string
  /** Visitors share the sign-ins, so passwords and devices cannot be managed. */
  shared?: boolean
  demoLogins?: { name: string; email: string; password: string }[]
}

export interface IntegrityReport {
  checkedAt: ISODateTime
  ok: boolean
  checks: { name: string; ok: boolean; detail: string }[]
}

/* ------------------------------------------------------------------ */
/* Aggregates / report DTOs                                            */
/* ------------------------------------------------------------------ */

/** One loan on the collection screen. */
export interface CollectionRow {
  accountId: string
  customerId: string
  customerName: string
  customerPhone: string
  fatherName?: string
  photo?: PhotoRef
  financeType: FinanceType
  frequency: RepaymentFrequency
  outstanding: OutstandingBreakdown
  receivedTotal: Money
  /** Unpaid instalments up to and including today. */
  dueNow: Money
  overdueDays: number
  paidToday: Money
  next: { scheduleItemId: string; dueDate: ISODate; amount: Money; followUpDone: boolean; followUpNote?: string } | null
  paidCount: number
  count: number
  lastDueDate: ISODate | null
  /** The instalments say how a payment is split, so only the amount has to be entered. */
  simple: boolean
  /** Still open, oldest first. */
  open: { principal: Money; interest: Money; other: Money }[]
}

export interface CollectionList {
  today: ISODate
  /** Less corrections made today. */
  collectedToday: Money
  rows: CollectionRow[]
}

export interface AccountSummary extends FinanceAccount {
  customerName: string
  customerPhone: string
  outstanding: OutstandingBreakdown
  disbursedTotal: Money
  receivedTotal: Money
  /** Interest calculated from confirmed rules but not posted; null when not configured. */
  unpostedInterest: Money | null
  /** True once at least one ledger entry exists. */
  hasEntries: boolean
  lastPaymentDate: ISODate | null
  nextDueDate: ISODate | null
  overdueDays: number
}

export interface CustomerSummary extends Customer {
  accounts: AccountSummary[]
  totalOutstanding: OutstandingBreakdown
  activeAccountCount: number
}

export interface CustomerDetail extends CustomerSummary {
  transactions: Transaction[]
  collaterals: Collateral[]
  scheduleItems: DueItem[]
}

export interface DueItem {
  scheduleItemId: string
  accountId: string
  customerId: string
  customerName: string
  customerPhone: string
  accountLabel: string
  financeType: FinanceType
  dueDate: ISODate
  expectedAmount: Money
  paidAmount: Money
  balanceAmount: Money
  status: DueStatus
  overdueDays: number
  lastPaymentDate: ISODate | null
  followUpDone: boolean
  followUpNote?: string
  /** Position in the current schedule, starting at 1. */
  instalmentNo: number
  instalmentCount: number
  expected: { principal: Money; interest: Money; other: Money }
  freshness: 'confirmed' | 'provisional'
}

/* ------------------------------------------------------------------ */
/* Reports (SRS §4) — every total derives from recorded transactions.  */
/* ------------------------------------------------------------------ */

export interface DateRange {
  from: ISODate
  to: ISODate
}

export type ReportPeriod =
  | 'today'
  | 'this_week'
  | 'this_month'
  | 'last_month'
  | 'this_year'
  | 'custom'

export interface MethodTotals {
  cash: Money
  upi: Money
  bankTransfer: Money
  other: Money
  total: Money
}

export interface DailyActivityReport {
  range: DateRange
  generatedAt: ISODateTime
  disbursements: { count: number; totals: MethodTotals }
  receipts: { count: number; totals: MethodTotals }
  expenses: { count: number; totals: MethodTotals }
  newAccounts: number
  closedAccounts: number
  dueTodayCount: number
  overdueCount: number
  openingCash: Money
  expectedClosingCash: Money
  cashReceived: Money
  cashDisbursed: Money
  /** Net effect of cash corrections and re-entered opening balances. */
  otherCashMovements: Money
  cashExpenses: Money
  /** Received amounts split by component — principal repaid is not income. */
  receivedComponents: { principal: Money; interest: Money; other: Money }
  reversalCount: number
  transactions: Transaction[]
  expenseList: Expense[]
}

export interface WeeklyReport extends Omit<DailyActivityReport, 'transactions' | 'expenseList'> {
  customersWhoPaid: { customerId: string; customerName: string; amount: Money }[]
  pendingDuesCount: number
  overdueDuesCount: number
  pendingDuesAmount: Money
  overdueDuesAmount: Money
}

export interface MonthlyComparison {
  thisMonth: MonthStats
  lastMonth: MonthStats
}

export interface MonthStats {
  label: string
  range: DateRange
  disbursed: Money
  collected: Money
  expenses: Money
  accountsOpened: number
  accountsClosed: number
  outstandingTotal: Money
}

export interface OutstandingReport {
  generatedAt: ISODateTime
  total: OutstandingBreakdown
  byFinanceType: {
    financeType: FinanceType
    outstanding: OutstandingBreakdown
    accountCount: number
  }[]
  byStatus: {
    status: AccountStatus
    outstanding: OutstandingBreakdown
    accountCount: number
  }[]
  accounts: AccountSummary[]
}

export interface CollateralRegisterEntry {
  collateral: Collateral
  customerName: string
  accountLabel: string
  financeType: FinanceType
}

/* ------------------------------------------------------------------ */
/* Pagination                                                          */
/* ------------------------------------------------------------------ */

export interface Paged<T> {
  items: T[]
  total: number
  page: number
  pageSize: number
}

export interface PageQuery {
  page?: number
  pageSize?: number
}

/* ------------------------------------------------------------------ */
/* Sync (SRS §7.2, BR-011/012)                                         */
/* ------------------------------------------------------------------ */

/** Entries that may be saved on the device first. All others need the live balance. */
export type OutboxOpKind =
  | 'create_customer'
  | 'update_customer'
  | 'create_account'
  | 'give_loan'
  | 'create_transaction'
  | 'create_expense'
  | 'record_cash_count'
  | 'set_opening_cash'
  | 'set_follow_up'

export interface OutboxOp {
  /** The ID of the new record itself, so a repeated upload can never create a second one (BR-011). */
  opId: string
  kind: OutboxOpKind
  payload: unknown
  /** One line for the list of waiting records. */
  summary: string
  createdAt: ISODateTime
  syncState: SyncState
  attempts: number
  lastError?: string
  actorId: string
}

/* ------------------------------------------------------------------ */
/* Ledger, analytics and registers                                     */
/* ------------------------------------------------------------------ */

export interface LedgerRow {
  transaction: Transaction
  balance: OutstandingBreakdown
}

export interface AccountLedger {
  account: AccountSummary
  rows: LedgerRow[]
}

export interface TrendPoint {
  /** yyyy-MM-dd for days, yyyy-MM for months. */
  key: string
  label: string
  collected: Money
  principal: Money
  interest: Money
  other: Money
  disbursed: Money
  receipts: number
}

export interface CollectionsReport {
  range: DateRange
  groupBy: 'day' | 'month'
  generatedAt: ISODateTime
  points: TrendPoint[]
  total: TrendPoint
}

export interface FinanceTypePerformance {
  financeType: FinanceType
  accounts: number
  openAccounts: number
  disbursed: Money
  principalReceived: Money
  interestReceived: Money
  otherReceived: Money
  outstanding: OutstandingBreakdown
}

export interface FinanceTypeReport {
  range: DateRange
  generatedAt: ISODateTime
  rows: FinanceTypePerformance[]
}

export interface ScheduleReport {
  generatedAt: ISODateTime
  items: DueItem[]
}

export interface ClosedAccountRow {
  account: AccountSummary
  closedAt: ISODate
  closedBy: string
  daysOpen: number
}

export interface ClosedAccountsReport {
  generatedAt: ISODateTime
  range: DateRange
  rows: ClosedAccountRow[]
}

export interface DashboardReport {
  generatedAt: ISODateTime
  today: ISODate
  range: DateRange
  outstanding: OutstandingBreakdown
  activeAccounts: number
  customersWithDues: number
  collectedToday: Money
  collectedThisMonth: Money
  collectedLastMonthSameDays: Money
  period: { collected: Money; disbursed: Money; expenses: Money; receipts: number }
  expectedCash: Money
  cashOpeningRecorded: boolean
  overdue: { accounts: number; instalments: number; amount: Money }
  /** Projections: scheduled or calculated amounts, not recorded money. */
  projected: {
    dueToday: Money
    next7Days: Money
    next30Days: Money
    unpostedInterest: Money
    unpostedInterestAccounts: number
  }
  upcoming: DueItem[]
  overdueItems: DueItem[]
  topCustomers: { customerId: string; customerName: string; accounts: number; outstanding: Money; share: number }[]
  financeTypes: FinanceTypePerformance[]
  trend: TrendPoint[]
  settlement: { closed: number; closedInRange: number; averageDaysToClose: number | null }
  recent: Transaction[]
}

export type InsightKind = 'summary' | 'duplicate' | 'pattern' | 'upcoming' | 'action'

export interface Insight {
  id: string
  kind: InsightKind
  title: string
  detail: string
  /** The rule that produced it, so nobody mistakes it for advice. */
  rule: string
  link?: string
}

export interface InsightsReport {
  generatedAt: ISODateTime
  items: Insight[]
}

export interface RecordSearchResult {
  /** How the question was understood, in plain words. */
  understoodAs: string
  kind: 'transactions' | 'accounts' | 'dues' | 'customers' | 'none'
  transactions: Transaction[]
  accounts: AccountSummary[]
  dues: DueItem[]
  customers: CustomerSummary[]
  total: number
  /** Net total for the matched rows, when one is meaningful. */
  amount: Money | null
}
