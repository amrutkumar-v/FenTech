# Approval checklist for the business owner

**Nothing on this page has been approved.** The system refuses real loans, payments, expenses and cash entries until this page is complete and the approval is recorded.

How to use it: print it, tick one box in every row, and write any difference next to it. A "No" is a useful answer: it means the system must be changed and tested before it is used. Do not sign with open points.

## A. Twenty decisions

| ID | Question | What the system does now | Right for us? | If not: what instead |
| --- | --- | --- | --- | --- |
| OD-001 | Interest methods, with worked examples | Simple interest and an agreed fixed total are calculated. Compound and "other" are recorded in words and charged by hand until an approved example exists | ☐ Yes ☐ No | |
| OD-002 | Rate units | Percent per day, week, month or year, or a fixed amount. Units are never converted into each other | ☐ Yes ☐ No | |
| OD-003 | Start, end, part periods, early settlement | Interest starts with the terms' start date. The operator chooses per account: by days, full period, or completed periods only. No early-settlement discount or fee | ☐ Yes ☐ No | |
| OD-004 | Payment split | Principal and interest are filled in by rule 15 when the amount is typed, and can be changed before saving. Other dues are never filled in | ☐ Yes ☐ No | |
| OD-005 | Grace period, late fees | None. An unpaid instalment is overdue the day after its due date | ☐ Yes ☐ No | |
| OD-006 | Calendar | Months keep the day; a missing day becomes the month's last day. Holidays and Sundays are not moved | ☐ Yes ☐ No | |
| OD-007 | Rounding | Chosen per account: paisa, nearest rupee, rupee up or rupee down. Applied once to each calculated total | ☐ Yes ☐ No | |
| OD-008 | Charges, waivers | Entered as adjustments with a reason | ☐ Yes ☐ No | |
| OD-009 | Cash handling | An opening balance carries forward. A counted difference is recorded, never adjusted automatically | ☐ Yes ☐ No | |
| OD-010 | Receipts | `RCP-date-number`, with one running number for all entries and no gaps. The date is the day it was recorded; the receipt also shows the entry's own date. Two signature lines | ☐ Yes ☐ No | |
| OD-011 | Offline conflicts | Never solved automatically; a person decides | ☐ Yes ☐ No | |
| OD-012 | Backups | Off until folders and a passphrase are set. Copies are kept until deleted by hand | ☐ Yes ☐ No | |
| OD-013 | Acceptable loss and recovery time | Not decided. With 12-hour backups, a lost disk can cost up to 12 hours of entries | ☐ Yes ☐ No | |
| OD-014 | Permissions | The operator may change terms, reverse entries and close accounts. Backup, audit trail, import and business profile are for the administrator, who can also do everything the operator can | ☐ Yes ☐ No | |
| OD-015 | One account per finance type | Strict, also after closing. Only an account cancelled before use frees its place | ☐ Yes ☐ No | |
| OD-016 | Photo for "Other" | Needed only when marked as backed by collateral | ☐ Yes ☐ No | |
| OD-017 | Digital payments | The entry form requires a reference. A failed transfer is reversed | ☐ Yes ☐ No | |
| OD-018 | Legal duties | See section 3 | ☐ Yes ☐ No | |
| OD-019 | Technology | One Node.js process and one SQLite file on the owner's computer | ☐ Yes ☐ No | |
| OD-020 | Paper registers | No import. Only records of the app's first version can be taken over | ☐ Yes ☐ No | |

## B. Fifteen calculation rules

Every result below was worked out by hand, and an automatic test checks that the system gives the same. Please also compare at least three loans that you have already settled on paper: one with part payments, one closed early, and one with a correction.

