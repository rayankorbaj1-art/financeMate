'use strict';

(() => {
  const monthInput = document.querySelector('#month-select');
  const selectedMonth = document.querySelector('#selected-month');
  const loadingState = document.querySelector('#loading-state');
  const loadingMessage = document.querySelector('#loading-message');
  const errorState = document.querySelector('#error-state');
  const errorMessage = document.querySelector('#error-message');
  const retryButton = document.querySelector('#retry-button');
  const summaryContent = document.querySelector('#summary-content');
  const summaryTitle = document.querySelector('#summary-title');
  const incomeValue = document.querySelector('#income-value');
  const expensesValue = document.querySelector('#expenses-value');
  const differenceValue = document.querySelector('#difference-value');
  const emptyMonth = document.querySelector('#empty-month');
  const categoryEmpty = document.querySelector('#category-empty');
  const categoryList = document.querySelector('#category-list');
  const monthPattern = /^\d{4}-(0[1-9]|1[0-2])$/;
  const currencyFormatter = new Intl.NumberFormat('is-IS', {
    style: 'currency',
    currency: 'ISK',
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  });
  const monthFormatter = new Intl.DateTimeFormat('en-US', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });

  let latestRequest = 0;
  let activeController = null;

  function monthLabel(month) {
    return monthFormatter.format(new Date(`${month}-01T00:00:00.000Z`));
  }

  function isSafeWholeAmount(value) {
    return Number.isSafeInteger(value);
  }

  function renderCurrency(target, value) {
    const parts = currencyFormatter.formatToParts(Math.abs(value));
    const currency = parts.find((part) => part.type === 'currency')?.value || 'ISK';
    const sign = value < 0
      ? currencyFormatter.formatToParts(value).find((part) => part.type === 'minusSign')?.value || '-'
      : '';
    const prefix = document.createElement('span');
    prefix.className = 'currency-prefix';
    prefix.textContent = `${sign}${currency}`;
    target.replaceChildren(prefix, document.createTextNode(' '));

    for (const part of parts) {
      if (part.type === 'integer') {
        const group = document.createElement('span');
        group.className = 'amount-digit-group';
        group.textContent = part.value;
        target.append(group);
      } else if (part.type === 'group') {
        target.append(document.createTextNode(part.value));
      }
    }
  }

  function validateSummary(summary, requestedMonth) {
    if (!summary || typeof summary !== 'object' || summary.month !== requestedMonth) {
      throw new Error('The server returned a summary for a different month.');
    }
    if (!isSafeWholeAmount(summary.income)
      || summary.income < 0
      || !isSafeWholeAmount(summary.expenses)
      || summary.expenses < 0
      || !isSafeWholeAmount(summary.difference)
      || summary.difference !== summary.income - summary.expenses
      || !Array.isArray(summary.categories)) {
      throw new Error('The server returned an invalid monthly summary.');
    }
    for (const item of summary.categories) {
      if (!item
        || typeof item.category !== 'string'
        || item.category.trim().length === 0
        || !isSafeWholeAmount(item.expenses)
        || item.expenses < 0) {
        throw new Error('The server returned invalid category totals.');
      }
    }
    return summary;
  }

  function renderCategories(categories, month) {
    categoryList.replaceChildren();
    categoryEmpty.hidden = categories.length !== 0;
    if (categories.length === 0) {
      return;
    }

    const largestExpense = Math.max(...categories.map((item) => item.expenses), 0);
    for (const item of categories) {
      const row = document.createElement('li');
      row.className = 'category-row';

      const labels = document.createElement('div');
      labels.className = 'category-labels';

      const name = document.createElement('a');
      name.className = 'category-name';
      const query = new URLSearchParams({
        month,
        category: item.category,
        type: 'expense',
      });
      name.href = `/transactions.html?${query}`;
      name.setAttribute('aria-label', `View ${item.category} expenses for ${monthLabel(month)}`);
      name.textContent = item.category;

      const amount = document.createElement('span');
      amount.className = 'category-amount';
      amount.textContent = currencyFormatter.format(item.expenses);

      labels.append(name, amount);

      const progress = document.createElement('div');
      progress.className = 'category-progress';
      progress.setAttribute('role', 'progressbar');
      progress.setAttribute('aria-label', `${item.category} expense total`);
      progress.setAttribute('aria-valuemin', '0');
      progress.setAttribute('aria-valuemax', String(largestExpense || 1));
      progress.setAttribute('aria-valuenow', String(item.expenses));
      progress.setAttribute('aria-valuetext', currencyFormatter.format(item.expenses));

      const fill = document.createElement('span');
      const percent = largestExpense === 0 ? 0 : (item.expenses / largestExpense) * 100;
      fill.style.width = `${Math.max(0, Math.min(percent, 100))}%`;
      progress.append(fill);
      row.append(labels, progress);
      categoryList.append(row);
    }
  }

  function showError(month) {
    loadingState.hidden = true;
    summaryContent.hidden = true;
    summaryContent.setAttribute('aria-busy', 'false');
    errorState.hidden = false;
    errorMessage.textContent = `We couldn't load the summary for ${month}. Check your connection and try again.`;
  }

  function renderSummary(summary, month) {
    const label = monthLabel(month);
    selectedMonth.textContent = `Showing ${label}`;
    summaryTitle.textContent = `Monthly totals for ${label}`;
    renderCurrency(incomeValue, summary.income);
    renderCurrency(expensesValue, summary.expenses);
    renderCurrency(differenceValue, summary.difference);
    differenceValue.classList.toggle('is-negative', summary.difference < 0);
    differenceValue.classList.toggle('is-positive', summary.difference > 0);
    differenceValue.classList.toggle('is-zero', summary.difference === 0);

    const isEmpty = summary.income === 0
      && summary.expenses === 0
      && summary.categories.length === 0;
    emptyMonth.hidden = !isEmpty;
    renderCategories(summary.categories, month);
    summaryContent.setAttribute('aria-busy', 'false');
    summaryContent.hidden = false;
    loadingState.hidden = true;
    errorState.hidden = true;
  }

  async function loadSummary(month) {
    const retryHadFocus = document.activeElement === retryButton;
    const requestId = ++latestRequest;
    if (activeController) {
      activeController.abort();
    }

    const controller = new AbortController();
    activeController = controller;
    const isCurrentRequest = () => requestId === latestRequest && monthInput.value === month;
    const label = monthPattern.test(month) ? monthLabel(month) : 'the selected month';

    selectedMonth.textContent = `Showing ${label}`;
    loadingMessage.textContent = `Loading summary for ${label}...`;
    loadingState.hidden = false;
    if (retryHadFocus) {
      loadingState.focus();
    }
    errorState.hidden = true;
    summaryContent.hidden = true;
    summaryContent.setAttribute('aria-busy', 'true');

    if (!monthPattern.test(month)) {
      if (isCurrentRequest()) {
        showError(label);
      }
      return;
    }

    try {
      const query = new URLSearchParams({ month });
      const response = await fetch(`/api/summary?${query}`, { signal: controller.signal });
      const payload = await response.json();
      if (!response.ok) {
        throw new Error(payload.error || 'The monthly summary request failed.');
      }
      const summary = validateSummary(payload, month);
      if (isCurrentRequest()) {
        const returnFocusToSummary = retryHadFocus && document.activeElement === loadingState;
        renderSummary(summary, month);
        if (returnFocusToSummary) {
          summaryTitle.focus();
        }
      }
    } catch (error) {
      if (isCurrentRequest() && error.name !== 'AbortError') {
        const returnFocusToRetry = retryHadFocus && document.activeElement === loadingState;
        showError(label);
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

  monthInput.addEventListener('change', () => loadSummary(monthInput.value));
  retryButton.addEventListener('click', () => loadSummary(monthInput.value));
  window.addEventListener('pageshow', () => {
    window.setTimeout(() => {
      loadSummary(monthInput.value);
    }, 0);
  });
})();
