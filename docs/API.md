# API

Served under `/api` by the same process as the app. JSON in and out; types are in [`src/domain/types.ts`](../src/domain/types.ts) and [`src/api/contracts.ts`](../src/api/contracts.ts).

- **Sign-in**: an HttpOnly, SameSite=Strict cookie. The server stores only a hash of it.
- **Changes** (anything but GET) must send the header `X-FMS-Client: 1`.
- **Money** is a decimal string in rupees (`"1250.50"`), dates are `yyyy-MM-dd`.
- **Repeats**: new records carry an ID made by the client. The same ID and content again returns the first result; the same ID with other content is refused.
- **Errors**: `{ message, fieldErrors? }`. 401 not signed in, 403 not allowed, 404 not found, 409 conflict or possible duplicate (send `confirmDuplicate: true` to go ahead), 413 too large, 422 a rule was broken, 423 real entries are locked until the owner's approval is recorded, 429 too many sign-in attempts.

Without sign-in: `GET /meta`, `POST /auth/login`, `GET /auth/session`. Signed in: `POST /auth/logout`.

| Method | Path | Permission |
| --- | --- | --- |
| GET | `/users` | `settings:users` |
| GET | `/sessions` | `settings:self` |
| DELETE | `/sessions/:id` | `settings:self` |
| POST | `/sessions/revoke-others` | `settings:self` |
| POST | `/auth/password` | `settings:self` |
| GET | `/customers` | `customers:read` |
| GET | `/customers/duplicates` | `customers:read` |
| POST | `/customers` | `customers:write` |
| GET | `/customers/:id` | `customers:read` |
| PATCH | `/customers/:id` | `customers:write` |
| GET | `/accounts` | `accounts:read` |
| POST | `/accounts` | `accounts:write` |
| GET | `/accounts/:id` | `accounts:read` |
| GET | `/accounts/:id/terms` | `accounts:read` |
| POST | `/accounts/:id/terms` | `terms:write` |
| POST | `/loans` | `accounts:write` |
| GET | `/accounts/:id/ledger` | `transactions:read` |
| GET | `/accounts/:id/interest` | `accounts:read` |
| POST | `/accounts/:id/interest` | `transactions:record` |
| GET | `/accounts/:id/schedule` | `accounts:read` |
| POST | `/accounts/:id/schedule` | `terms:write` |
| GET | `/accounts/:id/settlement` | `accounts:read` |
| POST | `/accounts/:id/close` | `accounts:close` |
| POST | `/accounts/:id/cancel` | `accounts:close` |
| GET | `/collateral` | `collateral:read` |
| POST | `/collateral/:id/photos` | `collateral:write` |
| POST | `/collateral/:id/release` | `collateral:release` |
| GET | `/transactions` | `transactions:read` |
| POST | `/transactions` | `transactions:record` |
| POST | `/transactions/:id/reverse` | `transactions:reverse` |
| GET | `/receipts/:id` | `receipts:print` |
| GET | `/schedules/due` | `transactions:read` |
| GET | `/collect` | `transactions:read` |
| POST | `/schedules/:id/follow-up` | `collections:manage` |
| POST | `/cashbook/opening` | `cashbook:write` |
| GET | `/cashbook/:date` | `cashbook:read` |
| POST | `/cashbook/:date/count` | `cashbook:write` |
| GET | `/expenses` | `expenses:read` |
| POST | `/expenses` | `expenses:write` |
| POST | `/expenses/:id/reverse` | `expenses:write` |
| GET | `/reports/daily` | `reports:view` |
| GET | `/reports/weekly` | `reports:view` |
| GET | `/reports/monthly-comparison` | `reports:view` |
| GET | `/reports/outstanding` | `reports:view` |
| GET | `/reports/customer/:id` | `reports:view` |
| GET | `/reports/dashboard` | `reports:view` |
| GET | `/reports/collections` | `reports:view` |
| GET | `/reports/finance-types` | `reports:view` |
| GET | `/reports/schedules` | `reports:view` |
| GET | `/reports/closed` | `reports:view` |
| GET | `/insights` | `reports:view` |
| GET | `/search` | `reports:view` |
| GET | `/business` | `settings:self` |
| PUT | `/business` | `settings:users` |
| GET | `/audit` | `audit:read` |
| GET | `/backup` | `backup:view` |
| POST | `/backup` | `backup:view` |
| POST | `/backup/restore-test` | `backup:restore` |
| GET | `/integrity` | `backup:view` |
| POST | `/import/legacy` | `backup:restore` |

Permissions per role: [`src/domain/permissions.ts`](../src/domain/permissions.ts).
