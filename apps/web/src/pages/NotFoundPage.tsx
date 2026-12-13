import { Link, useLocation } from 'react-router-dom'

/**
 * An address the site does not know (TG-314). It used to be swapped silently for the
 * home page, so a person following a stale link never learned it was wrong. The
 * address they typed stays in the bar, and the page title already reads
 * "Page not found" (see usePageTitle).
 */
export function NotFoundPage() {
  const { pathname } = useLocation()
  return (
    <div className="tg-notfound" style={{ maxWidth: 560, margin: '64px auto', padding: '0 16px' }}>
      <h1 style={{ fontSize: 26, margin: '0 0 8px' }}>We could not find that page</h1>
      <p style={{ margin: '0 0 6px' }}>
        The link may be old or mistyped. Nothing at <span className="tg-mono">{pathname}</span>.
      </p>
      <p style={{ margin: '0 0 20px' }} className="tg-muted">Try the shop, or start again from the home page.</p>
      <p style={{ display: 'flex', gap: 12, flexWrap: 'wrap', margin: 0 }}>
        <Link className="tg-button tg-button--primary" to="/catalog">Go to the shop</Link>
        <Link className="tg-button" to="/">Home page</Link>
      </p>
    </div>
  )
}
