# Online demonstration

https://fintech-demo-three.vercel.app

Invented records only. This folder is not part of the real system, which stays on the owner's computer.

## How it works

1. Vercel serves the screens as plain files over HTTPS.
2. Requests to `/api` reach one function (`api/proxy.mjs`). It wakes a private virtual machine in Mumbai and passes the request on.
3. In the machine, `gate.mjs` accepts only requests with a secret key and starts the same server and SQLite database as the real system, in demo mode.
4. After about 5 minutes without visits the machine is saved and switched off. The next visit starts it again with its records, in about 5 seconds.

The machine cannot reach the internet. Records are erased and made anew 24 hours after they were created, at the next visit. Password changes, device lists, imports, manual backups and business details are switched off, so no visitor can lock out another.

## Cost

Free: ₹0. No card and no paid service was added. The [free limits](https://vercel.com/docs/sandbox/pricing) are counted for the whole Vercel account:

| Per month | Free | Protection here |
| --- | --- | --- |
| Memory | 420 GB-hours, about 210 hours at 2 GB | The machine starts no new session after 5 hours of running in a day |
| Processor | 5 hours | About 3 seconds were used for a start with a full check |
| Starts | 5,000 | None. Very many separate visits could use them up |
| Saved storage | 15 GB | Two copies of about 130 MB |

Above a limit Vercel pauses the service and does not charge. **A pause can affect other projects in the same account.** Check Vercel's terms for the free plan before any commercial use of this address; they were not confirmed here.

## Publish a change

```bash
npm run build:demo
cd demo/out
vercel deploy --prod
```

A saved machine gets the new program at its next start. The project needs two production settings: `GATE_KEY` (long random secret) and `PUBLIC_ORIGIN` (the public address).

## Switch it off

```bash
vercel sandbox rm fintech-demo
vercel project rm fintech-demo
```
