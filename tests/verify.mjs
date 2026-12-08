import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const PEMS = require('../lib/data.js');

// 1. Exact date, leap-year, and decimal-to-paise parsing
assert.equal(PEMS.isValidDateStr('2026-12-08'), true);
assert.equal(PEMS.isValidDateStr('2024-02-29'), true);
assert.equal(PEMS.isValidDateStr('2026-02-29'), false);
assert.equal(PEMS.isValidDateStr('2026-13-01'), false);
assert.equal(PEMS.daysInMonth(2024, 2), 29);
assert.equal(PEMS.daysInMonth(2026, 2), 28);

assert.equal(PEMS.toPaise('250.55'), 25055);
assert.equal(PEMS.toPaise('19.99'), 1999);
assert.equal(PEMS.toPaise('1.5'), 150);
assert.equal(PEMS.toPaise('.50'), 50);
assert.equal(PEMS.toPaise('10.123'), null);
assert.equal(PEMS.toPaise('0'), null);
assert.equal(PEMS.toPaise('-10'), null);
assert.equal(PEMS.toPaise('abc'), null);
assert.equal(PEMS.toSignedPaise('-500.25'), -50025);
assert.equal(PEMS.toSignedPaise('0'), 0);

// 2. Transaction validation (Expense, Income, Transfer)
const invalidZero = PEMS.validateExpenseInput({
  amount: '0',
  category: 'Food',
  date: '2026-12-08',
  mode: 'UPI',
  note: 'Lunch'
});
assert.equal(invalidZero.ok, false);
assert.ok(invalidZero.errors.amount);

const invalidSameTransfer = PEMS.validateTransactionInput({
  txType: 'transfer',
  amount: '500',
  date: '2026-12-08',
  accountId: 'acc_bank',
  toAccountId: 'acc_bank',
  note: ''
});
assert.equal(invalidSameTransfer.ok, false);
assert.ok(invalidSameTransfer.errors.toAccountId);

const validTransfer = PEMS.validateTransactionInput({
  txType: 'transfer',
  amount: '500.00',
  date: '2026-12-08',
  accountId: 'acc_bank',
  toAccountId: 'acc_upi',
  note: ''
});
assert.equal(validTransfer.ok, true);
assert.equal(validTransfer.value.category, 'Transfer');
assert.equal(validTransfer.value.note, 'Account transfer');

const validIncome = PEMS.validateTransactionInput({
  txType: 'income',
  amount: '35000',
  category: 'Salary',
  date: '2026-12-01',
  accountId: 'acc_bank',
  note: 'December salary'
});
assert.equal(validIncome.ok, true);
assert.equal(validIncome.value.amountPaise, 3500000);

// 3. Exact Hamilton percentage apportionment (always sums strictly to 100.0%)
const equalSplit = PEMS.allocatePercentages(
  [
    { category: 'Bills', amountPaise: 10000 },
    { category: 'Food', amountPaise: 10000 },
    { category: 'Travel', amountPaise: 10000 }
  ],
  30000
);
assert.equal(equalSplit.reduce((acc, p) => acc + Math.round(p * 10), 0), 1000);

// 4. Sample dataset totals, income, cashflow, transfers, & category limits
const sample = PEMS.createSampleExpenses('2026-12-08');
assert.equal(sample.length, 16);

const decSummary = PEMS.computeSummary(
  sample,
  '2026-12',
  1200000,
  '2026-12',
  '2026-12-08',
  { Food: 250000 }
);
assert.equal(decSummary.periodCount, 8);
assert.equal(decSummary.totalSpentPaise, 593900);
assert.equal(decSummary.totalIncomePaise, 3500000);
assert.equal(decSummary.netCashflowPaise, 3500000 - 593900);
assert.equal(decSummary.totalTransfersPaise, 650000);
assert.equal(decSummary.elapsedDays, 8);
assert.equal(decSummary.dailyAvgPaise, Math.round(593900 / 8));
assert.equal(decSummary.remainingPaise, 606100);
assert.equal(decSummary.topCategory.category, 'Food');
assert.equal(decSummary.topCategory.amountPaise, 282000);
assert.equal(decSummary.topCategory.limitPaise, 250000);
assert.ok(decSummary.topCategory.budgetPercent > 100);
assert.equal(decSummary.categoryTotals.reduce((acc, c) => acc + Math.round(c.percent * 10), 0), 1000);

