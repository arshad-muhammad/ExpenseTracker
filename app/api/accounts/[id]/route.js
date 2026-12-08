import { PEMS, getSessionUser, jsonNoStore, readBody } from '../../../../lib/auth.mjs';
import { getReadyPool } from '../../../../lib/db.mjs';

export async function PUT(request, context) {
  const session = await getSessionUser();
  if (!session) return jsonNoStore({ error: 'Sign in required.' }, 401);

  const { id } = await context.params;
  const accId = decodeURIComponent(id);
  const body = await readBody(request);
  const name = String(body.name ?? '').trim().replace(/\s+/g, ' ');
  const accountType = PEMS.ACCOUNT_TYPES.includes(body.accountType) ? body.accountType : null;
  const openingPaise = body.openingAmount !== undefined
    ? (String(body.openingAmount).trim() === '' ? 0 : PEMS.toSignedPaise(body.openingAmount))
    : (Number.isSafeInteger(body.openingPaise) ? body.openingPaise : null);

  if (!name || name.length > 48) {
    return jsonNoStore({ error: 'Enter a valid account name.' }, 400);
  }
  if (!accountType) {
    return jsonNoStore({ error: 'Choose a valid account type.' }, 400);
  }
  if (openingPaise === null) {
    return jsonNoStore({ error: 'Enter a valid opening balance.' }, 400);
  }

  const pool = await getReadyPool();
  const [resUpd] = await pool.query(
    'UPDATE et_account SET name = ?, account_type = ?, opening_paise = ? WHERE user_id = ? AND id = ?',
    [name, accountType, openingPaise, session.user.id, accId]
  );
  if (resUpd.affectedRows === 0) {
    return jsonNoStore({ error: 'Account not found.' }, 404);
  }
  return jsonNoStore({ account: { id: accId, name, accountType, openingPaise } }, 200);
}

export async function DELETE(_request, context) {
  const session = await getSessionUser();
  if (!session) return jsonNoStore({ error: 'Sign in required.' }, 401);

  const { id } = await context.params;
  const accId = decodeURIComponent(id);
  const pool = await getReadyPool();
  const userId = session.user.id;

  const [allAcc] = await pool.query('SELECT id FROM et_account WHERE user_id = ?', [userId]);
  if (allAcc.length <= 1) {
    return jsonNoStore({ error: 'Keep at least one account.' }, 409);
  }
  const [used] = await pool.query(
    'SELECT id FROM et_expense WHERE user_id = ? AND (account_id = ? OR to_account_id = ?) LIMIT 1',
    [userId, accId, accId]
  );
  if (used.length > 0) {
    return jsonNoStore({ error: 'Account has transactions. Edit or delete those transactions first.' }, 409);
  }
  const [delRes] = await pool.query('DELETE FROM et_account WHERE user_id = ? AND id = ?', [userId, accId]);
  if (delRes.affectedRows === 0) {
    return jsonNoStore({ error: 'Account not found.' }, 404);
  }
  return jsonNoStore({ ok: true }, 200);
}
