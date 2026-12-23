# Readiness report, release 1.0.0

23 December 2026. Features are frozen: until the owner has answered, only corrections should follow.

**The software passes its tests. It is not approved for real business.** Real loans, payments and other money entries are locked on the server until the approvals in part 2 are recorded.

## 1. Verified

Everything was tested with invented data on one Windows 11 computer.

| Area | How it was checked | Result |
| --- | --- | --- |
| All automatic tests | 63 for calculations, app and offline use; 58 for ledger, server, storage and the worked examples | 121 passed. Types, lint and build clean |
| Calculations by hand | The examples in the [checklist](BUSINESS-VALIDATION.md): rounding, part payments, cancelled entries, late entries, changed terms, leap year, settlement and closure | Same results in the running program |
| Calculations, independent program | 6,000 random loans recalculated day by day with exact fractions by a separate Python program that shares no code with the app (`tools/`) | No difference, to the paisa |
| Database | Server killed in the middle of 200 payments, then all sent again | None of the confirmed payments lost, none stored twice, total exact |
| Integrity check | 11 checks after the crash and restore, and after an upgrade of an older database | All passed |
| Backup and recovery | Encrypted backup, wrong passphrase, damaged file, restore while running, restore | Wrong and damaged files refused, restore refused while running, restored records equal |
| Sign-in | Protected cookie, roles, session end, password change, guessing, requests from other sites | As designed. Sign-in pauses after 5 wrong passwords |
| Offline use | Payment saved without connection in Chrome and Edge, page reloaded offline, connection back | Reached the server exactly once |
| Approval lock | Every money route, old rule version, withdrawal, attempt to delete the record | Refused until recorded. Locks again after withdrawal or a rule change |
| Screen sizes | 34 pages at 360, 390, 768, 1024 and 1440 pixels, in Chrome 159 and Edge 159 | Nothing wider than the screen, no unnamed controls, no script errors |
| Security warnings | `npm audit` | 0 (4 moderate ones in a build tool resolved) |
| Code review | The whole server, the calculation engine, offline storage and the payment and interest screens were read | Findings corrected, listed in the [implementation report](IMPLEMENTATION-REPORT.md) |

Checked earlier in this upgrade and not repeated for the release: PDF pages fit A4, Excel files open correctly in a second program, and with 10,500 entries the slowest report took 0.8 seconds.

## 2. Waiting for the business

Nothing here has been approved, and none of it can be decided by software.

- [ ] 20 decisions, section A of the [checklist](BUSINESS-VALIDATION.md)
- [ ] 13 calculation rules, section B
- [ ] Three settled loans compared with the system
- [ ] 7 legal points confirmed by a qualified adviser, section C
- [ ] Signatures, then `npm run approve`

These answers may require changes to the program:

- **OD-001**: compound interest is not calculated. If the business uses it, a worked example is needed first.
- **OD-005**: there are no late fees and no days of grace.
- **OD-013**: how much work may be lost, and how quickly the system must be back, decides the backup interval.
- **OD-014**: whether the operator may cancel entries and close accounts alone.

## 3. Needed on the business computer

- [ ] Disk encryption on. The database file itself is not encrypted; backups are
- [ ] Installed with the [owner's guide](OWNER-GUIDE.md), with the owner's own passwords
- [ ] Two backup folders on different disks, passphrase on paper elsewhere
- [ ] First backup made and tested on that computer
- [ ] Automatic start with Windows, if wanted
- [ ] For phones: an HTTPS address, see [Operations](OPERATIONS.md#phones-and-other-computers)

## 4. Not tested

- A real phone. Phone sizes were simulated in desktop browsers.
- Safari and Firefox. Chrome and Edge share the same engine, so this is one browser family.
- A real printer, an HTTPS proxy, and weeks of continuous use.
- Any security or accounting review by an independent person. There is no regulatory certification.
- SRS version 1.1 was not available. The work follows version 1.0.
