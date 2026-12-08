import crypto from 'node:crypto';
import {
  PEMS,
  fetchFullState,
  getSessionUser,
  getUserAccountsMap,
  jsonNoStore,
  readBody
} from '../../../lib/auth.mjs';
import { getReadyPool } from '../../../lib/db.mjs';

export async function POST(request) {
  const session = await getSessionUser();
  if (!session) return jsonNoStore({ error: 'Sign in required.' }, 401);

  const body = await readBody(request);
  const userId = session.user.id;
  const txType = body.txType === 'income' ? 'income' : 'expense';
  const frequency = PEMS.RECURRING_FREQUENCIES.includes(body.frequency) ? body.frequency : 'monthly';
  const nextDate = String(body.nextDate ?? '').trim();
  const { map } = await getUserAccountsMap(userId);
  const accountId = map[body.accountId] ? body.accountId : Object.keys(map)[0];

  const check = PEMS.validateTransactionInput({
    txType,
    amount: body.amount,
    category: body.category,
    date: nextDate,
    accountId,
    note: body.note
  });
  if (!check.ok) {
    const firstErr = Object.values(check.errors)[0] || 'Invalid recurring rule.';
    return jsonNoStore({ error: firstErr, errors: check.errors }, 400);
  }

  const id = 'rec_' + crypto.randomBytes(6).toString('hex');
  const anchorDay = Number(check.value.date.slice(8, 10));
  const createdAt = Date.now();
  const pool = await getReadyPool();

  await pool.query(
    `INSERT INTO et_recurring
     (user_id, id, tx_type, category, account_id, note, amount_paise, frequency, next_date, anchor_day, active, created_at_ms)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`,
    [
      userId,
      id,
      check.value.txType,
      check.value.category,
      check.value.accountId,
      check.value.note,
      check.value.amountPaise,
      frequency,
      check.value.date,
      anchorDay,
      createdAt
    ]
  );

  const todayStr = PEMS.isValidDateStr(body.today) ? body.today : PEMS.getTodayISO();
  const fullState = await fetchFullState(session.user, todayStr);
  return jsonNoStore(fullState, 201);
}
