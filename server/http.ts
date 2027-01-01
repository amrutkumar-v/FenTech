import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import { createReadStream, existsSync, readFileSync, statSync } from 'node:fs'
import { extname, join, normalize, sep } from 'node:path'
import { isIP } from 'node:net'
import { gzipSync } from 'node:zlib'
import { can, type Permission } from '../src/domain/permissions.ts'
import type { Session, User } from '@/domain/types'
import type { Config } from './config.ts'
import { isApproved, LOCKED_MESSAGE, needsApproval } from './approval.ts'
import { Auth, type ActiveSession } from './auth.ts'
import { Backups } from './backup.ts'
import { Books } from './books.ts'
import { cashbookDay } from './cashbook.ts'
import { Commands } from './commands.ts'
import { listAudit, type Clock } from './core.ts'
import type { Db } from './db.ts'
import { DEMO_LOGINS } from './demo.ts'
import { AppError, forbidden, invalid, notFound } from './errors.ts'
import { SECURITY_HEADERS } from './headers.ts'
import { insights, searchRecords } from './insights.ts'
import { importLegacy } from './legacy.ts'
import { checkRange, Reports } from './reports.ts'
import { isISODate } from '../src/finance/calendar.ts'

const MB = 1024 * 1024

export interface App {
  db: Db
  clock: Clock
  books: Books
  commands: Commands
  reports: Reports
  auth: Auth
  backups: Backups
  config: Config
}

export function createApp(db: Db, clock: Clock, config: Config): App {
  const books = new Books(db, clock)
  const commands = new Commands(books)
  return {
    db, clock, books, commands, config,
    reports: new Reports(books, (id) => commands.settlement(id)),
    auth: new Auth(db, clock, config.idleHours, config.maxDays),
    backups: new Backups(books, config.backupDirs, config.backupPassphrase),
  }
}

/* ------------------------------------------------------------------ */
/* Routes                                                              */
/* ------------------------------------------------------------------ */

interface Ctx {
  app: App
  p: string[]
  q: URLSearchParams
  body: unknown
  user: User
  session: ActiveSession
}
interface Route {
  method: string
  pattern: RegExp
  permission: Permission
  run: (c: Ctx) => unknown
}

const page = (q: URLSearchParams) => {
  const int = (name: string, fallback: number, max: number) => {
    const n = Number(q.get(name) ?? fallback)
    return Number.isInteger(n) && n >= 1 ? Math.min(n, max) : fallback
  }
  return { page: int('page', 1, 1_000_000), pageSize: int('pageSize', 25, 500) }
}
const opt = (q: URLSearchParams, name: string) => q.get(name) || undefined
const dateOf = (v: string | null | undefined) => {
  if (!v) return undefined
  if (!isISODate(v)) throw invalid('Enter a valid date.')
  return v
}
const range = (q: URLSearchParams) => checkRange(q.get('from'), q.get('to'))
const dates = (q: URLSearchParams) => ({ from: dateOf(q.get('from')), to: dateOf(q.get('to')) })

const routes: Route[] = []
/** ":x" in a path matches one segment and is passed in ctx.p, in order. */
const on = (method: string, path: string, permission: Permission, run: Route['run']) =>
  routes.push({ method, pattern: new RegExp(`^${path.replace(/:\w+/g, '([^/]+)')}$`), permission, run })

on('GET', '/users', 'settings:users', ({ app }) => app.auth.users())
on('GET', '/sessions', 'settings:self', ({ app, session }) => app.auth.sessions(session))
on('DELETE', '/sessions/:id', 'settings:self', ({ app, session, p }) => app.auth.revoke(session, p[0]!))
on('POST', '/sessions/revoke-others', 'settings:self', ({ app, session }) => app.auth.revokeOthers(session))
on('POST', '/auth/password', 'settings:self', ({ app, session, body }) => {
  const b = body as { currentPassword?: unknown; newPassword?: unknown }
  if (typeof b.currentPassword !== 'string' || typeof b.newPassword !== 'string') throw invalid('Enter both passwords.')
  app.auth.changePassword(session, b.currentPassword, b.newPassword)
})

