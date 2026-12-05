'use strict';

const fs = require('node:fs');
const path = require('node:path');
const express = require('express');
const { DatabaseSync } = require('node:sqlite');
const {
  DEFAULT_DATABASE_PATH,
  TransactionIdExhaustedError,
  insertNewTransaction,
} = require('./db/setup');
const { validateTransactionFields } = require('../scripts/profile-data');

const PUBLIC_DIRECTORY = path.join(__dirname, 'public');
const MONTH_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/;
const TRANSACTION_ORDER = 'date ASC, id ASC';
const EDITABLE_TRANSACTION_FIELDS = ['date', 'description', 'category', 'type', 'amount'];

function openExistingDatabase(databasePath = DEFAULT_DATABASE_PATH) {
  const resolvedPath = path.resolve(databasePath);
  if (!fs.existsSync(resolvedPath)) {
    throw new Error(`Database not found at ${resolvedPath}. Run "npm run db:setup" before starting the server.`);
  }

  let database;
  try {
    database = new DatabaseSync(resolvedPath);
    const table = database.prepare(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'transactions'",
    ).get();
    const sequenceTable = database.prepare(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'transaction_id_sequence'",
    ).get();
    const columns = table
      ? database.prepare('PRAGMA table_info(transactions)').all().map((column) => column.name)
      : [];
    const requiredColumns = ['id', 'date', 'description', 'category', 'type', 'amount'];
    if (!requiredColumns.every((column) => columns.includes(column)) || !sequenceTable) {
      throw new Error('transaction table, ID sequence, or required columns are missing');
    }

    return database;
  } catch (error) {
    if (database) {
      database.close();
    }
    throw new Error(
      `Database setup is missing or invalid at ${resolvedPath}. Run "npm run db:setup" before starting the server.`,
      { cause: error },
    );
  }
}

function singleQueryValue(query, name, response) {
  const value = query[name];
  if (value === undefined) {
    return { valid: true, supplied: false };
  }
  if (typeof value !== 'string') {
    response.status(400).json({ error: `The "${name}" parameter must be supplied once as text.` });
    return { valid: false };
  }
  return { valid: true, supplied: true, value };
}

function validMonth(value) {
  return typeof value === 'string' && MONTH_PATTERN.test(value);
}

function reportDatabaseError(response, route, error, message) {
  console.error(`${route} database request failed:`, error);
  return response.status(500).json({ error: message });
}

function transactionBodyErrors(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { body: 'must be a JSON object' };
  }

  const errors = Object.assign(Object.create(null), validateTransactionFields(body));
  for (const field of Object.keys(body)) {
    if (field === 'id') {
      errors.id = 'is assigned by the server and must not be supplied';
    } else if (!EDITABLE_TRANSACTION_FIELDS.includes(field)) {
      errors[field] = 'is not an editable transaction field';
    }
  }
  return errors;
}

