# Money Wise - Hvert fóru peningarnir?

Money Wise is a personal finance tracker for seeing where money went during
the selected month. Users record income and expenses in Icelandic krónur (ISK)
and can review monthly totals, spending categories, and individual
transactions.

## First-version goals

The first version will include:

- A monthly dashboard with income, expenses, and the difference between them
- Spending totals grouped by category
- A transaction list with search and filters
- Adding, editing, and deleting transactions
- Fictional starter data covering October and November
- SQLite storage behind an Express server
- Plain HTML, CSS, and JavaScript in the browser

Category budgets are intentionally excluded from the first version. They are
planned as a separate upgrade after the core tracker is stable.

## Planned technology

- Node.js 24.x
- Express
- SQLite via Node.js's built-in `node:sqlite` module (experimental in Node 24)
- HTML, CSS, and vanilla JavaScript

## Setup

Use Node.js 24.x and npm. Install the exact dependencies recorded in the lock
file from the project root:

```sh
npm ci
```

The project commands are:

| Command | Purpose | Status |
|---|---|---|
| `npm run profile` | Validate and summarize the starter data before import. | Available; implemented in Issue 4. |
| `npm run db:setup` | Create the SQLite database and explicitly import validated starter data. | Available; repeat runs skip existing IDs and preserve their records. |
| `npm start` | Start the Express API and serve files from `src/public`. | Available; opens the existing database without re-importing starter data. |

After installing dependencies with `npm ci`, `npm run profile`,
`npm run db:setup`, and `npm start` are usable.

The SQLite database will be located at `src/db/database.sqlite`, relative to
the project root. The database and its SQLite sidecar files are generated
files and are excluded from Git. Run `npm run db:setup` explicitly to create
the schema and import validated starter data. Repeating setup revalidates the
source, skips existing IDs, and leaves their stored records unchanged. Normal
application startup will open the existing database without importing starter
data.

For isolated setup checks, optional dataset and database paths can be passed
after `--`, for example:

```sh
npm run db:setup -- data/transactions.json temp/test.sqlite
```

Transaction IDs follow `txn-NNN`. The database setup module's
`generateNextId(database)` helper persists ID allocation so a deleted ID is
not reused; this three-digit format supports IDs through `txn-999`.

## Project layout

- `data/` - Starter transaction data and its data dictionary
- `docs/` - Product notes, requirements, data checks, and implementation plans
- `scripts/` - Utilities for inspecting starter data
- `src/` - Server, database setup, and browser files

## Starter data

The fictional starter dataset covers October and November 2026 and is defined
in `data/transactions.json`; its fields and validation rules are described in
`data/DATA_DICTIONARY.md`. Run `npm run profile` to check record counts, month
coverage, missing values, duplicate IDs, transaction types, categories, dates,
and amounts before database import.

## Development status

The project includes its documentation, starter dataset, data dictionary,
Node.js dependency setup, and data profiler. Database setup logic, the Express
server's read-only API, and SQLite storage are available. The frontend and
transaction mutation endpoints are planned but not yet implemented.

## Running the server

Run the server after setup:

```sh
npm start
```

By default, the server listens at `http://127.0.0.1:3000`. It opens
`src/db/database.sqlite` in read-only mode and never imports starter data.
If the database or transaction table is missing, startup instructs you to run
`npm run db:setup`.

## Read-only API

### `GET /api/transactions`

Returns all transactions, or only records matching the supplied query
parameters:

- `month=YYYY-MM` filters by the full year and month.
- `category=Groceries` exactly matches the stored category text.
- `type=income` or `type=expense` filters by transaction type.
- `search=market` finds a case-insensitive partial match in the description
  or category. Characters such as `%` and `_` are treated literally.

Filters combine with AND logic; the description/category search alternatives
combine with OR logic. Results are ordered by date ascending, then ID
ascending.

Example:

```sh
curl "http://127.0.0.1:3000/api/transactions?month=2026-11&category=Groceries&type=expense&search=market"
```

Response shape:

```json
{
  "transactions": [
    {
      "id": "txn-013",
      "date": "2026-11-03",
      "description": "Weekly groceries",
      "category": "Groceries",
      "type": "expense",
      "amount": 18750
    }
  ]
}
```

### `GET /api/summary?month=2026-11`

Requires a valid `YYYY-MM` month. Returns monthly income, expenses,
income-minus-expenses difference, and category expense totals:

```json
{
  "month": "2026-11",
  "income": 552000,
  "expenses": 262250,
  "difference": 289750,
  "categories": [
    { "category": "Dining", "expenses": 9400 },
    { "category": "Entertainment", "expenses": 6500 },
    { "category": "Groceries", "expenses": 39250 },
    { "category": "Healthcare", "expenses": 3400 },
    { "category": "Housing", "expenses": 180000 },
    { "category": "Transport", "expenses": 9800 },
    { "category": "Utilities", "expenses": 13900 }
  ]
}
```

An empty month returns zero income, expenses, and difference, with an empty
`categories` array. Category totals include expenses only.

Invalid month or type parameters return HTTP `400`; database query failures
return HTTP `500`. Both use a JSON body with an `error` message, for example
`{"error":"The \"type\" parameter must be \"income\" or \"expense\"."}`.

## Future upgrade: category budgets

The budget upgrade will let a user set a monthly limit for a category and see
the amount remaining. It will be designed separately so it does not complicate
the first version's transaction and monthly-total work.
# financeMate