| Rule | Meaning | Example | Result | Right for us? |
| --- | --- | --- | --- | --- |
| 1 | The last day is not counted. From 1 to 31 March is 30 days. | ₹1,00,000 at 0.1% per day, 1 to 31 March 2027: 30 × ₹100 | **₹3,000.00** | ☐ Yes ☐ No |
| 2 | A payment lowers the principal from its own date. | ₹1,00,000 at 2% per month from 1 April 2027; ₹40,000 principal paid on 16 April. On 1 May: 15/30 × ₹2,000 + 15/30 × ₹1,200 | **₹1,600.00** | ☐ Yes ☐ No |
| 3 | Months run from the date the terms begin, not from the 1st. | ₹1,00,000 at 2% from 15 January to 15 March 2027: two months | **₹4,000.00** | ☐ Yes ☐ No |
| 4 | Part of a month: monthly interest × days ÷ actual days in that month. Part of a year uses 365 or 366 days. | 2% per month from 31 January 2027, on 10 February: ₹2,000 × 10/28. At 12% per year, 1 January to 1 March: ₹12,000 × 59/365 in 2027 and ₹12,000 × 60/366 in 2028 | **₹714.29; ₹1,939.73; ₹1,967.21** | ☐ Yes ☐ No |
| 5 | With "full period" or "completed periods", the principal on the first day of the period counts for all of it. | The loan and payment of rule 2. On 20 April: a full period is charged, a completed one is not yet. On 1 May both are the same | **₹2,000.00 / ₹0.00; then ₹2,000.00** | ☐ Yes ☐ No |
| 6 | Unpaid interest does not earn interest. | ₹2,000 posted on 1 May and not paid. Interest for May is again 2% of ₹1,00,000 | **₹2,000.00** | ☐ Yes ☐ No |
| 7 | Interest received before any was charged is kept as an unmatched credit. It never lowers the principal. | ₹500 paid as interest on the first day of a ₹1,00,000 loan | **Principal stays ₹1,00,000.00** | ☐ Yes ☐ No |
| 8 | New terms apply from their start date. Earlier interest stays as it was. | 2% for April, 3% from 1 May. On 1 June: ₹2,000 + ₹3,000 | **₹5,000.00** | ☐ Yes ☐ No |
| 9 | A cancelled entry counts as if it never happened, also for interest. | ₹40,000 recorded on 16 April and cancelled on 25 April. On 1 May | **₹2,000.00** | ☐ Yes ☐ No |
| 10 | A back-dated payment does not change interest that is already posted. The app points it out and the operator decides. | ₹2,000 posted for April. Then ₹40,000 is entered with the date 16 April. April stays at ₹2,000, although rule 2 would give ₹1,600. May is 2% of ₹60,000 | **April ₹2,000.00; May ₹1,200.00** | ☐ Yes ☐ No |
| 11 | Equal instalments: remaining paise go into the last one. | ₹1,000 in three instalments | **₹333.33, ₹333.33, ₹333.34** | ☐ Yes ☐ No |
| 12 | The schedule covers the oldest instalment first. This is only a view and does not change how a payment was split. | ₹500 paid on the instalments of rule 11 | **1st paid; 2nd ₹166.67 of ₹333.33** | ☐ Yes ☐ No |
| 13 | Money collected is not profit. Principal and interest are always shown apart. | ₹10,600 received: ₹10,000 principal and ₹600 interest | **Collected ₹10,600.00; interest ₹600.00** | ☐ Yes ☐ No |
| 14 | *Give money* form: the whole interest is added on the first day and does not change when the person pays early or late. The percentage counts once, or once for every week or month. Instalments are equal whole rupees; the last one takes the rest. | ₹10,000 for 10 weeks at 2% for every week: ₹10,000 × 2% × 10 = ₹2,000. At 2% once: ₹200 | **₹12,000, 10 × ₹1,200; once: ₹10,200, 10 × ₹1,020** | ☐ Yes ☐ No |
| 15 | The split that is filled in for a payment: the oldest instalment first, and inside an instalment interest first, then principal. Other dues are typed only when needed. Every part can be changed before saving. | The first loan of rule 14: each ₹1,200 is ₹1,000 principal and ₹200 interest. ₹500 is received | **₹200 interest, ₹300 principal** | ☐ Yes ☐ No |

### Choices made for each account

These belong to OD-001, OD-003 and OD-007. Say which ones your business uses.

| Choice | Example | Result | We use it |
| --- | --- | --- | --- |
| Round to the paisa | ₹714.2857… (rule 4) | **₹714.29** | ☐ |
| Round to the nearest rupee | same | **₹714.00** | ☐ |
| Round up to a rupee | same | **₹715.00** | ☐ |
| Round down to a rupee | same | **₹714.00** | ☐ |
| Interest on the principal still owed | rule 2 | **₹1,600.00** | ☐ |
| Interest on the agreed principal, whatever was paid out or repaid | ₹1,00,000 agreed at 2%, only ₹60,000 handed over on 16 April. On 1 May | **₹2,000.00** | ☐ |
| Fixed total interest | ₹5,000 agreed: owed in full from the first day, and never more | **₹5,000.00** | ☐ |

### A whole loan

₹50,000 on 10 January 2027 at 1.5% per month, by days, rounded to the nearest rupee.

| Date | What happens | Principal | Interest owed |
| --- | --- | --- | --- |
| 10 Feb | Interest: 1.5% of ₹50,000 | ₹50,000 | ₹750 |
| 10 Feb | ₹2,000 principal typed by mistake with ₹750 interest, then cancelled | ₹50,000 | ₹750 |
| 10 Feb | ₹20,000 principal and ₹750 interest received | ₹30,000 | ₹0 |
| 10 Mar | Interest: 1.5% of ₹30,000 | ₹30,000 | ₹450 |
| 25 Mar | Interest: ₹450 × 15/31 = ₹217.74 | ₹30,000 | ₹668 |
| 25 Mar | Settlement: ₹30,668 received | ₹0 | ₹0 |

Closing is refused before the last payment. Total received: ₹51,418, of which ₹1,418 is interest.     ☐ Right for us

## C. Legal points, for a qualified adviser

| | Point | Met? | Note |
| --- | --- | --- | --- |
| 1 | Whether the business needs a money-lending licence or registration in its state. | ☐ Yes ☐ No | |
| 2 | Limits on interest rates and charges, and rules about compound interest. | ☐ Yes ☐ No | |
| 3 | Rules for pledged gold, property papers and their return. | ☐ Yes ☐ No | |
| 4 | Limits on cash loans and repayments under income-tax law. | ☐ Yes ☐ No | |
| 5 | What a receipt or statement must contain, and in which language. | ☐ Yes ☐ No | |
| 6 | Consent and protection duties for phone numbers and photos. | ☐ Yes ☐ No | |
| 7 | How long records must be kept, and when they must be deleted. | ☐ Yes ☐ No | |

This software has no regulatory certification and has had no independent security or accounting review.

## D. Signatures

| | Name | Date | Signature |
| --- | --- | --- | --- |
| Business owner: sections A and B are right for my business | | | |
| Adviser: the points in section C are met | | | |
| Three settled loans compared, account numbers: | | | |

Afterwards the approval is recorded on the server computer with `npm run approve`. It is kept permanently with the names, dates and place of this paper. If a calculation rule changes in a later version, the system locks again and the owner decides anew.
