'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { DEFAULT_DATASET_PATH, loadAndProfile } = require('../../scripts/profile-data');

const DEFAULT_DATABASE_PATH = path.join(__dirname, 'database.sqlite');
const INSERT_TRANSACTION_SQL = `
  INSERT INTO transactions (id, date, description, category, type, amount)
  VALUES (?, ?, ?, ?, ?, ?)
  ON CONFLICT(id) DO NOTHING
`;
const TRIMMABLE_ASCII_WHITESPACE = "char(9) || char(10) || char(11) || char(12) || char(13) || ' '";

class StarterDataValidationError extends Error {
  constructor(profile) {
    super('Starter data validation failed; no database changes were made.');
    this.name = 'StarterDataValidationError';
    this.profile = profile;
  }
}

class TransactionIdExhaustedError extends Error {
  constructor() {
    super('Transaction ID space is exhausted; txn-NNN supports values only through txn-999.');
    this.name = 'TransactionIdExhaustedError';
  }
}

function resolveDatabasePath(databasePath = DEFAULT_DATABASE_PATH) {
  return databasePath === ':memory:' ? databasePath : path.resolve(databasePath);
}

function ensureSchema(database) {
  database.exec(`
    CREATE TABLE IF NOT EXISTS transactions (
      id TEXT PRIMARY KEY NOT NULL
        CHECK (id GLOB 'txn-[0-9][0-9][0-9]'),
      date TEXT NOT NULL
        CHECK (
          length(date) = 10
          AND date GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'
          AND date(date, '+0 days') = date
        ),
      description TEXT NOT NULL
        CHECK (
          length(trim(description, ${TRIMMABLE_ASCII_WHITESPACE})) > 0
          AND description = trim(description, ${TRIMMABLE_ASCII_WHITESPACE})
        ),
      category TEXT NOT NULL
        CHECK (
          length(trim(category, ${TRIMMABLE_ASCII_WHITESPACE})) > 0
          AND category = trim(category, ${TRIMMABLE_ASCII_WHITESPACE})
        ),
      type TEXT NOT NULL
        CHECK (type IN ('income', 'expense')),
      amount INTEGER NOT NULL
        CHECK (typeof(amount) = 'integer' AND amount > 0)
    );

    CREATE TABLE IF NOT EXISTS transaction_id_sequence (
      singleton INTEGER PRIMARY KEY CHECK (singleton = 1),
      last_value INTEGER NOT NULL CHECK (last_value BETWEEN 0 AND 999)
    );

    INSERT OR IGNORE INTO transaction_id_sequence (singleton, last_value)
    VALUES (1, 0);
  `);
}

function openDatabase(databasePath = DEFAULT_DATABASE_PATH) {
  const resolvedPath = resolveDatabasePath(databasePath);
  if (resolvedPath !== ':memory:') {
    fs.mkdirSync(path.dirname(resolvedPath), { recursive: true });
  }

  const database = new DatabaseSync(resolvedPath);
  try {
    ensureSchema(database);
    return database;
  } catch (error) {
    database.close();
    throw error;
  }
}

function updateIdSequenceToIncludeExisting(database) {
  const result = database.prepare(`
    SELECT COALESCE(MAX(CAST(substr(id, 5, 3) AS INTEGER)), 0) AS max_id
    FROM transactions
  `).get();
  database.prepare(`
    UPDATE transaction_id_sequence
    SET last_value = MAX(last_value, ?)
    WHERE singleton = 1
  `).run(result.max_id);
}

function importTransactions(database, records) {
  let inserted = 0;
  let transactionOpen = false;

  try {
    database.exec('BEGIN IMMEDIATE');
    transactionOpen = true;
    const insertTransaction = database.prepare(INSERT_TRANSACTION_SQL);

    for (const transaction of records) {
      const result = insertTransaction.run(
        transaction.id,
        transaction.date,
        transaction.description,
        transaction.category,
        transaction.type,
        transaction.amount,
      );
      inserted += Number(result.changes);
    }

    updateIdSequenceToIncludeExisting(database);
    database.exec('COMMIT');
    transactionOpen = false;
  } catch (error) {
    if (transactionOpen) {
      try {
        database.exec('ROLLBACK');
      } catch (rollbackError) {
        throw new AggregateError(
          [error, rollbackError],
          `Starter-data import failed and rollback also failed: ${error.message}`,
        );
      }
    }
    throw new Error(`Starter-data import failed: ${error.message}`, { cause: error });
  }

  return { inserted, skipped: records.length - inserted };
}

