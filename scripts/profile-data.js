'use strict';

const fs = require('node:fs');
const path = require('node:path');

const PROJECT_ROOT = path.resolve(__dirname, '..');
const DEFAULT_DATASET_PATH = path.join(PROJECT_ROOT, 'data', 'transactions.json');
const REQUIRED_FIELDS = ['id', 'date', 'description', 'category', 'type', 'amount'];
const ALLOWED_TYPES = new Set(['income', 'expense']);
const STARTER_MONTHS = new Set(['2026-10', '2026-11']);
const EXPECTED_RECORD_COUNT = 20;
const ID_PATTERN = /^txn-\d{3}$/;
const EDITABLE_TRANSACTION_FIELDS = ['date', 'description', 'category', 'type', 'amount'];

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isValidCalendarDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }

  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

function increment(counts, key) {
  counts.set(key, (counts.get(key) || 0) + 1);
}

function sortedCounts(counts) {
  return Object.fromEntries([...counts.entries()].sort(([left], [right]) => left.localeCompare(right)));
}

function createIssue(position, id, field, reason) {
  return { position, id, field, reason };
}

function validateTransactionFields(record) {
  const errors = Object.create(null);

  if (!isRecord(record)) {
    return { body: 'must be a JSON object' };
  }

  for (const field of EDITABLE_TRANSACTION_FIELDS) {
    if (!Object.prototype.hasOwnProperty.call(record, field)) {
      errors[field] = 'required field is missing';
    }
  }

  if (Object.prototype.hasOwnProperty.call(record, 'date') && !isValidCalendarDate(record.date)) {
    errors.date = 'must be a real calendar date formatted as YYYY-MM-DD';
  }
  for (const field of ['description', 'category']) {
    if (!Object.prototype.hasOwnProperty.call(record, field)) {
      continue;
    }
    if (typeof record[field] !== 'string') {
      errors[field] = 'must be a string';
    } else if (record[field].trim().length === 0) {
      errors[field] = 'must contain non-whitespace text';
    } else if (record[field] !== record[field].trim()) {
      errors[field] = 'must be trimmed with no surrounding whitespace';
    }
  }
  if (Object.prototype.hasOwnProperty.call(record, 'type')
    && (typeof record.type !== 'string' || !ALLOWED_TYPES.has(record.type))) {
    errors.type = 'must be exactly income or expense';
  }
  if (Object.prototype.hasOwnProperty.call(record, 'amount')
    && (!Number.isSafeInteger(record.amount) || record.amount <= 0)) {
    errors.amount = 'must be a positive whole-number ISK amount within the supported numeric range';
  }

  return errors;
}

function validateTransactions(records) {
  const issues = [];
  const countsByMonth = new Map();
  const countsByType = new Map();
  const countsByCategory = new Map();
  const seenIds = new Set();
  const coveredStarterMonths = new Set();
  const typeValues = new Set();
  const recordCount = Array.isArray(records) ? records.length : 0;

  if (!Array.isArray(records)) {
    return {
      passed: false,
      recordCount: 0,
      countsByMonth: {},
      countsByType: {},
      countsByCategory: {},
      issues: [createIssue(0, null, '(file)', 'top-level JSON value must be an array')],
    };
  }

  if (recordCount !== EXPECTED_RECORD_COUNT) {
    issues.push(createIssue(
      0,
      null,
      '(dataset)',
      `starter dataset must contain exactly ${EXPECTED_RECORD_COUNT} transactions; found ${recordCount}`,
    ));
  }

  records.forEach((record, index) => {
    const position = index + 1;
    const recordId = isRecord(record) && Object.prototype.hasOwnProperty.call(record, 'id')
      ? record.id
      : null;

    if (!isRecord(record)) {
      issues.push(createIssue(position, null, '(record)', 'must be a JSON object'));
      return;
    }

    if (!Object.prototype.hasOwnProperty.call(record, 'id')) {
      issues.push(createIssue(position, recordId, 'id', 'required field is missing'));
    }
    for (const [field, reason] of Object.entries(validateTransactionFields(record))) {
      issues.push(createIssue(position, recordId, field, reason));
    }

    for (const field of Object.keys(record)) {
      if (!REQUIRED_FIELDS.includes(field)) {
        issues.push(createIssue(position, recordId, field, 'field is not defined in the data dictionary'));
      }
    }

    if (typeof record.id !== 'string' || !ID_PATTERN.test(record.id)) {
      issues.push(createIssue(position, recordId, 'id', 'must match the format txn-NNN (for example, txn-001)'));
    }
    if (typeof record.id === 'string') {
      if (seenIds.has(record.id)) {
        issues.push(createIssue(position, recordId, 'id', 'must be unique; this ID has already appeared'));
      }
      seenIds.add(record.id);
    }

    if (isValidCalendarDate(record.date)) {
      const month = record.date.slice(0, 7);
      increment(countsByMonth, month);
      if (STARTER_MONTHS.has(month)) {
        coveredStarterMonths.add(month);
      } else {
        issues.push(createIssue(position, recordId, 'date', 'starter transactions must fall in October or November 2026'));
      }
    }

    if (typeof record.type === 'string') {
      increment(countsByType, record.type);
      typeValues.add(record.type);
    }

    if (typeof record.category === 'string') {
      increment(countsByCategory, record.category.length === 0 ? '(blank)' : record.category);
    }
  });

  for (const month of [...STARTER_MONTHS].sort()) {
    if (!coveredStarterMonths.has(month)) {
      issues.push(createIssue(0, null, '(dataset)', `starter dataset must include at least one transaction in ${month}`));
    }
  }

  for (const type of [...ALLOWED_TYPES].sort()) {
    if (!typeValues.has(type)) {
      issues.push(createIssue(0, null, '(dataset)', `starter dataset must include at least one ${type} transaction`));
    }
  }

  return {
    passed: issues.length === 0,
    recordCount,
    countsByMonth: sortedCounts(countsByMonth),
    countsByType: sortedCounts(countsByType),
    countsByCategory: sortedCounts(countsByCategory),
    issues,
  };
}

