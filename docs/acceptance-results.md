# Final acceptance results

## Summary

The acceptance matrix covers every F1–F20, D1–D8, and U1–U7 requirement and
every pass/fail check under the six user stories in
[requirements](./requirements.md). The final README setup was also rerun in a
clean isolated project copy.

| Result | Count |
|---|---:|
| PASS | 60 |
| FAIL | 0 |
| NOT VERIFIED | 4 |

The 60 PASS results comprise 35 requirement checks, 24 user-story checks, and
one fresh-setup check. The four NOT VERIFIED items are supplementary coverage
limits, not failures of the specified desktop-browser acceptance checks.
There are no unresolved acceptance failures and no follow-up issues to link.

## Environment and evidence

- **Runtime:** Windows, Node.js v24.12.0, npm 11.6.2.
- **Browser:** Chrome 150.0.7871.250 in Electron 43.8.13, using the integrated
  VS Code browser.
- **Viewports:** 1280×900 and 320×900.
- **Database:** All setup, import, persistence, API, and mutation tests used an
  isolated temporary project copy and its generated SQLite database. The
  repository's pre-existing ignored database was not used or modified.
- **Starter data:** Its SHA-256 remained
  `a11a016103e1b70061f58fc12b003285c24c9c8569b586e6c1c14b3e359301e4`.
- **Methods:** “API” means HTTP requests against the isolated running app;
  “Browser” means direct interaction or DOM inspection in the browser above;
  “CLI” means the project's profile or database setup command; “Code” means
  inspection of the corresponding implementation. Results marked “carried”
  use direct Issue 10 or Issue 11 browser checks retained in the README and
  implementation plan rather than rerun here.
- `package.json` defines `profile`, `db:setup`, and `start`, but no automated
  test-runner script. Focused API and browser scenarios were run directly.

## Functional requirements

| Reference | Test steps and expected result | Actual result | Status | Evidence / method |
|---|---|---|---|---|
| F1 | Select a supported month and a month with no records; each view reflects that year-month. | November 2026 loaded its own totals; January 2027 displayed the empty state. | PASS | Browser (rerun) |
| F2 | Compare monthly income with the sum of income records. | October: ISK 565,000; November: ISK 552,000, matching their records. | PASS | API (rerun) |
| F3 | Compare monthly expenses with expense records only. | October and November each totaled ISK 262,250; category totals contained expenses only. | PASS | API and Browser (rerun) |
| F4 | Check income minus expenses for positive, zero, and negative outcomes. | Positive starter-month differences, zero, and −ISK 200 were displayed/calculated correctly. | PASS | API and Browser (rerun) |
| F5 | Confirm category spending groups only expenses for the selected year-month. | The adjusted December expense appeared under its category; income category “Test & Verify” did not appear in spending. | PASS | API and Browser (rerun) |
| F6 | Select a dashboard category; expect the selected month and category in the transaction URL and controls. | November Groceries opened with `month=2026-11`, `category=Groceries`, and those controls populated. | PASS | Browser (rerun) |
| F7 | Confirm category navigation returns only matching expenses and permits changing filters. | The November Groceries destination contained two expense rows and exposed editable filter controls. | PASS | Browser (rerun) |
| F8 | Load matching transactions; expect date, description, category, type, and whole-number ISK amount. | Table rows showed all five fields, `YYYY-MM-DD` dates, and formatted ISK amounts. | PASS | Browser (rerun) |
| F9 | Add a valid transaction and confirm it appears with trimmed text and correct values. | A keyboard-submitted expense appeared once with trimmed description/category and the entered amount. | PASS | Browser (rerun); repeat-submit guard also carried from Issue 10 |
| F10 | Edit a transaction; expect the same ID and updated fields. | API edit retained `txn-021` while changing date, category, type, and amount; the UI had no editable ID field. | PASS | API and Browser (rerun) |
| F11 | Confirm deletion; expect the identified transaction to be removed. | Confirmation named the transaction; confirmation removed it from the list and summary. | PASS | Browser (rerun) |
| F12 | Add/edit/delete and verify list and affected totals refresh. | Add/edit refreshed the list; moving a transaction changed old/new month, category, and type totals; deletion removed its total. | PASS | API and Browser (rerun); Back-navigation refresh carried from Issue 10/11 |
| F13 | Search by case-insensitive partial description and category text. | `MARKET` matched descriptions and `gRoC` matched categories as expected. | PASS | API (rerun) |
| F14 | Apply month, exact category, and type filters individually. | Each individual filter returned the expected records for both starter months. | PASS | API (rerun) |
| F15 | Combine search, month, category, and type; every row must satisfy all conditions. | Combined November/Groceries/expense/“MARKET” filters returned only `txn-018`. | PASS | API (rerun) |
| F16 | Clear all conditions; expect the complete unfiltered result set. | Clear removed all controls and returned the complete list (20 starter rows in the baseline API check). | PASS | API and Browser (rerun) |
| F17 | Use a no-match search with active filters; controls must remain visible and clearing must work. | No-results state retained month, category with `&`, type, and search; Clear restored the list. | PASS | Browser (rerun) |
| F18 | Profile the included starter dataset. | CLI reported 20 transactions: 10 in each month, 4 income, 16 expense, nine categories, and PASS. | PASS | CLI (rerun in repository and isolated copy) |
| F19 | Check profiling counts, categories, missing values, IDs, dates, types, and amounts. | Profile output showed all counts and no missing or invalid values; the source hash was unchanged. | PASS | CLI (rerun) |
| F20 | Attempt import with invalid starter data; profiling must report the problem and prevent partial import. | Invalid amount, duplicate ID, and missing category fixtures were rejected with field-specific diagnostics; existing database rows remained unchanged. | PASS | CLI and isolated database (rerun) |