const allSummary = PEMS.computeSummary(sample, 'ALL', 1200000, '2026-12', '2026-12-08');
assert.equal(allSummary.periodCount, 12);
assert.equal(allSummary.totalSpentPaise, 593900 + 421000);
assert.equal(allSummary.totalIncomePaise, 3500000 + 850000);
assert.equal(allSummary.budgetSpentPaise, 593900);
assert.equal(allSummary.remainingPaise, 606100);
assert.equal(allSummary.categoryTotals.reduce((acc, c) => acc + Math.round(c.percent * 10), 0), 1000);

// 5. Account balance accounting invariant (opening + income - expense + transferIn - transferOut)
const accounts = PEMS.createDefaultAccounts();
accounts[1].openingPaise = 100000;
const balReport = PEMS.computeAccountBalances(accounts, sample);
const totalOpening = accounts.reduce((acc, a) => acc + a.openingPaise, 0);
assert.equal(
  balReport.totalBalancePaise,
  totalOpening + allSummary.totalIncomePaise - allSummary.totalSpentPaise
);

// 6. Recurring date advancement (end-of-month & leap-year safe)
assert.equal(PEMS.advanceRecurringDate('2026-12-08', 'weekly'), '2026-12-15');
assert.equal(PEMS.advanceRecurringDate('2026-01-31', 'monthly', 31), '2026-02-28');
assert.equal(PEMS.advanceRecurringDate('2024-01-31', 'monthly', 31), '2024-02-29');
assert.equal(PEMS.advanceRecurringDate('2024-02-29', 'yearly', 29), '2025-02-28');

// 7. Nice Y-axis calculation
[100, 12500, 79900, 240000, 593900, 1234567].forEach((peak) => {
  const axis = PEMS.computeNiceAxis(peak);
  assert.equal(axis.steps, 4);
  assert.equal(axis.maxPaise, axis.stepPaise * axis.steps);
  assert.ok(axis.maxPaise >= peak);
});

// 8. Filtering (txType, accountId, category, search, month)
const filteredFood = PEMS.filterExpenses(sample, {
  month: '2026-12',
  category: 'Food',
  search: 'mess'
});
assert.equal(filteredFood.length, 1);
assert.equal(filteredFood[0].amountPaise, 240000);

const filteredTransfers = PEMS.filterExpenses(sample, {
  month: '2026-12',
  txType: 'transfer'
});
assert.equal(filteredTransfers.length, 2);

const filteredUpiAccount = PEMS.filterExpenses(sample, {
  month: '2026-12',
  accountId: 'acc_upi'
});
assert.equal(filteredUpiAccount.length, 5);

// 9. Daily and weekly/monthly trend totals match expense period sum
const daily = PEMS.computeDailyTrend(sample, '2026-12', '2026-12-08');
assert.equal(daily.length, 31);
assert.equal(PEMS.sumPaise(daily), 593900);

const weekly = PEMS.computeWeeklyTrend(sample, '2026-12');
assert.equal(weekly.length, 5);
assert.equal(PEMS.sumPaise(weekly), 593900);

const allWeekly = PEMS.computeWeeklyTrend(sample, 'ALL');
assert.equal(allWeekly.length, 2);
assert.equal(PEMS.sumPaise(allWeekly), 593900 + 421000);

// 10. CSV escaping
const csv = PEMS.toCSV([
  { txType: 'expense', date: '2026-12-08', category: 'Food', accountId: 'acc_upi', note: 'Tea, snacks "special"', amountPaise: 12550 }
], { acc_upi: 'UPI' });
assert.ok(csv.includes('"Tea, snacks ""special"""'));
assert.ok(csv.includes('125.50'));
assert.ok(csv.includes('UPI'));

// 11. Next.js app & API route files present
[
  '../app/layout.js',
  '../app/page.js',
  '../app/not-found.js',
  '../app/icon.svg',
  '../public/favicon.ico',
  '../app/api/health/route.js',
  '../app/api/auth/me/route.js',
  '../app/api/auth/register/route.js',
  '../app/api/auth/login/route.js',
  '../app/api/auth/logout/route.js',
  '../app/api/state/route.js',
  '../app/api/budget/route.js',
  '../app/api/category-budgets/route.js',
  '../app/api/accounts/route.js',
  '../app/api/accounts/[id]/route.js',
  '../app/api/recurring/route.js',
  '../app/api/recurring/[id]/route.js',
  '../app/api/recurring/[id]/run/route.js',
  '../app/api/expenses/route.js',
  '../app/api/expenses/[id]/route.js',
  '../app/api/expenses/sample/route.js',
  '../app/api/expenses/restore/route.js'
].forEach((rel) => {
  assert.ok(fs.existsSync(new URL(rel, import.meta.url)), `Missing Next.js file: ${rel}`);
});

console.log('All 11 Next.js & domain verification suites passed.');
