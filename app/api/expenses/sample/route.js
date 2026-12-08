import {
  PEMS,
  ensureUserAccounts,
  getSessionUser,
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
  const todayStr = PEMS.isValidDateStr(body.today) ? body.today : PEMS.getTodayISO();
  await ensureUserAccounts(userId);
  const samples = PEMS.createSampleExpenses(todayStr);
  const pool = await getReadyPool();

  for (const s of samples) {
    await pool.query(
      `INSERT IGNORE INTO et_expense
       (user_id, id, tx_type, expense_date, category, account_id, to_account_id, mode, note, amount_paise, is_sample, recurring_id, created_at_ms)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, NULL, ?)`,
      [
        userId,
        s.id,
        s.txType || 'expense',
        s.date,
        s.category,
        s.accountId,
        s.toAccountId || null,
        s.mode,
        s.note,
        s.amountPaise,
        s.createdAt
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

export async function DELETE() {
  const session = await getSessionUser();
  if (!session) return jsonNoStore({ error: 'Sign in required.' }, 401);

  const pool = await getReadyPool();
  await pool.query('DELETE FROM et_expense WHERE user_id = ? AND is_sample = 1', [session.user.id]);
  return jsonNoStore({ ok: true }, 200);
}