## Data requirements

| Reference | Test steps and expected result | Actual result | Status | Evidence / method |
|---|---|---|---|---|
| D1 | Check unique, nonblank IDs; reject client IDs; edit without changing IDs; do not reuse deleted IDs. | Starter IDs were unique; blank/duplicate IDs failed profiling; client ID was rejected; edits retained IDs and the allocator advanced after deletion. | PASS | CLI, API, and Browser (rerun) |
| D2 | Check real `YYYY-MM-DD` dates and month/year filtering together. | Invalid calendar dates were rejected; a temporary 2025-10 income did not affect 2026-10 totals. | PASS | API (rerun) |
| D3 | Check required trimmed free text, whitespace rejection, and special-character categories. | Whitespace-only fields were rejected; surrounding input whitespace was trimmed; a free-text `Test & Verify` category worked in the URL and form. | PASS | API and Browser (rerun) |
| D4 | Accept only `income` or `expense`. | An unsupported `transfer` type returned a field validation error. | PASS | API (rerun) |
| D5 | Reject zero, negative, fractional, nonnumeric, missing, and non-ISK values; display whole ISK. | All invalid amount cases returned HTTP 400; valid values and totals displayed as whole-number ISK. | PASS | API and Browser (rerun) |
| D6 | Add, edit, and delete records, restart the app, and verify persisted state. | Edited `txn-022` remained correct after restart; a deleted record remained absent and summaries matched. | PASS | Isolated database/API across restart (rerun) |
| D7 | Re-import starter data; existing IDs must be preserved and skipped counts accurate. | Re-import reported inserted 0/skipped 20; a modified existing starter row remained unchanged. | PASS | CLI and isolated database (rerun) |
| D8 | Profile blank/duplicate IDs and missing required data; report details before import. | Blank and duplicate IDs, missing category, and invalid amount diagnostics identified the affected field/record; imports were blocked. | PASS | CLI and code-level validation (rerun) |

## Usability and reliability requirements

