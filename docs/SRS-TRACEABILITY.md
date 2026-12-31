# SRS traceability

Source: Finance Management System SRS **v1.0**, 19 October 2026. A version 1.1 was mentioned but was not found, so anything new in it is not covered here.

Tests: **E** `src/finance/engine.test.ts`, **L** `server/ledger.test.ts`, **H** `server/http.test.ts`, **S** `server/storage.test.ts`, **A** app tests in `src/`, **B** checked by hand in a browser with invented data.

| Requirement | Where | Checked by |
| --- | --- | --- |
| SEC-001, BR-014, AC-014 sign-in, one or two users | `server/auth.ts`, `server/http.ts` | H, B |
| SEC-002 roles | `src/domain/permissions.ts`, enforced in `server/http.ts` | H, A |
| SEC-003 lost device | Settings → Signed-in devices | H |
| SEC-004 protection | HTTPS through a proxy, encrypted backups, disk encryption. **The database file is not encrypted by the app** | S for backups |
| CUS-001…006, AC-001 customers, duplicates, history | `features/customers` | L, B |
| ACC-001…004, AC-003 types, one per type, own terms | `features/accounts`, `server/commands.ts` | L, B |
| ACC-005 schedules | `features/accounts/SchedulePage`, `src/finance` | E, L, B |
| ACC-006, 007, 009, AC-015 status, closure, settlement | `features/accounts/CloseAccountPage` | L, B |
| ACC-008, INT-005, AC-016 versions of terms | `server/commands.ts`, `src/finance/engine.ts` | E, L |
| COL-001…006, AC-002 collateral and photos | `features/collateral`, `server/commands.ts` | L, H, S |
| PAY-001…005, AC-004, 005 payments, split, methods | `features/payments` | L, A, B |
| PAY-006, 007, BR-011, AC-012 IDs, no duplicates | `server/core.ts`, `src/offline` | L, A, B |
| PAY-008, BR-009, AC-006 corrections | `ReverseDialog`, database triggers | L, S, B |
| PAY-009, 010 ledger and methods | `features/accounts/AccountDetailPage` | L, B |
| INT-001…004 interest, breakdown, precision | `src/finance/engine.ts`, `InterestPanel` | E, B |
| INT-006 no invented rules | Engine answers "not configured" | E |
| CASH-001…007, AC-009 cashbook | `features/cashbook`, `server/cashbook.ts` | L, B |
| COLL-001…005 due list and follow-up | `features/collections` | L, B |
| COLL-006 messaging | Not built: optional, and needs separate permission | – |
| RPT-001…012, AC-007, 008, 017 dashboard and reports | `features/dashboard`, `features/reports`, `server/reports.ts` | L (400 random operations), B |
| PRN-001…008, AC-010 print, PDF, CSV, Excel | `ReportPage`, `ReceiptPage`, `src/lib/export.ts` | A, B; PDF through the browser's print dialog |
| BR-012, AC-011 offline entries | `src/offline` | A, B |
| BR-013, AC-013 backup with photos, restore | `server/backup.ts` | S, B |

Open decisions OD-001…OD-020: [BUSINESS-VALIDATION.md](BUSINESS-VALIDATION.md).
