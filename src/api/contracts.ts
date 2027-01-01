import type {
  AccountLedger,
  AccountSummary,
  AppMeta,
  BusinessProfile,
  ClosedAccountsReport,
  CollectionList,
  CollectionsReport,
  DashboardReport,
  DeviceSession,
  FinanceTypeReport,
  InsightsReport,
  IntegrityReport,
  InterestCalculation,
  InterestPolicy,
  OutstandingBreakdown,
  RecordSearchResult,
  ScheduleReport,
  AgreementVersion,
  AuditEvent,
  BackupStatus,
  CashbookDay,
  Collateral,
  CollateralRegisterEntry,
  Customer,
  CustomerDetail,
  CustomerSummary,
  DailyActivityReport,
  DateRange,
  DueItem,
  Expense,
  ExpenseCategory,
  FinanceAccount,
  FinanceType,
  InterestMethod,
  MonthlyComparison,
  Money,
  OutstandingReport,
  PageQuery,
  Paged,
  PaymentMethod,
  RateUnit,
  Receipt,
  RepaymentFrequency,
  Session,
  Transaction,
  TransactionType,
  User,
  AllocationLine,
  ISODate,
  ISODateTime,
} from '@/domain/types'

/* ------------------------------------------------------------------ */
/* Inputs                                                              */
/* ------------------------------------------------------------------ */

export interface LoginInput {
  email: string
  password: string
}

export interface CreateCustomerInput {
  /** Client-assigned stable ID (offline-first, BR-011). */
  id: string
  name: string
  fatherName?: string
  /** Empty when the person has none. */
  phone: string
  address?: string
  notes?: string
  photoFile?: File
}

export interface UpdateCustomerInput {
  name?: string
  fatherName?: string
  phone?: string
  address?: string
  notes?: string
  status?: 'active' | 'inactive'
  photoFile?: File
  removePhoto?: boolean
  /** updatedAt the form was opened with; a mismatch is reported as a conflict. */
  baseUpdatedAt?: string
}

export interface CreateAccountInput {
  /** Client-assigned stable ID. */
  id: string
  customerId: string
  financeType: FinanceType
  collateralBacked: boolean
  disbursedAmount: Money
  startDate: ISODate
  interestMethod: InterestMethod
  rateValue: string
  rateUnit: RateUnit
  repaymentFrequency: RepaymentFrequency
  interestPolicy: InterestPolicy | null
  agreementTerms: string
  notes?: string
  /** Required when collateralBacked (COL-001). */
  collateral?: {
    id: string
    description: string
    reference?: string
    photoFiles: File[]
  }
}

/** Money given in one step: agreement, hand-over, interest and instalments together. */
export interface GiveLoanInput {
  /** ID of the new account. */
  id: string
  customerId: string
  financeType: Exclude<FinanceType, 'other'>
  principal: Money
  percent: string
  per: 'loan' | 'period'
  frequency: 'weekly' | 'monthly'
  count: number
  startDate: ISODate
  firstDueDate: ISODate
  method: PaymentMethod
  reference?: string
  notes?: string
  /** Total shown on the screen; nothing is saved if the server finds another one. */
  expectedTotal: Money
  collateral?: CreateAccountInput['collateral']
}

export interface UpdateTermsInput {
  effectiveFrom: ISODate
  interestMethod: InterestMethod
  rateValue: string
  rateUnit: RateUnit
  repaymentFrequency: RepaymentFrequency
  interestPolicy: InterestPolicy | null
  agreementTerms: string
  changedReason: string
  /** Version the form was opened with; a mismatch is reported as a conflict. */
  expectedVersionNo?: number
}

export interface CreateTransactionInput {
  /** Client-assigned stable ID — idempotency key (BR-011, PAY-007). */
  id: string
  customerId: string
  accountId: string
  type: TransactionType
  amount: Money
  date: ISODate
  method: PaymentMethod
  reference?: string
  notes?: string
  /** Manual allocation (PAY-005). Required for receipts. */
  allocation?: AllocationLine[]
  /** Set only after the operator reviewed a possible duplicate. */
  confirmDuplicate?: boolean
}

