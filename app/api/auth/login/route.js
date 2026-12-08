import {
  createSessionToken,
  jsonNoStore,
  mapUserRow,
  normalizeUsername,
  readBody,
  setSessionCookie,
  verifyPassword
} from '../../../../lib/auth.mjs';
import { getReadyPool } from '../../../../lib/db.mjs';

export async function POST(request) {
  const body = await readBody(request);
  const username = normalizeUsername(body.username);
  const password = String(body.password ?? '');

  if (!username || !password) {
    return jsonNoStore({ error: 'Enter both username and password.' }, 400);
  }

  const pool = await getReadyPool();
  const [rows] = await pool.query(
    'SELECT id, username, display_name, password_hash, monthly_budget_paise FROM et_user WHERE username = ? LIMIT 1',
    [username]
  );
  if (!rows.length) {
    return jsonNoStore(
      {
        code: 'USER_NOT_FOUND',
        error: 'No profile found for "' + username + '". Create a profile first.'
      },
      404
    );
  }

  const row = rows[0];
  if (!verifyPassword(password, row.password_hash)) {
    return jsonNoStore({ error: 'Incorrect password.' }, 401);
  }

  const token = await createSessionToken(Number(row.id));
  const res = jsonNoStore({ user: mapUserRow(row) }, 200);
  return setSessionCookie(res, request, token);
}
