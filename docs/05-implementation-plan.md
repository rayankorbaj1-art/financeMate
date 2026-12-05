# Implementation plan

## Shared data and interaction rules

The dashboard and transactions page will use the same rules defined in
[requirements](./requirements.md):

- The twenty fictional starter transactions cover October and November 2026.
- Dates are stored and displayed as `YYYY-MM-DD`; month filters compare both
  year and month.
- Categories are trimmed, non-empty free text. The same category values are
  used for dashboard grouping and transaction filtering.
- Search is case-insensitive partial matching on descriptions and categories.
  Search and active filters combine with AND logic.
- Starter-data import runs explicitly during setup, after profiling. Repeated
  imports skip existing IDs, preserve existing records, and report the skipped
  count.

## Database setup and startup

The SQLite database will be created at `src/db/database.sqlite`, relative to
the project root. Setup will create the database and schema, profile the
starter data, then explicitly import it only if profiling succeeds. The import
will report how many existing IDs were skipped.

Normal application startup will open the existing database and will not
re-import starter data. Generated database files, including SQLite journal or
write-ahead log sidecars, should be excluded from Git.

## Page design

### Dashboard

The monthly dashboard is implemented in `src/public/index.html`,
`src/public/dashboard.js`, and `src/public/style.css`. Its accessible
year-month selector accepts any month, including October and November 2026
and months without transactions. For the selected year-month it shows:

- Monthly income: the sum of `income` transactions.
- Monthly expenses: the sum of `expense` transactions.
- Difference: income minus expenses.
- Expense totals grouped by category; income is excluded from category totals.

The page requests `/api/summary?month=YYYY-MM`, formats whole-number ISK
totals, and displays the month represented by the result. It has visible
loading, error/retry, and empty-month states. Empty months show zero totals
and "No transactions for this month." New month requests cancel or ignore
older responses and hide prior values while loading. Category-to-transaction
navigation is implemented: each category link passes the selected year-month,
category, and `type=expense` to the transactions page.

### Transactions

The transaction browsing page is implemented in
`src/public/transactions.html` and `src/public/transactions.js`, using the
shared stylesheet. It lists dates, descriptions, categories, types, and
whole-ISK amounts. Search covers descriptions and categories, and optional
year-month, exact-category, and type filters combine with AND logic. The page
reads and synchronizes `month`, `category`, `type`, and `search` URL
parameters, including dashboard category links. It shows a matching-record
count, preserves filter values for no-results and retry states, clears all
filters in one action, and ignores stale responses.

Transaction management is implemented on the transactions page. The reusable
add/edit form accepts date, description, free-text category, type, and
positive whole-number ISK amount, validates fields before submission, and
maps server field errors to their controls. It sends `POST /api/transactions`
or `PUT /api/transactions/:id`; IDs remain server-controlled. Save is guarded
against repeated submission and remains disabled while the request is active.
Delete requires an inline confirmation identifying the transaction and sends
`DELETE /api/transactions/:id` only after confirmation. Cancel and Escape
dismiss the confirmation, and focus returns to the initiating control.

After a successful mutation, the list reloads using active filters; records
that no longer match disappear through the normal filtered response. A
successful mutation followed by a failed list refresh is reported as two
separate outcomes. Uncertain network failures do not automatically retry a
mutation. The dashboard reloads its current summary when restored from the
browser back-forward cache.

Issue 10 verification against a temporary SQLite database passed for create
and edit flows, ID preservation, field errors and value retention, delete
confirmation/cancellation, failure handling and list retry, monthly/category
totals, keyboard focus, 320px layout, and dashboard refresh after browser Back.

## Mobile and keyboard verification

Issue 11 was checked directly in Chrome 150.0.7871.250 (Electron 43.8.13) at
320x900 and 1280x900 viewports with an isolated SQLite database. Both pages
were reviewed at 320px in normal, loading, empty, and error states; the
transactions page was also checked in form-validation and delete-confirmation
states. Long unbroken descriptions and categories, large ISK amounts, and
horizontal table overflow stayed within their intended page or table regions.

