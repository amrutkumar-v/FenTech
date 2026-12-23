import 'fake-indexeddb/auto'
import { act, renderHook, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ApiClient, CreateTransactionInput } from '@/api/contracts'
import { ApiError } from '@/api/errors'
import { __setApiForTests } from '@/api/provider'
import { enqueueOp, offlineDb } from './db'
import { SyncProvider, useSync } from './sync'
import { useOfflineAction } from './useOfflineAction'

vi.mock('@/features/auth/AuthProvider', () => ({ useAuth: () => ({ user: { id: 'usr_1' }, expired: false }) }))

const payment = (id: string, over: Partial<CreateTransactionInput> = {}): CreateTransactionInput => ({
  id, customerId: 'cus_1', accountId: 'acc_1', type: 'receipt', amount: '500.00', date: '2026-05-01', method: 'cash', allocation: [{ component: 'principal', amount: '500.00' }], ...over,
})
const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={new QueryClient()}><SyncProvider>{children}</SyncProvider></QueryClientProvider>
)
const setup = () => renderHook(() => ({ action: useOfflineAction('create_transaction'), sync: useSync() }), { wrapper })
const states = async () => (await offlineDb.outbox.orderBy('localSeq').toArray()).map((o) => [o.opId, o.syncState])
const create = vi.fn<(i: CreateTransactionInput) => Promise<unknown>>()

beforeEach(async () => {
  await offlineDb.outbox.clear()
  create.mockReset()
  __setApiForTests({ createTransaction: create, getMeta: async () => ({}) } as unknown as ApiClient)
})

describe('entries made without a connection', () => {
  it('are kept on the device, sent once in order, then stripped of personal details', async () => {
    create.mockRejectedValue(ApiError.network())
    const { result } = setup()
    for (const id of ['t1', 't2']) {
      await act(async () => expect(await result.current.action.run(payment(id), id)).toEqual({ pendingSync: true, data: null }))
    }
    expect(result.current.sync.status.pending).toBe(2)
    create.mockReset().mockResolvedValue({})
    await act(() => result.current.sync.flush())
    expect(create.mock.calls.map(([i]) => i.id)).toEqual(['t1', 't2'])
    await act(() => result.current.sync.flush())
    expect(create).toHaveBeenCalledTimes(2)
    expect(result.current.sync.status).toMatchObject({ pending: 0, failed: 0, conflicts: 0 })
    expect((await offlineDb.outbox.toArray()).every((o) => o.payload === null)).toBe(true)
  })

  it('stop at the first connection error and keep their order', async () => {
    await enqueueOp('create_transaction', payment('t1'), 'usr_1', 't1', '')
    await enqueueOp('create_transaction', payment('t2'), 'usr_1', 't2', '')
    create.mockRejectedValue(ApiError.network())
    setup()
    await waitFor(() => expect(create).toHaveBeenCalledTimes(1))
    await waitFor(async () => expect(await states()).toEqual([['t1', 'pending'], ['t2', 'pending']]))
  })

  it('refused by a rule wait for the user while later ones continue; nothing is dropped', async () => {
    for (const id of ['t1', 't2', 't3']) await enqueueOp('create_transaction', payment(id), 'usr_1', id, '')
    create.mockImplementation(async (i) => {
      if (i.id === 't1') throw ApiError.validation('Too much principal')
      if (i.id === 't2' && !i.confirmDuplicate) throw ApiError.conflict('Possible duplicate')
    })
    const { result } = setup()
    await waitFor(async () => expect(await states()).toEqual([['t1', 'failed'], ['t2', 'conflict'], ['t3', 'synced']]))
    await act(() => result.current.sync.keepMine('t2'))
    expect(await states()).toEqual([['t1', 'failed'], ['t2', 'synced'], ['t3', 'synced']])
    await act(() => result.current.sync.discard('t1'))
    expect(result.current.sync.status.failed).toBe(0)
  })

  it('interrupted by a crash are sent again under the same ID', async () => {
    await enqueueOp('create_transaction', payment('t1'), 'usr_1', 't1', '')
    await offlineDb.outbox.toCollection().modify({ syncState: 'syncing' })
    create.mockResolvedValue({})
    setup()
    await waitFor(async () => expect(await states()).toEqual([['t1', 'synced']]))
    expect(create.mock.calls[0]![0].id).toBe('t1')
  })

  it('of another user are never sent under this name', async () => {
    await enqueueOp('create_transaction', payment('t1'), 'usr_2', 't1', '')
    const { result } = setup()
    await act(() => result.current.sync.flush())
    expect(create).not.toHaveBeenCalled()
    expect(await states()).toEqual([['t1', 'pending']])
  })

  it('a refusal by the server is shown at once and never queued', async () => {
    create.mockRejectedValue(ApiError.validation('Closed account'))
    const { result } = setup()
    await act(async () => { await expect(result.current.action.run(payment('t1'), '')).rejects.toThrow('Closed account') })
    expect(await offlineDb.outbox.count()).toBe(0)
  })
})
