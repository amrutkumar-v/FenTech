# Guide for the business owner

The system runs on one Windows computer in your office. It keeps the records on that computer and sends nothing to anyone.

**It starts locked.** You can add customers and look around, but it refuses every loan, payment, expense and cash entry until you have approved the calculation rules and an adviser has checked the legal requirements.

## Install (once)

1. Turn on **BitLocker** or **Device encryption** in the Windows settings. This protects the records if the computer is stolen.
2. Install **Node.js** (the version marked LTS, 24 or newer) from https://nodejs.org.
3. Copy the program folder to the computer, for example to `C:\Finance`.
4. Open **Install.cmd** in that folder. If Windows shows a warning, choose *More info*, then *Run anyway*, but only if you got the folder from the person who prepared it for you.
5. A text window opens for the backup settings. Fill in two folders, best on two different disks (one a USB disk), and a passphrase of at least 12 characters. Save and close it.
6. **Write the passphrase on paper and keep it away from the computer.** Without it nobody can open a backup.
7. Create your sign-in. It can do everything, so one person needs only this one. If a second person will record payments, answer `y` and create a sign-in for them too; it can only do the daily work. Passwords are not shown while you type.

## Start and stop

- Open **Start.cmd**. A black window appears, and then the browser opens http://localhost:8790. Keep the black window open.
- To stop, press **Ctrl+C** in the black window or close it.
- If you see *The system is already running*, just use the browser page that is already open.

## Try it first

In the program folder, type `cmd` in the address bar, press Enter, then type `npm run demo`. This opens a practice version with invented customers, kept apart from your records. The sign-in details are in the [README](../README.md). Close the real system first.

## The two sides

**Collection** opens first and is for the round. **Dashboard** is for looking at the totals, the cashbook and the reports. Switch with the two buttons at the top of the menu, or at the bottom of the screen on a phone.

1. **New account**: take a photo if you like, write the name and the father's or guardian's name, press *Create account*.
2. **Give money**: write the amount, choose gold, papers or free hand, weekly or monthly, how many times, and the interest. The box shows how much to collect each time and how much comes back in all. Gold and papers need a short description and a photo.
3. **Collect money**: the list shows who has to pay today and who is late. Press *Collect money*, check the amount, press *Save payment*. The list, the account and the dashboard change at once.

The amount is divided into principal and interest for you. You can change both, and *Other dues* can stay empty. Under *Paid by* choose Cash, UPI or Other; with Other you can write any message, and it is printed on the receipt.

If someone pays less or more than the instalment, write the amount you really received. The rest stays on the list.

## Kannada or English

Press **ಕನ್ನಡ** at the top of any page, or on the sign-in page. The whole app changes at once and stays that way on this device; **English** changes it back. Names, notes and other texts you type stay as you typed them. Printed receipts and reports follow the chosen language; Excel and CSV files are always in English.

## Before real work

1. Print [the checklist](BUSINESS-VALIDATION.md) and go through it with the person who prepared the system. Compare the examples with loans you have already settled on paper.
2. Give section C to a lawyer or chartered accountant.
3. If an answer differs from what the system does, stop. The system has to be changed and tested first.
4. When everything is signed: in the program folder type `cmd` in the address bar, press Enter, then type `npm run approve`. It asks who approved, when, and where the signed paper is kept. This is recorded permanently.
5. Sign in: enter the business name, make a backup and test it (Settings, *Backup and data check*).

`npm run lock` locks the system again at any time.

## Every day and every week

| When | What |
| --- | --- |
| Each payment | Press *Collect money* at once; the receipt is there if it is wanted |
| Evening | Cashbook, *Count cash* |
| Weekly | *Settings*, *Backup and data check*. The last backup is recent and the data check passes |
| Monthly | Test the newest backup and keep a copy outside the building |

## Who may do what

| | Operator | Administrator |
| --- | --- | --- |
| Customers, accounts, payments, interest, schedules, collateral, cashbook, expenses, receipts, reports | Yes | Yes |
| Cancel entries, change terms, close accounts | Yes | Yes |
| Business name, backups, data check, audit trail, import | No | Yes |

There is one user for each role. Never share a password, and sign out on a device that others use.

## Keep it safe

- Lock Windows when you leave. Whoever controls the computer can reach the database file.
- Do not open, move or edit anything in the `data` folder, except when the recovery steps say so.
- Never send the database, a backup together with its passphrase, or a password by e-mail or chat.
- Do not clear the browser's data while entries are waiting.

## If something goes wrong

| Problem | What to do |
| --- | --- |
| The page does not open | Is the black window open? If not, open Start.cmd |
| Power cut | Start again. Every confirmed entry is still there |
| Wrong entry | Open it, choose *Reverse*, give a reason, and record it correctly |
| *The database file is damaged* in the black window | Do not enter anything. Have the backup restored: [Operations guide](OPERATIONS.md#when-something-goes-wrong) |
| Forgotten password | In the program folder: `npm run password` |
| *Not uploaded* at the top | Those entries are only on this device. Keep the browser data and start the system |
| Computer lost or broken | Install on a new computer and restore the backup: [Operations guide](OPERATIONS.md#when-something-goes-wrong) |
