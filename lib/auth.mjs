import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { getReadyPool } from './db.mjs';

const require = createRequire(import.meta.url);
export const PEMS = require('./data.js');

export const SESSION_COOKIE = 'et_sid';
export const SESSION_DAYS = 30;
export const SESSION_MAX_AGE = SESSION_DAYS * 24 * 60 * 60;

export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return 'scrypt:' + salt + ':' + derived;
}

export function verifyPassword(password, stored) {
  if (typeof stored !== 'string' || !stored.startsWith('scrypt:')) {
    return false;
  }
  const parts = stored.split(':');
  if (parts.length !== 3) return false;
  const salt = parts[1];
  const expected = Buffer.from(parts[2], 'hex');
  const actual = crypto.scryptSync(password, salt, 64);
  if (expected.length !== actual.length) return false;
  return crypto.timingSafeEqual(expected, actual);
}

export function sha256(str) {
  return crypto.createHash('sha256').update(str).digest('hex');
}

export function normalizeUsername(raw) {
  return String(raw ?? '').trim().toLowerCase();
}

export function isValidUsername(username) {
  return /^[a-z0-9._-]{3,32}$/.test(username);
}

export function mapUserRow(row) {
  return {
    id: Number(row.id),
    username: row.username,
    displayName: row.display_name,
    budgetPaise: Number(row.monthly_budget_paise)
  };
}

export function mapExpenseRow(row) {
  return {
    id: row.id,
    txType: row.tx_type || 'expense',
    date: row.expense_date,
    category: PEMS.normalizeCategory(row.tx_type || 'expense', row.category),
    accountId: row.account_id || 'acc_upi',
    toAccountId: row.to_account_id || null,
    mode: row.mode,
    note: row.note,
    amountPaise: Number(row.amount_paise),
    isSample: Boolean(row.is_sample),
    recurringId: row.recurring_id || null,
    createdAt: Number(row.created_at_ms)
  };
}

export function mapAccountRow(row) {
  return {
    id: row.id,
    name: row.name,
    accountType: row.account_type,
    openingPaise: Number(row.opening_paise),
    createdAt: Number(row.created_at_ms)
  };
}

export function mapRecurringRow(row) {
  return {
    id: row.id,
    txType: row.tx_type || 'expense',
    category: PEMS.normalizeCategory(row.tx_type || 'expense', row.category),
    accountId: row.account_id,
    note: row.note,
    amountPaise: Number(row.amount_paise),
    frequency: row.frequency,
    nextDate: row.next_date,
    anchorDay: Number(row.anchor_day),
    active: Boolean(row.active),
    createdAt: Number(row.created_at_ms)
  };
}

export function accountTypeToMode(accountType) {
  if (accountType === 'Cash') return 'Cash';
  if (accountType === 'Card') return 'Card';
  return 'UPI';
}

export async function getSessionUser() {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE)?.value;
  if (!token) return null;

  const pool = await getReadyPool();
  const tokenHash = sha256(token);
  const [rows] = await pool.query(
    `SELECT u.id, u.username, u.display_name, u.monthly_budget_paise
     FROM et_session s
     JOIN et_user u ON u.id = s.user_id
     WHERE s.token_hash = ? AND s.expires_at > NOW()
     LIMIT 1`,
    [tokenHash]
  );
  if (!rows.length) return null;
  return { user: mapUserRow(rows[0]), tokenHash };
}

export async function hasAnyUsers() {
  const pool = await getReadyPool();
  const [rows] = await pool.query('SELECT EXISTS(SELECT 1 FROM et_user) AS has_users');
  return Boolean(rows[0] && rows[0].has_users);
}

export async function createSessionToken(userId) {
  const pool = await getReadyPool();
  const token = crypto.randomBytes(32).toString('hex');
  const tokenHash = sha256(token);
  await pool.query(
    'INSERT INTO et_session (token_hash, user_id, expires_at) VALUES (?, ?, DATE_ADD(NOW(), INTERVAL ? DAY))',
    [tokenHash, userId, SESSION_DAYS]
  );
  return token;
}

export function setSessionCookie(response, request, token) {
  const proto = request.headers.get('x-forwarded-proto');
  const isSecure = proto === 'https';
  response.cookies.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    maxAge: SESSION_MAX_AGE,
    secure: isSecure
  });
  return response;
}

export function clearSessionCookie(response) {
  response.cookies.set(SESSION_COOKIE, '', {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    maxAge: 0
  });
  return response;
}

