import { getApi } from '@/api/provider'
import type {
  CreateAccountInput, CreateCustomerInput, CreateExpenseInput, CreateTransactionInput, FollowUpInput, GiveLoanInput, RecordCashCountInput,
  SetOpeningCashInput, UpdateCustomerInput,
} from '@/api/contracts'
import type { CashbookDay, Customer, DueItem, Expense, FinanceAccount, OutboxOpKind, Transaction } from '@/domain/types'
import { newId } from '@/lib/ids'

/** Input and result of every action that also works without a connection. */
export interface OpTypes {
  create_customer: { input: CreateCustomerInput; result: Customer }
  update_customer: { input: UpdateCustomerInput & { customerId: string }; result: Customer }
  create_account: { input: CreateAccountInput; result: FinanceAccount }
  give_loan: { input: GiveLoanInput; result: FinanceAccount }
  create_transaction: { input: CreateTransactionInput; result: Transaction }
  create_expense: { input: CreateExpenseInput; result: Expense }
  record_cash_count: { input: RecordCashCountInput & { date: string }; result: CashbookDay }
  set_opening_cash: { input: SetOpeningCashInput; result: CashbookDay }
  set_follow_up: { input: FollowUpInput & { scheduleItemId: string }; result: DueItem }
}

const senders: { [K in OutboxOpKind]: (input: OpTypes[K]['input']) => Promise<OpTypes[K]['result']> } = {
  create_customer: (i) => getApi().createCustomer(i),
  update_customer: ({ customerId, ...i }) => getApi().updateCustomer(customerId, i),
  create_account: (i) => getApi().createAccount(i),
  give_loan: (i) => getApi().giveLoan(i),
  create_transaction: (i) => getApi().createTransaction(i),
  create_expense: (i) => getApi().createExpense(i),
  record_cash_count: ({ date, ...i }) => getApi().recordCashCount(date, i),
  set_opening_cash: (i) => getApi().setOpeningCash(i),
  set_follow_up: ({ scheduleItemId, ...i }) => getApi().setFollowUp(scheduleItemId, i),
}

export function sendOp<K extends OutboxOpKind>(kind: K, input: OpTypes[K]['input']): Promise<OpTypes[K]['result']> {
  return senders[kind](input)
}

/** New records use their own ID, so uploading one twice can never create two. */
export function opIdOf(input: object): string {
  return 'id' in input && typeof input.id === 'string' ? input.id : newId('op')
}

/** The same entry again, after the user looked at the conflict and decided to keep it. */
export function confirmedPayload(kind: OutboxOpKind, payload: unknown): unknown {
  const p = payload as Record<string, unknown>
  if (kind === 'create_transaction') return { ...p, confirmDuplicate: true }
  if (kind === 'update_customer') return { ...p, baseUpdatedAt: undefined }
  return p
}
