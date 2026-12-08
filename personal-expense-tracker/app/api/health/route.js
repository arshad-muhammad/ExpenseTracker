import { getReadyPool } from '../../../lib/db.mjs';
import { hasAnyUsers, jsonNoStore } from '../../../lib/auth.mjs';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const pool = await getReadyPool();
    await pool.query('SELECT 1');
    const hasUsers = await hasAnyUsers();
    return jsonNoStore({ ok: true, hasUsers });
  } catch (err) {
    return jsonNoStore({ ok: false, error: err?.message || 'Database error' }, 500);
  }
}
