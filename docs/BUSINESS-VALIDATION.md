# Decisions for the business owner

The system is tested against the rules written here. Whether these rules are the *right* ones for the business is for the owner to confirm, and the legal points in section 3 for a qualified adviser. **Nothing here has been approved yet.**

## 1. Open decisions in the SRS

| ID | Question | What the system does now |
| --- | --- | --- |
| OD-001 | Interest methods, with worked examples | Simple interest and an agreed fixed total are calculated. Compound and "other" are recorded in words and charged by hand until an approved example exists |
| OD-002 | Rate units | Percent per day, week, month or year, or a fixed amount. Units are never converted into each other |
| OD-003 | Start, end, part periods, early settlement | Interest starts with the terms' start date. The operator chooses per account: by days, full period, or completed periods only. No early-settlement discount or fee |
| OD-004 | Payment split | Always entered by the operator: principal, interest, other |
| OD-005 | Grace period, late fees | None. An unpaid instalment is overdue the day after its due date |
| OD-006 | Calendar | Months keep the day; a missing day becomes the month's last day. Holidays and Sundays are not moved |
| OD-007 | Rounding | Chosen per account: paisa, nearest rupee, rupee up or rupee down. Applied once to each calculated total |
| OD-008 | Charges, waivers | Entered as adjustments with a reason |
| OD-009 | Cash handling | An opening balance carries forward. A counted difference is recorded, never adjusted automatically |
| OD-010 | Receipts | `RCP-date-number`, with one running number for all entries and no gaps. The date is the day it was recorded; the receipt also shows the entry's own date. Two signature lines |
| OD-011 | Offline conflicts | Never solved automatically; a person decides |
| OD-012 | Backups | Off until folders and a passphrase are set. Copies are kept until deleted by hand |
| OD-013 | Acceptable loss and recovery time | Not decided. With 12-hour backups, a lost disk can cost up to 12 hours of entries |
| OD-014 | Permissions | The operator may change terms, reverse entries and close accounts. Backup, audit trail, import and business profile are for the administrator, who can also do everything the operator can |
| OD-015 | One account per finance type | Strict, also after closing. Only an account cancelled before use frees its place |
| OD-016 | Photo for "Other" | Needed only when marked as backed by collateral |
| OD-017 | Digital payments | The entry form requires a reference. A failed transfer is reversed |
| OD-018 | Legal duties | See section 3 |
| OD-019 | Technology | One Node.js process and one SQLite file on the owner's computer |
| OD-020 | Paper registers | No import. Only records of the app's first version can be taken over |

## 2. How calculations work

Please check each line against a real, already settled loan.

1. From 1 March to 31 March is 30 days: the last day is not counted.
2. A payment lowers the principal from its own date onward.
3. Months run from the date the terms begin, not from the 1st.
4. Part of a month: monthly interest × days ÷ actual days in that month. Part of a year uses 365 or 366 days.
5. With "full period" or "completed periods", the principal on the period's first day counts for the whole period.
6. Interest that is not paid does not earn interest.
7. Interest received before any was charged is shown as an unmatched credit. It never lowers the principal. (The first version subtracted it from the total.)
8. New terms apply from their start date; earlier interest stays as it was.
9. A cancelled entry counts as if it never happened, so interest is recalculated without it.
10. A back-dated payment does not change interest already posted. The app points this out and the operator decides.
11. Equal instalments: any remaining paise go into the last one.
12. The schedule marks the oldest instalment paid first. This is only a view; it does not change how a payment was split.
13. Money collected is not profit. Reports show principal and interest separately.

**Example.** ₹1,00,000 at 2 % per month from 30 September, calculated on 22 December, by days, rounded to a rupee: two full months ₹4,000, plus 22 of 30 days ₹1,466.67, gives **₹5,467**.

## 3. For a qualified adviser

- Whether the business needs a money-lending licence or registration in its state.
- Limits on interest rates and charges, and rules about compound interest.
- Rules for pledged gold, property papers and their return.
- Limits on cash loans and repayments under income-tax law.
- What a receipt or statement must contain, and in which language.
- Consent and protection duties for phone numbers and photos.
- How long records must be kept, and when they must be deleted.

This software has no regulatory certification and has had no independent security or accounting review.