on('GET', '/customers', 'customers:read', ({ app, q }) => app.reports.customers({ search: opt(q, 'search'), status: opt(q, 'status'), ...page(q) }))
on('GET', '/customers/duplicates', 'customers:read', ({ app, q }) => app.reports.duplicateCustomers(q.get('name') ?? '', q.get('phone') ?? ''))
on('POST', '/customers', 'customers:write', ({ app, user, body }) => app.commands.createCustomer(user, body))
on('GET', '/customers/:id', 'customers:read', ({ app, p }) => app.reports.customer(p[0]!))
on('PATCH', '/customers/:id', 'customers:write', ({ app, user, body, p }) => app.commands.updateCustomer(user, p[0]!, body))

on('GET', '/accounts', 'accounts:read', ({ app, q }) => app.reports.accounts({ customerId: opt(q, 'customerId'), status: opt(q, 'status'), financeType: opt(q, 'financeType'), ...page(q) }))
on('POST', '/accounts', 'accounts:write', ({ app, user, body }) => app.commands.createAccount(user, body))
on('POST', '/loans', 'accounts:write', ({ app, user, body }) => app.commands.giveLoan(user, body))
on('GET', '/collect', 'transactions:read', ({ app }) => app.reports.collect())
on('GET', '/accounts/:id', 'accounts:read', ({ app, p }) => app.books.account(p[0]!))
on('GET', '/accounts/:id/terms', 'accounts:read', ({ app, p }) => { app.books.accountRow(p[0]!); return app.books.terms(p[0]!).reverse() })
on('POST', '/accounts/:id/terms', 'terms:write', ({ app, user, body, p }) => app.commands.updateTerms(user, p[0]!, body))
on('GET', '/accounts/:id/ledger', 'transactions:read', ({ app, p }) => app.reports.ledger(p[0]!))
on('GET', '/accounts/:id/interest', 'accounts:read', ({ app, p, q }) => { app.books.accountRow(p[0]!); return app.books.interest(p[0]!, dateOf(q.get('asOf'))) })
on('POST', '/accounts/:id/interest', 'transactions:record', ({ app, user, body, p }) => app.commands.postInterest(user, p[0]!, body))
on('GET', '/accounts/:id/schedule', 'accounts:read', ({ app, p }) => { app.books.accountRow(p[0]!); return app.books.dueItems({ accountId: p[0]! }, true) })
on('POST', '/accounts/:id/schedule', 'terms:write', ({ app, user, body, p }) => app.commands.saveSchedule(user, p[0]!, body))
on('GET', '/accounts/:id/settlement', 'accounts:read', ({ app, p }) => app.commands.settlement(p[0]!))
on('POST', '/accounts/:id/close', 'accounts:close', ({ app, user, body, p }) => app.commands.closeAccount(user, p[0]!, body))
on('POST', '/accounts/:id/cancel', 'accounts:close', ({ app, user, body, p }) => app.commands.cancelAccount(user, p[0]!, body))

on('GET', '/collateral', 'collateral:read', ({ app, q }) => app.reports.collateral({ accountId: opt(q, 'accountId'), customerId: opt(q, 'customerId'), status: opt(q, 'status'), ...page(q) }))
on('POST', '/collateral/:id/photos', 'collateral:write', ({ app, user, body, p }) => app.commands.addCollateralPhotos(user, p[0]!, body))
on('POST', '/collateral/:id/release', 'collateral:release', ({ app, user, body, p }) => app.commands.releaseCollateral(user, p[0]!, body))

on('GET', '/transactions', 'transactions:read', ({ app, q }) => app.reports.transactions({
  customerId: opt(q, 'customerId'), accountId: opt(q, 'accountId'), type: opt(q, 'type'), method: opt(q, 'method'), search: opt(q, 'search'), ...dates(q), ...page(q),
}))
on('POST', '/transactions', 'transactions:record', ({ app, user, body }) => app.commands.createTransaction(user, body))
on('POST', '/transactions/:id/reverse', 'transactions:reverse', ({ app, user, body, p }) => app.commands.reverseTransaction(user, p[0]!, body))
on('GET', '/receipts/:id', 'receipts:print', ({ app, p }) => app.commands.receipt(p[0]!))

on('GET', '/schedules/due', 'transactions:read', ({ app, q }) => app.reports.dueItems({ date: dateOf(q.get('date')), includeUpcoming: q.get('includeUpcoming') === 'true', onlyOverdue: q.get('onlyOverdue') === 'true' }))
on('POST', '/schedules/:id/follow-up', 'collections:manage', ({ app, user, body, p }) => app.commands.setFollowUp(user, p[0]!, body))

