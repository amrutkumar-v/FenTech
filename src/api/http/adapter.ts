import type { ApiClient, CreateAccountInput } from '../contracts'
import type { Session } from '@/domain/types'
import { ApiError } from '../errors'
import { markStale, setReachable } from '../connection'
import { compressImage } from '@/lib/image'
import { cacheGet, cacheSet } from '@/offline/db'

/**
 * Client for the server in /server. The session lives in an HttpOnly cookie,
 * so no script on the page can read it. A few read-only lists are kept on the
 * device for work without a connection; see `saved`.
 */

const BASE = '/api'
const TIMEOUT_MS = 20_000
const UPLOAD_TIMEOUT_MS = 120_000

let onUnauthorized: () => void = () => {}
export function setUnauthorizedHandler(fn: () => void): void {
  onUnauthorized = fn
}

export interface EncodedPhoto {
  name: string
  data: string
}

async function encodePhoto(file: File): Promise<EncodedPhoto> {
  const { blob, fileName } = await compressImage(file)
  const bytes = new Uint8Array(await blob.arrayBuffer())
  let text = ''
  for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return { name: fileName, data: btoa(text) }
}

const encodeCollateral = async (c: CreateAccountInput['collateral']) =>
  c ? { id: c.id, description: c.description, reference: c.reference, photos: await Promise.all(c.photoFiles.map(encodePhoto)) } : null

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  let res: Response
  let text: string
  const payload = body === undefined ? undefined : JSON.stringify(body)
  try {
    res = await fetch(`${BASE}${path}`, {
      method,
      credentials: 'same-origin',
      headers: { 'X-FMS-Client': '1', ...(payload === undefined ? {} : { 'Content-Type': 'application/json' }) },
      body: payload,
      signal: AbortSignal.timeout((payload?.length ?? 0) > 100_000 ? UPLOAD_TIMEOUT_MS : TIMEOUT_MS),
    })
    text = await res.text()
  } catch {
    setReachable(false)
    throw ApiError.network()
  }
  let data: unknown = null
  let isJson = text === ''
  if (text) {
    try {
      data = JSON.parse(text)
      isJson = true
    } catch {
      /* an error page from something in between */
    }
  }
  if (!isJson && (res.ok || res.status >= 500)) {
    // The answer did not come from our server (it always sends JSON).
    setReachable(false)
    throw ApiError.network()
  }
  setReachable(true)
  if (res.ok) return data as T
  const { message, fieldErrors } = (data ?? {}) as { message?: string; fieldErrors?: Record<string, string> }
  const text1 = message ?? `Request failed (${res.status})`
  switch (res.status) {
    case 401:
      if (path !== '/auth/login') onUnauthorized()
      throw ApiError.unauthorized(message)
    case 403:
    case 423: // locked until the owner's approval; a waiting entry stays on the device
      throw ApiError.forbidden(message)
    case 404:
      throw new ApiError('not_found', text1, { status: 404 })
    case 409:
      throw ApiError.conflict(text1)
    case 400:
    case 413:
    case 422:
      throw ApiError.validation(text1, fieldErrors)
    default:
      throw new ApiError('server', text1, { status: res.status })
  }
}

function qs(params: object): string {
  const sp = new URLSearchParams()
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== '') sp.set(k, String(v))
  const s = sp.toString()
  return s ? `?${s}` : ''
}
const flat = <T extends { range?: { from: string; to: string } }>({ range, ...rest }: T) => qs({ ...rest, ...range })

const get = <T>(path: string) => request<T>('GET', path)
const post = <T>(path: string, body: unknown = {}) => request<T>('POST', path, body)
const e = encodeURIComponent

/** Live answer when possible; otherwise the copy saved last time, clearly marked in the interface. */
async function saved<T>(path: string): Promise<T> {
  try {
    const data = await get<T>(path)
    void cacheSet(path, data)
    return data
  } catch (err) {
    if (err instanceof ApiError && err.kind === 'network') {
      const row = await cacheGet<T>(path)
      if (row) {
        markStale(row.updatedAt)
        return row.value
      }
    }
    throw err
  }
}

