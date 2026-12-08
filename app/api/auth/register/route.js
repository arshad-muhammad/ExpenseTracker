import {
  PEMS,
  createSessionToken,
  ensureUserAccounts,
  hashPassword,
  isValidUsername,
  jsonNoStore,
  normalizeUsername,
  readBody,
  setSessionCookie
} from '../../../../lib/auth.mjs';
import { getReadyPool } from '../../../../lib/db.mjs';

export async function POST(request) {
  const body = await readBody(request);
  const username = normalizeUsername(body.username);
  const displayName = String(body.displayName ?? '').trim().replace(/\s+/g, ' ') || username;
  const password = String(body.password ?? '');
  let budgetPaise = PEMS.DEFAULT_BUDGET_PAISE;

  if (!isValidUsername(username)) {
    return jsonNoStore({ error: 'Username must be 3–32 characters (letters, numbers, ., _, -).' }, 400);
  }
  if (displayName.length > 60) {
    return jsonNoStore({ error: 'Display name must be within 60 characters.' }, 400);
  }
  if (password.length < 6 || password.length > 128) {
    return jsonNoStore({ error: 'Password must be between 6 and 128 characters.' }, 400);
  }
  if (body.budget !== undefined && body.budget !== null && String(body.budget).trim() !== '') {
    const parsedBudget = PEMS.toPaise(body.budget);
    if (parsedBudget === null) {
      return jsonNoStore({ error: 'Enter a valid monthly budget greater than zero.' }, 400);
    }
    budgetPaise = parsedBudget;
  }

  const pool = await getReadyPool();
  const [existing] = await pool.query('SELECT id FROM et_user WHERE username = ? LIMIT 1', [username]);
  if (existing.length > 0) {
    return jsonNoStore({ error: 'That username is already taken. Sign in instead.' }, 409);
  }

  const passwordHash = hashPassword(password);
  const [result] = await pool.query(
    'INSERT INTO et_user (username, display_name, password_hash, monthly_budget_paise) VALUES (?, ?, ?, ?)',
    [username, displayName, passwordHash, budgetPaise]
  );

  const userId = Number(result.insertId);
  await ensureUserAccounts(userId);
  const token = await createSessionToken(userId);
  const res = jsonNoStore({ user: { id: userId, username, displayName, budgetPaise } }, 201);
  return setSessionCookie(res, request, token);
}