function setupDatabase(options = {}) {
  const databasePath = resolveDatabasePath(options.databasePath || DEFAULT_DATABASE_PATH);
  const datasetPath = options.datasetPath || DEFAULT_DATASET_PATH;
  const profile = loadAndProfile(datasetPath);
  if (!profile.passed) {
    throw new StarterDataValidationError(profile);
  }

  const database = openDatabase(databasePath);
  try {
    const counts = importTransactions(database, profile.records);
    return {
      databasePath,
      recordCount: profile.recordCount,
      ...counts,
    };
  } finally {
    database.close();
  }
}

function allocateNextId(database) {
  database.prepare(`
    INSERT OR IGNORE INTO transaction_id_sequence (singleton, last_value)
    VALUES (1, 0)
  `).run();

  const sequence = database.prepare(`
    SELECT last_value FROM transaction_id_sequence WHERE singleton = 1
  `).get();
  const result = database.prepare(`
    SELECT COALESCE(MAX(CAST(substr(id, 5, 3) AS INTEGER)), 0) AS max_id
    FROM transactions
  `).get();
  const nextValue = Math.max(sequence.last_value, result.max_id) + 1;
  if (nextValue > 999) {
    throw new TransactionIdExhaustedError();
  }

  database.prepare(`
    UPDATE transaction_id_sequence SET last_value = ? WHERE singleton = 1
  `).run(nextValue);
  return `txn-${String(nextValue).padStart(3, '0')}`;
}

function generateNextId(database) {
  let transactionOpen = false;
  try {
    database.exec('BEGIN IMMEDIATE');
    transactionOpen = true;
    const id = allocateNextId(database);
    database.exec('COMMIT');
    transactionOpen = false;
    return id;
  } catch (error) {
    if (transactionOpen) {
      try {
        database.exec('ROLLBACK');
      } catch (rollbackError) {
        throw new AggregateError(
          [error, rollbackError],
          `ID generation failed and rollback also failed: ${error.message}`,
        );
      }
    }
    throw error;
  }
}

function insertNewTransaction(database, transaction) {
  let transactionOpen = false;
  try {
    database.exec('BEGIN IMMEDIATE');
    transactionOpen = true;
    const id = allocateNextId(database);
    database.prepare(INSERT_TRANSACTION_SQL).run(
      id,
      transaction.date,
      transaction.description,
      transaction.category,
      transaction.type,
      transaction.amount,
    );
    const saved = database.prepare(`
      SELECT id, date, description, category, type, amount
      FROM transactions WHERE id = ?
    `).get(id);
    database.exec('COMMIT');
    transactionOpen = false;
    return saved;
  } catch (error) {
    if (transactionOpen) {
      try {
        database.exec('ROLLBACK');
      } catch (rollbackError) {
        throw new AggregateError(
          [error, rollbackError],
          `Transaction creation failed and rollback also failed: ${error.message}`,
        );
      }
    }
    throw error;
  }
}

function printValidationFailure(error) {
  console.error(error.message);
  for (const issue of error.profile.issues) {
    const position = issue.position === 0 ? 'Dataset' : `Record ${issue.position}`;
    const id = issue.id === null ? '' : ` (ID ${JSON.stringify(issue.id)})`;
    console.error(`  ${position}${id}, field ${issue.field}: ${issue.reason}`);
  }
}

function main(argv = process.argv.slice(2)) {
  if (argv.length > 2) {
    console.error('Usage: node src/db/setup.js [dataset-file] [database-file]');
    return 2;
  }

  try {
    const result = setupDatabase({
      datasetPath: argv[0] || DEFAULT_DATASET_PATH,
      databasePath: argv[1] || DEFAULT_DATABASE_PATH,
    });
    console.log(`Starter data validation: PASS (${result.recordCount} records)`);
    console.log(`Database: ${result.databasePath}`);
    console.log(`Import complete: inserted ${result.inserted}, skipped ${result.skipped}.`);
    return 0;
  } catch (error) {
    if (error instanceof StarterDataValidationError) {
      printValidationFailure(error);
    } else {
      console.error(error.message);
    }
    return 1;
  }
}

if (require.main === module) {
  process.exitCode = main();
}

module.exports = {
  DEFAULT_DATABASE_PATH,
  StarterDataValidationError,
  TransactionIdExhaustedError,
  generateNextId,
  insertNewTransaction,
  importTransactions,
  openDatabase,
  setupDatabase,
};
