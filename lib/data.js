(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  root.PEMS = root.PEMS || {};
  Object.assign(root.PEMS, api);
})(typeof globalThis !== 'undefined' ? globalThis : window, function () {
  'use strict';

  const EXPENSE_CATEGORIES = ['Food', 'Travel', 'Groceries', 'Bills', 'Shopping', 'Education', 'Rent', 'Other'];
  const INCOME_CATEGORIES = ['Salary', 'Freelance', 'Business', 'Other Income'];
  const CATEGORIES = EXPENSE_CATEGORIES;
  const TX_TYPES = ['expense', 'income', 'transfer'];
  const ACCOUNT_TYPES = ['Cash', 'Bank', 'UPI', 'Card'];
  const PAYMENT_MODES = ['UPI', 'Cash', 'Card'];
  const RECURRING_FREQUENCIES = ['weekly', 'monthly', 'yearly'];

  const DEFAULT_BUDGET_PAISE = 1200000; // ₹12,000.00
  const MAX_AMOUNT_PAISE = 10000000000; // ₹10,00,00,000.00

  function pad2(n) {
    return String(n).padStart(2, '0');
  }

  function getTodayISO(now) {
    const d = now instanceof Date ? now : new Date();
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }

  function getCurrentMonthISO(now) {
    return getTodayISO(now).slice(0, 7);
  }

  function daysInMonth(year, month1to12) {
    return new Date(year, month1to12, 0).getDate();
  }

  function isValidDateStr(str) {
    if (typeof str !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(str)) {
      return false;
    }
    const parts = str.split('-').map(Number);
    const y = parts[0];
    const m = parts[1];
    const d = parts[2];
    if (y < 1900 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) {
      return false;
    }
    const dt = new Date(y, m - 1, d);
    return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d;
  }

  /**
   * Parses a positive decimal rupee input into exact integer paise without IEEE-754 drift.
   * Accepts up to 2 decimal places; returns null for zero, negative, or malformed inputs.
   */
  function toPaise(raw) {
    if (raw === null || raw === undefined) {
      return null;
    }
    const str = (typeof raw === 'number'
      ? (Number.isFinite(raw) ? String(raw) : '')
      : String(raw)
    ).trim().replace(/^\+/, '');

    if (!/^(?:\d+(?:\.\d{1,2})?|\.\d{1,2})$/.test(str)) {
      return null;
    }

    const parts = str.split('.');
    const whole = Number(parts[0] || '0');
    const frac = Number((parts[1] || '').padEnd(2, '0'));
    const paise = whole * 100 + frac;

    if (!Number.isSafeInteger(paise) || paise <= 0 || paise > MAX_AMOUNT_PAISE) {
      return null;
    }
    return paise;
  }

  /**
   * Parses a signed decimal rupee amount (including 0 and negatives, e.g. credit card opening balance).
   */
  function toSignedPaise(raw) {
    if (raw === null || raw === undefined) {
      return null;
    }
    const str = (typeof raw === 'number'
      ? (Number.isFinite(raw) ? String(raw) : '')
      : String(raw)
    ).trim();

    if (!/^[+-]?(?:\d+(?:\.\d{1,2})?|\.\d{1,2})$/.test(str)) {
      return null;
    }

    const sign = str.startsWith('-') ? -1 : 1;
    const unsigned = str.replace(/^[+-]/, '');
    const parts = unsigned.split('.');
    const whole = Number(parts[0] || '0');
    const frac = Number((parts[1] || '').padEnd(2, '0'));
    const absPaise = whole * 100 + frac;

    if (!Number.isSafeInteger(absPaise) || absPaise > MAX_AMOUNT_PAISE) {
      return null;
    }
    return absPaise === 0 ? 0 : sign * absPaise;
  }

  const inrFormatter = new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });

  const inrCompactFormatter = new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0
  });

  function formatINR(paise) {
    const safe = Number.isFinite(paise) ? Math.round(paise) : 0;
    const sign = safe < 0 ? '-' : '';
    return sign + inrFormatter.format(Math.abs(safe) / 100);
  }

  function formatINRCompact(paise) {
    const safe = Number.isFinite(paise) ? Math.round(paise) : 0;
    const sign = safe < 0 ? '-' : '';
    const abs = Math.abs(safe);
    if (abs % 100 === 0) {
      return sign + inrCompactFormatter.format(abs / 100);
    }
    return sign + inrFormatter.format(abs / 100);
  }

  function formatMonthLabel(monthISO) {
    if (!monthISO || monthISO === 'ALL') {
      return 'All months';
    }
    const parts = monthISO.split('-').map(Number);
    if (parts.length !== 2 || !parts[0] || !parts[1]) {
      return monthISO;
    }
    const dt = new Date(parts[0], parts[1] - 1, 1);
    return dt.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
  }

  function formatShortDate(dateISO) {
    if (!isValidDateStr(dateISO)) {
      return dateISO;
    }
    const parts = dateISO.split('-').map(Number);
    const dt = new Date(parts[0], parts[1] - 1, parts[2]);
    return dt.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
  }

  function makeId() {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID();
    }
    return 'tx_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8);
  }

  function normalizeCategory(txType, rawCategory) {
    if (txType === 'transfer') {
      return 'Transfer';
    }
    if (txType === 'income') {
      return INCOME_CATEGORIES.includes(rawCategory) ? rawCategory : 'Other Income';
    }
    if (rawCategory === 'Study') {
      return 'Education';
    }
    return EXPENSE_CATEGORIES.includes(rawCategory) ? rawCategory : 'Other';
  }

  function createDefaultAccounts() {
    const now = Date.now();
    return [
      { id: 'acc_upi', name: 'UPI', accountType: 'UPI', openingPaise: 0, createdAt: now },
      { id: 'acc_bank', name: 'Bank', accountType: 'Bank', openingPaise: 0, createdAt: now + 1 },
      { id: 'acc_cash', name: 'Cash', accountType: 'Cash', openingPaise: 0, createdAt: now + 2 },
      { id: 'acc_card', name: 'Credit Card', accountType: 'Card', openingPaise: 0, createdAt: now + 3 }
    ];
  }

  function validateTransactionInput(input) {
    const errors = {};
    const txType = TX_TYPES.includes(input.txType) ? input.txType : 'expense';

    const rawStr = (typeof input.amount === 'number'
      ? (Number.isFinite(input.amount) ? String(input.amount) : '')
      : String(input.amount ?? '')
    ).trim();

    let amountPaise = null;
    if (!rawStr) {
      errors.amount = 'Enter an amount in rupees.';
    } else if (/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(rawStr)) {
      const numeric = Number(rawStr);
      if (!Number.isFinite(numeric) || numeric <= 0) {
        errors.amount = 'Amount must be greater than zero.';
      } else if (/^\+?\d*\.\d{3,}$/.test(rawStr)) {
        errors.amount = 'Use up to 2 decimal places.';
      } else {
        amountPaise = toPaise(rawStr);
        if (amountPaise === null) {
          errors.amount = 'Amount exceeds the supported limit.';
        }
      }
    } else {
      errors.amount = 'Enter a valid number.';
    }

    let category = null;
    if (txType === 'transfer') {
      category = 'Transfer';
    } else if (txType === 'income') {
      category = INCOME_CATEGORIES.includes(input.category) ? input.category : null;
      if (!category) errors.category = 'Choose an income category.';
    } else {
      const mapped = input.category === 'Study' ? 'Education' : input.category;
      category = EXPENSE_CATEGORIES.includes(mapped) ? mapped : null;
      if (!category) errors.category = 'Choose a valid category.';
    }

    const date = String(input.date ?? '').trim();
    if (!isValidDateStr(date)) {
      errors.date = 'Choose a valid date.';
    }

    const accountId = String(input.accountId ?? '').trim() || 'acc_upi';
    let toAccountId = null;
    if (txType === 'transfer') {
      toAccountId = String(input.toAccountId ?? '').trim();
      if (!toAccountId) {
        errors.toAccountId = 'Choose a destination account.';
      } else if (toAccountId === accountId) {
        errors.toAccountId = 'Source and destination accounts must differ.';
      }
    }

    const mode = PAYMENT_MODES.includes(input.mode) ? input.mode : 'UPI';

    let note = String(input.note ?? '').trim().replace(/\s+/g, ' ');
    if (txType === 'transfer' && !note) {
      note = 'Account transfer';
    }
    if (!note) {
      errors.note = 'Enter a short description.';
    } else if (note.length > 120) {
      errors.note = 'Keep the note within 120 characters.';
    }

    const ok = Object.keys(errors).length === 0;
    return {
      ok: ok,
      errors: errors,
      value: ok
        ? {
            txType: txType,
            amountPaise: amountPaise,
            category: category,
            date: date,
            accountId: accountId,
            toAccountId: toAccountId,
            mode: mode,
            note: note
          }
        : null
    };
  }

  // Backward-compatible alias
  function validateExpenseInput(input) {
    return validateTransactionInput(Object.assign({ txType: 'expense' }, input));
  }

  function advanceRecurringDate(dateISO, frequency, anchorDay) {
    if (!isValidDateStr(dateISO)) {
      return getTodayISO();
    }
    const parts = dateISO.split('-').map(Number);
    const y = parts[0];
    const m = parts[1];
    const d = parts[2];

    if (frequency === 'weekly') {
      const dt = new Date(Date.UTC(y, m - 1, d + 7));
      return dt.getUTCFullYear() + '-' + pad2(dt.getUTCMonth() + 1) + '-' + pad2(dt.getUTCDate());
    }

    if (frequency === 'yearly') {
      const ny = y + 1;
      const maxD = daysInMonth(ny, m);
      return ny + '-' + pad2(m) + '-' + pad2(Math.min(anchorDay || d, maxD));
    }

    // monthly (default)
    let nm = m + 1;
    let ny = y;
    if (nm > 12) {
      nm = 1;
      ny += 1;
    }
    const maxD = daysInMonth(ny, nm);
    return ny + '-' + pad2(nm) + '-' + pad2(Math.min(anchorDay || d, maxD));
  }

  function createSampleExpenses(todayStr) {
    const refDate = isValidDateStr(todayStr) ? todayStr : getTodayISO();
    const parts = refDate.split('-').map(Number);
    const y = parts[0];
    const m = parts[1];
    const d = parts[2];

    function dayInCurrentMonth(offset) {
      const target = Math.max(1, d - offset);
      return y + '-' + pad2(m) + '-' + pad2(target);
    }

    const prevDate = new Date(y, m - 2, 1);
    const py = prevDate.getFullYear();
    const pm = prevDate.getMonth() + 1;
    const prevMaxDay = daysInMonth(py, pm);
    function dayInPrevMonth(dayNum) {
      return py + '-' + pad2(pm) + '-' + pad2(Math.min(dayNum, prevMaxDay));
    }

    const baseTime = Date.now();
    const items = [
      // Income & transfers
      { txType: 'income', date: dayInCurrentMonth(Math.min(d - 1, 7)), category: 'Salary', accountId: 'acc_bank', mode: 'UPI', note: 'Monthly salary credit', amountPaise: 3500000 },
      { txType: 'transfer', date: dayInCurrentMonth(Math.min(d - 1, 6)), category: 'Transfer', accountId: 'acc_bank', toAccountId: 'acc_upi', mode: 'UPI', note: 'Top up UPI wallet', amountPaise: 500000 },
      { txType: 'transfer', date: dayInCurrentMonth(Math.min(d - 1, 5)), category: 'Transfer', accountId: 'acc_bank', toAccountId: 'acc_cash', mode: 'Cash', note: 'ATM cash withdrawal', amountPaise: 150000 },
      { txType: 'income', date: dayInPrevMonth(20), category: 'Freelance', accountId: 'acc_bank', mode: 'UPI', note: 'Weekend UI freelance project', amountPaise: 850000 },
      // Expenses (Dec sample total preserved: 593900 paise)
      { txType: 'expense', date: dayInCurrentMonth(0), category: 'Food', accountId: 'acc_upi', mode: 'UPI', note: 'Lunch at college canteen', amountPaise: 42000 },
      { txType: 'expense', date: dayInCurrentMonth(1), category: 'Travel', accountId: 'acc_cash', mode: 'Cash', note: 'Auto rickshaw to lab', amountPaise: 14000 },
      { txType: 'expense', date: dayInCurrentMonth(1), category: 'Groceries', accountId: 'acc_cash', mode: 'Cash', note: 'Fresh vegetables and milk', amountPaise: 54000 },
      { txType: 'expense', date: dayInCurrentMonth(2), category: 'Education', accountId: 'acc_card', mode: 'Card', note: 'OOP Java textbook and lab prints', amountPaise: 68000 },
      { txType: 'expense', date: dayInCurrentMonth(3), category: 'Bills', accountId: 'acc_upi', mode: 'UPI', note: 'Mobile data and Wi-Fi share', amountPaise: 79900 },
      { txType: 'expense', date: dayInCurrentMonth(4), category: 'Education', accountId: 'acc_cash', mode: 'Cash', note: 'Notebooks and stationery pack', amountPaise: 31000 },
      { txType: 'expense', date: dayInCurrentMonth(5), category: 'Travel', accountId: 'acc_upi', mode: 'UPI', note: 'Monthly bus pass renewal', amountPaise: 65000 },
      { txType: 'expense', date: dayInCurrentMonth(6), category: 'Food', accountId: 'acc_upi', mode: 'UPI', note: 'Hostel mess monthly balance', amountPaise: 240000 },
      // Previous month expenses (421000 paise)
      { txType: 'expense', date: dayInPrevMonth(24), category: 'Shopping', accountId: 'acc_card', mode: 'Card', note: 'Winter jacket', amountPaise: 185000 },
      { txType: 'expense', date: dayInPrevMonth(18), category: 'Groceries', accountId: 'acc_card', mode: 'Card', note: 'Weekly household groceries', amountPaise: 118000 },
      { txType: 'expense', date: dayInPrevMonth(11), category: 'Bills', accountId: 'acc_upi', mode: 'UPI', note: 'Electricity bill share', amountPaise: 92000 },
      { txType: 'expense', date: dayInPrevMonth(4), category: 'Other', accountId: 'acc_cash', mode: 'Cash', note: 'Courier and parcel postage', amountPaise: 26000 }
    ];

    return items.map(function (item, idx) {
      return {
        id: 'sample_' + (idx + 1),
        txType: item.txType,
        date: item.date,
        category: item.category,
        accountId: item.accountId,
        toAccountId: item.toAccountId || null,
        mode: item.mode,
        note: item.note,
        amountPaise: item.amountPaise,
        isSample: true,
        createdAt: baseTime - idx * 60000
      };
    });
  }

  function sortExpenses(list) {
    return list.slice().sort(function (a, b) {
      if (a.date !== b.date) {
        return b.date.localeCompare(a.date);
      }
      const timeDiff = (b.createdAt || 0) - (a.createdAt || 0);
      if (timeDiff !== 0) {
        return timeDiff;
      }
      return String(b.id).localeCompare(String(a.id));
    });
  }

  function getAvailableMonths(transactions, currentMonthStr) {
    const set = new Set();
    if (currentMonthStr) {
      set.add(currentMonthStr);
    }
    transactions.forEach(function (item) {
      if (item.date && item.date.length >= 7) {
        set.add(item.date.slice(0, 7));
      }
    });
    return Array.from(set).sort(function (a, b) {
      return b.localeCompare(a);
    });
  }

  function filterExpenses(transactions, filters) {
    const query = String((filters && filters.search) || '').trim().toLowerCase();
    const txType = (filters && filters.txType) || 'ALL';
    const category = (filters && filters.category) || 'ALL';
    const accountId = (filters && filters.accountId) || 'ALL';
    const mode = (filters && filters.mode) || 'ALL';
    const month = (filters && filters.month) || 'ALL';

    const filtered = transactions.filter(function (item) {
      const itemType = item.txType || 'expense';
      if (month !== 'ALL' && item.date.slice(0, 7) !== month) {
        return false;
      }
      if (txType !== 'ALL' && itemType !== txType) {
        return false;
      }
      if (category !== 'ALL' && item.category !== category) {
        return false;
      }
      if (accountId !== 'ALL') {
        if (item.accountId !== accountId && item.toAccountId !== accountId) {
          return false;
        }
      }
      if (mode !== 'ALL' && item.mode !== mode) {
        return false;
      }
      if (query) {
        const haystack = (item.note + ' ' + item.category + ' ' + item.mode + ' ' + itemType + ' ' + item.date).toLowerCase();
        if (!haystack.includes(query)) {
          return false;
        }
      }
      return true;
    });

    return sortExpenses(filtered);
  }

  function sumPaise(list) {
    let total = 0;
    for (let i = 0; i < list.length; i += 1) {
      total += list[i].amountPaise || 0;
    }
    return total;
  }

  function computeAccountBalances(accounts, transactions) {
    const map = Object.create(null);
    const list = (accounts || []).map(function (acc) {
      const row = {
        id: acc.id,
        name: acc.name,
        accountType: acc.accountType,
        openingPaise: Number(acc.openingPaise) || 0,
        incomePaise: 0,
        expensePaise: 0,
        transferInPaise: 0,
        transferOutPaise: 0,
        balancePaise: Number(acc.openingPaise) || 0
      };
      map[acc.id] = row;
      return row;
    });

    (transactions || []).forEach(function (tx) {
      const txType = tx.txType || 'expense';
      const amt = tx.amountPaise || 0;
      const src = map[tx.accountId];

      if (txType === 'income') {
        if (src) src.incomePaise += amt;
      } else if (txType === 'transfer') {
        if (src) src.transferOutPaise += amt;
        const dst = tx.toAccountId ? map[tx.toAccountId] : null;
        if (dst) dst.transferInPaise += amt;
      } else {
        if (src) src.expensePaise += amt;
      }
    });

    let totalBalancePaise = 0;
    list.forEach(function (row) {
      row.balancePaise = row.openingPaise + row.incomePaise - row.expensePaise + row.transferInPaise - row.transferOutPaise;
      totalBalancePaise += row.balancePaise;
    });

    return {
      accounts: list,
      totalBalancePaise: totalBalancePaise
    };
  }

  /**
   * Apportions percentages (in 0.1% increments totaling 100.0%) via Hamilton's
   * largest-remainder method using exact integer remainders.
   */
  function allocatePercentages(rows, totalPaise) {
    if (!rows.length || totalPaise <= 0) {
      return rows.map(function () { return 0; });
    }

    const scale = 1000;
    const floors = new Array(rows.length);
    const remainders = new Array(rows.length);
    let allocated = 0;

    for (let i = 0; i < rows.length; i += 1) {
      const scaled = rows[i].amountPaise * scale;
      const f = Math.floor(scaled / totalPaise);
      floors[i] = f;
      remainders[i] = scaled % totalPaise;
      allocated += f;
    }

    const leftover = scale - allocated;
    if (leftover > 0) {
      const order = rows.map(function (_row, idx) { return idx; }).sort(function (a, b) {
        if (remainders[b] !== remainders[a]) {
          return remainders[b] - remainders[a];
        }
        if (rows[b].amountPaise !== rows[a].amountPaise) {
          return rows[b].amountPaise - rows[a].amountPaise;
        }
        return rows[a].category.localeCompare(rows[b].category);
      });
      for (let j = 0; j < leftover; j += 1) {
        floors[order[j]] += 1;
      }
    }

    return floors.map(function (tenths) { return tenths / 10; });
  }

  function diffCalendarDaysInclusive(startISO, endISO) {
    const s = startISO.split('-').map(Number);
    const e = endISO.split('-').map(Number);
    const msPerDay = 86400000;
    const utcStart = Date.UTC(s[0], s[1] - 1, s[2]);
    const utcEnd = Date.UTC(e[0], e[1] - 1, e[2]);
    return Math.max(1, Math.round((utcEnd - utcStart) / msPerDay) + 1);
  }

  function computeSummary(transactions, selectedMonth, budgetPaise, currentMonthStr, todayStr, categoryBudgets) {
    const activeMonth = selectedMonth || 'ALL';
    const refToday = isValidDateStr(todayStr) ? todayStr : getTodayISO();
    const refCurrentMonth = currentMonthStr || refToday.slice(0, 7);
    const catLimits = categoryBudgets || {};

    const periodTxs = activeMonth === 'ALL'
      ? transactions
      : transactions.filter(function (e) { return e.date.slice(0, 7) === activeMonth; });

    const periodExpenses = periodTxs.filter(function (e) { return (e.txType || 'expense') === 'expense'; });
    const periodIncomes = periodTxs.filter(function (e) { return e.txType === 'income'; });
    const periodTransfers = periodTxs.filter(function (e) { return e.txType === 'transfer'; });

    const totalSpentPaise = sumPaise(periodExpenses);
    const totalIncomePaise = sumPaise(periodIncomes);
    const totalTransfersPaise = sumPaise(periodTransfers);
    const netCashflowPaise = totalIncomePaise - totalSpentPaise;

    const budgetTargetMonth = activeMonth === 'ALL' ? refCurrentMonth : activeMonth;
    const budgetMonthExpenses = transactions.filter(function (e) {
      return (e.txType || 'expense') === 'expense' && e.date.slice(0, 7) === budgetTargetMonth;
    });
    const budgetSpentPaise = sumPaise(budgetMonthExpenses);
    const remainingPaise = budgetPaise - budgetSpentPaise;
    const budgetPercent = budgetPaise > 0 ? (budgetSpentPaise / budgetPaise) * 100 : 0;

    let elapsedDays = 0;
    if (activeMonth !== 'ALL') {
      const parts = activeMonth.split('-').map(Number);
      const totalMonthDays = daysInMonth(parts[0], parts[1]);
      if (activeMonth === refCurrentMonth && refToday.slice(0, 7) === activeMonth) {
        elapsedDays = Math.max(1, Math.min(totalMonthDays, Number(refToday.slice(8, 10))));
      } else {
        elapsedDays = totalMonthDays;
      }
    } else if (periodExpenses.length > 0) {
      let minDate = periodExpenses[0].date;
      let maxDate = periodExpenses[0].date;
      for (let i = 1; i < periodExpenses.length; i += 1) {
        if (periodExpenses[i].date < minDate) minDate = periodExpenses[i].date;
        if (periodExpenses[i].date > maxDate) maxDate = periodExpenses[i].date;
      }
      elapsedDays = diffCalendarDaysInclusive(minDate, maxDate);
    }

    const dailyAvgPaise = elapsedDays > 0 ? Math.round(totalSpentPaise / elapsedDays) : 0;

    const byCat = Object.create(null);
    EXPENSE_CATEGORIES.forEach(function (c) {
      byCat[c] = { category: c, amountPaise: 0, count: 0 };
    });

    periodExpenses.forEach(function (e) {
      const key = normalizeCategory('expense', e.category);
      byCat[key].amountPaise += e.amountPaise;
      byCat[key].count += 1;
    });

    // Category spend in budgetTargetMonth for category-wise limits
    const budgetByCat = Object.create(null);
    budgetMonthExpenses.forEach(function (e) {
      const key = normalizeCategory('expense', e.category);
      budgetByCat[key] = (budgetByCat[key] || 0) + e.amountPaise;
    });

    const sortedRows = Object.keys(byCat)
      .map(function (k) { return byCat[k]; })
      .filter(function (row) { return row.amountPaise > 0; })
      .sort(function (a, b) {
        if (b.amountPaise !== a.amountPaise) {
          return b.amountPaise - a.amountPaise;
        }
        return a.category.localeCompare(b.category);
      });

    const allocated = allocatePercentages(sortedRows, totalSpentPaise);
    const categoryTotals = sortedRows.map(function (row, idx) {
      const limitPaise = Number(catLimits[row.category]) || 0;
      const monthCatSpent = budgetByCat[row.category] || 0;
      return {
        category: row.category,
        amountPaise: row.amountPaise,
        count: row.count,
        percent: allocated[idx],
        limitPaise: limitPaise,
        budgetSpentPaise: monthCatSpent,
        budgetPercent: limitPaise > 0 ? (monthCatSpent / limitPaise) * 100 : 0
      };
    });

    return {
      periodCount: periodExpenses.length,
      incomeCount: periodIncomes.length,
      transferCount: periodTransfers.length,
      totalSpentPaise: totalSpentPaise,
      totalIncomePaise: totalIncomePaise,
      totalTransfersPaise: totalTransfersPaise,
      netCashflowPaise: netCashflowPaise,
      elapsedDays: elapsedDays,
      dailyAvgPaise: dailyAvgPaise,
      budgetTargetMonth: budgetTargetMonth,
      budgetSpentPaise: budgetSpentPaise,
      budgetPaise: budgetPaise,
      remainingPaise: remainingPaise,
      budgetPercent: budgetPercent,
      categoryTotals: categoryTotals,
      topCategory: categoryTotals.length > 0 ? categoryTotals[0] : null
    };
  }

  function computeDailyTrend(transactions, selectedMonth, todayStr) {
    const refToday = isValidDateStr(todayStr) ? todayStr : getTodayISO();
    const expensesOnly = transactions.filter(function (e) { return (e.txType || 'expense') === 'expense'; });

    if (selectedMonth && selectedMonth !== 'ALL') {
      const parts = selectedMonth.split('-').map(Number);
      const y = parts[0];
      const m = parts[1];
      const totalDays = daysInMonth(y, m);
      const buckets = [];
      const map = Object.create(null);

      for (let d = 1; d <= totalDays; d += 1) {
        const iso = y + '-' + pad2(m) + '-' + pad2(d);
        const point = { key: iso, label: String(d), fullLabel: formatShortDate(iso), amountPaise: 0 };
        buckets.push(point);
        map[iso] = point;
      }

      expensesOnly.forEach(function (e) {
        if (map[e.date]) {
          map[e.date].amountPaise += e.amountPaise;
        }
      });

      return buckets;
    }

    let endISO = refToday;
    expensesOnly.forEach(function (e) {
      if (e.date > endISO) {
        endISO = e.date;
      }
    });
    const endParts = endISO.split('-').map(Number);
    const endDt = new Date(endParts[0], endParts[1] - 1, endParts[2]);
    const buckets = [];
    const map = Object.create(null);

    for (let i = 29; i >= 0; i -= 1) {
      const dt = new Date(endDt.getFullYear(), endDt.getMonth(), endDt.getDate() - i);
      const iso = dt.getFullYear() + '-' + pad2(dt.getMonth() + 1) + '-' + pad2(dt.getDate());
      const point = {
        key: iso,
        label: pad2(dt.getDate()) + '/' + pad2(dt.getMonth() + 1),
        fullLabel: formatShortDate(iso),
        amountPaise: 0
      };
      buckets.push(point);
      map[iso] = point;
    }

    expensesOnly.forEach(function (e) {
      if (map[e.date]) {
        map[e.date].amountPaise += e.amountPaise;
      }
    });

    return buckets;
  }

  function computeWeeklyTrend(transactions, selectedMonth) {
    const expensesOnly = transactions.filter(function (e) { return (e.txType || 'expense') === 'expense'; });

    if (selectedMonth && selectedMonth !== 'ALL') {
      const parts = selectedMonth.split('-').map(Number);
      const y = parts[0];
      const m = parts[1];
      const totalDays = daysInMonth(y, m);
      const ranges = [
        { start: 1, end: 7, label: 'Wk 1' },
        { start: 8, end: 14, label: 'Wk 2' },
        { start: 15, end: 21, label: 'Wk 3' },
        { start: 22, end: 28, label: 'Wk 4' }
      ];
      if (totalDays > 28) {
        ranges.push({ start: 29, end: totalDays, label: 'Wk 5' });
      }

      const buckets = ranges.map(function (r) {
        return {
          key: selectedMonth + '-' + r.label,
          label: r.label,
          fullLabel: r.label + ' (' + pad2(r.start) + '–' + pad2(r.end) + ' ' + formatMonthLabel(selectedMonth) + ')',
          amountPaise: 0
        };
      });

      expensesOnly.forEach(function (e) {
        if (e.date.slice(0, 7) !== selectedMonth) {
          return;
        }
        const day = Number(e.date.slice(8, 10));
        const idx = Math.min(buckets.length - 1, Math.floor((day - 1) / 7));
        if (idx >= 0) {
          buckets[idx].amountPaise += e.amountPaise;
        }
      });

      return buckets;
    }

    const map = Object.create(null);
    expensesOnly.forEach(function (e) {
      const monthKey = e.date.slice(0, 7);
      if (!map[monthKey]) {
        map[monthKey] = {
          key: monthKey,
          label: formatMonthLabel(monthKey).slice(0, 3) + ' ' + monthKey.slice(2, 4),
          fullLabel: formatMonthLabel(monthKey),
          amountPaise: 0
        };
      }
      map[monthKey].amountPaise += e.amountPaise;
    });

    return Object.keys(map)
      .sort()
      .map(function (k) { return map[k]; });
  }

  function computeNiceAxis(peakPaise) {
    const steps = 4;
    if (!Number.isFinite(peakPaise) || peakPaise <= 0) {
      return { maxPaise: 100000, stepPaise: 25000, steps: steps };
    }
    const rawStepRupees = peakPaise / 100 / steps;
    const mag = Math.pow(10, Math.floor(Math.log10(rawStepRupees)));
    const norm = rawStepRupees / mag;
    let niceNorm;
    if (norm <= 1) niceNorm = 1;
    else if (norm <= 2) niceNorm = 2;
    else if (norm <= 2.5) niceNorm = 2.5;
    else if (norm <= 5) niceNorm = 5;
    else niceNorm = 10;

    const stepPaise = Math.round(niceNorm * mag * 100);
    return {
      maxPaise: stepPaise * steps,
      stepPaise: stepPaise,
      steps: steps
    };
  }

  function escapeCsvCell(val) {
    const str = String(val ?? '');
    if (/[",\n\r]/.test(str)) {
      return '"' + str.replace(/"/g, '""') + '"';
    }
    return str;
  }

  function toCSV(transactions, accountNameMap) {
    const acctMap = accountNameMap || {};
    const header = ['Date', 'Type', 'Category', 'Account', 'To Account', 'Note', 'Amount (INR)'];
    const lines = [header.join(',')];
    sortExpenses(transactions).forEach(function (e) {
      const acctName = acctMap[e.accountId] || e.mode || '';
      const toAcctName = e.toAccountId ? (acctMap[e.toAccountId] || e.toAccountId) : '';
      lines.push([
        escapeCsvCell(e.date),
        escapeCsvCell(e.txType || 'expense'),
        escapeCsvCell(e.category),
        escapeCsvCell(acctName),
        escapeCsvCell(toAcctName),
        escapeCsvCell(e.note),
        escapeCsvCell((e.amountPaise / 100).toFixed(2))
      ].join(','));
    });
    return lines.join('\r\n');
  }

  return {
    EXPENSE_CATEGORIES: EXPENSE_CATEGORIES,
    INCOME_CATEGORIES: INCOME_CATEGORIES,
    CATEGORIES: CATEGORIES,
    TX_TYPES: TX_TYPES,
    ACCOUNT_TYPES: ACCOUNT_TYPES,
    PAYMENT_MODES: PAYMENT_MODES,
    RECURRING_FREQUENCIES: RECURRING_FREQUENCIES,
    DEFAULT_BUDGET_PAISE: DEFAULT_BUDGET_PAISE,
    MAX_AMOUNT_PAISE: MAX_AMOUNT_PAISE,
    getTodayISO: getTodayISO,
    getCurrentMonthISO: getCurrentMonthISO,
    daysInMonth: daysInMonth,
    isValidDateStr: isValidDateStr,
    toPaise: toPaise,
    toSignedPaise: toSignedPaise,
    formatINR: formatINR,
    formatINRCompact: formatINRCompact,
    formatMonthLabel: formatMonthLabel,
    formatShortDate: formatShortDate,
    makeId: makeId,
    normalizeCategory: normalizeCategory,
    createDefaultAccounts: createDefaultAccounts,
    validateTransactionInput: validateTransactionInput,
    validateExpenseInput: validateExpenseInput,
    advanceRecurringDate: advanceRecurringDate,
    createSampleExpenses: createSampleExpenses,
    sortExpenses: sortExpenses,
    getAvailableMonths: getAvailableMonths,
    filterExpenses: filterExpenses,
    sumPaise: sumPaise,
    computeAccountBalances: computeAccountBalances,
    allocatePercentages: allocatePercentages,
    computeSummary: computeSummary,
    computeDailyTrend: computeDailyTrend,
    computeWeeklyTrend: computeWeeklyTrend,
    computeNiceAxis: computeNiceAxis,
    toCSV: toCSV
  };
});
