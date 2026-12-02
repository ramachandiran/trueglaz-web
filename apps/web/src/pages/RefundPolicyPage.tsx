import { Link } from 'react-router-dom'
import { api, money, useApi } from '@trueglaz/core'
import './LegalPages.css'

/** Bump whenever the wording changes. */
const UPDATED = '1 December 2026'

/**
 * Returns and refund policy (TG-222): the buyer's side of Terms A5–A7 as a page
 * of its own, which payment gateways ask a shop to publish. The window and the
 * delivery charge are read from the API, like the Terms, so the two pages and
 * the platform always say the same thing.
 */
export function RefundPolicyPage() {
  const meta = useApi(() => api.meta(), [])
  const s = meta.data?.support
  const hours = meta.data?.returnWindowHours ?? 24
  const shipping = money(meta.data?.shippingMinor ?? 40000)
  const email = s?.email

  return (
    <article className="legal">
      <header className="legal__head">
        <h1>Returns and refund policy</h1>
        <p className="legal__lede">
          How to cancel an order, return an item and get your money back. This policy is part of our{' '}
          <Link to="/terms#buying">Terms of Sale</Link>.
        </p>
        <p className="tg-muted legal__updated">Last updated {UPDATED}</p>
      </header>

      <section className="tg-card legal__glance" aria-labelledby="glance">
        <h2 id="glance">At a glance</h2>
        <dl>
          <div><dt>Cancel</dt><dd>Any time before dispatch, from your orders. Full refund.</dd></div>
          <div><dt>Return</dt><dd>Within <strong>{hours} hours of delivery</strong>, with an unboxing video.</dd></div>
          <div><dt>Refund</dt><dd>The full amount you paid, including the {shipping} delivery charge, to your original payment method.</dd></div>
        </dl>
      </section>

      <section id="cancel" className="legal__section">
        <h2>Cancelling an order</h2>
        <ul>
          <li>Open <Link to="/orders">your orders</Link> and choose <strong>Cancel</strong> on the item, any time before it is dispatched.</li>
          <li>We confirm the cancellation and refund the full amount you paid, including delivery.</li>
          <li>Once the item has been dispatched it can no longer be cancelled. You can return it after delivery instead (see below).</li>
        </ul>
      </section>

      <section id="return" className="legal__section">
        <h2>Returning an item</h2>
        <h3>When</h3>
        <p>
          Within <strong>{hours} hours of delivery</strong>. After that the sale is final and the seller is paid, so we cannot
          accept a return.
        </p>
        <h3>Why</h3>
        <p>You can return an item for any of these reasons:</p>
        <ul>
          <li>It is not as described: the grade, defects, functions or accessories differ from the listing.</li>
          <li>It was damaged in transit.</li>
          <li>It is the wrong item.</li>
          <li>It did not arrive.</li>
          <li>You changed your mind.</li>
        </ul>
        <h3>How</h3>
        <ol>
          <li>Record a video as you open the parcel, showing the sealed package, the item and its accessories.</li>
          <li>Open <Link to="/orders">your orders</Link>, choose <strong>Return this item</strong>, pick the reason and add the video.</li>
          <li>We review your request against the video and the inspection record we made before dispatch, and tell you the decision.</li>
          <li>If we accept it, we arrange the return shipment. Pack the item with everything it came with.</li>
        </ol>
      </section>

      <section id="refund" className="legal__section">
        <h2>Refunds</h2>
        <ul>
          <li><strong>Amount:</strong> the full amount you paid for the order, including the delivery charge.</li>
          <li><strong>Where:</strong> back to the original payment method (card, UPI, net banking or wallet). We cannot refund to a different account.</li>
          <li><strong>When:</strong> for a cancellation, once we confirm it. For a return, once the item is back with us and we have checked it matches its condition at dispatch.</li>
          <li><strong>How long:</strong> after we send the refund, banks usually take 5 to 7 working days to show it on your statement.</li>
          <li>You can follow every step, including the refund, in <Link to="/orders">your orders</Link>.</li>
        </ul>
      </section>

      <section id="refused" className="legal__section">
        <h2>When we may refuse a return or refund</h2>
        <ul>
          <li>The request arrives after the {hours}-hour window.</li>
          <li>There is no unboxing video, or the video does not show the problem described.</li>
          <li>The item comes back damaged, used, incomplete or different from what we sent.</li>
        </ul>
        <p>If we refuse, we explain why and send the item back to you.</p>
      </section>

      <section id="help" className="legal__section">
        <h2>Need help?</h2>
        <p>
          Write to {email ? <a href={`mailto:${email}`}>{email}</a> : 'our support team'} and include your order number, or see
          our <Link to="/contact">Contact us</Link> page for every way to reach us. Complaints are handled as described under{' '}
          <Link to="/terms#grievances">Grievances</Link>.
        </p>
        <p className="tg-muted">
          Selling with us? What happens to items that come back to you is covered in our{' '}
          <Link to="/terms#selling">Consignment Terms</Link>.
        </p>
      </section>
    </article>
  )
}