export interface ReverseTransactionInput {
  /** Client-assigned stable ID of the reversal entry. */
  id: string
  reason: string
  date: ISODate
}

export interface PostInterestInput {
  id: string
  asOf: ISODate
  /** Amount shown to the operator; posting stops if it no longer matches. */
  expectedAmount: Money
}

export interface ScheduleLineInput {
  dueDate: ISODate
  principal: Money
  interest: Money
  other: Money
}

export interface SaveScheduleInput {
  id: string
  lines: ScheduleLineInput[]
  reason: string
}

export interface CreateExpenseInput {
  id: string
  date: ISODate
  amount: Money
  category: ExpenseCategory
  method: PaymentMethod
  notes?: string
  attachmentFile?: File
}

export interface RecordCashCountInput {
  actualCountedCash: Money
  note?: string
}

export interface SetOpeningCashInput {
  date: ISODate
  amount: Money
  note?: string
}

export interface FollowUpInput {
  done: boolean
  note?: string
}

export interface CustomerQuery extends PageQuery {
  search?: string
  status?: 'active' | 'inactive'
}

export interface TransactionQuery extends PageQuery {
  customerId?: string
  accountId?: string
  type?: TransactionType
  method?: PaymentMethod
  range?: DateRange
  search?: string
}

export interface ExpenseQuery extends PageQuery {
  range?: DateRange
  category?: ExpenseCategory
  method?: PaymentMethod
}

export interface AuditQuery extends PageQuery {
  actorId?: string
  entityType?: string
  range?: DateRange
}

/* ------------------------------------------------------------------ */
/* API client contract — every backend capability the frontend needs.  */
/* ------------------------------------------------------------------ */

export interface ApiClient {
  /* Auth */
  login(input: LoginInput): Promise<Session>
  logout(): Promise<void>
  getSession(): Promise<Session | null>

  /* Users / access (admin) */
  listUsers(): Promise<User[]>
  revokeOtherSessions(): Promise<void>
  listSessions(): Promise<DeviceSession[]>
  revokeSession(id: string): Promise<void>
  changePassword(input: { currentPassword: string; newPassword: string }): Promise<void>
  getMeta(): Promise<AppMeta>
  getBusinessProfile(): Promise<BusinessProfile>
  saveBusinessProfile(input: BusinessProfile): Promise<BusinessProfile>

  /* Customers (CUS-*) */
  listCustomers(q: CustomerQuery): Promise<Paged<CustomerSummary>>
  getCustomer(id: string): Promise<CustomerDetail>
  createCustomer(input: CreateCustomerInput): Promise<Customer>
  updateCustomer(id: string, input: UpdateCustomerInput): Promise<Customer>
  findDuplicateCustomers(name: string, phone: string): Promise<CustomerSummary[]>

  /* Accounts (ACC-*) */
  listAccounts(q: PageQuery & { customerId?: string; status?: string; financeType?: FinanceType }): Promise<
    Paged<AccountSummary>
  >
  getAccount(id: string): Promise<AccountSummary>
  createAccount(input: CreateAccountInput): Promise<FinanceAccount>
  giveLoan(input: GiveLoanInput): Promise<FinanceAccount>
  updateTerms(accountId: string, input: UpdateTermsInput): Promise<AgreementVersion>
  listTermsHistory(accountId: string): Promise<AgreementVersion[]>
  closeAccount(accountId: string, input: { confirmAllDuesSettled: boolean; note?: string }): Promise<FinanceAccount>
  /** Withdraw an account opened by mistake. Only possible while its ledger is empty. */
  cancelAccount(accountId: string, reason: string): Promise<FinanceAccount>
  getLedger(accountId: string): Promise<AccountLedger>
  getInterest(accountId: string, asOf?: ISODate): Promise<InterestCalculation>
  postInterest(accountId: string, input: PostInterestInput): Promise<Transaction>
  getSchedule(accountId: string): Promise<DueItem[]>
  saveSchedule(accountId: string, input: SaveScheduleInput): Promise<DueItem[]>
  /** Settlement preview, or the retained final statement once closed (ACC-009). */
  getSettlement(accountId: string): Promise<SettlementPreview>

