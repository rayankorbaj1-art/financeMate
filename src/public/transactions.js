'use strict';

(() => {
  const form = document.querySelector('#filter-form');
  const searchInput = document.querySelector('#search-input');
  const monthInput = document.querySelector('#month-filter');
  const categoryInput = document.querySelector('#category-filter');
  const typeInput = document.querySelector('#type-filter');
  const clearButton = document.querySelector('#clear-filters');
  const loadingState = document.querySelector('#loading-state');
  const loadingMessage = document.querySelector('#loading-message');
  const errorState = document.querySelector('#error-state');
  const errorMessage = document.querySelector('#error-message');
  const retryButton = document.querySelector('#retry-button');
  const resultsPanel = document.querySelector('#results-panel');
  const resultCount = document.querySelector('#result-count');
  const noResults = document.querySelector('#no-results');
  const tableScroll = document.querySelector('#table-scroll');
  const transactionRows = document.querySelector('#transaction-rows');
  const monthPattern = /^\d{4}-(0[1-9]|1[0-2])$/;
  const currencyFormatter = new Intl.NumberFormat('is-IS', {
    style: 'currency',
    currency: 'ISK',
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  });

  let latestRequest = 0;
  let activeController = null;

  function readInitialFilters() {
    const query = new URLSearchParams(window.location.search);
    const month = query.get('month');
    const type = query.get('type');
    if (month && monthPattern.test(month)) {
      monthInput.value = month;
    }
    if (query.has('category')) {
      categoryInput.value = query.get('category');
    }
    if (type === 'income' || type === 'expense') {
      typeInput.value = type;
    }
    if (query.has('search')) {
      searchInput.value = query.get('search');
    }
  }

  function currentFilters() {
    const query = new URLSearchParams();
    if (monthInput.value) {
      query.set('month', monthInput.value);
    }
    if (categoryInput.value !== '') {
      query.set('category', categoryInput.value);
    }
    if (typeInput.value) {
      query.set('type', typeInput.value);
    }
    if (searchInput.value !== '') {
      query.set('search', searchInput.value);
    }
    return query;
  }

  function updateAddress(query) {
    const queryString = query.toString();
    const address = queryString ? `${window.location.pathname}?${queryString}` : window.location.pathname;
    window.history.replaceState(null, '', address);
  }

  function validateTransactions(payload) {
    if (!payload || !Array.isArray(payload.transactions)) {
      throw new Error('The server returned an invalid transaction list.');
    }
    for (const transaction of payload.transactions) {
      if (!transaction
        || typeof transaction.date !== 'string'
        || typeof transaction.description !== 'string'
        || typeof transaction.category !== 'string'
        || (transaction.type !== 'income' && transaction.type !== 'expense')
        || !Number.isSafeInteger(transaction.amount)
        || transaction.amount <= 0) {
        throw new Error('The server returned an invalid transaction record.');
      }
    }
    return payload.transactions;
  }

  function createCell(row, value, className = '') {
    const cell = document.createElement('td');
    cell.textContent = value;
    if (className) {
      cell.className = className;
    }
    row.append(cell);
    return cell;
  }

  function renderTransactions(transactions) {
    transactionRows.replaceChildren();
    for (const transaction of transactions) {
      const row = document.createElement('tr');
      createCell(row, transaction.date, 'transaction-date');
      createCell(row, transaction.description);
      createCell(row, transaction.category);

      const typeCell = document.createElement('td');
      const typeLabel = document.createElement('span');
      typeLabel.className = `type-badge type-${transaction.type}`;
      typeLabel.textContent = transaction.type === 'income' ? 'Income' : 'Expense';
      typeCell.append(typeLabel);
      row.append(typeCell);

      createCell(row, currencyFormatter.format(transaction.amount), 'transaction-amount');
      transactionRows.append(row);
    }

    const count = transactions.length;
    resultCount.textContent = `${count} ${count === 1 ? 'transaction' : 'transactions'} found`;
    noResults.hidden = count !== 0;
    tableScroll.hidden = count === 0;
  }

  function showError() {
    loadingState.hidden = true;
    resultsPanel.hidden = true;
    resultsPanel.setAttribute('aria-busy', 'false');
    errorState.hidden = false;
    errorMessage.textContent = 'We could not load transactions. Check your connection and retry.';
  }

  async function loadTransactions() {
    const requestId = ++latestRequest;
    if (activeController) {
      activeController.abort();
    }

    const controller = new AbortController();
    activeController = controller;
    const query = currentFilters();
    const queryString = query.toString();
    const isCurrentRequest = () => requestId === latestRequest
      && currentFilters().toString() === queryString;
    updateAddress(query);

    loadingMessage.textContent = 'Loading transactions...';
    loadingState.hidden = false;
    errorState.hidden = true;
    resultsPanel.hidden = true;
    resultsPanel.setAttribute('aria-busy', 'true');

    try {
      const endpoint = queryString ? `/api/transactions?${queryString}` : '/api/transactions';
      const response = await fetch(endpoint, { signal: controller.signal });
      const payload = await response.json();
      if (!response.ok) {
        throw new Error(payload.error || 'The transaction request failed.');
      }
      const transactions = validateTransactions(payload);
      if (isCurrentRequest()) {
        renderTransactions(transactions);
        resultsPanel.setAttribute('aria-busy', 'false');
        resultsPanel.hidden = false;
        loadingState.hidden = true;
      }
    } catch (error) {
      if (isCurrentRequest() && error.name !== 'AbortError') {
        showError();
      }
    } finally {
      if (requestId === latestRequest) {
        activeController = null;
      }
    }
  }

  readInitialFilters();
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    loadTransactions();
  });
  searchInput.addEventListener('input', loadTransactions);
  monthInput.addEventListener('change', loadTransactions);
  categoryInput.addEventListener('input', loadTransactions);
  typeInput.addEventListener('change', loadTransactions);
  clearButton.addEventListener('click', () => {
    searchInput.value = '';
    monthInput.value = '';
    categoryInput.value = '';
    typeInput.value = '';
    loadTransactions();
  });
  retryButton.addEventListener('click', loadTransactions);
  loadTransactions();
})();
