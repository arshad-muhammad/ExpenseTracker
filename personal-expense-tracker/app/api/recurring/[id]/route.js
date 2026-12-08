import { getSessionUser, jsonNoStore, readBody } from '../../../../lib/auth.mjs';
import { getReadyPool } from '../../../../lib/db.mjs';

export async function PUT(request, context) {
  const session = await getSessionUser();
  if (!session) return jsonNoStore({ error: 'Sign in required.' }, 401);

  const { id } = await context.params;
  const ruleId = decodeURIComponent(id);
  const body = await readBody(request);
  const active = body.active ? 1 : 0;

  const pool = await getReadyPool();
  const [upd] = await pool.query(
    'UPDATE et_recurring SET active = ? WHERE user_id = ? AND id = ?',
    [active, session.user.id, ruleId]
  );
  if (upd.affectedRows === 0) {
    return jsonNoStore({ error: 'Recurring item not found.' }, 404);
  }
  return jsonNoStore({ ok: true, active: Boolean(active) }, 200);
}

export async function DELETE(_request, context) {
  const session = await getSessionUser();
  if (!session) return jsonNoStore({ error: 'Sign in required.' }, 401);

  const { id } = await context.params;
  const ruleId = decodeURIComponent(id);
  const pool = await getReadyPool();
  const [del] = await pool.query('DELETE FROM et_recurring WHERE user_id = ? AND id = ?', [session.user.id, ruleId]);
  if (del.affectedRows === 0) {
    return jsonNoStore({ error: 'Recurring item not found.' }, 404);
  }
  return jsonNoStore({ ok: true }, 200);
}
