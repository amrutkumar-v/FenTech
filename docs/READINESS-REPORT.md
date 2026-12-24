# Final acceptance report, version 1.0.1

24 December 2026. The acceptance audit was made on 1.0.0. Version 1.0.1 corrects the five defects it found; the tests marked * were repeated on 1.0.1. All records used were synthetic.

## Verdict: CONDITIONALLY READY

The bookkeeping is correct in every test, nothing confirmed was ever lost, and no known defect is open. Two conditions stand before real use:

1. The **owner approves** the 20 decisions and 13 calculation rules.
2. A **qualified adviser** confirms the legal and accounting points.

Until then the server refuses every real money entry. No approval has been given.

## Defects found in 1.0.0, corrected in 1.0.1

| No. | Severity | Defect | Now |
| --- | --- | --- | --- |
| 1 | High | Restore stopped when the current database was badly damaged, or was damaged itself by a leftover `-wal` file | Restores over an intact, half-missing, headerless, partly erased or missing database. The damaged file is kept unchanged |
| 2 | Medium | The data check missed 7 of 11 edits made directly in the file, and a forged approval | All 12 are found. Limits: [Reconciliation](OPERATIONS.md#reconciliation) |
| 3 | Low | A damaged database gave a technical message, or none | The whole file is checked at every start; a clear message names the next step |
| 4 | Low | Keyboard focus was lost after closing a dialog | Returns to the button, tested in Edge |
| 5 | Low | A skipped heading level | None on 34 pages |

## Financial workflows

A complete gold loan was driven through the real server, and each step was compared with the database file through a separate connection: **103 checks, all passed** *.

| Workflow | Result |
| --- | --- |
| Customer, account, terms, one account per type | Passed |
| Collateral with photo, release | Passed. Refused without a photo |
| Disbursement, part payment, charge, reversal | Passed. Wrong split, too much principal and future dates refused |
| Interest at 2%, then 3%, and settlement | Equal to the amounts worked out by hand |
| Schedule, overdue, follow-up | Passed |
| Closing | Refused with a balance; final statement stored; later entries refused |
| Cashbook, expenses | Closing cash equals the raw rows |
| Reports, receipts | Collections equal the ledger; every entry has one receipt, no gaps |
| Offline payments in the browser | From the release tests |
| Excel, CSV and PDF files | From tests earlier in the same upgrade, not repeated |

No mock data, unfinished function or false success message was found in the program.

## Financial integrity

| Test | Result |
| --- | --- |
| Automatic tests * | 140 passed |
| 6,000 random loans against a separate Python program | No difference |
| One payment sent 40 times at once from two users * | Stored once |
| 20 look-alike payments at once | 1 stored, 19 held back as possible duplicates |
| 30 payments at once for more than is owed | Principal never below zero |
| 10 reversals, and 10 interest postings, at once | One of each |
| Request cut off in the middle | Nothing stored |
| Audit trail | All 20 kinds of action recorded, with the signed-in user, even if the request names another |

## Security

| Test | Result |
| --- | --- |
| Every route without sign-in *, every change without the app's header, every administrator route as operator | All refused, nothing changed |
| Invalid amounts, SQL and script text, broken and oversized requests | Refused, no server error |
| UPDATE and DELETE on ledger and audit history, guards in place | Refused by the database |
| Sign-in throttle, sessions, other sites, photos | From the release tests |
| Secrets in the whole Git history | None found by pattern search. Demo passwords are public on purpose |
| Packages | `npm audit`: 0. 172 have a verified origin |
| Backups | AES-256-GCM; wrong passphrase or changed byte refused |

The database file itself is not encrypted. No independent penetration test was made.

## Crash recovery and stability

| Test | Result |
| --- | --- |
| Server killed during payments, all sent again | Nothing confirmed lost, nothing double |
| Start after a kill, second start, port in use | Starts; the others are refused with a clear message |
| 50 seconds of load on a busy computer * | 1,560 entries and 1,560 reads, none failed, balance exact, two backups during it valid |
| Steady use for 10 minutes (1.0.0) | 20,244 requests, none failed, no error logged. Memory stayed near 117 MB for most of the run and ended at 133 MB. Too short to rule out slow growth over days |
| Restore over an intact, damaged, unreadable or missing database * | Passed |
| Upgrade of a 1.0.0 database with 2,000 entries * | No row changed. 1.0.0 then refuses it, and 1.0.1 restores backups made by 1.0.0 |
| Speed compared with 1.0.0 * | 13.1 against 12.7 ms for one entry; memory about the same |
| One of two backup disks missing | Reported; the other folder still gets its copy |

A real power cut and a Windows restart were not carried out. Killing the process is the nearest test made; it does not prove how the disk behaves when power fails.

## Installation and operation

`Install.cmd` and `Start.cmd` were tested from a fresh copy at release. Database set-up, upgrade with a safety copy, and backup work. **Going back:** the previous version refuses the newer database and leaves it unchanged. Errors appear only in the black window; there is no log file. A failed backup is shown to the administrator on the backup page, not to the operator.

## Interface

- 34 pages in light and dark, phone and desktop: 15,478 texts measured, none below the WCAG AA contrast.
- Keyboard order and focus marks are right, dialogs open with focus inside and close with Escape.
- Empty, loading, error and unknown pages explain themselves. Forms name each problem.
- Receipts and reports are clear, and totals agree between pages.
- Not tested: a real phone, Safari, Firefox, a screen reader, a real printer.

## Accounting, for a chartered accountant

- Whether interest should count when due or when received, for the books and for tax. The system records both dates but prepares no accounts or tax return.
- Whether a cancelled entry may be ignored for interest from its own date (rule 9), and late entries after posting (rule 10).
- Each interest posting is rounded once (OD-007). Posting a period in several parts can therefore differ by a paisa, or by a rupee with rupee rounding, from posting it once.
- Receipts as vouchers, period closing and how long to keep records. The system has no locked accounting periods.

## Legal, for a qualified adviser

This is a list of questions, not legal advice. It assumes private lending by a small business in India; **the state is not known and matters most**.

| Subject | What to clarify |
| --- | --- |
| Licence | Several states require a licence for money lending, and some a separate one for pledges. [Karnataka](https://www.indiacode.nic.in/bitstream/123456789/7208/1/12_of_1962_%28e%29.pdf) and [Kerala](https://prsindia.org/files/bills_acts/acts_states/kerala/1958/1958KERALA35.pdf) have such laws. Also whether registration with the RBI is needed |
| Interest | State limits on interest and charges, and rules on compound interest |
| Cash | Since 1 April 2026 the Income-tax Act, 2025 applies. Sections [185](https://www.incometaxindia.gov.in/w/section-185-79) and [188](https://www.incometaxindia.gov.in/w/section-188-79) restrict taking and repaying loans in cash from ₹20,000; section 186 concerns large cash receipts. **The system does not warn about these limits** |
| Pledges | Pawn ticket, storage, return and sale of gold and property papers |
| Privacy | Phone numbers and photos fall under the DPDP Act. Most duties of the [2025 Rules](https://pib.gov.in/PressReleasePage.aspx?PRID=2190655) are reported to start in May 2027 |
| New law | A national ban on unregulated lending was [proposed in December 2024](https://business-standard.com/india-news/govt-proposes-ban-on-unregulated-lending-imprisonment-for-offenders-124121901332_1.html). Its present state must be checked |

There is no legal, accounting or regulatory certification, and automatic tests cannot replace one.

## Owner approvals

- [ ] 20 decisions and 13 calculation rules: [checklist](BUSINESS-VALIDATION.md), sections A and B
- [ ] Three settled loans compared
- [ ] Legal points, section C, and the accounting points above

## Launch checklist

- [ ] Approvals complete and signed
- [ ] Disk encryption on, Windows account with a password
- [ ] Installed with the [owner's guide](OWNER-GUIDE.md), own passwords chosen
- [ ] Two backup folders on different disks, passphrase on paper elsewhere
- [ ] A backup made, tested, and restored once for practice **before** the first real entry
- [ ] Automatic backup interval agreed (OD-013)
- [ ] Data check passes
- [ ] `npm run approve`, then one small first entry compared with paper
- [ ] Paper records continued in parallel for the first month

## Known limits

- One computer holds the records. Phones need an HTTPS address, which was not tested.
- No compound interest, late fees, days of grace or holiday rules.
- SRS 1.1 was not available; the work follows 1.0.

## Feature freeze

The freeze holds. Version 1.0.1 contains only the five corrections, authorised after the audit; no calculation rule, dependency or feature was changed. Further work should be limited to what the owner's answers require.
