'use strict';

(() => {
  const filterForm = document.querySelector('#filter-form');
  const searchInput = document.querySelector('#search-input');
  const monthInput = document.querySelector('#month-filter');
  const categoryInput = document.querySelector('#category-filter');
  const typeInput = document.querySelector('#type-filter');
  const clearButton = document.querySelector('#clear-filters');
  const addButton = document.querySelector('#add-transaction');
  const formPanel = document.querySelector('#transaction-form-panel');
  const transactionForm = document.querySelector('#transaction-form');
  const formTitle = document.querySelector('#transaction-form-title');
  const formError = document.querySelector('#form-error');
  const refreshAfterSaveFailure = document.querySelector('#refresh-after-save-failure');
  const dateInput = document.querySelector('#transaction-date');
  const descriptionInput = document.querySelector('#transaction-description');
  const categoryInputForm = document.querySelector('#transaction-category');
  const typeInputForm = document.querySelector('#transaction-type');
  const amountInput = document.querySelector('#transaction-amount');
  const saveButton = document.querySelector('#save-transaction');
  const cancelFormButton = document.querySelector('#cancel-transaction');
  const fieldInputs = {
    date: dateInput,
    description: descriptionInput,
    category: categoryInputForm,
    type: typeInputForm,
    amount: amountInput,
  };
  const fieldErrors = Object.fromEntries(
    Object.keys(fieldInputs).map((field) => [field, document.querySelector(`#${field}-error`)]),
  );
  const deletePanel = document.querySelector('#delete-confirmation');
  const deleteMessage = document.querySelector('#delete-confirmation-message');
  const deleteError = document.querySelector('#delete-error');
  const refreshAfterDeleteFailure = document.querySelector('#refresh-after-delete-failure');
  const confirmDeleteButton = document.querySelector('#confirm-delete');
  const cancelDeleteButton = document.querySelector('#cancel-delete');
  const mutationSuccess = document.querySelector('#mutation-success');
  const loadingState = document.querySelector('#loading-state');
  const loadingMessage = document.querySelector('#loading-message');
  const errorState = document.querySelector('#error-state');
  const errorMessage = document.querySelector('#error-message');
  const retryButton = document.querySelector('#retry-button');
  const resultsPanel = document.querySelector('#results-panel');
  const resultsTitle = document.querySelector('#results-title');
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
  let editingTransactionId = null;
  let formReturnFocus = addButton;
  let saving = false;
  let pendingDelete = null;
  let deleteReturnFocus = null;
  let deleting = false;
  let pendingMutationRefresh = '';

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
        || typeof transaction.id !== 'string'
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

      const actions = document.createElement('td');
      actions.className = 'row-actions';
      const editButton = document.createElement('button');
      editButton.className = 'button button-small';
      editButton.type = 'button';
      editButton.textContent = 'Edit';
      editButton.setAttribute('aria-label', `Edit ${transaction.description}`);
      editButton.addEventListener('click', () => openTransactionForm(transaction, editButton));

      const deleteButton = document.createElement('button');
      deleteButton.className = 'button button-danger button-small';
      deleteButton.type = 'button';
      deleteButton.textContent = 'Delete';
      deleteButton.setAttribute('aria-label', `Delete ${transaction.description}`);
      deleteButton.addEventListener('click', () => openDeleteConfirmation(transaction, deleteButton));
      actions.append(editButton, deleteButton);
      row.append(actions);
      transactionRows.append(row);
    }

    const count = transactions.length;
    resultCount.textContent = `${count} ${count === 1 ? 'transaction' : 'transactions'} found`;
    noResults.hidden = count !== 0;
    tableScroll.hidden = count === 0;
  }

  function showListError(message) {
    loadingState.hidden = true;
    resultsPanel.hidden = true;
    resultsPanel.setAttribute('aria-busy', 'false');
    errorState.hidden = false;
    errorMessage.textContent = message;
  }

  async function loadTransactions(options = {}) {
    const retryHadFocus = document.activeElement === retryButton;
    if (options.afterMutation) {
      pendingMutationRefresh = options.afterMutation;
      mutationSuccess.textContent = `${pendingMutationRefresh} Refreshing the transaction list...`;
      mutationSuccess.hidden = false;
    }

    const refreshContext = pendingMutationRefresh;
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
    if (retryHadFocus) {
      loadingState.focus();
    }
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
        const returnFocusToResults = retryHadFocus && document.activeElement === loadingState;
        renderTransactions(transactions);
        resultsPanel.setAttribute('aria-busy', 'false');
        resultsPanel.hidden = false;
        loadingState.hidden = true;
        if (returnFocusToResults) {
          resultsTitle.focus();
        }
        if (refreshContext) {
          mutationSuccess.textContent = refreshContext;
          mutationSuccess.hidden = false;
        }
        pendingMutationRefresh = '';

        if (options.checkUncertainSave && !formPanel.hidden) {
          formError.textContent = 'The list has been refreshed. Check whether the transaction was saved before submitting again.';
          formError.hidden = false;
          refreshAfterSaveFailure.hidden = true;
        }
        if (options.checkDeleteId && pendingDelete?.id === options.checkDeleteId) {
          refreshAfterDeleteFailure.hidden = true;
          deleteError.textContent = transactions.some((transaction) => transaction.id === options.checkDeleteId)
            ? 'The transaction is still in the refreshed results. No delete request was retried.'
            : 'The transaction is no longer in these results. No delete request was retried; review the refreshed list before proceeding.';
          deleteError.hidden = false;
          if (!transactions.some((transaction) => transaction.id === options.checkDeleteId)) {
            confirmDeleteButton.disabled = true;
          }
        }
      }
    } catch (error) {
      if (isCurrentRequest() && error.name !== 'AbortError') {
        let message = 'We could not load transactions. Check your connection and retry.';
        if (refreshContext) {
          mutationSuccess.textContent = refreshContext;
          mutationSuccess.hidden = false;
          message = 'The operation succeeded, but the transaction list could not be refreshed. Use Retry to reload it.';
        }
        const returnFocusToRetry = retryHadFocus && document.activeElement === loadingState;
        showListError(message);
        if (returnFocusToRetry) {
          retryButton.focus();
        }
      }
    } finally {
      if (requestId === latestRequest) {
        activeController = null;
      }
    }
  }

  function clearFieldError(field) {
    fieldErrors[field].textContent = '';
    fieldErrors[field].hidden = true;
    fieldInputs[field].removeAttribute('aria-invalid');
  }

  function clearFormErrors() {
    Object.keys(fieldInputs).forEach(clearFieldError);
    formError.textContent = '';
    formError.hidden = true;
    refreshAfterSaveFailure.hidden = true;
  }

  function displayFieldError(field, message) {
    fieldErrors[field].textContent = message;
    fieldErrors[field].hidden = false;
    fieldInputs[field].setAttribute('aria-invalid', 'true');
  }

  function validCalendarDate(value) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
      return false;
    }
    const parsed = new Date(`${value}T00:00:00.000Z`);
    return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
  }

  function validateForm() {
    const errors = {};
    const date = dateInput.value;
    const description = descriptionInput.value.trim();
    const category = categoryInputForm.value.trim();
    const type = typeInputForm.value;
    const amountText = amountInput.value;
    const amount = Number(amountText);

    if (!date) {
      errors.date = 'Enter a date.';
    } else if (!validCalendarDate(date)) {
      errors.date = 'Enter a real date in YYYY-MM-DD format.';
    }
    if (!description) {
      errors.description = 'Enter a description.';
    }
    if (!category) {
      errors.category = 'Enter a category.';
    }
    if (type !== 'income' && type !== 'expense') {
      errors.type = 'Choose income or expense.';
    }
    if (!amountText) {
      errors.amount = 'Enter an amount in whole ISK.';
    } else if (!Number.isSafeInteger(amount) || amount <= 0) {
      errors.amount = 'Enter a positive whole-number ISK amount within the supported range.';
    }

    Object.entries(errors).forEach(([field, message]) => displayFieldError(field, message));
    if (Object.keys(errors).length > 0) {
      formError.textContent = 'Please correct the highlighted fields.';
      formError.hidden = false;
      fieldInputs[Object.keys(errors)[0]].focus();
      return null;
    }

    return { date, description, category, type, amount };
  }

  function setFormSaving(isSaving) {
    saving = isSaving;
    for (const control of transactionForm.querySelectorAll('input, select, button')) {
      control.disabled = isSaving;
    }
    saveButton.textContent = isSaving ? 'Saving...' : 'Save transaction';
  }

  function openTransactionForm(transaction = null, trigger = addButton) {
    if (saving) {
      return;
    }
    mutationSuccess.hidden = true;
    transactionForm.reset();
    clearFormErrors();
    editingTransactionId = transaction ? transaction.id : null;
    formReturnFocus = trigger;
    formTitle.textContent = transaction ? 'Edit transaction' : 'Add transaction';
    saveButton.textContent = transaction ? 'Save changes' : 'Save transaction';
    addButton.setAttribute('aria-expanded', 'true');
    if (transaction) {
      dateInput.value = transaction.date;
      descriptionInput.value = transaction.description;
      categoryInputForm.value = transaction.category;
      typeInputForm.value = transaction.type;
      amountInput.value = String(transaction.amount);
    }
    formPanel.hidden = false;
    dateInput.focus();
  }

  function closeTransactionForm(focusTarget = formReturnFocus) {
    if (saving) {
      return;
    }
    formPanel.hidden = true;
    transactionForm.reset();
    clearFormErrors();
    editingTransactionId = null;
    addButton.setAttribute('aria-expanded', 'false');
    const target = focusTarget && focusTarget.isConnected ? focusTarget : addButton;
    target.focus();
  }

  function setFormError(message, uncertain = false) {
    formError.textContent = message;
    formError.hidden = false;
    refreshAfterSaveFailure.hidden = !uncertain;
  }

  function handleApiFormError(payload, status) {
    const errors = payload && payload.errors && typeof payload.errors === 'object'
      ? payload.errors
      : {};
    const otherErrors = [];
    for (const [field, message] of Object.entries(errors)) {
      if (Object.prototype.hasOwnProperty.call(fieldInputs, field)) {
        displayFieldError(field, String(message));
      } else {
        otherErrors.push(`${field}: ${String(message)}`);
      }
    }
    const generalMessage = payload && typeof payload.error === 'string'
      ? payload.error
      : `Unable to save the transaction (HTTP ${status}).`;
    setFormError(otherErrors.length > 0
      ? `${generalMessage} ${otherErrors.join('; ')}`
      : generalMessage);
    const firstInvalidField = Object.keys(errors).find((field) => Object.prototype.hasOwnProperty.call(fieldInputs, field));
    if (firstInvalidField) {
      fieldInputs[firstInvalidField].focus();
    }
  }

  async function saveTransaction(event) {
    event.preventDefault();
    if (saving) {
      return;
    }
    clearFormErrors();
    const payload = validateForm();
    if (!payload) {
      return;
    }

    const isEditing = editingTransactionId !== null;
    const endpoint = isEditing
      ? `/api/transactions/${encodeURIComponent(editingTransactionId)}`
      : '/api/transactions';
    setFormSaving(true);
    try {
      let response;
      try {
        response = await fetch(endpoint, {
          method: isEditing ? 'PUT' : 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
      } catch {
        setFormError(
          'The save request could not be confirmed. Your values are still here; refresh the transaction list before submitting again.',
          true,
        );
        return;
      }

      if (!response.ok) {
        let errorPayload = null;
        try {
          errorPayload = await response.json();
        } catch {
          errorPayload = null;
        }
        handleApiFormError(errorPayload, response.status);
        return;
      }

      const successMessage = isEditing ? 'Transaction updated successfully.' : 'Transaction created successfully.';
      setFormSaving(false);
      closeTransactionForm(addButton);
      loadTransactions({ afterMutation: successMessage });
    } finally {
      if (saving) {
        setFormSaving(false);
      }
    }
  }

  function openDeleteConfirmation(transaction, trigger) {
    if (deleting) {
      return;
    }
    mutationSuccess.hidden = true;
    pendingDelete = transaction;
    deleteReturnFocus = trigger;
    deleteMessage.textContent = `Delete "${transaction.description}" (${transaction.date}, ${transaction.type}, ${currencyFormatter.format(transaction.amount)})? This cannot be undone.`;
    deleteError.textContent = '';
    deleteError.hidden = true;
    refreshAfterDeleteFailure.hidden = true;
    confirmDeleteButton.disabled = false;
    confirmDeleteButton.textContent = 'Confirm Delete';
    deletePanel.hidden = false;
    cancelDeleteButton.focus();
  }

  function closeDeleteConfirmation(restoreFocus = true) {
    if (deleting) {
      return;
    }
    deletePanel.hidden = true;
    pendingDelete = null;
    deleteError.textContent = '';
    deleteError.hidden = true;
    refreshAfterDeleteFailure.hidden = true;
    confirmDeleteButton.disabled = false;
    confirmDeleteButton.textContent = 'Confirm Delete';
    if (restoreFocus && deleteReturnFocus && deleteReturnFocus.isConnected) {
      deleteReturnFocus.focus();
    }
    deleteReturnFocus = null;
  }

  function setDeleteSaving(isDeleting) {
    deleting = isDeleting;
    confirmDeleteButton.disabled = isDeleting;
    cancelDeleteButton.disabled = isDeleting;
    confirmDeleteButton.textContent = isDeleting ? 'Deleting...' : 'Confirm Delete';
  }

  async function deleteTransaction() {
    if (deleting || !pendingDelete) {
      return;
    }
    const transaction = pendingDelete;
    deleteError.textContent = '';
    deleteError.hidden = true;
    refreshAfterDeleteFailure.hidden = true;
    setDeleteSaving(true);
    try {
      let response;
      try {
        response = await fetch(`/api/transactions/${encodeURIComponent(transaction.id)}`, {
          method: 'DELETE',
        });
      } catch {
        deleteError.textContent = 'The delete request could not be confirmed. Refresh the transaction list before confirming again.';
        deleteError.hidden = false;
        refreshAfterDeleteFailure.hidden = false;
        return;
      }

      if (response.status !== 204) {
        let payload = null;
        try {
          payload = await response.json();
        } catch {
          payload = null;
        }
        deleteError.textContent = payload && typeof payload.error === 'string'
          ? payload.error
          : `Unable to delete the transaction (HTTP ${response.status}).`;
        deleteError.hidden = false;
        return;
      }

      setDeleteSaving(false);
      closeDeleteConfirmation(false);
      addButton.focus();
      loadTransactions({ afterMutation: 'Transaction deleted successfully.' });
    } finally {
      if (deleting) {
        setDeleteSaving(false);
      }
    }
  }

  function reloadForFilterChange() {
    if (!deletePanel.hidden && !deleting) {
      closeDeleteConfirmation(false);
    }
    mutationSuccess.hidden = true;
    loadTransactions();
  }

  readInitialFilters();
  filterForm.addEventListener('submit', (event) => {
    event.preventDefault();
    reloadForFilterChange();
  });
  searchInput.addEventListener('input', reloadForFilterChange);
  monthInput.addEventListener('change', reloadForFilterChange);
  categoryInput.addEventListener('input', reloadForFilterChange);
  typeInput.addEventListener('change', reloadForFilterChange);
  clearButton.addEventListener('click', () => {
    searchInput.value = '';
    monthInput.value = '';
    categoryInput.value = '';
    typeInput.value = '';
    reloadForFilterChange();
  });
  addButton.addEventListener('click', () => openTransactionForm());
  transactionForm.addEventListener('submit', saveTransaction);
  cancelFormButton.addEventListener('click', () => closeTransactionForm());
  for (const [field, input] of Object.entries(fieldInputs)) {
    input.addEventListener('input', () => clearFieldError(field));
    input.addEventListener('change', () => clearFieldError(field));
  }
  refreshAfterSaveFailure.addEventListener('click', () => loadTransactions({ checkUncertainSave: true }));
  confirmDeleteButton.addEventListener('click', deleteTransaction);
  cancelDeleteButton.addEventListener('click', () => closeDeleteConfirmation());
  refreshAfterDeleteFailure.addEventListener('click', () => {
    if (pendingDelete) {
      loadTransactions({ checkDeleteId: pendingDelete.id });
    }
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !deletePanel.hidden && !deleting) {
      event.preventDefault();
      closeDeleteConfirmation();
    }
  });
  retryButton.addEventListener('click', () => loadTransactions());
  loadTransactions();
})();
