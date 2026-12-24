# Implementation report

State on 23 December 2026, release 1.0.2.

## What changed

The first version was a set of screens over a pretend backend that kept its records in one browser. There was no server, no real sign-in and no backup. It could not be made safe for real money by polishing it, so the screens were kept and reworked, and the missing half was built:

- **Server** (`server/`): one Node.js process with a SQLite database, sign-in, roles, audit trail, encrypted backups, restore and a data check.
- **Calculation engine** (`src/finance/`): whole paise, exact decimals, one rounding.
- **Screens**: every page now works with the server; schedules, interest, insights, data check and more reports are new. Obsidian and violet design in dark and light, usable on a phone.
- **Exports**: print or PDF, CSV and Excel from the same column definitions as the screen.
- The pretend backend was removed. `npm run demo` replaces it. Its records can be imported.

## Behaviour that differs from the first version

- Interest received before any was charged no longer lowers the total owed. It is shown as an unmatched credit.
- A cancelled entry is ignored for interest as well. A test in the browser had shown a cancelled payment still lowering interest for the days in between (₹792 instead of ₹1,159).

## Release 1.0.0

- **Approval lock**: real money entries are refused by the server until the owner's approval is recorded (`server/approval.ts`).
- **Start lock**: the old lock file remembered a process number. After a power cut Windows could give that number to another program, and the system then refused to start. It now uses a lock the operating system frees by itself (`server/lock.ts`).
- **Build tool warnings**: patched versions of `glob` and `minimatch` are set in `package.json` under `overrides`. The built app is byte for byte the same as before.
- Messages about terms and interest show dates in the usual form.

## Release 1.0.1

Corrections only. Calculation rules and screens are the same.

- **Restore** works over a damaged database and moves its `-wal`, `-shm` and `-journal` files aside with it.
- **Data check** compares every append-only table with a running fingerprint (`seals`, database version 3), and account and collateral status with the records. The upgrade adds one table, changes no existing row, and first saves a copy as `finance.sqlite.before-v3-…`. Version 1.0.0 refuses the upgraded database.
- **Start** checks the whole file and stops with a clear message when it is damaged.
- Keyboard focus returns to the button that opened a dialog. Empty-state messages are no longer headings.

## Release 1.0.2

Screens, speed and the online demonstration. Calculation rules, ledger, approval lock and database version (3) are the same, so 1.0.1 and 1.0.2 open each other's database.

- **Look:** new navigation (sidebar, icon strip on tablets, bottom bar on phones), dashboard, headings, dialogs that open as a sheet on phones, loading outlines, one Export menu on reports.
- **Fewer steps:** interest can be posted from the payment page; expense and cash count open from the dashboard; the save button shows the amount.
- **Speed:** the program is split and sent compressed, and searches wait until typing stops. The first script was one uncompressed file of 518 kB; it is now three files, 162 kB as sent.
- **Accessibility:** larger touch targets, a title for every page, focus moves to the new page, no sideways scrolling from 360 pixels.
- **Demonstration:** `demo/` hosts invented records. The server has a shared-demo mode (`FMS_DEMO_SHARED`) that switches off password changes, device lists, imports, manual backups and business details. It works only together with `FMS_DEMO`.

Test results, open defects and known limits: [READINESS-REPORT.md](READINESS-REPORT.md).
