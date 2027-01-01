# Operations guide

For the person who looks after the computer. The short version for the owner is [OWNER-GUIDE.md](OWNER-GUIDE.md).

## Install

On Windows, `Install.cmd` does steps 3 to 5 and `Start.cmd` does step 6.

1. Install Node.js 24 or newer and copy this folder to the computer that will hold the records.
2. Turn on disk encryption (BitLocker or Device Encryption on Windows). The database file itself is **not** encrypted; backups are.
3. In this folder:

   ```bash
   npm install --legacy-peer-deps
   npm run build
   ```

4. Copy `.env.example` to `.env.local` and fill it in. Git ignores that file.

   ```ini
   # Two folders on different disks. One should leave the building (USB disk or a synced folder).
   FMS_BACKUP_DIRS=E:\finance-backups;D:\finance-backups
   # Long and unique. Without it a backup cannot be opened by anyone.
   FMS_BACKUP_PASSPHRASE=choose your own long passphrase
   FMS_BACKUP_EVERY_HOURS=12
   ```

   **Write the passphrase on paper and keep it away from the computer.** If the computer and the passphrase are both lost, the records are lost.
5. Run `npm run setup` to create the operator and the administrator.
6. Run `npm start` and open http://localhost:8790.
7. As administrator, fill in the business name (Settings), then open Settings → Backup and data check: back up, then test the newest backup.

### The approval lock

A new system refuses every entry that concerns money, accounts, terms or collateral (HTTP 423). Customers, settings, backups and reports work. The server decides this, so entries sent later from a device are refused too; they stay on that device under "Entries on this device" and can be sent again.

- `npm run approve` unlocks it after the signed [checklist](BUSINESS-VALIDATION.md). It asks for the names, the dates and where the paper is kept.
- `npm run lock` locks it again and asks for a reason.
- Both are written to the audit trail and cannot be deleted. They are part of every backup: restoring a backup from before the approval locks the system again.
- `RULES_VERSION` in `server/approval.ts` must be raised whenever a calculation rule changes. Older approvals then stop counting.

This lock prevents real entries by mistake. It cannot stop somebody who controls the computer and answers the questions falsely.

The server must be running for the app to work. To start it with Windows, add a Task Scheduler task "At log on" that runs `npm start` in this folder.

### All settings

| Setting | Default | Meaning |
| --- | --- | --- |
| `FMS_HOST` | `127.0.0.1` | Address to listen on. The default allows this computer only |
| `FMS_PORT` | `8790` | Port |
| `FMS_DB` | `data/finance.sqlite` | Database file |
| `FMS_PUBLIC_ORIGIN` | none | Public `https://` address, if any |
| `FMS_TIMEZONE` | `Asia/Kolkata` | Decides what "today" is |
| `FMS_SESSION_IDLE_HOURS` / `FMS_SESSION_MAX_DAYS` | `12` / `7` | When a device must sign in again |
| `FMS_BACKUP_DIRS` | none | Backup folders, separated by `;` |
| `FMS_BACKUP_PASSPHRASE` | none | Needed for any backup |
| `FMS_BACKUP_EVERY_HOURS` | `0` (off) | Automatic backups while the server runs |

### Phones and other computers

Phones need HTTPS: without it the browser will not install the app or let it work offline, and passwords would cross the network unprotected. Leave `FMS_HOST` as it is, put an HTTPS proxy in front (Tailscale Serve or Caddy, for example) and set `FMS_PUBLIC_ORIGIN` to the address it gives you. Prefer a private network to a public address. This setup was not tested as part of this work: check sign-in, a payment and offline use on the phone first.

## Every day

- Record payments as they happen. "Not uploaded" at the top of the screen means some entries are only on that device.
- In the evening: Cashbook → Count cash. Explain any difference in the note.

## Every week

- Settings → Backup and data check: the last backup is recent, and the data check passes.
- Settings → Entries on this device, on each device: nothing waiting, nothing refused.

## Reconciliation