function createApp(options = {}) {
  const database = options.database || openExistingDatabase(options.databasePath || DEFAULT_DATABASE_PATH);
  const publicDirectory = path.resolve(options.publicDirectory || PUBLIC_DIRECTORY);
  database.function('unicode_lower', { deterministic: true }, (value) => value.toLowerCase());

  const app = express();
  app.use(express.json({ limit: '16kb' }));

  app.get('/api/transactions', (request, response) => {
    const filters = [];
    const parameters = [];

    for (const name of ['month', 'category', 'type', 'search']) {
      const parsed = singleQueryValue(request.query, name, response);
      if (!parsed.valid) {
        return;
      }
      if (!parsed.supplied) {
        continue;
      }

      if (name === 'month') {
        if (!validMonth(parsed.value)) {
          return response.status(400).json({ error: 'The "month" parameter must be a valid year-month in YYYY-MM format.' });
        }
        filters.push('substr(date, 1, 7) = ?');
        parameters.push(parsed.value);
      } else if (name === 'category') {
        filters.push('category = ?');
        parameters.push(parsed.value);
      } else if (name === 'type') {
        if (parsed.value !== 'income' && parsed.value !== 'expense') {
          return response.status(400).json({ error: 'The "type" parameter must be "income" or "expense".' });
        }
        filters.push('type = ?');
        parameters.push(parsed.value);
      } else {
        filters.push('(instr(unicode_lower(description), unicode_lower(?)) > 0 OR instr(unicode_lower(category), unicode_lower(?)) > 0)');
        parameters.push(parsed.value, parsed.value);
      }
    }

    const where = filters.length > 0 ? `WHERE ${filters.join(' AND ')}` : '';
    try {
      const transactions = database.prepare(`
        SELECT id, date, description, category, type, amount
        FROM transactions
        ${where}
        ORDER BY ${TRANSACTION_ORDER}
      `).all(...parameters);
      return response.json({ transactions });
    } catch (error) {
      return reportDatabaseError(
        response,
        'GET /api/transactions',
        error,
        'Unable to read transaction data from the database.',
      );
    }
  });

  app.get('/api/summary', (request, response) => {
    const month = singleQueryValue(request.query, 'month', response);
    if (!month.valid) {
      return;
    }
    if (!month.supplied || !validMonth(month.value)) {
      return response.status(400).json({ error: 'The "month" parameter is required and must be a valid year-month in YYYY-MM format.' });
    }

    try {
      const totals = database.prepare(`
        SELECT
          COALESCE(SUM(CASE WHEN type = 'income' THEN amount ELSE 0 END), 0) AS income,
          COALESCE(SUM(CASE WHEN type = 'expense' THEN amount ELSE 0 END), 0) AS expenses
        FROM transactions
        WHERE substr(date, 1, 7) = ?
      `).get(month.value);
      const categories = database.prepare(`
        SELECT category, SUM(amount) AS expenses
        FROM transactions
        WHERE substr(date, 1, 7) = ? AND type = 'expense'
        GROUP BY category
        ORDER BY category COLLATE NOCASE ASC, category ASC
      `).all(month.value);

      return response.json({
        month: month.value,
        income: totals.income,
        expenses: totals.expenses,
        difference: totals.income - totals.expenses,
        categories,
      });
    } catch (error) {
      return reportDatabaseError(
        response,
        'GET /api/summary',
        error,
        'Unable to read transaction data from the database.',
      );
    }
  });

  app.post('/api/transactions', (request, response) => {
    const errors = transactionBodyErrors(request.body);
    if (Object.keys(errors).length > 0) {
      return response.status(400).json({ error: 'Invalid transaction data.', errors });
    }

    try {
      const transaction = insertNewTransaction(database, request.body);
      return response.status(201).json(transaction);
    } catch (error) {
      if (error instanceof TransactionIdExhaustedError) {
        return response.status(409).json({ error: error.message });
      }
      return reportDatabaseError(
        response,
        'POST /api/transactions',
        error,
        'Unable to save the transaction.',
      );
    }
  });

  app.put('/api/transactions/:id', (request, response) => {
    const errors = transactionBodyErrors(request.body);
    if (Object.keys(errors).length > 0) {
      return response.status(400).json({ error: 'Invalid transaction data.', errors });
    }

    try {
      const transaction = database.prepare(`
        UPDATE transactions
        SET date = ?, description = ?, category = ?, type = ?, amount = ?
        WHERE id = ?
        RETURNING id, date, description, category, type, amount
      `).get(
        request.body.date,
        request.body.description,
        request.body.category,
        request.body.type,
        request.body.amount,
        request.params.id,
      );
      if (!transaction) {
        return response.status(404).json({ error: 'Transaction not found.' });
      }
      return response.status(200).json(transaction);
    } catch (error) {
      return reportDatabaseError(
        response,
        'PUT /api/transactions/:id',
        error,
        'Unable to update the transaction.',
      );
    }
  });

  app.delete('/api/transactions/:id', (request, response) => {
    try {
      const deleted = database.prepare(`
        DELETE FROM transactions
        WHERE id = ?
        RETURNING id
      `).get(request.params.id);
      if (!deleted) {
        return response.status(404).json({ error: 'Transaction not found.' });
      }
      return response.status(204).end();
    } catch (error) {
      return reportDatabaseError(
        response,
        'DELETE /api/transactions/:id',
        error,
        'Unable to delete the transaction.',
      );
    }
  });

  app.use(express.static(publicDirectory));
  app.use((error, request, response, next) => {
    if (error && error.type === 'entity.parse.failed') {
      return response.status(400).json({ error: 'Request body must contain valid JSON.' });
    }
    console.error('Unhandled request failed:', error);
    return response.status(500).json({ error: 'An unexpected server error occurred.' });
  });
  return app;
}

function startServer(options = {}) {
  const database = options.database || openExistingDatabase(options.databasePath || DEFAULT_DATABASE_PATH);
  const app = createApp({ database, publicDirectory: options.publicDirectory || PUBLIC_DIRECTORY });
  const port = Number(options.port === undefined ? (process.env.PORT || 3000) : options.port);
  const host = options.host || process.env.HOST || '127.0.0.1';

  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    database.close();
    throw new Error('PORT must be an integer between 0 and 65535.');
  }

  const server = app.listen(port, host, () => {
    const address = server.address();
    console.log(`Money Wise server listening at http://${host}:${address.port}`);
  });
  server.on('close', () => database.close());
  server.on('error', (error) => {
    console.error(`Unable to start Money Wise server: ${error.message}`);
    database.close();
    process.exitCode = 1;
  });
  return server;
}

if (require.main === module) {
  try {
    startServer();
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}

module.exports = {
  MONTH_PATTERN,
  PUBLIC_DIRECTORY,
  createApp,
  openExistingDatabase,
  startServer,
};
