import crypto from 'node:crypto';
import { PEMS, getSessionUser, jsonNoStore, readBody } from '../../../lib/auth.mjs';
import { getReadyPool } from '../../../lib/db.mjs';

export async function POST(request) {
  const session = await getSessionUser();
  if (!session) return jsonNoStore({ error: 'Sign in required.' }, 401);

  const body = await readBody(request);
  const name = String(body.name ?? '').trim().replace(/\s+/g, ' ');
  const accountType = PEMS.ACCOUNT_TYPES.includes(body.accountType) ? body.accountType : 'Bank';
  const openingPaise = body.openingAmount !== undefined && String(body.openingAmount).trim() !== ''
    ? PEMS.toSignedPaise(body.openingAmount)
    : (Number.isSafeInteger(body.openingPaise) ? body.openingPaise : 0);

  if (!name || name.length > 48) {
    return jsonNoStore({ error: 'Enter an account name (1–48 characters).' }, 400);
  }
  if (openingPaise === null) {
    return jsonNoStore({ error: 'Enter a valid opening balance (max 2 decimals).' }, 400);
  }

  const account = {
    id: 'acc_' + crypto.randomBytes(6).toString('hex'),
    name,
    accountType,
    openingPaise,
    createdAt: Date.now()
  };

  const pool = await getReadyPool();
  await pool.query(
    `INSERT INTO et_account (user_id, id, name, account_type, opening_paise, created_at_ms)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [session.user.id, account.id, account.name, account.accountType, account.openingPaise, account.createdAt]
  );

  return jsonNoStore({ account }, 201);
}
