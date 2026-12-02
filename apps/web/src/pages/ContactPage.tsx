import { Link } from 'react-router-dom'
import { api, useApi } from '@trueglaz/core'
import './LegalPages.css'

/**
 * Contact us (TG-222): how to reach TrueGlaz, nothing to fill in. Every detail
 * comes from Admin → Settings → Company, so it is edited in one place and
 * matches what is printed on every invoice.
 */
export function ContactPage() {
  const meta = useApi(() => api.meta(), [])
  const s = meta.data?.support
  const phoneHref = s?.phone ? `tel:${s.phone.replace(/\s/g, '')}` : null
  const company = s?.legalName ?? s?.name
  const nothing = !meta.loading && !s?.email && !s?.phone && !s?.address

  return (
    <article className="legal">
      <header className="legal__head">
        <h1>Contact us</h1>
        <p className="legal__lede">
          Questions about an order, a return, selling your gear or your account. Reach us by email or phone.
        </p>
      </header>

      {meta.loading && !s && <p className="tg-muted">Loading…</p>}
      {nothing && <p className="tg-muted">Our contact details will appear here shortly.</p>}

      <div className="reach">
        {s?.email && (
          <a className="tg-card reach__card" href={`mailto:${s.email}`}>
            <span className="reach__label">Email</span>
            <strong className="reach__value">{s.email}</strong>
            <span className="reach__hint">Include your order number if you have one.</span>
          </a>
        )}
        {s?.phone && phoneHref && (
          <a className="tg-card reach__card" href={phoneHref}>
            <span className="reach__label">Phone</span>
            <strong className="reach__value">{s.phone}</strong>
            <span className="reach__hint">Tap to call.</span>
          </a>
        )}
        {s?.address && (
          <div className="tg-card reach__card">
            <span className="reach__label">Registered address</span>
            <address className="reach__value reach__address">
              {company && <>{company}<br /></>}
              {s.address}
            </address>
          </div>
        )}
        {(company || s?.gstin || s?.website) && (
          <div className="tg-card reach__card">
            <span className="reach__label">Company</span>
            <dl className="reach__facts">
              {company && <div><dt>Name</dt><dd>{company}</dd></div>}
              {s?.gstin && <div><dt>GSTIN</dt><dd className="tg-mono">{s.gstin}</dd></div>}
              {s?.website && <div><dt>Website</dt><dd><a href={s.website}>{s.website.replace(/^https?:\/\//, '')}</a></dd></div>}
            </dl>
          </div>
        )}
      </div>

      <section className="legal__section">
        <h2>Quicker routes</h2>
        <ul>
          <li>To cancel an order or return an item, use <Link to="/orders">your orders</Link>; see our <Link to="/refund-policy">returns and refund policy</Link>.</li>
          <li>Selling with us? Your items, price approvals and payouts are all in <Link to="/sell">your selling dashboard</Link>.</li>
          <li>Complaints are handled as described under <Link to="/terms#grievances">Grievances</Link> in our terms.</li>
        </ul>
      </section>
    </article>
  )
}
