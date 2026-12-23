import { kit } from './testkit.ts'

/** Child process of the crash test: saves 25 payments, then stops in the middle of one and waits to be killed. */
const k = kit('2026-04-01', { path: process.argv[2] })
const acc = k.account()
k.disburse(acc, '10000', '2026-04-01')
console.log('SAVED')
for (let i = 1; i < 25; i += 1) {
  k.pay(acc, '2026-04-01', { principal: String(i) })
  console.log('SAVED')
}
k.app.db.tx(() => {
  k.pay(acc, '2026-04-01', { principal: '999' })
  console.log('HALF')
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 60_000)
})
