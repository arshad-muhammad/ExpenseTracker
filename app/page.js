import { PEMS, fetchFullState, getSessionUser, hasAnyUsers } from '../lib/auth.mjs';
import ExpenseTrackerApp from '../components/ExpenseTrackerApp';

export const dynamic = 'force-dynamic';

export default async function HomePage() {
  let initialAuth = { authenticated: false, user: null, hasUsers: false };
  let initialState = null;

  try {
    const session = await getSessionUser();
    if (session) {
      initialAuth = { authenticated: true, user: session.user, hasUsers: true };
      initialState = await fetchFullState(session.user, PEMS.getTodayISO());
    } else {
      const exists = await hasAnyUsers();
      initialAuth = { authenticated: false, user: null, hasUsers: exists };
    }
  } catch (err) {
    initialAuth = {
      authenticated: false,
      user: null,
      hasUsers: true,
      serverError: err?.message || 'Unable to connect to database.'
    };
  }

  return <ExpenseTrackerApp initialAuth={initialAuth} initialState={initialState} />;
}
