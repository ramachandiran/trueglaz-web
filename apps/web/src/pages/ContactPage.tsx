import { api, useApi } from '@trueglaz/core'
import { isDemoMode } from '../state/demo'
import './LegalPages.css'

/**
 * Contact us (TG-222): how to reach TrueGlaz, nothing to fill in. Every detail
 * comes from Admin → Settings → Company, so it is edited in one place and
 * matches what is printed on every invoice.
 *
 * On the demo the Company profile is unset, so the legal identity would be blank
 * -- misleading for a shop that takes money. In demo mode we therefore show
 * clearly-marked placeholders for the Indian-commerce details a real operator
 * must fill in (legal entity, registered address, GSTIN, grievance officer,
 * jurisdiction) before launch; in production the real values from the Company
 * profile show instead, and these placeholders never appear.
 */
export function ContactPage() {
  const meta = useApi(() => api.meta(), [])
  const s = meta.data?.support
  const demo = isDemoMode()
  const ph = (v: string | null | undefined, placeholder: string) => v || (demo ? placeholder : null)
  const company = ph(s?.legalName ?? s?.name, '[LEGAL ENTITY NAME — set in Admin → Company]')
  const address = ph(s?.address, '[Registered address — set in Admin → Company]')
  const gstin = ph(s?.gstin, '[GSTIN — set before launch]')
  const grievance = ph(s?.grievanceOfficerName, '[Grievance Officer name — set before launch]')
  const jurisdiction = demo ? '[Courts of CITY, India — set before launch]' : null
  const nothing = !meta.loading && !demo && !s?.email && !s?.phone && !s?.address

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
          <div className="tg-card reach__card">
            <span className="reach__label">Email</span>
            <strong className="reach__value">{s.email}</strong>
          </div>
        )}
        {s?.phone && (
          <div className="tg-card reach__card">
            <span className="reach__label">Phone</span>
            <strong className="reach__value">{s.phone}</strong>
          </div>
        )}
        {grievance && (
          <div className="tg-card reach__card">
            <span className="reach__label">Grievance Officer</span>
            <strong className="reach__value">{grievance}</strong>
            {s?.grievanceOfficerTitle && <span className="tg-muted">{s.grievanceOfficerTitle}</span>}
            {s?.email && <span className="tg-muted">{s.email}</span>}
          </div>
        )}
        {address && (
          <div className="tg-card reach__card">
            <span className="reach__label">Registered address</span>
            <address className="reach__value reach__address">
              {company && <>{company}<br /></>}
              {address}
            </address>
          </div>
        )}
        {(company || gstin || s?.website || jurisdiction) && (
          <div className="tg-card reach__card">
            <span className="reach__label">Company</span>
            <dl className="reach__facts">
              {company && <div><dt>Name</dt><dd>{company}</dd></div>}
              {gstin && <div><dt>GSTIN</dt><dd className="tg-mono">{gstin}</dd></div>}
              {jurisdiction && <div><dt>Jurisdiction</dt><dd>{jurisdiction}</dd></div>}
              {s?.website && <div><dt>Website</dt><dd>{s.website.replace(/^https?:\/\//, '')}</dd></div>}
            </dl>
          </div>
        )}
      </div>

      <section className="legal__section">
        <h2>Quicker routes</h2>
        <ul>
          <li>To cancel an order or return an item, use My orders; see our Returns and refund policy.</li>
          <li>Selling with us? Your items, price approvals and payouts are all in your selling dashboard.</li>
          <li>Complaints are handled as described under Grievances in our Terms and conditions.</li>
        </ul>
      </section>
    </article>
  )
}