export async function ensureUserAccounts(userId) {
  const pool = await getReadyPool();
  const [rows] = await pool.query('SELECT id FROM et_account WHERE user_id = ? LIMIT 1', [userId]);
  if (rows.length > 0) return;
  const defaults = PEMS.createDefaultAccounts();
  for (const acc of defaults) {
    await pool.query(
      `INSERT IGNORE INTO et_account (user_id, id, name, account_type, opening_paise, created_at_ms)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [userId, acc.id, acc.name, acc.accountType, acc.openingPaise, acc.createdAt]
    );
  }
}

export async function getUserAccountsMap(userId) {
  await ensureUserAccounts(userId);
  const pool = await getReadyPool();
  const [rows] = await pool.query(
    'SELECT id, name, account_type, opening_paise, created_at_ms FROM et_account WHERE user_id = ? ORDER BY created_at_ms ASC',
    [userId]
  );
  const accounts = rows.map(mapAccountRow);
  const map = Object.create(null);
  for (const a of accounts) map[a.id] = a;
  return { accounts, map };
}

export async function processDueRecurring(userId, todayStr) {
  const pool = await getReadyPool();
  const [dueRows] = await pool.query(
    `SELECT id, tx_type, category, account_id, note, amount_paise, frequency, next_date, anchor_day
     FROM et_recurring
     WHERE user_id = ? AND active = 1 AND next_date <= ?`,
    [userId, todayStr]
  );
  if (!dueRows.length) return;

  const { accounts, map } = await getUserAccountsMap(userId);
  const fallbackAccountId = accounts.length ? accounts[0].id : 'acc_upi';

  for (const rule of dueRows) {
    let nextDate = rule.next_date;
    let count = 0;
    const acctId = map[rule.account_id] ? rule.account_id : fallbackAccountId;
    const mode = accountTypeToMode(map[acctId] ? map[acctId].accountType : 'UPI');

    while (nextDate <= todayStr && count < 24) {
      const txId = 'rec_' + rule.id + '_' + nextDate;
      await pool.query(
        `INSERT IGNORE INTO et_expense
         (user_id, id, tx_type, expense_date, category, account_id, to_account_id, mode, note, amount_paise, is_sample, recurring_id, created_at_ms)
         VALUES (?, ?, ?, ?, ?, ?, NULL, ?, ?, ?, 0, ?, ?)`,
        [
          userId,
          txId,
          rule.tx_type,
          nextDate,
          rule.category,
          acctId,
          mode,
          rule.note,
          Number(rule.amount_paise),
          rule.id,
          Date.now()
        ]
      );
      nextDate = PEMS.advanceRecurringDate(nextDate, rule.frequency, Number(rule.anchor_day));
      count += 1;
    }

    await pool.query(
      'UPDATE et_recurring SET next_date = ? WHERE user_id = ? AND id = ?',
      [nextDate, userId, rule.id]
    );
  }
}

export async function fetchFullState(user, todayStr) {
  const pool = await getReadyPool();
  await ensureUserAccounts(user.id);
  if (todayStr && PEMS.isValidDateStr(todayStr)) {
    await processDueRecurring(user.id, todayStr);
  }

  const [expenseRows] = await pool.query(
    `SELECT id, tx_type, expense_date, category, account_id, to_account_id, mode, note, amount_paise, is_sample, recurring_id, created_at_ms
     FROM et_expense
     WHERE user_id = ?
     ORDER BY expense_date DESC, created_at_ms DESC, id DESC`,
    [user.id]
  );

  const [accountRows] = await pool.query(
    'SELECT id, name, account_type, opening_paise, created_at_ms FROM et_account WHERE user_id = ? ORDER BY created_at_ms ASC',
    [user.id]
  );

  const [catBudgetRows] = await pool.query(
    'SELECT category, limit_paise FROM et_category_budget WHERE user_id = ?',
    [user.id]
  );

  const [recurringRows] = await pool.query(
    `SELECT id, tx_type, category, account_id, note, amount_paise, frequency, next_date, anchor_day, active, created_at_ms
     FROM et_recurring
     WHERE user_id = ?
     ORDER BY active DESC, next_date ASC, created_at_ms DESC`,
    [user.id]
  );

  const categoryBudgets = {};
  for (const row of catBudgetRows) {
    categoryBudgets[row.category] = Number(row.limit_paise);
  }

  return {
    user,
    budgetPaise: user.budgetPaise,
    accounts: accountRows.map(mapAccountRow),
    expenses: expenseRows.map(mapExpenseRow),
    categoryBudgets,
    recurring: recurringRows.map(mapRecurringRow)
  };
}

export function jsonNoStore(data, status = 200) {
  return NextResponse.json(data, {
    status,
    headers: { 'Cache-Control': 'no-store' }
  });
}

export async function readBody(request) {
  try {
    return await request.json();
  } catch {
    return {};
  }
}
