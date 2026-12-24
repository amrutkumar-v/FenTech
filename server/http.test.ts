import { once } from 'node:events'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import type { AddressInfo } from 'node:net'
import { request, type Server } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { grantApproval, isApproved, RULES_VERSION, withdrawApproval } from './approval.ts'
import { Clock } from './core.ts'
import { createHttpServer } from './http.ts'
import { kit, PASSWORD, PHOTO, type Kit } from './testkit.ts'

let dir: string
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'fms-test-')) })
afterEach(() => rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }))

describe('HTTP: sign-in, permissions and request checks', () => {
  let k: Kit
  let server: Server
  let port: number
  let minutes: number
  const base = Date.parse('2026-04-01T06:30:00Z')

  beforeEach(async () => {
    k = kit('2026-04-01', { config: { distDir: dir } })
    minutes = 0
    Object.assign(k.app.auth, { clock: new Clock('Asia/Kolkata', () => new Date(base + minutes * 60_000)) })
    writeFileSync(join(dir, 'index.html'), '<!doctype html>app')
    server = createHttpServer(k.app).listen(0, '127.0.0.1')
    await once(server, 'listening')
    port = (server.address() as AddressInfo).port
  })
  afterEach(() => { server.close(); server.closeAllConnections() })

  const call = (method: string, path: string, o: { cookie?: string; body?: unknown; headers?: Record<string, string>; raw?: string } = {}) =>
    new Promise<{ status: number; data: any; cookie: string | undefined; headers: Record<string, unknown> }>((resolve, reject) => {
      const req = request({ port, host: '127.0.0.1', method, path, headers: { ...(method === 'GET' ? {} : { 'X-FMS-Client': '1' }), ...(o.cookie ? { Cookie: o.cookie } : {}), ...o.headers } }, (res) => {
        const chunks: Buffer[] = []
        res.on('data', (c: Buffer) => chunks.push(c))
        res.on('end', () => {
          const text = Buffer.concat(chunks).toString()
          let data: unknown = text
          try { data = JSON.parse(text) } catch { /* not JSON */ }
          resolve({ status: res.statusCode!, data, cookie: res.headers['set-cookie']?.[0], headers: res.headers })
        })
      })
      req.on('error', reject)
      req.end(o.raw ?? (o.body === undefined ? undefined : JSON.stringify(o.body)))
    })
  const signIn = async (role: string, password = PASSWORD) => {
    const r = await call('POST', '/api/auth/login', { body: { email: `${role}@test.local`, password } })
    return { ...r, session: r.cookie?.split(';')[0] ?? '' }
  }

  it('keeps every record behind a sign-in', async () => {
    for (const path of ['/customers', '/accounts', '/transactions', '/reports/outstanding', '/audit', '/backup', '/photos/pho_1', '/users']) {
      expect((await call('GET', `/api${path}`)).status, path).toBe(401)
    }
    expect((await call('GET', '/api/customers', { cookie: 'fms=guess' })).status).toBe(401)
    expect((await call('GET', '/api/meta')).data).toEqual({ demo: false, locked: true, setupRequired: false })
    expect((await call('GET', '/api/auth/session')).data).toBeNull()
  })

  it('uses a protected cookie and stores only a hash of it', async () => {
    const r = await signIn('operator')
    expect(r.cookie).toMatch(/HttpOnly; SameSite=Strict/)
    expect(JSON.stringify(r.data)).not.toContain(r.session.split('=')[1])
    const token = r.session.split('=')[1]!
    expect(JSON.stringify(k.app.db.all('SELECT * FROM sessions'))).not.toContain(token)
    expect(JSON.stringify(k.app.db.all('SELECT * FROM users'))).not.toContain(PASSWORD)
    expect((await call('GET', '/api/customers', { cookie: r.session })).status).toBe(200)
    await call('POST', '/api/auth/logout', { cookie: r.session })
    expect((await call('GET', '/api/customers', { cookie: r.session })).status).toBe(401)
  })

  it('enforces the role on the server', async () => {
    const op = (await signIn('operator')).session
    const admin = (await signIn('admin')).session
    for (const [method, path] of [['GET', '/audit'], ['GET', '/backup'], ['POST', '/backup'], ['GET', '/users'], ['PUT', '/business'], ['POST', '/import/legacy'], ['GET', '/integrity']] as const) {
      expect((await call(method, `/api${path}`, { cookie: op, body: method === 'GET' ? undefined : {} })).status, path).toBe(403)
    }
    expect((await call('GET', '/api/audit', { cookie: admin })).data.total).toBeGreaterThan(0)
    expect((await call('PUT', '/api/business', { cookie: admin, body: { businessName: 'B', businessContact: '' } })).data.businessName).toBe('B')
    expect((await call('DELETE', '/api/customers/cus_00000001', { cookie: admin })).status).toBe(405)
  })

  it('ends idle and old sessions', async () => {
    const a = (await signIn('operator')).session
    minutes = 11 * 60
    expect((await call('GET', '/api/customers', { cookie: a })).status).toBe(200)
    minutes = 22 * 60 // 11 hours after the last use
    expect((await call('GET', '/api/customers', { cookie: a })).status).toBe(200)
    minutes += 12 * 60 + 1
    expect((await call('GET', '/api/customers', { cookie: a })).status).toBe(401)
    // Constant use does not extend a session past 7 days.
    const b = (await signIn('operator')).session
    const start = minutes
    let last = 200
    for (let h = 10; h <= 170; h += 10) { minutes = start + h * 60; last = (await call('GET', '/api/customers', { cookie: b })).status }
    expect(last).toBe(401)
  })

  it('slows down password guessing, and recovers', async () => {
    for (let i = 0; i < 5; i += 1) expect((await signIn('operator', 'wrong-password')).status).toBe(401)
    expect((await signIn('operator')).status).toBe(429)
    expect((await signIn('admin')).status).toBe(200) // the other person is not locked out
    minutes = 16
    expect((await signIn('operator')).status).toBe(200)
  })

  it('a password change signs out other devices', async () => {
    const one = (await signIn('operator')).session
    const two = (await signIn('operator')).session
    const change = (currentPassword: string, newPassword: string) => call('POST', '/api/auth/password', { cookie: one, body: { currentPassword, newPassword } })
    expect((await change('nope', 'another-password-2')).status).toBe(422)
    expect((await change(PASSWORD, 'short')).status).toBe(422)
    expect((await change(PASSWORD, 'another-password-2')).status).toBe(204)
    expect((await call('GET', '/api/customers', { cookie: two })).status).toBe(401)
    expect((await call('GET', '/api/customers', { cookie: one })).status).toBe(200)
    expect((await signIn('operator')).status).toBe(401)
  })

  it('refuses requests from other sites and unknown host names', async () => {
    const c = (await signIn('operator')).session
    const body = { id: 'cus_http_0001', name: 'A', phone: '1' }
    const post = (headers: Record<string, string>) => call('POST', '/api/customers', { cookie: c, body, headers })
    expect((await post({ 'X-FMS-Client': '' })).status).toBe(403)
    expect((await post({ Origin: 'https://evil.example' })).status).toBe(403)
    expect((await post({ Origin: 'null' })).status).toBe(403)
    expect((await call('GET', '/api/customers', { cookie: c, headers: { Host: 'evil.example' } })).status).toBe(421)
    expect((await post({ Origin: `http://127.0.0.1:${port}` })).status).toBe(200)
    expect(k.app.books.customerRow('cus_http_0001').name).toBe('A')
  })

  it('locks real entries until the approval is recorded, and again after it is withdrawn', async () => {
    const op = (await signIn('operator')).session
    const admin = (await signIn('admin')).session
    const customerId = k.customer()
    const accountId = k.account({ customerId })
    const txn = { id: 'txn_lock_0001', customerId, accountId, type: 'disbursement', amount: '10', date: '2026-04-01', method: 'cash' }
    for (const path of ['/accounts', `/accounts/${accountId}/terms`, `/accounts/${accountId}/interest`, `/accounts/${accountId}/schedule`, `/accounts/${accountId}/close`,
      `/accounts/${accountId}/cancel`, '/transactions', '/transactions/x/reverse', '/collateral/x/photos', '/collateral/x/release', '/schedules/x/follow-up',
      '/cashbook/opening', '/cashbook/2026-04-01/count', '/expenses', '/expenses/x/reverse']) {
      expect((await call('POST', `/api${path}`, { cookie: op, body: txn })).status, path).toBe(423)
    }
    expect((await call('POST', '/api/import/legacy', { cookie: admin, body: {} })).status).toBe(423)
    expect(k.app.books.entries()).toHaveLength(0)
    expect((await call('GET', '/api/reports/outstanding', { cookie: op })).status).toBe(200)
    expect((await call('POST', '/api/customers', { cookie: op, body: { id: 'cus_lock_0001', name: 'A', phone: '1' } })).status).toBe(200)

    const approval = { owner: 'Test Owner', ownerDate: '2026-03-30', adviser: 'Test Adviser', adviserDate: '2026-03-31', document: 'test' }
    expect(() => grantApproval(k.app.db, k.app.clock, { ...approval, adviser: ' ' })).toThrow(/missing/)
    expect(() => grantApproval(k.app.db, k.app.clock, { ...approval, ownerDate: '2026-04-02' })).toThrow(/future/)
    expect((await call('GET', '/api/meta')).data.locked).toBe(true)
    grantApproval(k.app.db, k.app.clock, approval)
    expect((await call('GET', '/api/meta')).data.locked).toBe(false)
    expect((await call('POST', '/api/transactions', { cookie: op, body: txn })).status).toBe(200)
    expect(() => k.app.db.run('DELETE FROM owner_approvals')).toThrow(/append-only/)

    withdrawApproval(k.app.db, k.app.clock, 'test')
    expect((await call('POST', '/api/transactions', { cookie: op, body: { ...txn, id: 'txn_lock_0002', amount: '11' } })).status).toBe(423)
    // An approval of older rules does not count.
    k.app.db.insert('owner_approvals', { kind: 'granted', rules_version: RULES_VERSION - 1, details: '{}', created_at: 'x' })
    expect(isApproved(k.app.db)).toBe(false)
    expect(k.app.reports.integrity().ok).toBe(true)
  })

  it('handles broken input without leaking details', async () => {
    grantApproval(k.app.db, k.app.clock, { owner: 'T', ownerDate: '2026-03-30', adviser: 'T', adviserDate: '2026-03-30', document: 'T' })
    const c = (await signIn('operator')).session
    expect((await call('POST', '/api/customers', { cookie: c, raw: '{oops' })).status).toBe(400)
    expect((await call('POST', '/api/customers', { cookie: c, raw: '[1]' })).status).toBe(422)
    const bad = await call('POST', '/api/transactions', { cookie: c, body: { id: 'x' } })
    expect(bad.status).toBe(422)
    expect(bad.data.fieldErrors).toHaveProperty('amount')
    expect((await call('GET', '/api/reports/daily?from=2026-02-30&to=x', { cookie: c })).status).toBe(422)
    expect((await call('GET', '/api/accounts/%E0%A4%A', { cookie: c })).status).toBe(404)
    expect((await call('GET', '/api/nope', { cookie: c })).status).toBe(404)
    expect((await call('POST', '/api/auth/login', { raw: 'x'.repeat(20_000) })).status).toBe(413)
  })

  it('serves the app with safe headers and nothing outside its folder', async () => {
    const r = await call('GET', '/customers/anything')
    expect(r.data).toContain('app')
    expect(r.headers['content-security-policy']).toContain("frame-ancestors 'none'")
    writeFileSync(join(dir, '..', 'fms-outside.txt'), 'secret')
    for (const p of ['/../fms-outside.txt', '/%2e%2e/fms-outside.txt', '/..%5cfms-outside.txt']) expect(String((await call('GET', p)).data), p).not.toContain('secret')
    rmSync(join(dir, '..', 'fms-outside.txt'))
  })

  it('photos need a sign-in and keep their real type', async () => {
    const c = (await signIn('operator')).session
    const created = await call('POST', '/api/customers', { cookie: c, body: { id: 'cus_http_0002', name: 'P', phone: '1', photo: PHOTO } })
    const url = created.data.photo.url as string
    expect((await call('GET', url)).status).toBe(401)
    const img = await call('GET', url, { cookie: c })
    expect([img.status, img.headers['content-type']]).toEqual([200, 'image/png'])
  })

  it('an admin can end another device; an operator cannot see it', async () => {
    const op = (await signIn('operator')).session
    const admin = (await signIn('admin')).session
    expect((await call('GET', '/api/sessions', { cookie: op })).data).toHaveLength(1)
    const target = (await call('GET', '/api/sessions', { cookie: admin })).data.find((s: { userName: string }) => s.userName === 'Test operator')
    const adminSession = (await call('GET', '/api/sessions', { cookie: admin })).data.find((s: { current: boolean }) => s.current)
    expect((await call('DELETE', `/api/sessions/${adminSession.id}`, { cookie: op })).status).toBe(404)
    expect((await call('DELETE', `/api/sessions/${target.id}`, { cookie: admin })).status).toBe(204)
    expect((await call('GET', '/api/customers', { cookie: op })).status).toBe(401)
  })

  it('compresses only the public program files, and never an answer with records', async () => {
    mkdirSync(join(dir, 'assets'))
    const code = 'console.log(1);'.repeat(200)
    writeFileSync(join(dir, 'assets', 'index-abc.js'), code)
    const headers = { 'Accept-Encoding': 'gzip' }
    const zipped = await call('GET', '/assets/index-abc.js', { headers })
    expect(zipped.headers['content-encoding']).toBe('gzip')
    expect(Number(zipped.headers['content-length'])).toBeLessThan(code.length / 4)
    expect((await call('GET', '/assets/index-abc.js')).data).toBe(code)
    const { session } = await signIn('operator')
    expect((await call('GET', '/api/customers', { cookie: session, headers })).headers['content-encoding']).toBeUndefined()
  })

  it('offers sign-ins only in the demonstration, and lets nobody lock out other visitors of a shared one', async () => {
    const { session } = await signIn('admin')
    expect((await call('GET', '/api/meta')).data.demoLogins).toBeUndefined()
    Object.assign(k.app.config, { demo: true })
    expect((await call('GET', '/api/meta')).data.demoLogins).toHaveLength(2)
    const change = { cookie: session, body: { currentPassword: 'wrong password', newPassword: 'another long password' } }
    expect((await call('POST', '/api/auth/password', change)).status).not.toBe(403) // an own demo may change it
    Object.assign(k.app.config, { demoShared: true })
    for (const [method, path] of [['POST', '/auth/password'], ['GET', '/sessions'], ['POST', '/sessions/revoke-others'], ['DELETE', '/sessions/x'], ['POST', '/import/legacy'], ['POST', '/backup'], ['PUT', '/business']] as const) {
      expect((await call(method, `/api${path}`, { cookie: session, ...(method.startsWith('P') ? { body: {} } : {}) })).status, path).toBe(403)
    }
    expect((await call('GET', '/api/customers', { cookie: session })).status).toBe(200)
  })
})
