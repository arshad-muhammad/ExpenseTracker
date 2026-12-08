import {
  PEMS,
  accountTypeToMode,
  getSessionUser,
  getUserAccountsMap,
  jsonNoStore,
  mapExpenseRow,
  readBody
} from '../../../../lib/auth.mjs';
import { getReadyPool } from '../../../../lib/db.mjs';

export async function PUT(request, context) {
  const session = await getSessionUser();
  if (!session) return jsonNoStore({ error: 'Sign in required.' }, 401);

  const { id: rawId } = await context.params;
  const id = decodeURIComponent(rawId);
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
  const pool = await getReadyPool();

  const [updateRes] = await pool.query(
    `UPDATE et_expense
     SET tx_type = ?, expense_date = ?, category = ?, account_id = ?, to_account_id = ?, mode = ?, note = ?, amount_paise = ?, is_sample = 0
     WHERE user_id = ? AND id = ?`,
    [
      result.value.txType,
      result.value.date,
      result.value.category,
      result.value.accountId,
      result.value.toAccountId,
      mode,
      result.value.note,
      result.value.amountPaise,
      userId,
      id
    ]
  );
  if (updateRes.affectedRows === 0) {
    return jsonNoStore({ error: 'Transaction not found.' }, 404);
  }

  const [rows] = await pool.query(
    `SELECT id, tx_type, expense_date, category, account_id, to_account_id, mode, note, amount_paise, is_sample, recurring_id, created_at_ms
     FROM et_expense WHERE user_id = ? AND id = ? LIMIT 1`,
    [userId, id]
  );
  return jsonNoStore({ expense: mapExpenseRow(rows[0]) }, 200);
}

export async function DELETE(_request, context) {
  const session = await getSessionUser();
  if (!session) return jsonNoStore({ error: 'Sign in required.' }, 401);

  const { id: rawId } = await context.params;
  const id = decodeURIComponent(rawId);
  const pool = await getReadyPool();

  const [delRes] = await pool.query('DELETE FROM et_expense WHERE user_id = ? AND id = ?', [session.user.id, id]);
  if (delRes.affectedRows === 0) {
    return jsonNoStore({ error: 'Transaction not found.' }, 404);
  }
  return jsonNoStore({ ok: true }, 200);
}
