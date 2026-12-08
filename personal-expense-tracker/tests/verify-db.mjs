import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import { ensureSchema, getPool } from '../lib/db.mjs';

const require = createRequire(import.meta.url);
const PEMS = require('../lib/data.js');

const pool = getPool();
await ensureSchema(pool);

const port = 3456;
const baseUrl = `http://127.0.0.1:${port}`;
const nextBin = new URL('../node_modules/next/dist/bin/next', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');

const serverProc = spawn(process.execPath, [nextBin, 'start', '-p', String(port), '-H', '127.0.0.1'], {
  stdio: ['ignore', 'pipe', 'pipe'],
  env: { ...process.env }
});

async function waitForServerReady() {
  for (let i = 0; i < 40; i += 1) {
    try {
      const res = await fetch(baseUrl + '/api/health');
      if (res.ok) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error('Next.js server failed to start within 10s.');
}

const testUsername = 'test_next_' + crypto.randomBytes(4).toString('hex');
let cookie = '';

async function req(path, opts = {}) {
  const headers = Object.assign({}, opts.headers || {});
  if (cookie) headers.Cookie = cookie;
  if (opts.body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await fetch(baseUrl + path, {
    method: opts.method || 'GET',
    headers,
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined
  });
  const setCookie = res.headers.get('set-cookie');
  if (setCookie) {
    cookie = setCookie.split(';')[0];
  }
  const data = await res.json();
  return { status: res.status, data };
}

try {
  await waitForServerReady();

  // 1. Verify HTML page, icon.svg, favicon.ico, and CSS/JS assets return 200 (zero 404s!)
  const pageRes = await fetch(baseUrl + '/');
  assert.equal(pageRes.status, 200);
  const html = await pageRes.text();
  assert.ok(html.includes('MySpend'));

  // Extract all /_next/static asset URLs from SSR HTML and verify every single one returns 200
  const assetMatches = [...html.matchAll(/(?:href|src)="(\/_next\/static\/[^"]+)"/g)].map((m) => m[1]);
  assert.ok(assetMatches.length > 0, 'Expected Next.js static assets in HTML');
  for (const assetPath of assetMatches) {
    const assetRes = await fetch(baseUrl + assetPath);
    assert.equal(assetRes.status, 200, `Asset 404/error: ${assetPath}`);
  }

  const faviconRes = await fetch(baseUrl + '/favicon.ico');
  assert.equal(faviconRes.status, 200, 'favicon.ico should not 404');

  const iconRes = await fetch(baseUrl + '/icon.svg');
  assert.equal(iconRes.status, 200, 'icon.svg should not 404');

  const cottonRes = await fetch(baseUrl + '/cotton.svg');
  assert.equal(cottonRes.status, 200, 'cotton.svg should not 404');

  const feltRes = await fetch(baseUrl + '/felt.svg');
  assert.equal(feltRes.status, 200, 'felt.svg should not 404');

  // 2. Health & Auth checks
  const health = await req('/api/health');
  assert.equal(health.status, 200);
  assert.equal(health.data.ok, true);

  const missingLogin = await req('/api/auth/login', {
    method: 'POST',
    body: { username: testUsername, password: 'secret123' }
  });
  assert.equal(missingLogin.status, 404);
  assert.equal(missingLogin.data.code, 'USER_NOT_FOUND');

  // 3. Register profile & verify 4 default accounts
  const reg = await req('/api/auth/register', {
    method: 'POST',
    body: {
      username: testUsername,
      displayName: 'Next Test',
      budget: '15000',
      password: 'password123'
    }
  });
  assert.equal(reg.status, 201);

  // Authenticated SSR home page should render tracker directly with 200
  const authPageRes = await fetch(baseUrl + '/', { headers: { Cookie: cookie } });
  assert.equal(authPageRes.status, 200);
  const authHtml = await authPageRes.text();
  assert.ok(authHtml.includes('Next Test'));

  const state1 = await req('/api/state?today=2026-12-08');
  assert.equal(state1.status, 200);
  assert.equal(state1.data.accounts.length, 4);

  // 4. Custom account, income, transfer, expense, category limits, recurring
  const newAcc = await req('/api/accounts', {
    method: 'POST',
    body: { name: 'HDFC Savings', accountType: 'Bank', openingAmount: '5000' }
  });
  assert.equal(newAcc.status, 201);
  const customAccId = newAcc.data.account.id;

  const inc = await req('/api/expenses', {
    method: 'POST',
    body: { txType: 'income', amount: '20000', category: 'Salary', date: '2026-12-01', accountId: customAccId, note: 'Salary' }
  });
  assert.equal(inc.status, 201);

  const trf = await req('/api/expenses', {
    method: 'POST',
    body: { txType: 'transfer', amount: '3000', date: '2026-12-02', accountId: customAccId, toAccountId: 'acc_upi', note: 'UPI topup' }
  });
  assert.equal(trf.status, 201);

  const exp = await req('/api/expenses', {
    method: 'POST',
    body: { txType: 'expense', amount: '19.99', category: 'Food', date: '2026-12-08', accountId: 'acc_upi', note: 'Coffee' }
  });
  assert.equal(exp.status, 201);

  const catBud = await req('/api/category-budgets', {
    method: 'PUT',
    body: { limits: { Food: 300000 } }
  });
  assert.equal(catBud.status, 200);

  const recAdd = await req('/api/recurring', {
    method: 'POST',
    body: {
      txType: 'expense',
      amount: '8000',
      note: 'Monthly Rent',
      category: 'Rent',
      accountId: customAccId,
      frequency: 'monthly',
      nextDate: '2026-12-08',
      today: '2026-12-08'
    }
  });
  assert.equal(recAdd.status, 201);
  assert.equal(recAdd.data.expenses.filter((e) => e.note === 'Monthly Rent').length, 1);

  const balances = PEMS.computeAccountBalances(recAdd.data.accounts, recAdd.data.expenses);
  assert.equal(balances.accounts.find((a) => a.id === customAccId).balancePaise, 1400000);
  assert.equal(balances.accounts.find((a) => a.id === 'acc_upi').balancePaise, 298001);

  // 5. Logout & Login
  const logout = await req('/api/auth/logout', { method: 'POST' });
  assert.equal(logout.status, 200);

  const login = await req('/api/auth/login', {
    method: 'POST',
    body: { username: testUsername, password: 'password123' }
  });
  assert.equal(login.status, 200);

  console.log('All Next.js zero-404, SSR, DB & Auth integration suites passed.');
} finally {
  await pool.query('DELETE FROM et_user WHERE username = ?', [testUsername]);
  await pool.end();
  serverProc.kill('SIGTERM');
}
