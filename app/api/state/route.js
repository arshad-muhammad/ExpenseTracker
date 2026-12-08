import { PEMS, fetchFullState, getSessionUser, jsonNoStore } from '../../../lib/auth.mjs';

export const dynamic = 'force-dynamic';

export async function GET(request) {
  const session = await getSessionUser();
  if (!session) {
    return jsonNoStore({ error: 'Sign in required.' }, 401);
  }
  const { searchParams } = new URL(request.url);
  const todayParam = searchParams.get('today');
  const todayStr = PEMS.isValidDateStr(todayParam) ? todayParam : PEMS.getTodayISO();
  const data = await fetchFullState(session.user, todayStr);
  return jsonNoStore(data, 200);
}
