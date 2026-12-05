# Money Wise - Hvert fóru peningarnir?

Money Wise is a personal finance tracker for seeing where money went during
the selected month. Users record income and expenses in Icelandic krónur (ISK)
and can review monthly totals, spending categories, and individual
transactions.

## First-version features

The first version includes:

- A monthly dashboard with income, expenses, and the difference between them
- Spending totals grouped by category
- A transaction list with search and filters
- Adding, editing, and deleting transactions
- Fictional starter data covering October and November
- SQLite storage behind an Express server
- Plain HTML, CSS, and JavaScript in the browser

Category budgets are intentionally excluded from the first version. They are
planned as a separate upgrade after the core tracker is stable.

## Requirements and technology

- Node.js 24.x and npm
- Express 5
- SQLite via Node.js's built-in `node:sqlite` module (experimental in Node 24)
- HTML, CSS, and vanilla JavaScript

## Setup

Use Node.js 24.x and npm from the project root. Install the exact dependencies
recorded in the lock file:

```sh
npm ci
```

Profile the starter data before setup:

```sh
npm run profile
```

Expected result: `PASS`, 20 records total, 10 records each in 2026-10 and
2026-11, 4 income and 16 expense records, with no validation problems.

Create the database and explicitly import the validated starter data:

```sh
npm run db:setup
```

The first setup reports 20 inserted and 0 skipped. The database is
`src/db/database.sqlite`, relative to the project root. Setup may be rerun:
it revalidates the source, skips existing IDs, leaves those records unchanged,
and reports the inserted and skipped counts. Normal startup does not import
starter data.

The database and SQLite sidecar files are generated and excluded from Git.
Normal application startup opens the existing database without importing
starter data.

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
Node.js dependency setup, data profiler, database setup logic, SQLite storage,
transaction API, monthly dashboard, and transaction browsing with search,
filters, dashboard category navigation, and transaction management forms.

## Running the server

Run the server after setup:

```sh
npm start
```

By default, the server listens at `http://127.0.0.1:3000`. It opens
`src/db/database.sqlite` for reads and writes and never imports starter data.
If the database or transaction table is missing, startup instructs you to run
`npm run db:setup`.

Open the dashboard at <http://127.0.0.1:3000/> or the transaction list at
<http://127.0.0.1:3000/transactions.html>.

## Monthly dashboard

The dashboard is served at `http://127.0.0.1:3000/` after setup. It opens on
October 2026 and lets you choose any year-month, including months without
transactions. It displays the selected month's income, expenses, difference,
and expense totals by category, using whole-number ISK formatting. Category
totals include expenses only. Each category name links to the Transactions
page with the selected year-month, category, and expense type applied.

To verify it, run `npm start`, compare October and November with
`/api/summary?month=2026-10` and `/api/summary?month=2026-11`, then select an
empty month such as December 2026. A loading message appears during requests;
if a request fails, use **Retry** to reload the currently selected month.

## Transaction browsing

Open `http://127.0.0.1:3000/transactions.html` or use the Transactions link
in the page navigation. The page lists dates, descriptions, categories, types,
and amounts in whole-number ISK format. Search matches description or
category text case-insensitively; the optional year-month, exact category,
and type filters combine with the search and one another using AND logic.
Use **Clear search and filters** to return to the complete transaction list.

The page reads `month`, `category`, `type`, and `search` from the URL and
keeps those values synchronized with its controls. For example,
`/transactions.html?month=2026-11&category=Groceries&type=expense` shows
November expenses in the Groceries category. Dashboard category links create
this year-month/category/expense-filtered URL for the selected dashboard month.
Loading and error states are shown separately from results; **Retry** repeats
the request using the current controls.

To verify browsing, open the transaction page with no filters, then try
search text, a year-month, category, and type individually and in combination.
Use a dashboard category link to check that only its selected month's
expenses appear, then clear the filters to restore all records.

## Transaction management

On the Transactions page, choose **Add transaction** to open the form or
choose **Edit** beside a row to update it. Enter a real date, description,
free-text category, income or expense type, and positive whole-number ISK
amount. Text fields are trimmed before submission. The form shows field-level
validation errors, preserves values when saving fails, and disables Save while
a request is in progress. IDs are assigned by the server and are never shown
as editable fields.

