import {
  PEMS,
  accountTypeToMode,
  fetchFullState,
  getSessionUser,
  getUserAccountsMap,
  jsonNoStore,
  readBody
} from '../../../../../lib/auth.mjs';
import { getReadyPool } from '../../../../../lib/db.mjs';

export async function POST(request, context) {
  const session = await getSessionUser();
  if (!session) return jsonNoStore({ error: 'Sign in required.' }, 401);

  const { id } = await context.params;
  const ruleId = decodeURIComponent(id);
  const userId = session.user.id;
  const pool = await getReadyPool();

  const [rows] = await pool.query(
    'SELECT * FROM et_recurring WHERE user_id = ? AND id = ? LIMIT 1',
    [userId, ruleId]
  );
  if (!rows.length) {
    return jsonNoStore({ error: 'Recurring item not found.' }, 404);
  }

  const rule = rows[0];
  const { map } = await getUserAccountsMap(userId);
  const acct = map[rule.account_id];
  const mode = accountTypeToMode(acct ? acct.accountType : 'UPI');
  const txId = PEMS.makeId();
  const body = await readBody(request);
  const postDate = PEMS.isValidDateStr(body.date) ? body.date : rule.next_date;

  await pool.query(
    `INSERT INTO et_expense
     (user_id, id, tx_type, expense_date, category, account_id, to_account_id, mode, note, amount_paise, is_sample, recurring_id, created_at_ms)
     VALUES (?, ?, ?, ?, ?, ?, NULL, ?, ?, ?, 0, ?, ?)`,
    [
      userId,
      txId,
      rule.tx_type,
      postDate,
      rule.category,
      rule.account_id,
      mode,
      rule.note,
      Number(rule.amount_paise),
      rule.id,
      Date.now()
    ]
  );

  const nextDate = PEMS.advanceRecurringDate(rule.next_date, rule.frequency, Number(rule.anchor_day));
  await pool.query('UPDATE et_recurring SET next_date = ? WHERE user_id = ? AND id = ?', [nextDate, userId, rule.id]);

  const fullState = await fetchFullState(session.user, null);
  return jsonNoStore(fullState, 200);
}
