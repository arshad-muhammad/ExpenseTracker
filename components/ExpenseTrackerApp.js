'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import PEMS from '../lib/data.js';
import AuthGate from './AuthGate';
import CategoryChart, { categorySlug } from './CategoryChart';
import TrendChart from './TrendChart';

export default function ExpenseTrackerApp({ initialAuth, initialState }) {
  const todayISO = useMemo(() => PEMS.getTodayISO(), []);
  const currentMonthISO = useMemo(() => PEMS.getCurrentMonthISO(), []);

  const [auth, setAuth] = useState(initialAuth);
  const [user, setUser] = useState(initialState?.user || initialAuth?.user || null);
  const [accounts, setAccounts] = useState(initialState?.accounts || []);
  const [expenses, setExpenses] = useState(initialState?.expenses || []);
  const [categoryBudgets, setCategoryBudgets] = useState(initialState?.categoryBudgets || {});
  const [recurring, setRecurring] = useState(initialState?.recurring || []);
  const [budgetPaise, setBudgetPaise] = useState(
    initialState?.budgetPaise ?? PEMS.DEFAULT_BUDGET_PAISE
  );

  const [filters, setFilters] = useState({
    search: '',
    txType: 'ALL',
    category: 'ALL',
    accountId: 'ALL',
    month: currentMonthISO
  });
  const [trendMode, setTrendMode] = useState('daily');
  const [storageError, setStorageError] = useState('');

  // Quick-add form state
  const [addType, setAddType] = useState('expense');
  const [addAmount, setAddAmount] = useState('');
  const [addNote, setAddNote] = useState('');
  const [addCategory, setAddCategory] = useState(PEMS.EXPENSE_CATEGORIES[0]);
  const [addAccountId, setAddAccountId] = useState(initialState?.accounts?.[0]?.id || 'acc_upi');
  const [addToAccountId, setAddToAccountId] = useState(
    initialState?.accounts?.[1]?.id || initialState?.accounts?.[0]?.id || 'acc_bank'
  );
  const [addDate, setAddDate] = useState(todayISO);
  const [addTouched, setAddTouched] = useState({ amount: false, note: false, date: false, submit: false });

  // Inline budget editor
  const [budgetOpen, setBudgetOpen] = useState(false);
  const [budgetInput, setBudgetInput] = useState('');
  const [budgetError, setBudgetError] = useState('');

  // Recurring form state
  const [recOpen, setRecOpen] = useState(false);
  const [recType, setRecType] = useState('expense');
  const [recAmount, setRecAmount] = useState('');
  const [recNote, setRecNote] = useState('');
  const [recCategory, setRecCategory] = useState(PEMS.EXPENSE_CATEGORIES[0]);
  const [recAccountId, setRecAccountId] = useState(initialState?.accounts?.[0]?.id || 'acc_upi');
  const [recFrequency, setRecFrequency] = useState('monthly');
  const [recNextDate, setRecNextDate] = useState(todayISO);
  const [recError, setRecError] = useState('');

  // Undo toast
  const [undoToast, setUndoToast] = useState(null);
  const undoTimerRef = useRef(null);

  // Dialog refs & state
  const editDialogRef = useRef(null);
  const accountDialogRef = useRef(null);
  const limitsDialogRef = useRef(null);
  const searchInputRef = useRef(null);
  const addAmountInputRef = useRef(null);
  const budgetInputRef = useRef(null);

  const [editState, setEditState] = useState({
    id: '',
    txType: 'expense',
    amount: '',
    date: todayISO,
    category: PEMS.EXPENSE_CATEGORIES[0],
    accountId: 'acc_upi',
    toAccountId: 'acc_bank',
    note: '',
    errors: {}
  });

  const [accountModal, setAccountModal] = useState({
    id: '',
    name: '',
    accountType: 'Bank',
    openingAmount: '0',
    error: ''
  });

  const [limitsModal, setLimitsModal] = useState({
    values: {},
    error: ''
  });

  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const month = params.get('month');
      const txType = params.get('type');
      const category = params.get('category');
      const account = params.get('account');
      const q = params.get('q');
      const trend = params.get('trend');

      setFilters((prev) => ({
        month: month && (month === 'ALL' || /^\d{4}-\d{2}$/.test(month)) ? month : prev.month,
        txType: txType && (txType === 'ALL' || PEMS.TX_TYPES.includes(txType)) ? txType : prev.txType,
        category: category || prev.category,
        accountId: account || prev.accountId,
        search: typeof q === 'string' ? q : prev.search
      }));
      if (trend === 'weekly' || trend === 'daily') {
        setTrendMode(trend);
      }
    } catch {
      // Ignore malformed URL params
    }
  }, []);

  useEffect(() => {
    if (!user) return;
    try {
      const url = new URL(window.location.href);
      if (filters.month && filters.month !== currentMonthISO) url.searchParams.set('month', filters.month);
      else url.searchParams.delete('month');
      if (filters.txType && filters.txType !== 'ALL') url.searchParams.set('type', filters.txType);
      else url.searchParams.delete('type');
      if (filters.category && filters.category !== 'ALL') url.searchParams.set('category', filters.category);
      else url.searchParams.delete('category');
      if (filters.accountId && filters.accountId !== 'ALL') url.searchParams.set('account', filters.accountId);
      else url.searchParams.delete('account');
      if (filters.search) url.searchParams.set('q', filters.search);
      else url.searchParams.delete('q');
      if (trendMode !== 'daily') url.searchParams.set('trend', trendMode);
      else url.searchParams.delete('trend');
      window.history.replaceState(null, '', url.toString());
    } catch {
      // Ignore
    }
  }, [user, filters, trendMode, currentMonthISO]);

  useEffect(() => {
    if (!accounts.length) return;
    setAddAccountId((prev) => (accounts.some((a) => a.id === prev) ? prev : accounts[0].id));
    setAddToAccountId((prev) => {
      if (accounts.some((a) => a.id === prev)) return prev;
      return accounts[1]?.id || accounts[0].id;
    });
    setRecAccountId((prev) => (accounts.some((a) => a.id === prev) ? prev : accounts[0].id));
  }, [accounts]);

  useEffect(() => {
    function onKeyDown(e) {
      if (!user) return;
      if (e.key === 'Escape' && budgetOpen) {
        setBudgetOpen(false);
        setBudgetError('');
        return;
      }
      if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey) return;
      const tag = document.activeElement ? document.activeElement.tagName : '';
      const anyDialogOpen =
        editDialogRef.current?.open || accountDialogRef.current?.open || limitsDialogRef.current?.open;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || anyDialogOpen) return;
      e.preventDefault();
      searchInputRef.current?.focus();
    }
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [user, budgetOpen]);

  const applyFullState = useCallback((data) => {
    if (data.user) setUser(data.user);
    if (data.budgetPaise !== undefined) setBudgetPaise(data.budgetPaise);
    if (Array.isArray(data.accounts)) setAccounts(data.accounts);
    if (Array.isArray(data.expenses)) setExpenses(data.expenses);
    if (data.categoryBudgets) setCategoryBudgets(data.categoryBudgets);
    if (Array.isArray(data.recurring)) setRecurring(data.recurring);
  }, []);

  const apiRequest = useCallback(async (url, options = {}) => {
    const opts = {
      credentials: 'same-origin',
      ...options,
      headers: { ...(options.headers || {}) }
    };
    if (opts.body !== undefined && typeof opts.body !== 'string') {
      opts.body = JSON.stringify(opts.body);
      opts.headers['Content-Type'] = 'application/json';
    }
    const res = await fetch(url, opts);
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = new Error(data.error || `Request failed (${res.status})`);
      err.status = res.status;
      err.code = data.code;
      throw err;
    }
    return data;
  }, []);

  const handleApiError = useCallback((err) => {
    if (err?.status === 401) {
      setUser(null);
      setAuth({ authenticated: false, user: null, hasUsers: true });
      return;
    }
    setStorageError(err?.message || 'Database request failed.');
  }, []);

  const loadUserState = useCallback(async () => {
    const data = await apiRequest(`/api/state?today=${encodeURIComponent(todayISO)}`);
    setAuth({ authenticated: true, user: data.user, hasUsers: true });
    applyFullState(data);
    setStorageError('');
  }, [apiRequest, applyFullState, todayISO]);

  const accountMap = useMemo(() => {
    const map = Object.create(null);
    accounts.forEach((a) => {
      map[a.id] = a;
    });
    return map;
  }, [accounts]);

  const availableMonths = useMemo(
    () => PEMS.getAvailableMonths(expenses, currentMonthISO),
    [expenses, currentMonthISO]
  );

  const activeMonth =
    filters.month === 'ALL' || availableMonths.includes(filters.month)
      ? filters.month
      : currentMonthISO;

  const summary = useMemo(
    () => PEMS.computeSummary(expenses, activeMonth, budgetPaise, currentMonthISO, todayISO, categoryBudgets),
    [expenses, activeMonth, budgetPaise, currentMonthISO, todayISO, categoryBudgets]
  );

  const accountBalances = useMemo(
    () => PEMS.computeAccountBalances(accounts, expenses),
    [accounts, expenses]
  );

  const trendPoints = useMemo(() => {
    if (trendMode === 'daily') {
      return PEMS.computeDailyTrend(expenses, activeMonth, todayISO);
    }
    return PEMS.computeWeeklyTrend(expenses, activeMonth);
  }, [expenses, activeMonth, trendMode, todayISO]);

  const filteredExpenses = useMemo(
    () => PEMS.filterExpenses(expenses, { ...filters, month: activeMonth }),
    [expenses, filters, activeMonth]
  );

  const addValidation = useMemo(
    () =>
      PEMS.validateTransactionInput({
        txType: addType,
        amount: addAmount,
        category: addCategory,
        date: addDate,
        accountId: addAccountId,
        toAccountId: addType === 'transfer' ? addToAccountId : null,
        note: addNote
      }),
    [addType, addAmount, addCategory, addDate, addAccountId, addToAccountId, addNote]
  );

  const showAmountErr = (addTouched.submit || addTouched.amount) && addValidation.errors.amount;
  const showNoteErr = (addTouched.submit || addTouched.note) && addValidation.errors.note;
  const showDateErr = (addTouched.submit || addTouched.date) && addValidation.errors.date;
  const showToAccountErr = addTouched.submit && addType === 'transfer' && addValidation.errors.toAccountId;

  function triggerUndo(message, deletedItems) {
    if (undoTimerRef.current) clearTimeout(undoTimerRef.current);
    setUndoToast({ message, items: deletedItems });
    undoTimerRef.current = setTimeout(() => {
      setUndoToast(null);
    }, 8000);
  }

  function handleTypeSwitch(nextType) {
    setAddType(nextType);
    setAddTouched({ amount: false, note: false, date: false, submit: false });
    if (nextType === 'income') {
      setAddCategory(PEMS.INCOME_CATEGORIES[0]);
    } else if (nextType === 'expense') {
      setAddCategory(PEMS.EXPENSE_CATEGORIES[0]);
    } else if (nextType === 'transfer' && addToAccountId === addAccountId && accounts.length > 1) {
      const alt = accounts.find((a) => a.id !== addAccountId);
      if (alt) setAddToAccountId(alt.id);
    }
    addAmountInputRef.current?.focus();
  }

  async function handleQuickAddSubmit(e) {
    e.preventDefault();
    setAddTouched({ amount: true, note: true, date: true, submit: true });
    if (!addValidation.ok) return;

    try {
      const data = await apiRequest('/api/expenses', {
        method: 'POST',
        body: {
          txType: addValidation.value.txType,
          amount: addAmount,
          category: addValidation.value.category,
          date: addValidation.value.date,
          accountId: addValidation.value.accountId,
          toAccountId: addValidation.value.toAccountId,
          note: addValidation.value.note
        }
      });
      setExpenses((prev) => [data.expense, ...prev]);
      setStorageError('');

      const entryMonth = data.expense.date.slice(0, 7);
      if (activeMonth !== 'ALL' && activeMonth !== entryMonth) {
        setFilters((prev) => ({ ...prev, month: entryMonth }));
      }
      setAddAmount('');
      setAddNote('');
      setAddTouched({ amount: false, note: false, date: false, submit: false });
      addAmountInputRef.current?.focus();
    } catch (err) {
      handleApiError(err);
    }
  }

  async function handleDeleteExpense(item) {
    try {
      await apiRequest(`/api/expenses/${encodeURIComponent(item.id)}`, { method: 'DELETE' });
      setExpenses((prev) => prev.filter((e) => e.id !== item.id));
      setStorageError('');
      triggerUndo(`Deleted "${item.note}" (${PEMS.formatINR(item.amountPaise)}).`, [item]);
    } catch (err) {
      handleApiError(err);
    }
  }

  async function handleUndo() {
    if (!undoToast?.items?.length) return;
    const toRestore = undoToast.items;
    if (undoTimerRef.current) clearTimeout(undoTimerRef.current);
    setUndoToast(null);
    try {
      const data = await apiRequest('/api/expenses/restore', {
        method: 'POST',
        body: { expenses: toRestore }
      });
      setExpenses(data.expenses || []);
      setStorageError('');
    } catch (err) {
      handleApiError(err);
    }
  }

  async function handleSaveBudget(e) {
    e.preventDefault();
    const paise = PEMS.toPaise(budgetInput);
    if (paise === null) {
      setBudgetError('Enter a valid amount greater than zero (max 2 decimals).');
      budgetInputRef.current?.focus();
      return;
    }
    try {
      const data = await apiRequest('/api/budget', {
        method: 'PUT',
        body: { budgetPaise: paise }
      });
      setBudgetPaise(data.budgetPaise);
      setBudgetOpen(false);
      setBudgetError('');
      setStorageError('');
    } catch (err) {
      handleApiError(err);
    }
  }

  function openEditModal(item) {
    const txType = item.txType || 'expense';
    setEditState({
      id: item.id,
      txType,
      amount: (item.amountPaise / 100).toFixed(2),
      date: item.date,
      category:
        txType === 'income'
          ? PEMS.INCOME_CATEGORIES.includes(item.category)
            ? item.category
            : PEMS.INCOME_CATEGORIES[0]
          : PEMS.EXPENSE_CATEGORIES.includes(item.category)
            ? item.category
            : PEMS.EXPENSE_CATEGORIES[0],
      accountId: item.accountId || accounts[0]?.id || 'acc_upi',
      toAccountId: item.toAccountId || accounts[1]?.id || accounts[0]?.id || 'acc_bank',
      note: item.note,
      errors: {}
    });
    editDialogRef.current?.showModal();
  }

  async function handleEditSubmit(e) {
    e.preventDefault();
    const res = PEMS.validateTransactionInput({
      txType: editState.txType,
      amount: editState.amount,
      category: editState.category,
      date: editState.date,
      accountId: editState.accountId,
      toAccountId: editState.txType === 'transfer' ? editState.toAccountId : null,
      note: editState.note
    });
    if (!res.ok) {
      setEditState((prev) => ({ ...prev, errors: res.errors }));
      return;
    }
    try {
      const data = await apiRequest(`/api/expenses/${encodeURIComponent(editState.id)}`, {
        method: 'PUT',
        body: {
          txType: res.value.txType,
          amount: editState.amount,
          category: res.value.category,
          date: res.value.date,
          accountId: res.value.accountId,
          toAccountId: res.value.toAccountId,
          note: res.value.note
        }
      });
      setExpenses((prev) => prev.map((x) => (x.id === editState.id ? data.expense : x)));
      const entryMonth = data.expense.date.slice(0, 7);
      if (activeMonth !== 'ALL' && activeMonth !== entryMonth) {
        setFilters((prev) => ({ ...prev, month: entryMonth }));
      }
      setStorageError('');
      editDialogRef.current?.close();
    } catch (err) {
      handleApiError(err);
    }
  }

  function openAccountModal(existing) {
    if (existing) {
      setAccountModal({
        id: existing.id,
        name: existing.name,
        accountType: existing.accountType,
        openingAmount: existing.openingPaise === 0 ? '0' : (existing.openingPaise / 100).toFixed(2),
        error: ''
      });
    } else {
      setAccountModal({ id: '', name: '', accountType: 'Bank', openingAmount: '0', error: '' });
    }
    accountDialogRef.current?.showModal();
  }

  async function handleAccountSubmit(e) {
    e.preventDefault();
    setAccountModal((prev) => ({ ...prev, error: '' }));
    const payload = {
      name: accountModal.name,
      accountType: accountModal.accountType,
      openingAmount: accountModal.openingAmount
    };
    try {
      if (accountModal.id) {
        const data = await apiRequest(`/api/accounts/${encodeURIComponent(accountModal.id)}`, {
          method: 'PUT',
          body: payload
        });
        setAccounts((prev) =>
          prev.map((a) => (a.id === accountModal.id ? { ...a, ...data.account } : a))
        );
      } else {
        const data = await apiRequest('/api/accounts', {
          method: 'POST',
          body: payload
        });
        setAccounts((prev) => [...prev, data.account]);
      }
      accountDialogRef.current?.close();
    } catch (err) {
      setAccountModal((prev) => ({ ...prev, error: err.message || 'Could not save account.' }));
    }
  }

  async function handleDeleteAccount() {
    if (!accountModal.id) return;
    try {
      await apiRequest(`/api/accounts/${encodeURIComponent(accountModal.id)}`, { method: 'DELETE' });
      setAccounts((prev) => prev.filter((a) => a.id !== accountModal.id));
      if (filters.accountId === accountModal.id) {
        setFilters((prev) => ({ ...prev, accountId: 'ALL' }));
      }
      accountDialogRef.current?.close();
    } catch (err) {
      setAccountModal((prev) => ({ ...prev, error: err.message || 'Could not delete account.' }));
    }
  }

  function openLimitsModal() {
    const vals = {};
    PEMS.EXPENSE_CATEGORIES.forEach((cat) => {
      const existing = categoryBudgets[cat];
      vals[cat] = existing > 0
        ? existing % 100 === 0
          ? String(existing / 100)
          : (existing / 100).toFixed(2)
        : '';
    });
    setLimitsModal({ values: vals, error: '' });
    limitsDialogRef.current?.showModal();
  }

  async function handleLimitsSubmit(e) {
    e.preventDefault();
    const limits = {};
    for (const cat of PEMS.EXPENSE_CATEGORIES) {
      const raw = String(limitsModal.values[cat] ?? '').trim();
      if (!raw || Number(raw) === 0) {
        limits[cat] = 0;
      } else {
        const paise = PEMS.toPaise(raw);
        if (paise === null) {
          setLimitsModal((prev) => ({
            ...prev,
            error: `Invalid limit for ${cat} (max 2 decimals).`
          }));
          return;
        }
        limits[cat] = paise;
      }
    }
    try {
      const data = await apiRequest('/api/category-budgets', {
        method: 'PUT',
        body: { limits }
      });
      setCategoryBudgets(data.categoryBudgets || {});
      limitsDialogRef.current?.close();
    } catch (err) {
      setLimitsModal((prev) => ({ ...prev, error: err.message || 'Could not save limits.' }));
    }
  }

  async function handleRecurringSubmit(e) {
    e.preventDefault();
    setRecError('');
    try {
      const data = await apiRequest('/api/recurring', {
        method: 'POST',
        body: {
          txType: recType,
          amount: recAmount,
          note: recNote,
          category: recCategory,
          accountId: recAccountId,
          frequency: recFrequency,
          nextDate: recNextDate,
          today: todayISO
        }
      });
      setRecAmount('');
      setRecNote('');
      setRecOpen(false);
      applyFullState(data);
    } catch (err) {
      setRecError(err.message || 'Could not save recurring rule.');
    }
  }

  async function handleSampleAction() {
    const hasSample = expenses.some((e) => e.isSample);
    if (hasSample) {
      const removed = expenses.filter((e) => e.isSample);
      try {
        await apiRequest('/api/expenses/sample', { method: 'DELETE' });
        setExpenses((prev) => prev.filter((e) => !e.isSample));
        setStorageError('');
        triggerUndo(
          removed.length === 1 ? 'Cleared 1 sample entry.' : `Cleared ${removed.length} sample entries.`,
          removed
        );
      } catch (err) {
        handleApiError(err);
      }
    } else {
      try {
        const data = await apiRequest('/api/expenses/sample', {
          method: 'POST',
          body: { today: todayISO }
        });
        setExpenses(data.expenses || []);
        setFilters((prev) => ({ ...prev, month: currentMonthISO }));
        setStorageError('');
      } catch (err) {
        handleApiError(err);
      }
    }
  }

  function handleExportCsv() {
    if (!expenses.length) return;
    const acctNameMap = {};
    accounts.forEach((a) => {
      acctNameMap[a.id] = a.name;
    });
    const csv = PEMS.toCSV(expenses, acctNameMap);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `transactions-${todayISO}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  async function handleLogout() {
    try {
      await apiRequest('/api/auth/logout', { method: 'POST' });
    } catch {
      // Ignore
    }
    setUndoToast(null);
    setUser(null);
    setAuth({ authenticated: false, user: null, hasUsers: true });
  }

  if (!auth.authenticated || !user) {
    return (
      <AuthGate
        hasUsers={auth.hasUsers}
        initialError={auth.serverError}
        onAuthenticated={loadUserState}
      />
    );
  }

  const hasSample = expenses.some((e) => e.isSample);
  const monthIdx = availableMonths.indexOf(activeMonth);
  const canPrevMonth = activeMonth === 'ALL' ? availableMonths.length > 0 : monthIdx >= 0 && monthIdx < availableMonths.length - 1;
  const canNextMonth = activeMonth !== 'ALL' && monthIdx > 0;

  const isOverBudget = summary.remainingPaise < 0;
  const usedPct = summary.budgetPercent;
  const budgetScale = Math.max(0, Math.min(1, usedPct / 100));

  const hasActiveFilter =
    filters.search.trim() !== '' ||
    filters.txType !== 'ALL' ||
    filters.category !== 'ALL' ||
    filters.accountId !== 'ALL' ||
    activeMonth !== currentMonthISO;

  const filteredExpenseSum = PEMS.sumPaise(filteredExpenses.filter((t) => (t.txType || 'expense') === 'expense'));
  const filteredIncomeSum = PEMS.sumPaise(filteredExpenses.filter((t) => t.txType === 'income'));
  const allCategories = PEMS.EXPENSE_CATEGORIES.concat(PEMS.INCOME_CATEGORIES).concat(['Transfer']);

  return (
    <div className="desk app-desk">
      <header className="topbar">
        <div className="container topbar__inner">
          <div className="brand">
            <span className="brand__mark" aria-hidden="true">₹</span>
            <h1 className="brand__title">MySpend</h1>
          </div>

          <div className="topbar__controls">
            <div className="period-nav" role="group" aria-label="Active period">
              <button
                className="btn btn--icon btn--card"
                type="button"
                aria-label="Previous month"
                title="Previous month"
                disabled={!canPrevMonth}
                onClick={() => {
                  const nextMonth = activeMonth === 'ALL' ? availableMonths[0] : availableMonths[monthIdx + 1];
                  if (nextMonth) setFilters((prev) => ({ ...prev, month: nextMonth }));
                }}
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="m15 18-6-6 6-6" />
                </svg>
              </button>

              <select
                className="select select--period"
                aria-label="Filter by month"
                value={activeMonth}
                onChange={(e) => setFilters((prev) => ({ ...prev, month: e.target.value }))}
              >
                <option value="ALL">All months</option>
                {availableMonths.map((m) => (
                  <option key={m} value={m}>{PEMS.formatMonthLabel(m)}</option>
                ))}
              </select>

              <button
                className="btn btn--icon btn--card"
                type="button"
                aria-label="Next month"
                title="Next month"
                disabled={!canNextMonth}
                onClick={() => {
                  const nextMonth = availableMonths[monthIdx - 1];
                  if (nextMonth) setFilters((prev) => ({ ...prev, month: nextMonth }));
                }}
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="m9 18 6-6-6-6" />
                </svg>
              </button>
            </div>

            <div className="topbar__actions">
              <button className="btn btn--card" type="button" disabled={expenses.length === 0} onClick={handleExportCsv}>
                Export CSV
              </button>
              <button className="btn btn--card" type="button" onClick={handleSampleAction}>
                {hasSample ? 'Clear sample' : 'Load sample'}
              </button>
              <span className="user-chip" title="Signed in profile">
                {user.displayName} (@{user.username})
              </span>
              <button className="btn btn--card" type="button" onClick={handleLogout}>
                Sign out
              </button>
            </div>
          </div>
        </div>
      </header>

      <main className="container app-main" id="main">
        {storageError && (
          <div className="status-banner" role="alert">
            <span>{storageError}</span>
            <button className="btn btn--sm btn--card" type="button" onClick={() => setStorageError('')}>
              Dismiss
            </button>
          </div>
        )}

        {/* Quick Entry Sheet */}
        <section className="stock add-panel" aria-label="Quick entry">
          <div className="add-panel__head">
            <div className="seg seg--three-compact" role="radiogroup" aria-label="Transaction type">
              {['expense', 'income', 'transfer'].map((t) => (
                <div className="seg__item" key={t}>
                  <input
                    className="seg__input"
                    type="radio"
                    name="txType"
                    id={`add-type-${t}`}
                    value={t}
                    checked={addType === t}
                    onChange={() => handleTypeSwitch(t)}
                  />
                  <label className="seg__label" htmlFor={`add-type-${t}`}>
                    {t.charAt(0).toUpperCase() + t.slice(1)}
                  </label>
                </div>
              ))}
            </div>
          </div>

          <form className="quick-form" onSubmit={handleQuickAddSubmit} noValidate>
            <div className="field field--amount">
              <label className="field__label" htmlFor="add-amount">Amount (₹)</label>
              <input
                ref={addAmountInputRef}
                className="input input--num"
                id="add-amount"
                type="number"
                step="0.01"
                min="0.01"
                inputMode="decimal"
                placeholder="0.00"
                value={addAmount}
                aria-invalid={showAmountErr ? 'true' : undefined}
                onChange={(e) => setAddAmount(e.target.value)}
                onBlur={() => setAddTouched((prev) => ({ ...prev, amount: true }))}
              />
              {showAmountErr && <p className="field__help" aria-live="polite">{addValidation.errors.amount}</p>}
            </div>

            <div className="field field--note">
              <label className="field__label" htmlFor="add-note">Note</label>
              <input
                className="input"
                id="add-note"
                type="text"
                maxLength={120}
                placeholder={
                  addType === 'transfer'
                    ? 'Account transfer (optional)'
                    : addType === 'income'
                      ? 'Monthly salary, freelance'
                      : 'Lunch, metro, groceries'
                }
                value={addNote}
                aria-invalid={showNoteErr ? 'true' : undefined}
                onChange={(e) => setAddNote(e.target.value)}
                onBlur={() => setAddTouched((prev) => ({ ...prev, note: true }))}
              />
              {showNoteErr && <p className="field__help" aria-live="polite">{addValidation.errors.note}</p>}
            </div>

            {addType !== 'transfer' && (
              <div className="field field--category">
                <label className="field__label" htmlFor="add-category">
                  {addType === 'income' ? 'Source' : 'Category'}
                </label>
                <select
                  className="select"
                  id="add-category"
                  value={addCategory}
                  onChange={(e) => setAddCategory(e.target.value)}
                >
                  {(addType === 'income' ? PEMS.INCOME_CATEGORIES : PEMS.EXPENSE_CATEGORIES).map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </div>
            )}

            <div className="field field--account">
              <label className="field__label" htmlFor="add-account">
                {addType === 'transfer' ? 'From account' : addType === 'income' ? 'To account' : 'Account'}
              </label>
              <select
                className="select"
                id="add-account"
                value={addAccountId}
                onChange={(e) => setAddAccountId(e.target.value)}
              >
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>{a.name} ({a.accountType})</option>
                ))}
              </select>
            </div>

            {addType === 'transfer' && (
              <div className="field field--to-account">
                <label className="field__label" htmlFor="add-to-account">To account</label>
                <select
                  className="select"
                  id="add-to-account"
                  value={addToAccountId}
                  aria-invalid={showToAccountErr ? 'true' : undefined}
                  onChange={(e) => setAddToAccountId(e.target.value)}
                >
                  {accounts.map((a) => (
                    <option key={a.id} value={a.id}>{a.name} ({a.accountType})</option>
                  ))}
                </select>
                {showToAccountErr && <p className="field__help" aria-live="polite">{addValidation.errors.toAccountId}</p>}
              </div>
            )}

            <div className="field field--date">
              <label className="field__label" htmlFor="add-date">Date</label>
              <input
                className="input input--num"
                id="add-date"
                type="date"
                value={addDate}
                aria-invalid={showDateErr ? 'true' : undefined}
                onChange={(e) => setAddDate(e.target.value)}
                onBlur={() => setAddTouched((prev) => ({ ...prev, date: true }))}
              />
              {showDateErr && <p className="field__help" aria-live="polite">{addValidation.errors.date}</p>}
            </div>

            <div className="field field--submit">
              <button className="btn btn--ink btn--submit" type="submit">
                {addType === 'transfer' ? 'Transfer' : 'Add'}
              </button>
            </div>
          </form>
        </section>

        {/* 4-Cell Summary Ledger */}
        <section className="stock summary-strip" aria-label="Period summary">
          <div className="stat-cell">
            <div className="stat-cell__head">
              <span className="stat-cell__label">Income</span>
              <span className="stat-cell__tag">{PEMS.formatMonthLabel(activeMonth)}</span>
            </div>
            <p className="stat-cell__value stat-cell__value--income num">{PEMS.formatINR(summary.totalIncomePaise)}</p>
            <p className="stat-cell__meta num">{summary.incomeCount === 1 ? '1 entry' : `${summary.incomeCount} entries`}</p>
          </div>

          <div className="stat-cell">
            <div className="stat-cell__head">
              <span className="stat-cell__label">Spent</span>
              <span className="stat-cell__tag num">
                {summary.netCashflowPaise >= 0 ? 'Net +' : 'Net '}
                {PEMS.formatINR(summary.netCashflowPaise)}
              </span>
            </div>
            <p className="stat-cell__value num">{PEMS.formatINR(summary.totalSpentPaise)}</p>
            <p className="stat-cell__meta meta-row">
              <span className="num">{summary.periodCount === 1 ? '1 entry' : `${summary.periodCount} entries`}</span>
              {summary.periodCount > 0 && summary.elapsedDays > 0 && (
                <span className="num">{PEMS.formatINR(summary.dailyAvgPaise)}/day avg</span>
              )}
            </p>
          </div>

          <div className="stat-cell stat-cell--budget">
            <div className="stat-cell__head">
              <span className="stat-cell__label">
                {activeMonth === 'ALL'
                  ? `Remaining (${PEMS.formatMonthLabel(summary.budgetTargetMonth).split(' ')[0]})`
                  : 'Remaining'}
              </span>
              <button
                className="link-btn"
                type="button"
                aria-expanded={budgetOpen}
                onClick={() => {
                  const next = !budgetOpen;
                  setBudgetOpen(next);
                  setBudgetError('');
                  if (next) {
                    setBudgetInput(
                      budgetPaise % 100 === 0 ? String(budgetPaise / 100) : (budgetPaise / 100).toFixed(2)
                    );
                    setTimeout(() => {
                      budgetInputRef.current?.focus();
                      budgetInputRef.current?.select();
                    }, 0);
                  }
                }}
              >
                Edit budget
              </button>
            </div>
            <p className={`stat-cell__value num${isOverBudget ? ' stat-cell__value--over' : ''}`}>
              {isOverBudget ? `-${PEMS.formatINR(Math.abs(summary.remainingPaise))}` : PEMS.formatINR(summary.remainingPaise)}
            </p>
            <div className="budget-meter" aria-hidden="true">
              <div
                className={`budget-meter__fill${isOverBudget ? ' budget-meter__fill--over' : usedPct >= 80 ? ' budget-meter__fill--warn' : ''}`}
                style={{ transform: `scaleX(${budgetScale.toFixed(4)})` }}
              />
            </div>
            <p className="stat-cell__meta num">
              {isOverBudget
                ? `Over ${PEMS.formatINR(summary.budgetPaise)} by ${PEMS.formatINR(Math.abs(summary.remainingPaise))}`
                : `${usedPct.toFixed(0)}% of ${PEMS.formatINR(summary.budgetPaise)}`}
            </p>

            {budgetOpen && (
              <form className="budget-editor" onSubmit={handleSaveBudget} noValidate>
                <div className="budget-editor__row">
                  <input
                    ref={budgetInputRef}
                    className="input input--num input--sm"
                    type="number"
                    step="0.01"
                    min="0.01"
                    inputMode="decimal"
                    aria-label="Monthly budget in rupees"
                    value={budgetInput}
                    aria-invalid={budgetError ? 'true' : undefined}
                    onChange={(e) => setBudgetInput(e.target.value)}
                  />
                  <button className="btn btn--ink btn--sm" type="submit">Save</button>
                  <button
                    className="btn btn--card btn--sm"
                    type="button"
                    onClick={() => {
                      setBudgetOpen(false);
                      setBudgetError('');
                    }}
                  >
                    Cancel
                  </button>
                </div>
                {budgetError && <p className="field__help" aria-live="polite">{budgetError}</p>}
              </form>
            )}
          </div>

          <div className="stat-cell">
            <div className="stat-cell__head">
              <span className="stat-cell__label">Top category</span>
            </div>
            <p className="stat-cell__value">{summary.topCategory ? summary.topCategory.category : '—'}</p>
            <p className="stat-cell__meta meta-row">
              {summary.topCategory ? (
                <>
                  <span className="num">{PEMS.formatINR(summary.topCategory.amountPaise)}</span>
                  <span className="num">{summary.topCategory.percent.toFixed(1)}%</span>
                </>
              ) : (
                <span>No expenses yet</span>
              )}
            </p>
          </div>
        </section>

        {/* Accounts Strip */}
        <section className="stock accounts-panel" aria-labelledby="accounts-heading">
          <div className="panel-head">
            <div className="panel-head__left">
              <h2 className="panel-head__title" id="accounts-heading">Accounts</h2>
              <span className="panel-head__meta num">Net balance {PEMS.formatINR(accountBalances.totalBalancePaise)}</span>
            </div>
            <div className="panel-head__right">
              {filters.accountId !== 'ALL' && (
                <button
                  className="link-btn"
                  type="button"
                  onClick={() => setFilters((prev) => ({ ...prev, accountId: 'ALL' }))}
                >
                  Show all
                </button>
              )}
              <button className="btn btn--card btn--sm" type="button" onClick={() => openAccountModal(null)}>
                Add account
              </button>
            </div>
          </div>

          <div className="accounts-grid">
            {accountBalances.accounts.map((acc) => {
              const isSelected = filters.accountId === acc.id;
              return (
                <div
                  key={acc.id}
                  role="button"
                  tabIndex={0}
                  aria-pressed={isSelected}
                  className={`account-card${isSelected ? ' is-selected' : ''}`}
                  onClick={() =>
                    setFilters((prev) => ({ ...prev, accountId: isSelected ? 'ALL' : acc.id }))
                  }
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setFilters((prev) => ({ ...prev, accountId: isSelected ? 'ALL' : acc.id }));
                    }
                  }}
                >
                  <div className="account-card__top">
                    <span className="account-card__name">{acc.name}</span>
                    <span className="account-card__type">{acc.accountType}</span>
                  </div>
                  <div className="account-card__bottom">
                    <span className={`account-card__bal num${acc.balancePaise < 0 ? ' is-neg' : ''}`}>
                      {PEMS.formatINR(acc.balancePaise)}
                    </span>
                    <button
                      type="button"
                      className="link-btn"
                      onClick={(e) => {
                        e.stopPropagation();
                        openAccountModal(acc);
                      }}
                    >
                      Edit
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Analytics */}
        <section className="charts-grid" aria-label="Analytics">
          <article className="stock chart-card" aria-labelledby="cat-chart-title">
            <div className="chart-card__head">
              <div>
                <h2 className="chart-card__title" id="cat-chart-title">Categories and limits</h2>
                <p className="chart-card__sub">
                  {filters.category === 'ALL' ? 'Select a category to filter' : `Filtered by ${filters.category}`}
                </p>
              </div>
              <div className="chart-card__actions">
                {filters.category !== 'ALL' && (
                  <button
                    className="link-btn"
                    type="button"
                    onClick={() => setFilters((prev) => ({ ...prev, category: 'ALL' }))}
                  >
                    Show all
                  </button>
                )}
                <button className="btn btn--card btn--sm" type="button" onClick={openLimitsModal}>
                  Set limits
                </button>
              </div>
            </div>
            <div className="chart-surface">
              <CategoryChart
                categoryTotals={summary.categoryTotals}
                categoryBudgets={categoryBudgets}
                activeCategory={filters.category}
                onSelectCategory={(cat) => setFilters((prev) => ({ ...prev, category: cat }))}
              />
            </div>
          </article>

          <article className="stock chart-card" aria-labelledby="trend-chart-title">
            <div className="chart-card__head">
              <div>
                <h2 className="chart-card__title" id="trend-chart-title">Spending trend</h2>
                <p className="chart-card__sub num">
                  {trendMode === 'daily'
                    ? activeMonth === 'ALL'
                      ? `Last 30 days ${PEMS.formatINR(PEMS.sumPaise(trendPoints))}`
                      : `Daily total ${PEMS.formatINR(summary.totalSpentPaise)}`
                    : activeMonth === 'ALL'
                      ? `Monthly total ${PEMS.formatINR(summary.totalSpentPaise)}`
                      : `Weekly total ${PEMS.formatINR(summary.totalSpentPaise)}`}
                </p>
              </div>
              <div className="seg seg--two" role="tablist" aria-label="Trend grouping">
                <div className="seg__item">
                  <button
                    className="seg__label"
                    type="button"
                    role="tab"
                    aria-selected={trendMode === 'daily'}
                    tabIndex={trendMode === 'daily' ? 0 : -1}
                    onClick={() => setTrendMode('daily')}
                  >
                    Daily
                  </button>
                </div>
                <div className="seg__item">
                  <button
                    className="seg__label"
                    type="button"
                    role="tab"
                    aria-selected={trendMode === 'weekly'}
                    tabIndex={trendMode === 'weekly' ? 0 : -1}
                    onClick={() => setTrendMode('weekly')}
                  >
                    {activeMonth === 'ALL' ? 'Monthly' : 'Weekly'}
                  </button>
                </div>
              </div>
            </div>
            <div className="chart-surface">
              <TrendChart points={trendPoints} mode={trendMode} />
            </div>
          </article>
        </section>

        {/* Recurring Rules */}
        <section className="stock recurring-panel" aria-labelledby="recurring-heading">
          <div className="panel-head">
            <div className="panel-head__left">
              <h2 className="panel-head__title" id="recurring-heading">Recurring schedules</h2>
              <span className="panel-head__meta num">
                {recurring.length === 0
                  ? 'None active'
                  : `${recurring.filter((r) => r.active).length} active of ${recurring.length}`}
              </span>
            </div>
            <button
              className="btn btn--card btn--sm"
              type="button"
              aria-expanded={recOpen}
              onClick={() => {
                setRecOpen((o) => !o);
                setRecError('');
              }}
            >
              Add recurring
            </button>
          </div>

          {recOpen && (
            <form className="recurring-form" onSubmit={handleRecurringSubmit} noValidate>
              <div className="field">
                <label className="field__label" htmlFor="rec-type">Type</label>
                <select
                  className="select select--sm"
                  id="rec-type"
                  value={recType}
                  onChange={(e) => {
                    const t = e.target.value;
                    setRecType(t);
                    setRecCategory(t === 'income' ? PEMS.INCOME_CATEGORIES[0] : PEMS.EXPENSE_CATEGORIES[0]);
                  }}
                >
                  <option value="expense">Expense</option>
                  <option value="income">Income</option>
                </select>
              </div>
              <div className="field">
                <label className="field__label" htmlFor="rec-amount">Amount (₹)</label>
                <input
                  className="input input--num input--sm"
                  id="rec-amount"
                  type="number"
                  step="0.01"
                  min="0.01"
                  inputMode="decimal"
                  placeholder="0.00"
                  value={recAmount}
                  onChange={(e) => setRecAmount(e.target.value)}
                />
              </div>
              <div className="field field--rec-note">
                <label className="field__label" htmlFor="rec-note">Note</label>
                <input
                  className="input input--sm"
                  id="rec-note"
                  type="text"
                  maxLength={120}
                  placeholder="Rent, subscription, EMI, salary"
                  value={recNote}
                  onChange={(e) => setRecNote(e.target.value)}
                />
              </div>
              <div className="field">
                <label className="field__label" htmlFor="rec-category">Category</label>
                <select
                  className="select select--sm"
                  id="rec-category"
                  value={recCategory}
                  onChange={(e) => setRecCategory(e.target.value)}
                >
                  {(recType === 'income' ? PEMS.INCOME_CATEGORIES : PEMS.EXPENSE_CATEGORIES).map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label className="field__label" htmlFor="rec-account">Account</label>
                <select
                  className="select select--sm"
                  id="rec-account"
                  value={recAccountId}
                  onChange={(e) => setRecAccountId(e.target.value)}
                >
                  {accounts.map((a) => (
                    <option key={a.id} value={a.id}>{a.name} ({a.accountType})</option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label className="field__label" htmlFor="rec-frequency">Frequency</label>
                <select
                  className="select select--sm"
                  id="rec-frequency"
                  value={recFrequency}
                  onChange={(e) => setRecFrequency(e.target.value)}
                >
                  <option value="monthly">Monthly</option>
                  <option value="weekly">Weekly</option>
                  <option value="yearly">Yearly</option>
                </select>
              </div>
              <div className="field">
                <label className="field__label" htmlFor="rec-next-date">Next date</label>
                <input
                  className="input input--num input--sm"
                  id="rec-next-date"
                  type="date"
                  value={recNextDate}
                  onChange={(e) => setRecNextDate(e.target.value)}
                />
              </div>
              <div className="field field--rec-actions">
                <button className="btn btn--ink btn--sm" type="submit">Save</button>
              </div>
              {recError && <p className="field__help field__help--full" aria-live="polite">{recError}</p>}
            </form>
          )}

          {recurring.length > 0 && (
            <div className="recurring-list">
              {recurring.map((rule) => {
                const acctName = accountMap[rule.accountId]?.name || 'Account';
                return (
                  <div key={rule.id} className={`recurring-item${rule.active ? '' : ' is-paused'}`}>
                    <div className="recurring-item__main">
                      <span
                        className={`cat-swatch cat-color--${categorySlug(rule.category, rule.txType)}`}
                        aria-hidden="true"
                      />
                      <span className="recurring-item__note">{rule.note}</span>
                      <span className="recurring-item__meta meta-row">
                        <span>{rule.category}</span>
                        <span>{acctName}</span>
                        <span>{rule.frequency}</span>
                        <span>Next {PEMS.formatShortDate(rule.nextDate)}</span>
                      </span>
                    </div>
                    <div className="recurring-item__right">
                      <span className={`recurring-item__amt num${rule.txType === 'income' ? ' is-income' : ''}`}>
                        {rule.txType === 'income' ? '+' : '-'}
                        {PEMS.formatINR(rule.amountPaise)}
                      </span>
                      <button
                        type="button"
                        className="btn btn--sm btn--card"
                        onClick={async () => {
                          try {
                            const data = await apiRequest(`/api/recurring/${encodeURIComponent(rule.id)}/run`, {
                              method: 'POST',
                              body: { date: todayISO }
                            });
                            applyFullState(data);
                          } catch (err) {
                            handleApiError(err);
                          }
                        }}
                      >
                        Post now
                      </button>
                      <button
                        type="button"
                        className="btn btn--sm btn--card"
                        onClick={async () => {
                          try {
                            await apiRequest(`/api/recurring/${encodeURIComponent(rule.id)}`, {
                              method: 'PUT',
                              body: { active: !rule.active }
                            });
                            setRecurring((prev) =>
                              prev.map((r) => (r.id === rule.id ? { ...r, active: !r.active } : r))
                            );
                          } catch (err) {
                            handleApiError(err);
                          }
                        }}
                      >
                        {rule.active ? 'Pause' : 'Resume'}
                      </button>
                      <button
                        type="button"
                        className="btn btn--sm btn--danger"
                        onClick={async () => {
                          try {
                            await apiRequest(`/api/recurring/${encodeURIComponent(rule.id)}`, { method: 'DELETE' });
                            setRecurring((prev) => prev.filter((r) => r.id !== rule.id));
                          } catch (err) {
                            handleApiError(err);
                          }
                        }}
                      >
                        Delete
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Transaction History Ledger */}
        <section className="stock ledger-panel" aria-labelledby="ledger-heading">
          <div className="ledger-head">
            <div className="ledger-head__title-group">
              <h2 className="ledger-head__title" id="ledger-heading">Transactions</h2>
              <span className="ledger-head__meta meta-row">
                <span className="num">{filteredExpenses.length === 1 ? '1 entry' : `${filteredExpenses.length} entries`}</span>
                {filteredIncomeSum > 0 && <span className="num">In +{PEMS.formatINR(filteredIncomeSum)}</span>}
                {(filteredExpenseSum > 0 || filteredIncomeSum === 0) && (
                  <span className="num">Out -{PEMS.formatINR(filteredExpenseSum)}</span>
                )}
              </span>
            </div>

            <div className="filter-bar" role="search" aria-label="Filter transactions">
              <div className="search-box">
                <input
                  ref={searchInputRef}
                  className="input input--sm"
                  type="search"
                  placeholder="Search (/)"
                  autoComplete="off"
                  aria-label="Search transactions"
                  value={filters.search}
                  onChange={(e) => setFilters((prev) => ({ ...prev, search: e.target.value }))}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape' && filters.search) {
                      e.preventDefault();
                      setFilters((prev) => ({ ...prev, search: '' }));
                    }
                  }}
                />
                {filters.search.length > 0 && (
                  <button
                    className="search-box__clear"
                    type="button"
                    aria-label="Clear search"
                    onClick={() => {
                      setFilters((prev) => ({ ...prev, search: '' }));
                      searchInputRef.current?.focus();
                    }}
                  >
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                      <path d="M18 6 6 18M6 6l12 12" />
                    </svg>
                  </button>
                )}
              </div>

              <select
                className="select select--sm"
                aria-label="Filter by transaction type"
                value={filters.txType}
                onChange={(e) => setFilters((prev) => ({ ...prev, txType: e.target.value }))}
              >
                <option value="ALL">All types</option>
                <option value="expense">Expenses</option>
                <option value="income">Income</option>
                <option value="transfer">Transfers</option>
              </select>

              <select
                className="select select--sm"
                aria-label="Filter by category"
                value={filters.category}
                onChange={(e) => setFilters((prev) => ({ ...prev, category: e.target.value }))}
              >
                <option value="ALL">All categories</option>
                {allCategories.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>

              <select
                className="select select--sm"
                aria-label="Filter by account"
                value={filters.accountId}
                onChange={(e) => setFilters((prev) => ({ ...prev, accountId: e.target.value }))}
              >
                <option value="ALL">All accounts</option>
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>{a.name} ({a.accountType})</option>
                ))}
              </select>

              {hasActiveFilter && (
                <button
                  className="btn btn--card btn--sm"
                  type="button"
                  onClick={() =>
                    setFilters({
                      search: '',
                      txType: 'ALL',
                      category: 'ALL',
                      accountId: 'ALL',
                      month: currentMonthISO
                    })
                  }
                >
                  Reset
                </button>
              )}
            </div>
          </div>

          {filteredExpenses.length > 0 ? (
            <div className="table-wrap">
              <table className="ledger-table">
                <thead>
                  <tr>
                    <th scope="col">Date</th>
                    <th scope="col">Note</th>
                    <th scope="col">Category</th>
                    <th scope="col">Account</th>
                    <th scope="col" className="is-right">Amount</th>
                    <th scope="col" className="is-right"><span className="visually-hidden">Actions</span></th>
                  </tr>
                </thead>
                <tbody>
                  {filteredExpenses.map((item) => {
                    const txType = item.txType || 'expense';
                    const srcName = accountMap[item.accountId]?.name || item.mode || 'Account';
                    const dstName = item.toAccountId ? accountMap[item.toAccountId]?.name || 'Account' : '';
                    const prefix = txType === 'income' ? '+' : txType === 'transfer' ? '' : '-';

                    return (
                      <tr key={item.id}>
                        <td className="cell-date" data-col="date">{PEMS.formatShortDate(item.date)}</td>
                        <td className="cell-note" data-col="note">{item.note}</td>
                        <td data-col="category">
                          <span className="tag">
                            <span
                              className={`cat-swatch cat-color--${categorySlug(item.category, txType)}`}
                              aria-hidden="true"
                            />
                            {item.category}
                          </span>
                        </td>
                        <td data-col="mode">
                          <span className="tag tag--account">
                            {txType === 'transfer' && dstName ? (
                              <span className="tx-route">
                                <span>{srcName}</span>
                                <span className="tx-route__sep">to</span>
                                <span>{dstName}</span>
                              </span>
                            ) : (
                              srcName
                            )}
                          </span>
                        </td>
                        <td
                          className={`cell-amount is-right${
                            txType === 'income' ? ' cell-amount--income' : txType === 'transfer' ? ' cell-amount--transfer' : ''
                          }`}
                          data-col="amount"
                        >
                          {prefix}{PEMS.formatINR(item.amountPaise)}
                        </td>
                        <td className="is-right" data-col="actions">
                          <div className="row-actions">
                            <button
                              type="button"
                              className="btn btn--sm btn--card"
                              aria-label={`Edit ${item.note}`}
                              onClick={() => openEditModal(item)}
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              className="btn btn--sm btn--danger"
                              aria-label={`Delete ${item.note}`}
                              onClick={() => handleDeleteExpense(item)}
                            >
                              Delete
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="empty-state">
              <h3 className="empty-state__title">
                {expenses.length === 0 ? 'No transactions yet' : 'No matching transactions'}
              </h3>
              <p className="empty-state__body">
                {expenses.length === 0
                  ? 'Add an expense, income, or transfer above, or load sample data.'
                  : 'Clear filters or switch to another month.'}
              </p>
              <div className="empty-state__actions">
                {expenses.length === 0 ? (
                  <>
                    <button
                      className="btn btn--ink btn--sm"
                      type="button"
                      onClick={() => addAmountInputRef.current?.focus()}
                    >
                      Add transaction
                    </button>
                    <button className="btn btn--card btn--sm" type="button" onClick={handleSampleAction}>
                      Load sample
                    </button>
                  </>
                ) : (
                  <button
                    className="btn btn--ink btn--sm"
                    type="button"
                    onClick={() =>
                      setFilters({
                        search: '',
                        txType: 'ALL',
                        category: 'ALL',
                        accountId: 'ALL',
                        month: currentMonthISO
                      })
                    }
                  >
                    Reset filters
                  </button>
                )}
              </div>
            </div>
          )}
        </section>
      </main>

      {undoToast && (
        <div className="undo-bar" role="status" aria-live="polite">
          <span>{undoToast.message}</span>
          <button className="btn btn--sm btn--card" type="button" onClick={handleUndo}>
            Undo
          </button>
        </div>
      )}

      {/* Edit Transaction Dialog */}
      <dialog
        ref={editDialogRef}
        className="stock app-dialog"
        aria-labelledby="edit-dialog-title"
        onClick={(e) => {
          if (e.target === editDialogRef.current) editDialogRef.current.close();
        }}
      >
        <div className="dialog__head">
          <h2 className="dialog__title" id="edit-dialog-title">Edit transaction</h2>
          <button className="btn btn--sm btn--card" type="button" onClick={() => editDialogRef.current?.close()}>
            Close
          </button>
        </div>

        <form className="dialog__form" onSubmit={handleEditSubmit} noValidate>
          <div className="seg seg--three-compact" role="radiogroup" aria-label="Edit transaction type">
            {['expense', 'income', 'transfer'].map((t) => (
              <div className="seg__item" key={t}>
                <input
                  className="seg__input"
                  type="radio"
                  name="edit-txType"
                  id={`edit-type-${t}`}
                  value={t}
                  checked={editState.txType === t}
                  onChange={() =>
                    setEditState((prev) => ({
                      ...prev,
                      txType: t,
                      category:
                        t === 'income'
                          ? PEMS.INCOME_CATEGORIES[0]
                          : t === 'expense'
                            ? PEMS.EXPENSE_CATEGORIES[0]
                            : 'Transfer',
                      errors: {}
                    }))
                  }
                />
                <label className="seg__label" htmlFor={`edit-type-${t}`}>
                  {t.charAt(0).toUpperCase() + t.slice(1)}
                </label>
              </div>
            ))}
          </div>

          <div className="dialog__grid">
            <div className="field">
              <label className="field__label" htmlFor="edit-amount">Amount (₹)</label>
              <input
                className="input input--num"
                id="edit-amount"
                type="number"
                step="0.01"
                min="0.01"
                inputMode="decimal"
                value={editState.amount}
                aria-invalid={editState.errors.amount ? 'true' : undefined}
                onChange={(e) => setEditState((prev) => ({ ...prev, amount: e.target.value }))}
              />
              {editState.errors.amount && <p className="field__help">{editState.errors.amount}</p>}
            </div>

            <div className="field">
              <label className="field__label" htmlFor="edit-date">Date</label>
              <input
                className="input input--num"
                id="edit-date"
                type="date"
                value={editState.date}
                aria-invalid={editState.errors.date ? 'true' : undefined}
                onChange={(e) => setEditState((prev) => ({ ...prev, date: e.target.value }))}
              />
              {editState.errors.date && <p className="field__help">{editState.errors.date}</p>}
            </div>
          </div>

          <div className="dialog__grid">
            {editState.txType !== 'transfer' && (
              <div className="field">
                <label className="field__label" htmlFor="edit-category">Category</label>
                <select
                  className="select"
                  id="edit-category"
                  value={editState.category}
                  onChange={(e) => setEditState((prev) => ({ ...prev, category: e.target.value }))}
                >
                  {(editState.txType === 'income' ? PEMS.INCOME_CATEGORIES : PEMS.EXPENSE_CATEGORIES).map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </div>
            )}

            <div className="field">
              <label className="field__label" htmlFor="edit-account">
                {editState.txType === 'transfer' ? 'From account' : editState.txType === 'income' ? 'To account' : 'Account'}
              </label>
              <select
                className="select"
                id="edit-account"
                value={editState.accountId}
                onChange={(e) => setEditState((prev) => ({ ...prev, accountId: e.target.value }))}
              >
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>{a.name} ({a.accountType})</option>
                ))}
              </select>
            </div>
          </div>

          {editState.txType === 'transfer' && (
            <div className="field">
              <label className="field__label" htmlFor="edit-to-account">To account</label>
              <select
                className="select"
                id="edit-to-account"
                value={editState.toAccountId}
                aria-invalid={editState.errors.toAccountId ? 'true' : undefined}
                onChange={(e) => setEditState((prev) => ({ ...prev, toAccountId: e.target.value }))}
              >
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>{a.name} ({a.accountType})</option>
                ))}
              </select>
              {editState.errors.toAccountId && <p className="field__help">{editState.errors.toAccountId}</p>}
            </div>
          )}

          <div className="field">
            <label className="field__label" htmlFor="edit-note">Note</label>
            <input
              className="input"
              id="edit-note"
              type="text"
              maxLength={120}
              value={editState.note}
              aria-invalid={editState.errors.note ? 'true' : undefined}
              onChange={(e) => setEditState((prev) => ({ ...prev, note: e.target.value }))}
            />
            {editState.errors.note && <p className="field__help">{editState.errors.note}</p>}
          </div>

          <div className="dialog__actions">
            <button className="btn btn--card" type="button" onClick={() => editDialogRef.current?.close()}>
              Cancel
            </button>
            <button className="btn btn--ink" type="submit">Save</button>
          </div>
        </form>
      </dialog>

      {/* Account Add/Edit Dialog */}
      <dialog
        ref={accountDialogRef}
        className="stock app-dialog"
        aria-labelledby="account-dialog-title"
        onClick={(e) => {
          if (e.target === accountDialogRef.current) accountDialogRef.current.close();
        }}
      >
        <div className="dialog__head">
          <h2 className="dialog__title" id="account-dialog-title">
            {accountModal.id ? 'Edit account' : 'Add account'}
          </h2>
          <button className="btn btn--sm btn--card" type="button" onClick={() => accountDialogRef.current?.close()}>
            Close
          </button>
        </div>

        <form className="dialog__form" onSubmit={handleAccountSubmit} noValidate>
          <div className="field">
            <label className="field__label" htmlFor="account-name">Account name</label>
            <input
              className="input"
              id="account-name"
              type="text"
              maxLength={48}
              placeholder="Savings Bank, Wallet, Card"
              value={accountModal.name}
              onChange={(e) => setAccountModal((prev) => ({ ...prev, name: e.target.value }))}
            />
          </div>

          <div className="dialog__grid">
            <div className="field">
              <label className="field__label" htmlFor="account-type">Type</label>
              <select
                className="select"
                id="account-type"
                value={accountModal.accountType}
                onChange={(e) => setAccountModal((prev) => ({ ...prev, accountType: e.target.value }))}
              >
                {PEMS.ACCOUNT_TYPES.map((t) => (
                  <option key={t} value={t}>{t}</option>
                ))}
              </select>
            </div>

            <div className="field">
              <label className="field__label" htmlFor="account-opening">Opening balance (₹)</label>
              <input
                className="input input--num"
                id="account-opening"
                type="number"
                step="0.01"
                inputMode="decimal"
                value={accountModal.openingAmount}
                onChange={(e) => setAccountModal((prev) => ({ ...prev, openingAmount: e.target.value }))}
              />
            </div>
          </div>

          {accountModal.error && <p className="field__help">{accountModal.error}</p>}

          <div className="dialog__actions dialog__actions--split">
            {accountModal.id && accounts.length > 1 ? (
              <button className="btn btn--danger btn--sm" type="button" onClick={handleDeleteAccount}>
                Delete
              </button>
            ) : (
              <span />
            )}
            <div className="dialog__actions-right">
              <button className="btn btn--card" type="button" onClick={() => accountDialogRef.current?.close()}>
                Cancel
              </button>
              <button className="btn btn--ink" type="submit">Save</button>
            </div>
          </div>
        </form>
      </dialog>

      {/* Category Limits Dialog */}
      <dialog
        ref={limitsDialogRef}
        className="stock app-dialog"
        aria-labelledby="limits-dialog-title"
        onClick={(e) => {
          if (e.target === limitsDialogRef.current) limitsDialogRef.current.close();
        }}
      >
        <div className="dialog__head">
          <h2 className="dialog__title" id="limits-dialog-title">Category monthly limits</h2>
          <button className="btn btn--sm btn--card" type="button" onClick={() => limitsDialogRef.current?.close()}>
            Close
          </button>
        </div>

        <form className="dialog__form" onSubmit={handleLimitsSubmit} noValidate>
          <div className="limits-grid">
            {PEMS.EXPENSE_CATEGORIES.map((cat) => (
              <div className="limit-row" key={cat}>
                <label className="limit-row__label" htmlFor={`limit-input-${cat}`}>
                  <span className={`cat-swatch cat-color--${categorySlug(cat, 'expense')}`} aria-hidden="true" />
                  {cat}
                </label>
                <input
                  className="input input--num input--sm"
                  id={`limit-input-${cat}`}
                  type="number"
                  step="0.01"
                  min="0"
                  inputMode="decimal"
                  placeholder="No limit"
                  value={limitsModal.values[cat] ?? ''}
                  onChange={(e) =>
                    setLimitsModal((prev) => ({
                      ...prev,
                      values: { ...prev.values, [cat]: e.target.value }
                    }))
                  }
                />
              </div>
            ))}
          </div>
          {limitsModal.error && <p className="field__help">{limitsModal.error}</p>}
          <div className="dialog__actions">
            <button className="btn btn--card" type="button" onClick={() => limitsDialogRef.current?.close()}>
              Cancel
            </button>
            <button className="btn btn--ink" type="submit">Save limits</button>
          </div>
        </form>
      </dialog>
    </div>
  );
}
