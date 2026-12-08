import { getSessionUser, hasAnyUsers, jsonNoStore } from '../../../../lib/auth.mjs';

export const dynamic = 'force-dynamic';

export async function GET() {
  const session = await getSessionUser();
  if (session) {
    return jsonNoStore({ authenticated: true, user: session.user, hasUsers: true });
  }
  const hasUsers = await hasAnyUsers();
  return jsonNoStore({ authenticated: false, user: null, hasUsers });
}
