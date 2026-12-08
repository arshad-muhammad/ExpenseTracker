import {
  PEMS,
  getSessionUser,
  getUserAccountsMap,
  jsonNoStore,
  mapExpenseRow,
  readBody
} from '../../../../lib/auth.mjs';
import { getReadyPool } from '../../../../lib/db.mjs';

export async function POST(request) {
  const session = await getSessionUser();
  if (!session) return jsonNoStore({ error: 'Sign in required.' }, 401);

  const userId = session.user.id;
  const body = await readBody(request);
  const list = Array.isArray(body.expenses) ? body.expenses : [];
  const { map } = await getUserAccountsMap(userId);
  const fallbackAcc = Object.keys(map)[0] || 'acc_upi';
  const pool = await getReadyPool();

  for (const item of list) {
    if (!item || typeof item.id !== 'string' || item.id.length > 64) continue;
    const txType = PEMS.TX_TYPES.includes(item.txType) ? item.txType : 'expense';
    const accountId = map[item.accountId] ? item.accountId : fallbackAcc;
    const toAccountId = txType === 'transfer' && map[item.toAccountId] ? item.toAccountId : null;
    const validated = PEMS.validateTransactionInput({
      txType,
      amount: (Number(item.amountPaise) / 100).toFixed(2),
      category: item.category,
      date: item.date,
      accountId,
      toAccountId,
      mode: item.mode,
      note: item.note
    });
    if (!validated.ok) continue;
    await pool.query(
      `INSERT IGNORE INTO et_expense
       (user_id, id, tx_type, expense_date, category, account_id, to_account_id, mode, note, amount_paise, is_sample, recurring_id, created_at_ms)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        userId,
        item.id,
        validated.value.txType,
        validated.value.date,
        validated.value.category,
        validated.value.accountId,
        validated.value.toAccountId,
        validated.value.mode,
        validated.value.note,
        validated.value.amountPaise,
        item.isSample ? 1 : 0,
        item.recurringId || null,
        Number(item.createdAt) || Date.now()
      ]
    );
  }

  const [rows] = await pool.query(
    `SELECT id, tx_type, expense_date, category, account_id, to_account_id, mode, note, amount_paise, is_sample, recurring_id, created_at_ms
     FROM et_expense WHERE user_id = ? ORDER BY expense_date DESC, created_at_ms DESC, id DESC`,
    [userId]
  );
  return jsonNoStore({ expenses: rows.map(mapExpenseRow) }, 200);
}