  /* Collateral (COL-*) */
  listCollateral(q: PageQuery & { accountId?: string; customerId?: string; status?: string }): Promise<
    Paged<CollateralRegisterEntry>
  >
  addCollateralPhotos(collateralId: string, files: File[]): Promise<Collateral>
  releaseCollateral(collateralId: string, note: string): Promise<Collateral>

  /* Transactions (PAY-*) */
  createTransaction(input: CreateTransactionInput): Promise<Transaction>
  listTransactions(q: TransactionQuery): Promise<Paged<Transaction>>
  reverseTransaction(id: string, input: ReverseTransactionInput): Promise<Transaction>

  /* Schedules / collections (COLL-*) */
  getCollectionList(): Promise<CollectionList>
  listDueItems(q: { date?: ISODate; includeUpcoming?: boolean; onlyOverdue?: boolean }): Promise<DueItem[]>
  setFollowUp(scheduleItemId: string, input: FollowUpInput): Promise<DueItem>

  /* Cashbook / expenses (CASH-*) */
  getCashbook(date: ISODate): Promise<CashbookDay>
  setOpeningCash(input: SetOpeningCashInput): Promise<CashbookDay>
  recordCashCount(date: ISODate, input: RecordCashCountInput): Promise<CashbookDay>
  listExpenses(q: ExpenseQuery): Promise<Paged<Expense>>
  createExpense(input: CreateExpenseInput): Promise<Expense>
  /** Cancels an expense with a linked correction entry. Nothing is deleted. */
  reverseExpense(id: string, input: ReverseTransactionInput): Promise<Expense>

  /* Reports (RPT-*) — every figure derived from recorded transactions. */
  getDailyReport(range: DateRange): Promise<DailyActivityReport>
  getWeeklyReport(range: DateRange): Promise<import('@/domain/types').WeeklyReport>
  getMonthlyComparison(): Promise<MonthlyComparison>
  getOutstandingReport(q: { financeType?: FinanceType; status?: string }): Promise<OutstandingReport>
  getCustomerStatement(customerId: string, range?: DateRange): Promise<CustomerDetail>

  getDashboard(range: DateRange): Promise<DashboardReport>
  getCollectionsReport(range: DateRange, groupBy: 'day' | 'month'): Promise<CollectionsReport>
  getFinanceTypeReport(range: DateRange): Promise<FinanceTypeReport>
  getScheduleReport(q: { customerId?: string; status?: 'all' | 'overdue' | 'open' }): Promise<ScheduleReport>
  getClosedAccountsReport(range: DateRange): Promise<ClosedAccountsReport>

  /* Read-only assistance: fixed rules over recorded data, no AI service. */
  getInsights(): Promise<InsightsReport>
  searchRecords(question: string): Promise<RecordSearchResult>

  /* Receipts (PRN-*) */
  getReceipt(transactionId: string): Promise<Receipt>

  /* Backup status (7.3) */
  getBackupStatus(): Promise<BackupStatus>
  requestBackup(): Promise<BackupStatus>
  runRestoreTest(): Promise<BackupStatus>
  checkIntegrity(): Promise<IntegrityReport>
  importLegacy(data: unknown): Promise<{ customers: number; accounts: number; transactions: number; expenses: number }>

  /* Audit */
  listAuditEvents(q: AuditQuery): Promise<Paged<AuditEvent>>
}

export interface SettlementPreview {
  accountId: string
  generatedAt: ISODateTime
  /** 'final' is the statement stored when the account was closed. */
  status: 'preview' | 'final'
  outstanding: OutstandingBreakdown
  disbursedTotal: Money
  receivedTotal: Money
  received: { principal: Money; interest: Money; other: Money }
  charged: { interest: Money; other: Money }
  /** Interest from confirmed rules that still has to be posted. */
  unpostedInterest: InterestCalculation
  canClose: boolean
  /** What still prevents closure. */
  blockers: string[]
  /** Reminders that do not prevent closure. */
  reminders: string[]
  terms: AgreementVersion
  closedAt?: ISODate
  closedBy?: string
  note?: string
}
