'use client';

import { useState } from 'react';

export default function AuthGate({ hasUsers, initialError, onAuthenticated }) {
  const [mode, setMode] = useState(hasUsers ? 'login' : 'register');
  const [showPassword, setShowPassword] = useState(false);

  const [loginUsername, setLoginUsername] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [loginError, setLoginError] = useState(initialError || '');
  const [userNotFound, setUserNotFound] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const [regUsername, setRegUsername] = useState('');
  const [regDisplayName, setRegDisplayName] = useState('');
  const [regBudget, setRegBudget] = useState('12000');
  const [regPassword, setRegPassword] = useState('');
  const [regError, setRegError] = useState('');

  async function handleLogin(e) {
    e.preventDefault();
    setLoginError('');
    setUserNotFound(false);

    if (!loginUsername.trim() || !loginPassword) {
      setLoginError('Enter your username and password.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: loginUsername, password: loginPassword })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setLoginError(data.error || 'Sign in failed.');
        setUserNotFound(data.code === 'USER_NOT_FOUND');
        return;
      }
      setLoginPassword('');
      await onAuthenticated();
    } catch (err) {
      setLoginError(err?.message || 'Unable to connect.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRegister(e) {
    e.preventDefault();
    setRegError('');

    const trimmedUser = regUsername.trim().toLowerCase();
    if (!/^[a-z0-9._-]{3,32}$/.test(trimmedUser)) {
      setRegError('Username must be 3 to 32 characters (letters, numbers, ., _, -).');
      return;
    }
    if (regPassword.length < 6) {
      setRegError('Password must be at least 6 characters.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/auth/register', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: regUsername,
          displayName: regDisplayName,
          budget: regBudget,
          password: regPassword
        })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setRegError(data.error || 'Could not create profile.');
        return;
      }
      setRegPassword('');
      await onAuthenticated();
    } catch (err) {
      setRegError(err?.message || 'Unable to connect.');
    } finally {
      setSubmitting(false);
    }
  }

  function switchToCreateWithUsername() {
    const u = loginUsername.trim();
    setMode('register');
    setRegError('');
    setShowPassword(false);
    if (u) {
      setRegUsername(u);
      setRegDisplayName(u);
    }
  }

  const isLogin = mode === 'login';

  return (
    <main className="desk auth-desk" id="main">
      <div className="container auth-grid">
        <div className="auth-intro">
          <div className="brand">
            <span className="brand__mark" aria-hidden="true">₹</span>
            <span className="brand__title">MySpend</span>
          </div>

          <h1 className="auth-headline">Every rupee, accounted for.</h1>
          <p className="lead auth-lede">
            Track daily spending, income, multiple accounts, category limits, and recurring bills in one private ledger.
          </p>

          <dl className="auth-facts">
            <div className="auth-fact">
              <dt className="auth-fact__term">Accounts and transfers</dt>
              <dd className="auth-fact__desc">Live balances across cash, bank, UPI, and credit cards.</dd>
            </div>
            <div className="auth-fact">
              <dt className="auth-fact__term">Exact monthly limits</dt>
              <dd className="auth-fact__desc">Overall and category caps calculated in integer paise.</dd>
            </div>
            <div className="auth-fact">
              <dt className="auth-fact__term">Recurring schedules</dt>
              <dd className="auth-fact__desc">Rent, EMIs, and subscriptions posted automatically when due.</dd>
            </div>
          </dl>
        </div>

        <section className="stock auth-card" aria-label="Account access">
          <div className="auth-head">
            <h2 className="auth-title">
              {isLogin ? 'Sign in to your ledger' : 'Create your profile'}
            </h2>
            <p className="auth-sub">
              {isLogin
                ? 'Enter your profile credentials to continue.'
                : hasUsers
                  ? 'Set up a separate profile with its own accounts and budgets.'
                  : 'Create the first profile in your database to begin.'}
            </p>
          </div>

          <div className="seg seg--two auth-tabs" role="tablist" aria-label="Authentication mode">
            <div className="seg__item">
              <button
                className="seg__label"
                type="button"
                role="tab"
                aria-selected={isLogin}
                tabIndex={isLogin ? 0 : -1}
                onClick={() => {
                  setMode('login');
                  setLoginError('');
                  setUserNotFound(false);
                  setShowPassword(false);
                }}
              >
                Sign in
              </button>
            </div>
            <div className="seg__item">
              <button
                className="seg__label"
                type="button"
                role="tab"
                aria-selected={!isLogin}
                tabIndex={!isLogin ? 0 : -1}
                onClick={() => {
                  setMode('register');
                  setRegError('');
                  setShowPassword(false);
                }}
              >
                Create profile
              </button>
            </div>
          </div>

          {isLogin ? (
            <form className="auth-form" onSubmit={handleLogin} noValidate>
              <div className="field">
                <label className="field__label" htmlFor="login-username">Username</label>
                <input
                  className="input"
                  id="login-username"
                  name="username"
                  type="text"
                  autoComplete="username"
                  autoCapitalize="none"
                  autoCorrect="off"
                  placeholder="yourname"
                  value={loginUsername}
                  onChange={(e) => setLoginUsername(e.target.value)}
                  aria-required="true"
                  required
                />
              </div>

              <div className="field">
                <label className="field__label" htmlFor="login-password">Password</label>
                <div className="password-box">
                  <input
                    className="input"
                    id="login-password"
                    name="password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    placeholder="Enter password"
                    value={loginPassword}
                    onChange={(e) => setLoginPassword(e.target.value)}
                    aria-required="true"
                    required
                  />
                  <button
                    className="password-toggle"
                    type="button"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    onClick={() => setShowPassword((s) => !s)}
                  >
                    {showPassword ? 'Hide' : 'Show'}
                  </button>
                </div>
              </div>

              {loginError && (
                <div className="auth-error" role="alert">
                  <span>{loginError}</span>
                  {userNotFound && (
                    <button className="link-btn" type="button" onClick={switchToCreateWithUsername}>
                      Create profile for &ldquo;{loginUsername.trim()}&rdquo;
                    </button>
                  )}
                </div>
              )}

              <button className="btn btn--ink auth-submit" type="submit" disabled={submitting} aria-busy={submitting || undefined}>
                {submitting ? 'Signing in…' : 'Sign in'}
              </button>
            </form>
          ) : (
            <form className="auth-form" onSubmit={handleRegister} noValidate>
              <div className="field">
                <label className="field__label" htmlFor="reg-username">Username</label>
                <input
                  className="input"
                  id="reg-username"
                  name="username"
                  type="text"
                  autoComplete="username"
                  autoCapitalize="none"
                  autoCorrect="off"
                  placeholder="3 to 32 characters"
                  value={regUsername}
                  onChange={(e) => setRegUsername(e.target.value)}
                  aria-required="true"
                  required
                />
              </div>

              <div className="dialog__grid">
                <div className="field">
                  <label className="field__label" htmlFor="reg-display-name">Display name</label>
                  <input
                    className="input"
                    id="reg-display-name"
                    name="displayName"
                    type="text"
                    autoComplete="name"
                    placeholder="Your name"
                    value={regDisplayName}
                    onChange={(e) => setRegDisplayName(e.target.value)}
                  />
                </div>

                <div className="field">
                  <label className="field__label" htmlFor="reg-budget">Monthly budget (₹)</label>
                  <input
                    className="input input--num"
                    id="reg-budget"
                    name="budget"
                    type="number"
                    step="0.01"
                    min="0.01"
                    inputMode="decimal"
                    value={regBudget}
                    onChange={(e) => setRegBudget(e.target.value)}
                  />
                </div>
              </div>

              <div className="field">
                <label className="field__label" htmlFor="reg-password">Password</label>
                <div className="password-box">
                  <input
                    className="input"
                    id="reg-password"
                    name="password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    placeholder="At least 6 characters"
                    value={regPassword}
                    onChange={(e) => setRegPassword(e.target.value)}
                    aria-required="true"
                    required
                  />
                  <button
                    className="password-toggle"
                    type="button"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    onClick={() => setShowPassword((s) => !s)}
                  >
                    {showPassword ? 'Hide' : 'Show'}
                  </button>
                </div>
              </div>

              {regError && (
                <div className="auth-error" role="alert">
                  <span>{regError}</span>
                </div>
              )}

              <button className="btn btn--ink auth-submit" type="submit" disabled={submitting} aria-busy={submitting || undefined}>
                {submitting ? 'Creating profile…' : 'Create profile'}
              </button>
            </form>
          )}
        </section>
      </div>
    </main>
  );
}