Choose **Delete** beside a row to review the transaction details, then use
**Confirm Delete** or **Cancel**. A failed operation does not remove the row
or show a success message. If a request cannot be confirmed because of a
connection failure, the page asks you to refresh the list before submitting
again; it does not automatically retry a mutation.

After a successful add, edit, or delete, the transaction list reloads using
the current search and filters. The page reports separately if the mutation
succeeded but refreshing the list failed. Reopening the dashboard, including
returning to it with browser Back, reloads the current month summary.

To verify management, add an income and an expense, edit a record across
months/categories/types, and check the affected summaries. Cancel an edit
and a deletion to confirm that neither changes stored data; confirm a delete
to verify it disappears. Try blank text, an invalid date, and non-positive
or fractional amounts to see field-level feedback.

Issue 10 was exercised against a temporary SQLite database: keyboard and
repeated submissions produced one record, client and server field errors
preserved form values, edits retained IDs and changed monthly/category totals,
and cancelled/confirmed deletes behaved as expected. Simulated save, delete,
and post-save list-refresh failures showed distinct outcomes; the list Retry,
keyboard focus flow, 320px layout, and dashboard refresh after browser Back
were also checked.

## Mobile and keyboard accessibility

Issue 11 was checked directly in Chrome 150.0.7871.250 (Electron 43.8.13) at
320x900 and 1280x900 viewports using an isolated SQLite database. At 320px,
both pages stayed within the viewport, including with long descriptions,
categories, and large ISK amounts. The transaction table remained horizontally
scrollable inside its own region; moving keyboard focus to a row action scrolled
that region to reveal it without widening the page.

Keyboard-only browser checks covered page navigation, month selection,
dashboard category navigation, combined search and filters, clearing filters,
no-results and retry states, adding and validating a transaction, editing and
cancelling, and cancelling or confirming deletion. Loading, empty, error,
form-validation, and delete-confirmation states were inspected at the mobile
viewport. A simulated failed load followed by Retry restored the data and
placed focus on the results heading. Returning from a category link with
browser Back refreshed the selected dashboard month.

Browser DOM inspection confirmed associated labels and field-error
descriptions, visible keyboard focus, and that hidden form/confirmation
controls are skipped. A large negative total keeps its sign with the currency
code and wraps at thousands-group boundaries. The temporary database was
removed after testing; the real database and starter data were not changed.
Repeated retry failures were not directly exercised. These checks do not
include a physical mobile device, a screen reader, or other browser engines.

## Known limitations

- IDs use the fixed `txn-NNN` format, so the allocator supports IDs only
  through `txn-999`. When the ID space is exhausted, creating a transaction
  returns HTTP `409`; deleted IDs are not reused.
- Node.js 24 marks its built-in `node:sqlite` module as experimental, so Node
  may print an `ExperimentalWarning` during setup or startup.
- The first version supports one local SQLite database and ISK only. User
  accounts, authentication, exports, recurring transactions, multiple
  currencies, and category budgets are out of scope.

See the [final acceptance results](docs/acceptance-results.md) for requirement
coverage, verification methods, and checks that were unavailable.

## API endpoints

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

### POST /api/transactions

Creates a transaction from the five editable fields. The server assigns the
ID and returns the saved record directly with HTTP `201`. Dates must be real
`YYYY-MM-DD` dates; descriptions and categories must be trimmed, non-empty
text; type must be `income` or `expense`; amount must be a positive safe
whole-number ISK value. Clients must not submit an ID or unknown fields.

Invalid fields and malformed JSON return HTTP `400`; field errors are
returned in an `errors` object. Exhausted `txn-NNN` IDs return HTTP `409`.
Database failures return HTTP `500` without internal details.

### PUT /api/transactions/:id

Replaces all five editable fields using the same JSON input and validation as
`POST`. The ID is taken from the URL, cannot be changed in the body, and is
preserved in the directly returned record (HTTP `200`). Invalid input returns
HTTP `400` with field-level errors; an unknown ID returns HTTP `404`;
database failures return HTTP `500`.

### DELETE /api/transactions/:id

Deletes the transaction identified by the URL and returns HTTP `204` with no
response body. An unknown ID returns HTTP `404`; database failures return
HTTP `500`. The persistent ID allocator is not decremented, so deleted IDs
are not reused.

## Future upgrade: category budgets

The budget upgrade will let a user set a monthly limit for a category and see
the amount remaining. It will be designed separately so it does not complicate
the first version's transaction and monthly-total work.
# financeMate
