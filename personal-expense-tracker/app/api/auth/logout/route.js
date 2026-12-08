import { cookies } from 'next/headers';
import {
  SESSION_COOKIE,
  clearSessionCookie,
  jsonNoStore,
  sha256
} from '../../../../lib/auth.mjs';
import { getReadyPool } from '../../../../lib/db.mjs';

export async function POST() {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE)?.value;
  if (token) {
    const pool = await getReadyPool();
    await pool.query('DELETE FROM et_session WHERE token_hash = ?', [sha256(token)]);
  }
  const res = jsonNoStore({ ok: true }, 200);
  return clearSessionCookie(res);
}