| Reference | Test steps and expected result | Actual result | Status | Evidence / method |
|---|---|---|---|---|
| U1 | Select an empty month; expect zero income, expenses, and difference with a clear message. | January 2027 displayed three zero values and “No transactions for this month.” | PASS | Browser (rerun) |
| U2 | Delay a load, fail a load, then retry; expect visible loading/error and a successful retry for the current month. | Delayed dashboard request showed loading; a 503 showed an error; Retry loaded the selected month. Transaction-list retry was also checked in Issue 11. | PASS | Browser (rerun and carried Issue 11) |
| U3 | Fail save/delete and refresh; expect visible errors, no false success/removal, and no duplicate mutation. | Save values remained after 500; failed delete left the row; failed post-save refresh distinguished the successful mutation and Retry recovered. Repeated-submit guard was directly checked in Issue 10. | PASS | Browser (rerun and carried Issue 10) |
| U4 | Submit invalid values; each field must receive a relevant error and retain entered values. | Category and fractional-amount errors were associated with inputs; entered description remained. Issue 10 also checked all form fields and server errors. | PASS | Browser (rerun and carried Issue 10) |
| U5 | Open deletion confirmation; expect transaction identification, Cancel, and no change on cancellation. | Confirmation identified date/type/amount; Escape restored focus, Cancel left the row, and Confirm deleted it. | PASS | Browser (rerun) |
| U6 | Inspect at 320px; controls must fit and table overflow must remain contained. | At 320×900 the document was 305px wide; the table region was 271px wide with 790px content, and focusing a row action scrolled that region. | PASS | Browser (rerun); long-text states also carried from Issue 11 |
| U7 | Complete core navigation, filters, forms, and deletion with keyboard; focus must remain visible and logical. | Keyboard navigation, form submission, edit/save, Escape cancellation, confirmation, and focus restoration passed; broader keyboard sweep carried from Issue 11. | PASS | Browser (rerun and carried Issue 11) |

## User-story acceptance checks

| Reference | Test steps and expected result | Actual result | Status | Evidence / method |
|---|---|---|---|---|
| Review a month — Pass 1 | Select a month; summary and transaction results must contain only that year-month. | October/November summaries matched their own data; category navigation returned November-only rows. | PASS | API and Browser (rerun) |
| Review a month — Pass 2 | Verify difference is income minus expenses, including negative values. | Zero and −ISK 200 outcomes matched the formula. | PASS | API and Browser (rerun) |
| Review a month — Pass 3 | Select an empty month; show three zeros and the empty-month message. | January 2027 showed the expected values/message. | PASS | Browser (rerun) |
| Review a month — Fail guard | Add a record in another year/month; it must not affect the selected summary. | 2025-10 income left the 2026-10 total unchanged. | PASS | API (rerun) |
| Follow a category — Pass 1 | Select a category; destination must prefill month and category. | November Groceries link opened the correct URL with both controls populated. | PASS | Browser (rerun) |
| Follow a category — Pass 2 | Destination must contain only matching expenses. | Exactly two November Groceries expenses were shown. | PASS | Browser (rerun) |
| Follow a category — Fail guard | User must not need to reselect filters or see unrelated rows. | The selected month/category/type were already active and no unrelated rows appeared. | PASS | Browser (rerun) |
| Find transactions — Pass 1 | Search descriptions/categories using case-insensitive partial matches. | Upper/lower-case partial searches matched both data fields. | PASS | API (rerun) |
| Find transactions — Pass 2 | Combine all filters; every returned row must satisfy all conditions. | The combined query returned only the matching November market expense. | PASS | API (rerun) |
| Find transactions — Pass 3 | Show no-results state and restore the broader list after clearing. | Search/filter values persisted at zero matches; Clear returned all rows. | PASS | Browser (rerun) |
| Find transactions — Fail guard | Results must not ignore a condition or erase inputs on clearing/no match. | Each active condition was applied; no-match controls remained visible. | PASS | API and Browser (rerun) |
| Manage a transaction — Pass 1 | Save a valid transaction once and show its correct values. | Keyboard form submission created one trimmed transaction with the expected values; duplicate guard was also tested in Issue 10. | PASS | Browser (rerun and carried Issue 10) |
| Manage a transaction — Pass 2 | Edit month/category/type/amount and update old and new totals. | API move retained the ID and changed old/new month/category/type totals; UI amount/category edit updated the dashboard. | PASS | API and Browser (rerun) |
| Manage a transaction — Pass 3 | Confirm deletion and remove the record from results and totals. | Confirmed deletion removed the row and its December expense total. | PASS | Browser (rerun) |
| Manage a transaction — Pass 4 | Cancel deletion and leave the record unchanged. | Escape and Cancel dismissed confirmation; row remained until Confirm. | PASS | Browser (rerun) |
| Manage a transaction — Fail guard | Invalid data, changed ID, or stale totals must not be accepted. | Invalid API/UI fields were rejected, the ID remained stable, and totals refreshed. | PASS | API and Browser (rerun) |
| Keep data safe — Pass 1 | Restart after add/edit/delete; persisted state must remain correct. | Edited record survived restart; deleted record stayed absent. | PASS | Isolated database/API (rerun) |
| Keep data safe — Pass 2 | Repeat import; no duplicate IDs, existing rows unchanged, skipped count reported. | Repeat setup skipped 20 IDs and preserved an altered existing row. | PASS | CLI and isolated database (rerun) |
| Keep data safe — Pass 3 | Invalid starter data must be reported and block import. | Invalid amount, duplicate ID, and missing field were reported; no data changed. | PASS | CLI and isolated database (rerun) |
| Keep data safe — Fail guard | Restart must not lose changes or import duplicate starter records. | Create/edit/deletion and re-import assertions all passed. | PASS | Isolated database/API and CLI (rerun) |
| Use accessibly — Pass 1 | Invalid fields show errors and preserve entered values. | Field errors were visible/associated and the description remained available. | PASS | Browser (rerun and carried Issue 10) |
| Use accessibly — Pass 2 | Loading/save failures are visible and do not claim success; retry where appropriate. | Slow load, 500 save/delete, 503 list refresh, and retries showed accurate states. | PASS | Browser (rerun) |
| Use accessibly — Pass 3 | Core keyboard flows work at approximately 320px. | Keyboard flows passed in responsive browser viewports; document stayed within 320px and table scrolling stayed contained. | PASS | Browser (rerun and carried Issue 11) |
| Use accessibly — Fail guard | No silent failure, lost input, or unreachable core control. | Errors were exposed, entered values persisted, controls were reachable, and focus returned appropriately. | PASS | Browser and DOM inspection (rerun and carried Issue 11) |