function loadAndProfile(inputPath = DEFAULT_DATASET_PATH) {
  const datasetPath = path.resolve(inputPath);
  let contents;

  try {
    contents = fs.readFileSync(datasetPath, 'utf8');
  } catch (error) {
    throw new Error(`Unable to read dataset "${datasetPath}": ${error.message}`, { cause: error });
  }

  let records;
  try {
    records = JSON.parse(contents);
  } catch (error) {
    throw new Error(`Invalid JSON in dataset "${datasetPath}": ${error.message}`, { cause: error });
  }

  if (!Array.isArray(records)) {
    throw new Error(`Unexpected top-level structure in dataset "${datasetPath}": expected a JSON array.`);
  }

  return {
    datasetPath,
    records,
    ...validateTransactions(records),
  };
}

function printCounts(title, counts) {
  console.log(`${title}:`);
  const entries = Object.entries(counts);
  if (entries.length === 0) {
    console.log('  (none)');
    return;
  }
  for (const [name, count] of entries) {
    console.log(`  ${name}: ${count}`);
  }
}

function printReport(profile) {
  const missingFieldCount = profile.issues.filter((issue) => issue.reason === 'required field is missing').length;
  const invalidRecordCount = new Set(
    profile.issues.filter((issue) => issue.position > 0).map((issue) => issue.position),
  ).size;
  const datasetIssueCount = profile.issues.filter((issue) => issue.position === 0).length;

  console.log(`Dataset: ${profile.datasetPath}`);
  console.log(`Total record count: ${profile.recordCount}`);
  printCounts('Counts by year-month', profile.countsByMonth);
  printCounts('Counts by transaction type', profile.countsByType);
  printCounts('Counts by category', profile.countsByCategory);
  console.log(`Missing required fields: ${missingFieldCount === 0 ? 'none' : missingFieldCount}`);
  console.log(`Invalid records: ${invalidRecordCount === 0 ? 'none' : invalidRecordCount}`);
  if (datasetIssueCount > 0) {
    console.log(`Dataset-level problems: ${datasetIssueCount}`);
  }

  if (profile.issues.length > 0) {
    console.log(`Problems found: ${profile.issues.length}`);
    for (const issue of profile.issues) {
      const position = issue.position === 0 ? 'Dataset' : `Record ${issue.position}`;
      const id = issue.id === null ? '' : ` (ID ${JSON.stringify(issue.id)})`;
      console.log(`  ${position}${id}, field ${issue.field}: ${issue.reason}`);
    }
  } else {
    console.log('Validation problems: none');
  }

  console.log(`Result: ${profile.passed ? 'PASS' : 'FAIL'}`);
}

function main(argv = process.argv.slice(2)) {
  if (argv.length > 1) {
    console.error('Usage: node scripts/profile-data.js [input-file]');
    return 2;
  }

  try {
    const profile = loadAndProfile(argv[0] || DEFAULT_DATASET_PATH);
    printReport(profile);
    return profile.passed ? 0 : 1;
  } catch (error) {
    console.error(error.message);
    console.error('Result: FAIL');
    return 1;
  }
}

if (require.main === module) {
  process.exitCode = main();
}

module.exports = {
  DEFAULT_DATASET_PATH,
  loadAndProfile,
  validateTransactionFields,
  validateTransactions,
};
