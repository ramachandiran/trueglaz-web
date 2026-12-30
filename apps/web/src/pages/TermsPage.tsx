import { Link } from 'react-router-dom'
import { api, LEGAL_VERSIONS, money, useApi, useGrades } from '@trueglaz/core'
import { GradeBadge } from '../components/ui'
import { isDemoMode } from '../state/demo'
import './LegalPages.css'

/** Bump whenever the wording changes, so people can see which version they read. */
const UPDATED = LEGAL_VERSIONS.terms

/**
 * Terms and conditions (TG-222): the Terms of Sale for buyers and the
 * Consignment Terms for sellers, on one page with a part each.
 *
 * Every number that the platform enforces (return window, shipping, how long a
 * seller has to answer, GST on our commission) is read from the API rather
 * than typed here, so the terms cannot drift from what the system actually does.
 */
export function TermsPage() {
  const meta = useApi(() => api.meta(), [])
  const grades = useGrades()
  const settings = useApi(() => api.settings(), [])
  const n = (key: string, fallback: number) => {
    const v = Number(settings.data?.find((x) => x.key === key)?.value)
    return Number.isFinite(v) && v > 0 ? v : fallback
  }
  const s = meta.data?.support
  const demo = isDemoMode()
  // On the demo the Company profile is unset; show clearly-marked placeholders for
  // the legal identity a real operator must fill in before launch (bug #11).
  const company = s?.legalName ?? s?.name ?? (demo ? '[LEGAL ENTITY NAME — set before launch]' : 'TrueGlaz')
  const address = s?.address ?? (demo ? '[registered address — set before launch]' : null)
  const gstin = s?.gstin ?? (demo ? '[GSTIN]' : null)
  const returnHours = meta.data?.returnWindowHours ?? n('return_window_hours', 24)
  const shipping = meta.data ? money(meta.data.shippingMinor) : money(n('shipping_flat_minor', 40000))
  const holdMinutes = n('reservation_timeout_minutes', 15)
  const approvalDays = n('seller_approval_days', 5)
  const shipByDays = n('submission_ship_by_days', 10)
  const gst = n('commission_gst_percent', 18)
  const email = s?.email

  return (
    <article className="legal">
      <header className="legal__head">
        <h1>Terms and conditions</h1>
        <p className="legal__lede">
          The rules for buying and selling on TrueGlaz, in plain words. Part A covers buying, Part B covers consigning your gear
          for sale, and Part C applies to everyone.
        </p>
        <p className="tg-muted legal__updated">Last updated {UPDATED}</p>
      </header>

      <nav className="tg-card legal__toc" aria-label="On this page">
        <ol>
          <li><a href="#about">Who we are</a></li>
          <li><a href="#buying">Part A: Terms of Sale (buying)</a></li>
          <li><a href="#selling">Part B: Consignment Terms (selling)</a></li>
          <li><a href="#general">Part C: General terms</a></li>
          <li><a href="#grievances">Grievances</a></li>
          <li><a href="#law">Governing law and jurisdiction</a></li>
          <li><Link to="/refund-policy">Returns and refund policy</Link> (separate page)</li>
        </ol>
      </nav>

      <section id="about" className="legal__section">
        <h2>Who we are</h2>
        <p>
          TrueGlaz is a marketplace for pre-owned camera gear, run by <strong>{company}</strong>
          {address ? <>, {address}</> : null}{gstin ? <> (GSTIN <span className="tg-mono">{gstin}</span>)</> : null}.
          Sellers consign their gear to us. We take custody of it, inspect and grade it, list it, and sell it to buyers on the
          seller's behalf. In these terms "we" and "us" mean TrueGlaz, "you" means the person using the site or app.
        </p>
        <p>By creating an account, placing an order or consigning an item, you agree to these terms.</p>
      </section>

      <section id="buying" className="legal__section">
        <h2>Part A: Terms of Sale (buying)</h2>

        <h3>A1. Your account</h3>
        <p>
          You must be 18 or older and give accurate details. You sign in with a one-time code sent to you; never share it.
          You are responsible for what is done with your account.
        </p>

        <h3>A2. What you are buying</h3>
        <ul>
          <li>Every item is pre-owned and has been inspected by a TrueGlaz technician before it is listed.</li>
          <li>Each listing shows our grade and the defects we found. Photographs are of the actual unit; until a listing's own photographs have been added it shows a picture of the model, labelled "Not this unit".</li>
          <li>The grade is our honest assessment on the TrueGlaz grading scale below. Specifications come from the manufacturer's published data.</li>
          <li>Any remaining manufacturer warranty is stated on the listing. Otherwise items are sold as graded, with the return rights in A6.</li>
        </ul>
        <table className="legal__grades" id="grades">
          <caption>The TrueGlaz grading scale</caption>
          <thead><tr><th scope="col">Grade</th><th scope="col">What it means</th></tr></thead>
          <tbody>
            {grades.map((g) => (
              <tr key={g.code}><td><GradeBadge code={g.code} /></td><td>{g.meaning}</td></tr>
            ))}
          </tbody>
        </table>

        <h3>A3. Prices and payment</h3>
        <ul>
          <li>Prices are in Indian rupees. Delivery of {shipping} per order is added at checkout and shown before you pay.</li>
          <li>When you start checkout we hold the item for you for {holdMinutes} minutes while you pay. If payment is not completed, the hold ends and the item goes back on sale.</li>
          <li>Payments are processed by our payment partner. Your order is confirmed only once the payment partner confirms the payment to us. We never see or store your card details.</li>
          <li>We may cancel an order and refund you in full if a price was shown in error or the item turns out to be unavailable.</li>
        </ul>

        <h3>A4. Delivery</h3>
        <p>
          We pack every order ourselves and ship it within India by courier to the address you give at checkout. You will see the
          courier and tracking number in your orders once it is dispatched. Please check the address before paying; we cannot
          redirect a parcel once it has left us.
        </p>

        <h3>A5. Cancelling an order</h3>
        <p>
          You can ask to cancel from <Link to="/orders">your orders</Link> any time before the item is dispatched. Once we approve it,
          you are refunded in full to the original payment method. After dispatch, a cancellation becomes a return (A6).
        </p>

        <h3>A6. Returns</h3>
        <p>The steps, reasons and refund timings are set out in full in our <Link to="/refund-policy">Returns and refund policy</Link>.</p>
        <ul>
          <li>
            You may ask to return an item within <strong>{returnHours} hours of delivery</strong>, from your orders. Please record a
            video of yourself opening the parcel; the return request needs it.
          </li>
          <li>
            Returns are accepted for these reasons: not as described, damaged in transit, wrong item, not received, or a change
            of mind. We decide each request against the unboxing video and the inspection record we made before dispatch.
          </li>
          <li>
            If we accept a return, we arrange the return shipment. When the unit is back with us and matches its condition at
            dispatch, we refund you to the original payment method.
          </li>
          <li>
            If a unit comes back damaged, incomplete or different from what we sent, we may refuse the refund and send it back
            to you. We will tell you why.
          </li>
        </ul>

        <h3>A7. When a sale is final</h3>
        <p>
          A sale becomes final when the return window closes without a return request, or when a return request is decided.
          From then on the item is yours, and the seller is paid.
        </p>
      </section>

      <section id="selling" className="legal__section">
        <h2>Part B: Consignment Terms (selling)</h2>

        <h3>B1. Who can sell</h3>
        <ul>
          <li>To sell, you must verify your identity with a government ID and be approved by us. We keep only the last four digits of your document number.</li>
          <li>To be paid, you must add a bank account or UPI ID in your name. Changing it needs a code sent to your email.</li>
        </ul>

        <h3>B2. What you send us</h3>
        <ul>
          <li>You must own the item and have the right to sell it. It must not be stolen, counterfeit, or subject to any loan or claim.</li>
          <li>Describe it honestly: model, condition, defects, accessories and whether you have the bill and box.</li>
          <li>We check serial numbers against stolen-goods lists. An item that matches is held, and we may report it to the police.</li>
          <li>We review each submission and may decline it, for example if it is not something we sell or is below our minimum value.</li>
        </ul>

        <h3>B3. Getting it to us</h3>
        <p>
          Once we approve your submission, please send or hand over the item within <strong>{shipByDays} days</strong>, using the
          shipping details we give you. If it does not arrive in time, the submission lapses and you can submit again later.
        </p>

        <h3>B4. Inspection, grading and price</h3>
        <ul>
          <li>A TrueGlaz technician inspects, tests and grades every item. Our grade may differ from the condition you declared.</li>
          <li>
            You set an asking price and a floor, or ask us to price it. If our proposed price is below your floor, or the grade is
            lower than you declared, we ask for your approval. You have <strong>{approvalDays} days</strong> to accept, counter
            once, or decline. If you do not answer, it counts as declined and we return the item to you.
          </li>
          <li>The item is listed only after the price is agreed. The figures you agreed are locked in and later fee changes do not affect them.</li>
        </ul>

        <h3>B5. Our fee</h3>
        <p>
          Our commission is a percentage of the sale price, and GST at {gst}% is added to the commission. The exact commission,
          GST and the amount you will receive are shown to you before you confirm a price.
        </p>

        <h3>B6. Getting paid</h3>
        <p>
          You are paid when the sale is final (A7), to your verified bank account or UPI ID, minus our commission and GST. A
          payout is held if you have no verified account, and released once you add one. You can follow every payout in
          <Link to="/sell/manage?tab=payouts"> your payouts</Link>.
        </p>

        <h3>B7. Items that come back to you</h3>
        <p>
          We return an item to you if you decline our price, if it fails inspection, if you withdraw it before it sells, or if it
          does not sell after review. While an item is with us, we are responsible for keeping it safe. If a buyer returns an item and the
          return is accepted, it goes back on sale or comes back to you.
        </p>
      </section>

      <section id="general" className="legal__section">
        <h2>Part C: General terms</h2>
        <ul>
          <li><strong>Your data.</strong> We use your personal details only to run your account, orders and payouts, and to meet legal duties. You can ask us to delete your account at any time; see <Link to="/delete-account">Delete your account</Link>. How we handle your data is set out in our <Link to="/privacy">Privacy policy</Link>.</li>
          <li><strong>Fair use.</strong> Do not misuse the site or app, interfere with its security, or use it for anything unlawful. We may suspend accounts that do.</li>
          <li><strong>Our responsibility.</strong> We are responsible for the accuracy of our grading and listings and for items while they are in our custody. We are not responsible for losses we could not reasonably foresee. Nothing in these terms limits rights you have under Indian consumer law.</li>
          <li><strong>Changes.</strong> We may update these terms. The date at the top shows the latest version. Orders and consignments already under way keep the terms that applied when they started.</li>
          <li><strong>Law.</strong> These terms are governed by the laws of India.</li>
        </ul>
      </section>

      <section id="grievances" className="legal__section">
        <h2>Grievances</h2>
        <p>
          {(s?.grievanceOfficerName ?? (demo ? '[Grievance Officer name — set before launch]' : null)) ? <>Our Grievance Officer is <strong>{s?.grievanceOfficerName ?? '[Grievance Officer name — set before launch]'}</strong>{s?.grievanceOfficerTitle ? <>, {s.grievanceOfficerTitle}</> : null}. </> : null}If something has gone wrong, write to {email ?? 'our support team'}
          {s?.phone ? <> or call {s.phone}</> : null}. Every way to
          reach us is on our <Link to="/contact">Contact us</Link> page. We acknowledge every complaint within 48 hours and aim to resolve it
          within one month of receiving it.
        </p>
      </section>

      <section id="law" className="legal__section">
        <h2>Governing law and jurisdiction</h2>
        <p>
          These terms are governed by the laws of India. Any dispute arising out of them is subject to the exclusive
          jurisdiction of the courts at our registered office{demo ? ' ([CITY, STATE — set before launch])' : ''}, India.
        </p>
      </section>
    </article>
  )
}
