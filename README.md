# Finance Management System

Private record keeping for a small lending business: customers, one account per finance type, ledgers, collateral, collections, cashbook, receipts and reports. It is made for one person, whose sign-in (**administrator**) can do everything. A helper can get an **operator** sign-in that records daily business only. Every page can be read in English or Kannada; the translation is part of the app and uses no outside service (`src/i18n`).

One Node.js process serves the app and keeps every record in one SQLite file on your own computer. Nothing is sent to an outside service.

## Try the demo

**Online:** https://fintech-demo-three.vercel.app. All records are invented, everyone sees the same ones, and they are erased every day. Never enter real names, phone numbers or photos. The first page after a pause takes a few seconds. [How it is hosted](demo/README.md).

![Dashboard](docs/screenshots/desktop-dashboard.png)

**On your own computer:** needs [Node.js](https://nodejs.org) 24 or newer.

```bash
npm install --legacy-peer-deps
npm run build
npm run demo
```

Open http://localhost:8790. All records are invented and stay in `data/demo.sqlite`, apart from real ones.

| Sign in as | Email | Password |
| --- | --- | --- |
| Operator | `operator@demo.local` | `demo-operator` |
| Administrator | `admin@demo.local` | `demo-administrator` |

To start the demo afresh, stop it and delete the files `data/demo.sqlite*`.

## Real use

On Windows, open `Install.cmd` once and then `Start.cmd`. The [owner's guide](docs/OWNER-GUIDE.md) explains it step by step; [docs/OPERATIONS.md](docs/OPERATIONS.md) has the details.

**Real entries are locked.** The server refuses loans, payments and every other money entry until the owner has approved the [calculation rules and decisions](docs/BUSINESS-VALIDATION.md), an adviser has checked the legal points, and this is recorded with `npm run approve`. No approval has been given so far.

## Rules the system keeps

- Money is counted in whole paise. Interest uses exact decimals and is rounded once.
- No rate, penalty, grace period or allocation order is built in. Interest is calculated only from terms and rules recorded on the account; otherwise the app says it is not configured.
- Calculated interest is a proposal. It joins the balance only when the operator posts it.
- Every payment is split between principal, interest and other dues. Typing the amount fills in principal and interest (oldest instalment first, interest before principal). Both can be changed before saving, and other dues are optional.
- Posted entries cannot be changed or deleted, not even with direct SQL. A mistake is corrected by a linked reversal with a reason.
- An account closes only at a zero balance with no interest left to post.
- Entries made offline wait on the device and reach the server exactly once.

## Commands

| Command | Purpose |
| --- | --- |
| `npm start` | Run the real system |
| `npm run demo` | Run with invented records |
| `npm run setup` | Create your sign-in, and a second one for a helper if you want it |
| `npm run approve` / `npm run lock` | Record the owner's approval, or withdraw it |
| `npm run password` | Set a forgotten password |
| `npm run backup` / `verify-backup -- <file>` / `restore -- <file>` | Backup and recovery |
| `npm run check` | Recalculate balances and look for damaged records |
| `npm run dev` | Development server; run `npm run demo` beside it |
| `npm run build:demo` | Put the online demonstration together in `demo/out` |
| `npm test`, `npm run lint`, `npm run build` | Checks before a change goes live |

## Code

| Folder | Content |
| --- | --- |
| `src/finance` | Calculation engine and calendar: the only place money is calculated |
| `server` | HTTP, sign-in, ledger commands, reports, backup, command line |
| `src/features` | Screens |
| `src/offline` | Entries waiting on the device |
| `demo` | Hosting of the online demonstration. The real system does not use it |
| `src/api`, `src/domain` | Shared types and server calls |

More: [Acceptance report](docs/READINESS-REPORT.md) · [API](docs/API.md) · [SRS traceability](docs/SRS-TRACEABILITY.md) · [Implementation report](docs/IMPLEMENTATION-REPORT.md)
