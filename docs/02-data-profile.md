# Data profile

This document records the checks produced by the starter-data profiling step.

## Required checks

- Total number of records
- Number of records per month
- Number of income and expense records
- Category counts
- Missing required values
- Duplicate IDs
- Invalid transaction types
- Invalid or non-positive amounts
- Invalid date formats

## Review outcome

The dataset was profiled with:

```sh
npm run profile
```

The command exited with status `0` and reported **PASS**.

| Year-month | Total | Income | Expense |
|---|---:|---:|---:|
| 2026-10 | 10 | 2 | 8 |
| 2026-11 | 10 | 2 | 8 |
| **Total** | **20** | **4** | **16** |

Category counts: Dining (2), Entertainment (2), Freelance (2), Groceries (4),
Healthcare (2), Housing (2), Salary (2), Transport (2), and Utilities (2).

All 20 records passed the checks for required fields, unique `txn-NNN` IDs,
valid `YYYY-MM-DD` calendar dates in the required months, trimmed non-empty
descriptions and categories, allowed transaction types, and positive whole
ISK amounts. No required fields were missing and no invalid records were
reported.

The starter data's SHA-256 hash was identical before and after profiling:
`a11a016103e1b70061f58fc12b003285c24c9c8569b586e6c1c14b3e359301e4`.
The profiler did not create a database.
