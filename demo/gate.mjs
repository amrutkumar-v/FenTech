/**
 * Runs inside the demonstration's virtual machine, in front of the unchanged server.
 * - Lets only the demonstration's own web address through (shared key).
 * - Starts the server, and starts it again if it ever stops.
 * - Replaces all records with fresh invented ones once a day, so nothing a visitor types stays.
 */
import { spawn } from 'node:child_process'
import { createHash, timingSafeEqual } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer, request } from 'node:http'
import { join } from 'node:path'

const { GATE_KEY = '', PUBLIC_ORIGIN = '', GATE_PORT = '3000', DATA_DIR = '/vercel/sandbox/data', SERVER = '', RESET_HOURS = '24' } = process.env
if (!GATE_KEY || !PUBLIC_ORIGIN || !SERVER) throw new Error('GATE_KEY, PUBLIC_ORIGIN and SERVER must be set.')
const INNER = 8790
const host = new URL(PUBLIC_ORIGIN).host
const stamp = join(DATA_DIR, 'created')
const digest = (v) => createHash('sha256').update(v).digest()
const key = digest(GATE_KEY)

let child = null
let resetting = false
function start() {
  mkdirSync(DATA_DIR, { recursive: true })
  if (!existsSync(stamp)) writeFileSync(stamp, String(Date.now()))
  child = spawn(process.execPath, [SERVER], {
    stdio: 'inherit',
    env: {
      PATH: process.env.PATH, FMS_DEMO: '1', FMS_DEMO_SHARED: '1', FMS_PORT: String(INNER), FMS_PUBLIC_ORIGIN: PUBLIC_ORIGIN,
      FMS_DEMO_DB: join(DATA_DIR, 'demo.sqlite'), FMS_DEMO_BACKUPS: join(DATA_DIR, 'backups'),
      FMS_DEMO_NOTICE: 'Everything entered here is visible to other visitors and is erased every day.',
    },
  })
  child.on('exit', () => {
    if (resetting) for (const name of readdirSync(DATA_DIR)) rmSync(join(DATA_DIR, name), { recursive: true, force: true })
    resetting = false
    setTimeout(start, 300)
  })
}
const old = () => existsSync(stamp) && Date.now() - Number(readFileSync(stamp, 'utf8')) > Number(RESET_HOURS) * 3_600_000
function resetIfOld() {
  if (resetting || !child || !old()) return
  resetting = true
  child.kill('SIGTERM')
}

const gate = createServer((req, res) => {
  const given = req.headers['x-gate-key']
  if (typeof given !== 'string' || !timingSafeEqual(digest(given), key)) return void res.writeHead(404).end()
  res.setHeader('X-Gate', '1')
  const { 'x-gate-key': _key, 'x-visitor': visitor, connection: _c, ...headers } = req.headers
  const inner = request({ host: '127.0.0.1', port: INNER, method: req.method, path: req.url, headers: { ...headers, host, 'x-forwarded-for': visitor ?? 'unknown' } }, (r) => {
    res.writeHead(r.statusCode, r.headers)
    r.pipe(res)
  })
  inner.on('error', () => (res.headersSent ? res.destroy() : res.writeHead(503, { 'Content-Type': 'application/json' }).end('{"message":"The demonstration is starting. Try again in a moment."}')))
  req.pipe(inner)
})
// A second gate cannot take the port and ends here, before it starts a second server.
gate.on('error', (err) => { console.error(err.message); process.exit(1) })
gate.listen(Number(GATE_PORT), '0.0.0.0', () => {
  if (old()) for (const name of readdirSync(DATA_DIR)) rmSync(join(DATA_DIR, name), { recursive: true, force: true })
  start()
  setInterval(resetIfOld, 60_000)
})
process.on('SIGTERM', () => { child?.removeAllListeners('exit'); child?.kill('SIGTERM'); setTimeout(() => process.exit(0), 1500) })
