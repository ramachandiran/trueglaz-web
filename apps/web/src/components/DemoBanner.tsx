import { isDemoMode } from '../state/demo'
import './DemoBanner.css'

/**
 * A persistent "this is a demo" strip, shown on every page — public and
 * signed-in — on a demo deployment (P0 #1). It is deliberately not dismissible
 * and not sticky: it sits at the very top of the document so it is present on
 * every screen without fighting the shells' own sticky headers.
 *
 * It is paired with a server-side block: on the demo host the API refuses real
 * checkout, payout, refund and bank-detail writes, so the words here match what
 * the system actually does.
 */
export function DemoBanner() {
  if (!isDemoMode()) return null
  return (
    <div className="demo-banner" role="status">
      <span className="demo-banner__dot" aria-hidden="true" />
      <span className="demo-banner__text">
        <strong>Demo</strong> — not a real shop. Listings, prices and orders are sample data;
        no real payments, payouts, refunds or bank details are processed.
      </span>
    </div>
  )
}