Keyboard-only browser checks covered navigation, year-month selection,
dashboard category links, search and combined filters, clearing, retry,
add/edit/cancel/save, and delete/cancel/confirm. Browser Back restored the
dashboard and refreshed its selected month. A simulated failed load followed
by successful Retry restored results and moved focus to the results heading.
DOM inspection verified labels, field-error descriptions, hidden-control
exclusion from keyboard navigation, and visible focus. Keyboard focus on a
row action scrolls the table region to reveal it; direct arrow-key scrolling
of the focused region was not observed. Large negative totals retain the sign
with the currency code and wrap at thousands-group boundaries.

The temporary database was removed; the real database and starter data were
preserved. Repeated retry failures were not directly exercised. These are
desktop-browser checks using responsive viewport sizes, not tests on a
physical phone, with a screen reader, or in other browser engines.

## API endpoints

The `GET`, `POST`, `PUT`, and `DELETE` endpoints below are implemented
in `src/server.js`, including transaction forms and management workflows.

### `GET /api/summary?month=2026-11`

- **Input:** Required `month` query parameter in `YYYY-MM` format.
- **Output:** JSON containing the requested month, income total, expense
  total, difference, and expense totals grouped by category. Empty months
  return zero totals and an empty category list.
- **Validation and errors:** An absent or malformed month returns `400` with a
  JSON error. A database/read failure returns `500` with a JSON error.

### `GET /api/transactions`

- **Input:** Optional `month` (`YYYY-MM`), `category`, `type` (`income` or
  `expense`), and `search` query parameters. Month, category, and type filters
  are combined with AND logic. Search is a case-insensitive partial match on
  descriptions and categories, also combined with active filters.
- **Output:** JSON containing the matching transaction records, including
  each record's ID, date, description, category, type, and amount. No matches
  return an empty list.
- **Validation and errors:** A malformed month or unsupported type returns
  `400` with a JSON error. A database/read failure returns `500` with a JSON
  error.

### `POST /api/transactions`

- **Input:** JSON with `date`, `description`, `category`, `type`, and `amount`.
  The server assigns a unique, stable ID.
- **Output:** `201` with the created transaction record directly, including
  the server-generated ID.
- **Validation and errors:** Date must be a real `YYYY-MM-DD` calendar date;
  description and category must be trimmed, non-empty text; type must be
  `income` or `expense`; amount must be a positive whole-number ISK value
  within the safe-integer range. Clients cannot supply IDs or unknown fields.
  Invalid fields or malformed JSON return `400`; exhausted IDs return `409`;
  persistence failures return a generic `500` JSON error.

### `PUT /api/transactions/:id`

- **Input:** The transaction ID in the path and JSON with the editable fields:
  `date`, `description`, `category`, `type`, and `amount`. The ID is not
  editable.
- **Output:** `200` with the updated transaction record directly, retaining
  its original ID.
- **Validation and errors:** The same field rules as `POST` apply. Invalid
  input returns `400` with field-level JSON errors; malformed JSON returns
  `400`; an unknown ID returns `404`; persistence failures return a generic
  `500` JSON error.

### `DELETE /api/transactions/:id`

- **Input:** The transaction ID in the path; the client will request deletion
  only after user confirmation.
- **Output:** `204` with no response body.
- **Validation and errors:** An unknown ID returns `404`; persistence failures
  return a generic `500` JSON error. The persistent allocator does not reuse
  deleted IDs.

## Build order

1. Define and inspect the twenty fictional starter transactions for October
   and November 2026.
2. Implement data profiling and validation.
3. During explicit setup, create the SQLite schema at
   `src/db/database.sqlite` and import validated starter data; exclude the
   generated database files from Git.
4. Implement summary and transaction read endpoints (completed in Issue 6).
5. Build the monthly dashboard and summary states (completed in Issue 8);
   add category-to-transaction navigation in Issue 9 (completed).
6. Build transaction listing, search, and filters (completed in Issue 9).
7. Implement create, edit, and delete endpoints (completed in Issue 7); build
   transaction forms and confirmed deletion (completed in Issue 10).
8. Verify month/category navigation, filters, transaction management,
   persistence, and repeat imports.
9. Document setup and usage.

## Separate future upgrade

Category budgets should be designed after the first version is complete. The
upgrade will need monthly category limits and calculations for remaining
amounts, but it should not delay the core tracker.