## Fresh setup and repository checks

| Reference | Test steps and expected result | Actual result | Status | Evidence / method |
|---|---|---|---|---|
| README fresh setup | In an isolated copy with no dependencies or generated database, follow the README commands; profiling, setup, startup, and browser access must succeed. | `npm ci`, `npm run profile`, `npm run db:setup`, and `npm start` succeeded; dashboard and transaction page loaded from the isolated database. | PASS | CLI and Browser (rerun) |

Additional repository checks:

- `npm ci` completed in the isolated copy and npm reported zero vulnerabilities.
- `npm run profile` passed in both the repository and isolated copy.
- `node --check` passed for `src/server.js`, `scripts/profile-data.js`,
  `src/db/setup.js`, `src/public/dashboard.js`, and
  `src/public/transactions.js`.
- `git diff --check` passed.
- `.gitignore` excludes `src/db/database.sqlite` and SQLite sidecars.
- The starter dataset hash was unchanged; no temporary fixture or test server
  was left in the repository.

## Supplementary checks not verified

| Reference | Test steps and expected result | Actual result | Status | Evidence / method |
|---|---|---|---|---|
| Physical mobile device | Test on a physical phone/tablet; expect equivalent responsive behavior. | Only desktop browser responsive viewports were available. | NOT VERIFIED | Device unavailable |
| Screen reader | Complete workflows with a screen reader; expect understandable labels and live feedback. | DOM labels/live regions were inspected, but no screen reader was available. | NOT VERIFIED | Assistive technology unavailable |
| Other browser engines | Repeat direct browser checks in Firefox, Safari, or another Chromium version. | Direct checks used Chrome 150.0.7871.250 in Electron 43.8.13 only. | NOT VERIFIED | Other browser engines unavailable |
| Repeated consecutive retries | Trigger repeated load failures across multiple retries; expect stable error/retry behavior. | One failed request followed by a successful retry was tested; repeated consecutive failures were not exercised. | NOT VERIFIED | Not rerun; retained limitation from Issue 11 |

## Limitations and follow-up

No acceptance failures remain, so no follow-up GitHub issue was required.
The four supplementary checks above remain unverified. The application is
limited to IDs through `txn-999`; Node.js 24 may emit an experimental warning
for its built-in SQLite module. See the [README](../README.md) for setup and
usage details.