on('POST', '/cashbook/opening', 'cashbook:write', ({ app, user, body }) => app.commands.setOpeningCash(user, body))
on('GET', '/cashbook/:date', 'cashbook:read', ({ app, p }) => cashbookDay(app.books, dateOf(p[0])!))
on('POST', '/cashbook/:date/count', 'cashbook:write', ({ app, user, body, p }) => app.commands.recordCashCount(user, p[0]!, body))
on('GET', '/expenses', 'expenses:read', ({ app, q }) => app.reports.expenses({ category: opt(q, 'category'), method: opt(q, 'method'), ...dates(q), ...page(q) }))
on('POST', '/expenses', 'expenses:write', ({ app, user, body }) => app.commands.createExpense(user, body))
on('POST', '/expenses/:id/reverse', 'expenses:write', ({ app, user, body, p }) => app.commands.reverseExpense(user, p[0]!, body))

on('GET', '/reports/daily', 'reports:view', ({ app, q }) => app.reports.daily(range(q)))
on('GET', '/reports/weekly', 'reports:view', ({ app, q }) => app.reports.weekly(range(q)))
on('GET', '/reports/monthly-comparison', 'reports:view', ({ app }) => app.reports.monthly())
on('GET', '/reports/outstanding', 'reports:view', ({ app, q }) => app.reports.outstanding({ financeType: opt(q, 'financeType'), status: opt(q, 'status') }))
on('GET', '/reports/customer/:id', 'reports:view', ({ app, p, q }) => app.reports.customer(p[0]!, q.get('from') ? range(q) : undefined))
on('GET', '/reports/dashboard', 'reports:view', ({ app, q }) => app.reports.dashboard(range(q)))
on('GET', '/reports/collections', 'reports:view', ({ app, q }) => app.reports.collections(range(q), q.get('groupBy') === 'month' ? 'month' : 'day'))
on('GET', '/reports/finance-types', 'reports:view', ({ app, q }) => app.reports.financeTypes(range(q)))
on('GET', '/reports/schedules', 'reports:view', ({ app, q }) => app.reports.schedules({ customerId: opt(q, 'customerId'), status: opt(q, 'status') }))
on('GET', '/reports/closed', 'reports:view', ({ app, q }) => app.reports.closed(range(q)))
on('GET', '/insights', 'reports:view', ({ app }) => insights(app.books, app.reports))
on('GET', '/search', 'reports:view', ({ app, q }) => searchRecords(app.books, (q.get('q') ?? '').slice(0, 300)))

on('GET', '/business', 'settings:self', ({ app }) => app.books.profile())
on('PUT', '/business', 'settings:users', ({ app, user, body }) => app.commands.saveProfile(user, body))
on('GET', '/audit', 'audit:read', ({ app, q }) => {
  const p = page(q)
  return { ...listAudit(app.db, { ...p, entityType: opt(q, 'entityType'), actorId: opt(q, 'actorId'), ...dates(q) }), ...p }
})
on('GET', '/backup', 'backup:view', ({ app }) => app.backups.status())
on('POST', '/backup', 'backup:view', ({ app, user }) => app.backups.create(user))
on('POST', '/backup/restore-test', 'backup:restore', ({ app, user }) => app.backups.restoreTest(user))
on('GET', '/integrity', 'backup:view', ({ app }) => app.reports.integrity())
on('POST', '/import/legacy', 'backup:restore', ({ app, user, body }) => importLegacy(app.books, user, body))

/** Would lock out other visitors, or let a stranger fill the disk of a hosted demonstration. */
const SHARED_DEMO_OFF = [/^POST \/auth\/password$/, /^DELETE \/sessions\//, /^POST \/sessions\//, /^GET \/sessions$/, /^POST \/import\//, /^POST \/backup/, /^PUT \/business$/]

/* ------------------------------------------------------------------ */
/* Transport                                                           */
/* ------------------------------------------------------------------ */

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.woff2': 'font/woff2', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.map': 'application/json',
}

function readBody(req: IncomingMessage, limit: number): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = []
    let size = 0
    req.on('data', (c: Buffer) => {
      size += c.length
      if (size > limit) {
        reject(new AppError(413, 'The upload is too large. Use fewer or smaller photos.'))
        req.pause()
        return
      }
      chunks.push(c)
    })
    req.on('error', reject)
    req.on('end', () => {
      if (size === 0) return resolve({})
      try {
        const v: unknown = JSON.parse(Buffer.concat(chunks).toString('utf8'))
        if (!v || typeof v !== 'object') throw new Error('not an object')
        resolve(v)
      } catch {
        reject(new AppError(400, 'The request could not be read.'))
      }
    })
  })
}

