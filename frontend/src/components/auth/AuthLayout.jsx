import './auth.css';

export default function AuthLayout({ title, subtitle, children, footer }) {
  return (
    <main className="auth-page">
      <section className="auth-card" aria-labelledby="auth-title">
        <header className="auth-header">
          <p className="auth-brand">TenantOS</p>
          <h1 id="auth-title" className="auth-title">
            {title}
          </h1>
          {subtitle && <p className="auth-subtitle">{subtitle}</p>}
        </header>

        {children}

        {footer && <p className="auth-footer">{footer}</p>}
      </section>
    </main>
  );
}