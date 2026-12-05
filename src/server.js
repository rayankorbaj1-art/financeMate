'use strict';

const fs = require('node:fs');
const path = require('node:path');
const express = require('express');
const { DatabaseSync } = require('node:sqlite');
const { DEFAULT_DATABASE_PATH } = require('./db/setup');

const PUBLIC_DIRECTORY = path.join(__dirname, 'public');
const MONTH_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/;
const TRANSACTION_ORDER = 'date ASC, id ASC';

function openExistingDatabase(databasePath = DEFAULT_DATABASE_PATH) {
  const resolvedPath = path.resolve(databasePath);
  if (!fs.existsSync(resolvedPath)) {
    throw new Error(`Database not found at ${resolvedPath}. Run "npm run db:setup" before starting the server.`);
  }

  let database;
  try {
    database = new DatabaseSync(resolvedPath, { readOnly: true });
    const table = database.prepare(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'transactions'",
    ).get();
    const columns = table
      ? database.prepare('PRAGMA table_info(transactions)').all().map((column) => column.name)
      : [];
    const requiredColumns = ['id', 'date', 'description', 'category', 'type', 'amount'];
    if (!requiredColumns.every((column) => columns.includes(column))) {
      throw new Error('transaction table or required columns are missing');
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

function reportDatabaseError(response, route, error) {
  console.error(`${route} database request failed:`, error);
  return response.status(500).json({ error: 'Unable to read transaction data from the database.' });
}

function createApp(options = {}) {
  const database = options.database || openExistingDatabase(options.databasePath || DEFAULT_DATABASE_PATH);
  const publicDirectory = path.resolve(options.publicDirectory || PUBLIC_DIRECTORY);
  database.function('unicode_lower', { deterministic: true }, (value) => value.toLowerCase());

  const app = express();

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
      return reportDatabaseError(response, 'GET /api/transactions', error);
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
      return reportDatabaseError(response, 'GET /api/summary', error);
    }
  });

  app.use(express.static(publicDirectory));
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
