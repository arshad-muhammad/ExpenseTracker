import Link from 'next/link';

export default function NotFound() {
  return (
    <main className="auth-shell">
      <div className="auth-card">
        <div className="auth-head">
          <div className="brand">
            <span className="brand__mark" aria-hidden="true">₹</span>
            <h1 className="brand__title">Page not found</h1>
          </div>
          <p className="auth-sub">The page you requested does not exist.</p>
        </div>
        <Link className="btn btn--primary auth-submit" href="/">
          Back to MySpend
        </Link>
      </div>
    </main>
  );
}