export const httpClient: ApiClient = {
  login: (input) => post<Session>('/auth/login', input),
  logout: () => post('/auth/logout'),
  getSession: () => get('/auth/session'),
  getMeta: () => get('/meta'),
  listUsers: () => get('/users'),
  listSessions: () => get('/sessions'),
  revokeSession: (id) => request('DELETE', `/sessions/${e(id)}`, {}),
  revokeOtherSessions: () => post('/sessions/revoke-others'),
  changePassword: (input) => post('/auth/password', input),
  getBusinessProfile: () => get('/business'),
  saveBusinessProfile: (input) => request('PUT', '/business', input),

  listCustomers: (q) => saved(`/customers${qs(q)}`),
  getCustomer: (id) => saved(`/customers/${e(id)}`),
  createCustomer: async ({ photoFile, ...rest }) => post('/customers', { ...rest, photo: photoFile ? await encodePhoto(photoFile) : null }),
  updateCustomer: async (id, { photoFile, ...rest }) =>
    request('PATCH', `/customers/${e(id)}`, { ...rest, photo: photoFile ? await encodePhoto(photoFile) : null }),
  findDuplicateCustomers: (name, phone) => get(`/customers/duplicates${qs({ name, phone })}`),

  listAccounts: (q) => get(`/accounts${qs(q)}`),
  getAccount: (id) => saved(`/accounts/${e(id)}`),
  createAccount: async ({ collateral, ...rest }) => post('/accounts', { ...rest, collateral: await encodeCollateral(collateral) }),
  giveLoan: async ({ collateral, ...rest }) => post('/loans', { ...rest, collateral: await encodeCollateral(collateral) }),
  updateTerms: (id, input) => post(`/accounts/${e(id)}/terms`, input),
  listTermsHistory: (id) => get(`/accounts/${e(id)}/terms`),
  closeAccount: (id, input) => post(`/accounts/${e(id)}/close`, input),
  cancelAccount: (id, reason) => post(`/accounts/${e(id)}/cancel`, { reason }),
  getLedger: (id) => saved(`/accounts/${e(id)}/ledger`),
  getInterest: (id, asOf) => get(`/accounts/${e(id)}/interest${qs({ asOf })}`),
  postInterest: (id, input) => post(`/accounts/${e(id)}/interest`, input),
  getSchedule: (id) => get(`/accounts/${e(id)}/schedule`),
  saveSchedule: (id, input) => post(`/accounts/${e(id)}/schedule`, input),
  getSettlement: (id) => get(`/accounts/${e(id)}/settlement`),

  listCollateral: (q) => get(`/collateral${qs(q)}`),
  addCollateralPhotos: async (id, files) => post(`/collateral/${e(id)}/photos`, { photos: await Promise.all(files.map(encodePhoto)) }),
  releaseCollateral: (id, note) => post(`/collateral/${e(id)}/release`, { note }),

  createTransaction: (input) => post('/transactions', input),
  listTransactions: (q) => get(`/transactions${flat(q)}`),
  reverseTransaction: (id, input) => post(`/transactions/${e(id)}/reverse`, input),
  getReceipt: (id) => get(`/receipts/${e(id)}`),

  getCollectionList: () => saved('/collect'),
  listDueItems: (q) => saved(`/schedules/due${qs(q)}`),
  setFollowUp: (id, input) => post(`/schedules/${e(id)}/follow-up`, input),

  getCashbook: (date) => get(`/cashbook/${e(date)}`),
  setOpeningCash: (input) => post('/cashbook/opening', input),
  recordCashCount: (date, input) => post(`/cashbook/${e(date)}/count`, input),
  listExpenses: (q) => get(`/expenses${flat(q)}`),
  createExpense: async ({ attachmentFile, ...rest }) => post('/expenses', { ...rest, attachment: attachmentFile ? await encodePhoto(attachmentFile) : null }),
  reverseExpense: (id, input) => post(`/expenses/${e(id)}/reverse`, input),

  getDailyReport: (r) => get(`/reports/daily${qs(r)}`),
  getWeeklyReport: (r) => get(`/reports/weekly${qs(r)}`),
  getMonthlyComparison: () => get('/reports/monthly-comparison'),
  getOutstandingReport: (q) => get(`/reports/outstanding${qs(q)}`),
  getCustomerStatement: (id, r) => get(`/reports/customer/${e(id)}${qs(r ?? {})}`),
  getDashboard: (r) => get(`/reports/dashboard${qs(r)}`),
  getCollectionsReport: (r, groupBy) => get(`/reports/collections${qs({ ...r, groupBy })}`),
  getFinanceTypeReport: (r) => get(`/reports/finance-types${qs(r)}`),
  getScheduleReport: (q) => get(`/reports/schedules${qs(q)}`),
  getClosedAccountsReport: (r) => get(`/reports/closed${qs(r)}`),
  getInsights: () => get('/insights'),
  searchRecords: (q) => get(`/search${qs({ q })}`),

  getBackupStatus: () => get('/backup'),
  requestBackup: () => post('/backup'),
  runRestoreTest: () => post('/backup/restore-test'),
  checkIntegrity: () => get('/integrity'),
  importLegacy: (data) => post('/import/legacy', data),
  listAuditEvents: (q) => get(`/audit${flat(q)}`),
}
