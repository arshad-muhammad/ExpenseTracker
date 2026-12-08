import {
  PEMS,
  accountTypeToMode,
  getSessionUser,
  getUserAccountsMap,
  jsonNoStore,
  readBody
} from '../../../lib/auth.mjs';
import { getReadyPool } from '../../../lib/db.mjs';

export async function POST(request) {
  const session = await getSessionUser();
  if (!session) return jsonNoStore({ error: 'Sign in required.' }, 401);

  const userId = session.user.id;
  const body = await readBody(request);
  const { map } = await getUserAccountsMap(userId);
  const accountId = map[body.accountId] ? body.accountId : Object.keys(map)[0];
  const toAccountId = body.txType === 'transfer' ? body.toAccountId : null;

  if (body.txType === 'transfer' && (!toAccountId || !map[toAccountId])) {
    return jsonNoStore({ error: 'Choose a valid destination account.' }, 400);
  }

  const result = PEMS.validateTransactionInput(Object.assign({}, body, { accountId, toAccountId }));
  if (!result.ok) {
    const firstErr = Object.values(result.errors)[0] || 'Invalid transaction data.';
    return jsonNoStore({ error: firstErr, errors: result.errors }, 400);
  }

  const mode = accountTypeToMode(map[result.value.accountId]?.accountType || result.value.mode);
  const entry = {
    id: PEMS.makeId(),
    txType: result.value.txType,
    date: result.value.date,
    category: result.value.category,
    accountId: result.value.accountId,
    toAccountId: result.value.toAccountId,
    mode,
    note: result.value.note,
    amountPaise: result.value.amountPaise,
    isSample: false,
    recurringId: null,
    createdAt: Date.now()
  };

  const pool = await getReadyPool();
  await pool.query(
    `INSERT INTO et_expense
     (user_id, id, tx_type, expense_date, category, account_id, to_account_id, mode, note, amount_paise, is_sample, recurring_id, created_at_ms)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, NULL, ?)`,
    [
      userId,
      entry.id,
      entry.txType,
      entry.date,
      entry.category,
      entry.accountId,
      entry.toAccountId,
      entry.mode,
      entry.note,
      entry.amountPaise,
      entry.createdAt
    ]
  );

  return jsonNoStore({ expense: entry }, 201);
}