export function createHttpServer(app: App): Server {
  const { config, auth } = app
  const secure = config.publicOrigin?.startsWith('https://') ?? false
  const cookieName = secure ? '__Host-fms' : 'fms'
  const cookie = (value: string, maxAge: number) =>
    `${cookieName}=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${secure ? '; Secure' : ''}`
  const publicHost = config.publicOrigin ? new URL(config.publicOrigin).host : null

  /** Only known names or plain IP addresses. Stops a hostile site from pointing its own domain at this server. */
  const knownHost = (host: string | undefined): boolean => {
    if (!host) return false
    if (host === publicHost) return true
    let name: string
    try {
      name = new URL(`http://${host}`).hostname.replace(/^\[|\]$/g, '')
    } catch {
      return false
    }
    return name === 'localhost' || isIP(name) !== 0 || name === config.host
  }

  const token = (req: IncomingMessage) =>
    (req.headers.cookie ?? '').split(';').map((c) => c.trim()).find((c) => c.startsWith(`${cookieName}=`))?.slice(cookieName.length + 1) ?? null

  const send = (res: ServerResponse, status: number, data: unknown) => {
    if (data === undefined) {
      res.writeHead(204).end()
      return
    }
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' }).end(JSON.stringify(data))
  }

  async function api(req: IncomingMessage, res: ServerResponse, url: URL): Promise<void> {
    const path = url.pathname.slice(4)
    const method = req.method ?? 'GET'
    res.setHeader('Cache-Control', 'no-store')
    if (method !== 'GET') {
      // A browser cannot send this header across sites without permission, which this server never gives.
      if (req.headers['x-fms-client'] !== '1') throw forbidden()
      const origin = req.headers.origin
      if (origin && origin !== config.publicOrigin && !(URL.canParse(origin) && new URL(origin).host === req.headers.host)) throw forbidden()
    }
    if (path === '/meta' && method === 'GET') return send(res, 200, { demo: config.demo, locked: !config.demo && !isApproved(app.db), setupRequired: auth.userCount() < 1, ...(config.demo ? { demoLogins: Object.values(DEMO_LOGINS), ...(config.demoNotice ? { notice: config.demoNotice } : {}), ...(config.demoShared ? { shared: true } : {}) } : {}) })
    if (path === '/auth/login' && method === 'POST') {
      const b = (await readBody(req, 10_000)) as { email?: unknown; password?: unknown }
      if (typeof b.email !== 'string' || typeof b.password !== 'string' || b.password.length > 1000) throw invalid('Enter your email and password.')
      const forwarded = publicHost ? req.headers['x-forwarded-for'] : undefined
      const address = String(forwarded ?? req.socket.remoteAddress ?? '').split(',').at(-1)!.trim()
      const { token: t, session } = auth.login(b.email, b.password, req.headers['user-agent'] ?? 'Unknown device', address)
      res.setHeader('Set-Cookie', cookie(t, config.maxDays * 86_400))
      return send(res, 200, { user: session.user, expiresAt: session.expiresAt } satisfies Session)
    }

    let session: ActiveSession
    try {
      session = auth.authenticate(token(req))
    } catch (err) {
      if (path === '/auth/session') return send(res, 200, null)
      throw err
    }
    if (path === '/auth/session' && method === 'GET') return send(res, 200, { user: session.user, expiresAt: session.expiresAt } satisfies Session)
    if (path === '/auth/logout' && method === 'POST') {
      auth.logout(session)
      res.setHeader('Set-Cookie', cookie('', 0))
      return send(res, 204, undefined)
    }

    const photo = /^\/photos\/([\w-]+)$/.exec(path)
    if (photo && method === 'GET') {
      if (!can(session.user.role, 'customers:read')) throw forbidden()
      const row = app.db.get<{ content_type: string; data: Uint8Array }>('SELECT content_type, data FROM photos WHERE id = ?', photo[1]!)
      if (!row) throw notFound('Photo')
      res.writeHead(200, { 'Content-Type': row.content_type, 'Cache-Control': 'private, no-store', 'Content-Disposition': 'inline' }).end(row.data)
      return
    }

    let pathExists = false
    for (const route of routes) {
      const m = route.pattern.exec(path)
      if (!m) continue
      pathExists = true
      if (route.method !== method) continue
      if (!can(session.user.role, route.permission)) throw forbidden()
      if (method !== 'GET' && !config.demo && needsApproval(route.permission, path) && !isApproved(app.db)) throw new AppError(423, LOCKED_MESSAGE)
      if (config.demoShared && SHARED_DEMO_OFF.some((r) => r.test(`${method} ${path}`))) throw new AppError(403, 'This is switched off in the public demonstration, because visitors share the sign-ins.')
      let p: string[]
      try {
        p = m.slice(1).map(decodeURIComponent)
      } catch {
        throw notFound('Page')
      }
      const body = method === 'GET' ? undefined : await readBody(req, path === '/import/legacy' ? 60 * MB : 40 * MB)
      // The session may have been revoked while a large upload was arriving.
      if (body !== undefined) auth.authenticate(token(req))
      return send(res, 200, route.run({ app, p, q: url.searchParams, body, user: session.user, session }) ?? undefined)
    }
    throw pathExists ? new AppError(405, 'Not supported.') : notFound('Page')
  }

  /** Built files with a content hash in their name never change, so each is compressed once. */
  const packed = new Map<string, Buffer>()

  function assets(req: IncomingMessage, res: ServerResponse, url: URL): void {
    if (req.method !== 'GET' && req.method !== 'HEAD') throw new AppError(405, 'Not supported.')
    let name: string
    try {
      name = normalize(decodeURIComponent(url.pathname))
    } catch {
      throw notFound('Page')
    }
    let file = join(config.distDir, name)
    if (!file.startsWith(config.distDir + sep) || !existsSync(file) || !statSync(file).isFile()) {
      if (extname(name)) throw notFound('File')
      file = join(config.distDir, 'index.html')
      if (!existsSync(file)) throw new AppError(503, 'The interface is not built yet. Run "npm run build" first.')
    }
    const hashed = name.startsWith(`${sep}assets${sep}`)
    const headers: Record<string, string> = {
      'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream',
      'Cache-Control': hashed ? 'public, max-age=31536000, immutable' : 'no-cache',
    }
    // Only the public program files are compressed, never an answer with records in it.
    if (hashed && /\.(js|css)$/.test(file)) {
      headers.Vary = 'Accept-Encoding'
      if (/\bgzip\b/.test(String(req.headers['accept-encoding'] ?? ''))) {
        const data = packed.get(file) ?? gzipSync(readFileSync(file))
        packed.set(file, data)
        res.writeHead(200, { ...headers, 'Content-Encoding': 'gzip', 'Content-Length': String(data.length) }).end(req.method === 'HEAD' ? undefined : data)
        return
      }
    }
    res.writeHead(200, headers)
    if (req.method === 'HEAD') res.end()
    else createReadStream(file).pipe(res)
  }

  const server = createServer((req, res) => {
    for (const [name, value] of Object.entries(SECURITY_HEADERS)) res.setHeader(name, value)
    if (secure) res.setHeader('Strict-Transport-Security', 'max-age=31536000')
    void (async () => {
      try {
        if (!knownHost(req.headers.host)) throw new AppError(421, 'Unknown address. Set FMS_PUBLIC_ORIGIN to the address you use.')
        const url = new URL(req.url ?? '/', 'http://local')
        if (url.pathname === '/api' || url.pathname.startsWith('/api/')) await api(req, res, url)
        else assets(req, res, url)
      } catch (err) {
        if (res.headersSent) return void res.destroy()
        const known = err instanceof AppError ? err : translate(err)
        if (known.status === 401 && token(req)) res.setHeader('Set-Cookie', cookie('', 0))
        if (known.status === 413) res.setHeader('Connection', 'close')
        send(res, known.status, { message: known.message, ...(known.fieldErrors ? { fieldErrors: known.fieldErrors } : {}) })
      }
    })()
  })
  server.requestTimeout = 120_000
  server.headersTimeout = 20_000
  return server
}

/** Database guards become a plain refusal; anything else is logged and stays private. */
function translate(err: unknown): AppError {
  const message = err instanceof Error ? err.message : String(err)
  if (/constraint|append-only|cannot be (deleted|changed)|account is closed/i.test(message)) {
    console.error('[refused by database]', message)
    return new AppError(409, 'The database refused this change, so nothing was saved. Refresh and check the record.')
  }
  console.error('[error]', err)
  return new AppError(500, 'The server could not complete the request. Nothing was saved.')
}

