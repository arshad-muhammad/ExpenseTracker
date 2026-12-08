import { PEMS, getSessionUser, jsonNoStore, readBody } from '../../../lib/auth.mjs';
import { getReadyPool } from '../../../lib/db.mjs';

export async function PUT(request) {
  const session = await getSessionUser();
  if (!session) return jsonNoStore({ error: 'Sign in required.' }, 401);

  const body = await readBody(request);
  const limits = body.limits || {};
  const pool = await getReadyPool();
  const userId = session.user.id;

  for (const cat of PEMS.EXPENSE_CATEGORIES) {
    const raw = limits[cat];
    if (raw === null || raw === undefined || String(raw).trim() === '' || Number(raw) === 0) {
      await pool.query('DELETE FROM et_category_budget WHERE user_id = ? AND category = ?', [userId, cat]);
      continue;
    }
    const paise = Number.isSafeInteger(raw) && raw > 0 ? raw : PEMS.toPaise(raw);
    if (paise === null) {
      return jsonNoStore({ error: 'Invalid limit for ' + cat + '.' }, 400);
    }
    await pool.query(
      `INSERT INTO et_category_budget (user_id, category, limit_paise)
       VALUES (?, ?, ?)
       ON DUPLICATE KEY UPDATE limit_paise = VALUES(limit_paise)`,
      [userId, cat, paise]
    );
  }

  const [rows] = await pool.query(
    'SELECT category, limit_paise FROM et_category_budget WHERE user_id = ?',
    [userId]
  );
  const categoryBudgets = {};
  for (const row of rows) categoryBudgets[row.category] = Number(row.limit_paise);
  return jsonNoStore({ categoryBudgets }, 200);
}
