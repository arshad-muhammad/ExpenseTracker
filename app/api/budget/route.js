import { PEMS, getSessionUser, jsonNoStore, readBody } from '../../../lib/auth.mjs';
import { getReadyPool } from '../../../lib/db.mjs';

export async function PUT(request) {
  const session = await getSessionUser();
  if (!session) return jsonNoStore({ error: 'Sign in required.' }, 401);

  const body = await readBody(request);
  const paise = body.budgetPaise !== undefined
    ? (Number.isSafeInteger(body.budgetPaise) && body.budgetPaise > 0 && body.budgetPaise <= PEMS.MAX_AMOUNT_PAISE
        ? body.budgetPaise
        : null)
    : PEMS.toPaise(body.amount);

  if (paise === null) {
    return jsonNoStore({ error: 'Enter a valid budget greater than zero (max 2 decimals).' }, 400);
  }

  const pool = await getReadyPool();
  await pool.query('UPDATE et_user SET monthly_budget_paise = ? WHERE id = ?', [paise, session.user.id]);
  return jsonNoStore({ budgetPaise: paise }, 200);
}
