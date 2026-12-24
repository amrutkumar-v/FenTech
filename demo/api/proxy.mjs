/**
 * Public side of the demonstration. The screens are plain files; only /api comes here.
 * It wakes the private virtual machine that holds the server and its SQLite file, and passes the request on.
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import { Sandbox } from '@vercel/sandbox'

const NAME = process.env.DEMO_SANDBOX ?? 'fintech-demo'
const KEY = process.env.GATE_KEY
const ORIGIN = process.env.PUBLIC_ORIGIN
const PORT = 3000
const HOME = '/vercel/sandbox/app'
const MIN = 60_000
const AWAKE = 5 * MIN // it sleeps this long after the last visit
const DAILY = 5 * 60 * MIN // and never runs longer than this in a day, which keeps the free allowance safe

let live = null // { base, until, box }

async function startServer(box) {
  // The program is always written again, so a new release also reaches a saved machine.
  await box.writeFiles(['server.mjs', 'gate.mjs'].map((f) => ({ path: `${HOME}/server/${f}`, content: readFileSync(join(process.cwd(), 'machine', f)) })))
  await box.runCommand({ cmd: 'node', args: [`${HOME}/server/gate.mjs`], detached: true, env: { GATE_KEY: KEY, PUBLIC_ORIGIN: ORIGIN, SERVER: `${HOME}/server/server.mjs` } })
}

const answers = (base) => fetch(`${base}/api/meta`, { headers: { 'x-gate-key': KEY }, signal: AbortSignal.timeout(3000) }).then((r) => r.ok && r.headers.has('x-gate'), () => false)

class Resting extends Error {}

/** Counts the running time of the day from the machine's own total, kept as a tag on it. */
async function checkAllowance(box) {
  const day = new Date().toISOString().slice(0, 10)
  const total = Math.floor(box.totalDurationMs ?? 0)
  if (box.tags?.day !== day) return void (await box.update({ tags: { day, base: String(total) } }))
  if (total - Number(box.tags.base) > DAILY) throw new Resting()
}

async function wake() {
  if (!KEY || !ORIGIN) throw new Error('GATE_KEY and PUBLIC_ORIGIN must be set in the hosting project.')
  let box = await Sandbox.get({ name: NAME }).catch((err) => { if (err?.response?.status === 404) return null; throw err })
  if (box && box.status !== 'running') await checkAllowance(box)
  box = await Sandbox.getOrCreate({
    name: NAME, resume: true, image: 'vercel/sandbox/node:24', region: 'bom1', resources: { vcpus: 1 }, ports: [PORT], timeout: AWAKE, persistent: true,
    networkPolicy: 'deny-all', // the server needs nothing from the internet
    keepLastSnapshots: { count: 2, expiration: 0 },
  })
  const base = box.domain(PORT)
  if (!(await answers(base))) await startServer(box)
  for (let i = 0; i < 60; i += 1) {
    if (await answers(base)) return { base, box, until: box.expiresAt ? +box.expiresAt : Date.now() + MIN }
    await wait(250)
  }
  throw new Error('The server inside the machine did not answer.')
}

let waking = null
const machine = (fresh) => {
  if (live && !fresh && Date.now() < live.until - 5000) return live
  waking ??= wake().then((m) => (live = m)).finally(() => { waking = null })
  return waking
}

const DROP = /^(host|connection|content-length|transfer-encoding|accept-encoding|forwarded|x-forwarded-.*|x-real-ip|x-vercel-.*|x-gate-key|x-visitor)$/i

async function pass(m, req, body) {
  const url = new URL(req.url)
  const headers = new Headers([...req.headers].filter(([k]) => !DROP.test(k)))
  headers.set('x-gate-key', KEY)
  headers.set('x-visitor', (req.headers.get('x-real-ip') ?? 'unknown').trim())
  url.searchParams.delete('path')
  const path = url.pathname.startsWith('/api/proxy') ? `/api/${new URL(req.url).searchParams.get('path') ?? ''}` : url.pathname
  const r = await fetch(`${m.base}${path}${url.search}`, { method: req.method, headers, body, redirect: 'manual', signal: AbortSignal.timeout(25_000) })
  if (!r.headers.has('x-gate')) throw new Error('asleep')
  return r
}

async function handle(req) {
  const body = req.method === 'GET' || req.method === 'HEAD' ? undefined : Buffer.from(await req.arrayBuffer())
  try {
    let r
    try {
      r = await pass(await machine(false), req, body)
    } catch (err) {
      if (err instanceof Resting) throw err
      // The machine went to sleep. Every entry carries its own ID, so sending it again cannot record it twice.
      live = null
      r = await pass(await machine(true), req, body)
    }
    if (live && live.until - Date.now() < 2 * MIN) {
      const m = live
      await m.box.extendTimeout(AWAKE - MIN).then(() => { m.until += AWAKE - MIN }, () => {})
    }
    const headers = new Headers(r.headers)
    for (const h of ['x-gate', 'connection', 'keep-alive', 'transfer-encoding', 'content-encoding', 'content-length']) headers.delete(h)
    return new Response(r.status === 204 ? null : r.body, { status: r.status, headers })
  } catch (err) {
    const resting = err instanceof Resting
    if (!resting) console.error('[demo]', err)
    return Response.json({ message: resting ? 'The demonstration has used its free time for today. It opens again tomorrow (UTC).' : 'The demonstration is starting. Try again in a moment.' }, { status: 503, headers: { 'Cache-Control': 'no-store' } })
  }
}

export default { fetch: handle }