Once a month, or whenever a figure is doubted:

1. Cashbook: the counted cash matches the expected cash, and every difference has a note.
2. Bank and UPI: compare Reports → Collections and the transaction list (method UPI or bank) with the bank statement, by reference number.
3. Reports → Outstanding: compare the total and a few accounts with the customers' receipts.
4. Settings → Backup and data check → Run check.

What the data check proves: the file is intact, entries add up, corrections cancel their originals, receipts show the ledger's amounts and dates, balances agree with a second calculation, and the audit history is unbroken. *Changes outside the app* compares entries, receipts, terms, expenses, cash counts, schedules, approvals and history with a fingerprint stored when they were saved.

What it does **not** notice: changes to customer details, photos, users or follow-up notes, changes made before the upgrade to 1.0.1, and the work of a skilled person with access to the computer who also recalculates the fingerprints. The Windows account and disk encryption protect against that, and printed receipts and older backups allow a comparison.

## Every month

- Test the newest backup (one button).
- Copy a backup to a place outside the building.
- Old backups are never deleted automatically. Remove them by hand when space runs short.

## Entries made offline

New customers, accounts, loans given, payments, expenses, cash counts and follow-ups are kept on the device and sent when the server is back. Everything else needs the server: posting interest, reversals, changed terms, schedules, collateral release and closing. An account for a customer who is still waiting can be opened only after that customer is uploaded.

If the server refuses an entry or finds a possible duplicate, it stays under Settings → Entries on this device until someone decides. Never clear the browser's data while entries are waiting; that erases them.

## Correcting mistakes

Open the entry, choose Reverse and give a reason, then record it correctly. A cancelled entry is treated as if it never took place, also for interest.

## When something goes wrong

**Forgotten password.** `npm run password` on the server computer. All devices of that user are signed out.

**Lost phone.** Administrator: Settings → Signed-in devices → sign it out, then set a new password for that user with `npm run password`. Entries still waiting on that phone are lost.

**Power cut or crash.** Start the server again and run `npm run check`. Every confirmed entry is on disk.

**The server does not start and says that the database file is damaged.** The whole file is checked at every start, and the server does not write into a damaged one. Make a copy of the `data` folder. Restore the last good backup, as described below.

**Something else fails.** The reason is in the black window. There is no log file, so copy the text before closing it.

**Data check reports a problem.** Stop entering records. Make a copy of the `data` folder, then restore the last good backup.

**Restore a backup.**

1. Stop the server (Ctrl+C).
2. `npm run verify-backup -- "E:\finance-backups\finance-….fmsbackup"`
3. `npm run restore -- "E:\finance-backups\finance-….fmsbackup"` and type `RESTORE`.
4. `npm start`. Everybody signs in again.

This also works when the current database is damaged or missing. The replaced database is kept as `data/finance.sqlite.replaced-…`; a damaged one stays exactly as it was, with its `-wal` and `-shm` files. Keep them until the records have been compared. Entries made after the backup must be entered again.

**New computer.** Install as above, without `npm run setup`, then restore. Users and passwords are in the backup.

## Updating the app

1. `npm run backup`, and stop the server.
2. Get the new version, then `npm install --legacy-peer-deps`, `npm test`, `npm run build`.
3. `npm start`, then `npm run check`.

**Going back:** stop the server, return to the earlier version, build it, and restore the backup from step 1 if the new version changed the database. An older version refuses to open a newer database and leaves it unchanged.

## Records from the first version of the app

That version kept records inside one browser, tied to the address it was opened at (for example `http://localhost:5173`). They are not visible at the new address.

1. In that browser, open the old address. If the old app no longer runs, `npm run dev` serves the new one at `http://localhost:5173`; run `npm start` beside it.
2. As administrator: Settings → Backup and data check → **Save as a file**. Keep this file.
3. At the normal address, before entering anything else, choose that file in the same place and import it.

Demo records are left out. If one record breaks a rule, nothing is imported and the message names it. Afterwards compare the totals with the old app.
