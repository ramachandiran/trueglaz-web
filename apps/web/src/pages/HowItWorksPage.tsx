import { Link } from 'react-router-dom'
import { api, money, useApi, useGrades } from '@trueglaz/core'
import { GradeBadge } from '../components/ui'
import './HowItWorksPage.css'

/**
 * How it works (TG-224): buying, selling and the grade that joins them.
 *
 * Every number the platform enforces (return window, delivery, checkout hold,
 * how long a seller has to answer or ship, GST on our fee) is read from the
 * API, like the Terms, so this page cannot promise something the system does
 * not do.
 */
export function HowItWorksPage() {
  const meta = useApi(() => api.meta(), [])
  const settings = useApi(() => api.settings(), [])
  const grades = useGrades()
  const n = (key: string, fallback: number) => {
    const v = Number(settings.data?.find((x) => x.key === key)?.value)
    return Number.isFinite(v) && v > 0 ? v : fallback
  }
  const hours = meta.data?.returnWindowHours ?? n('return_window_hours', 24)
  const returnWindow = hours % 24 === 0 && hours > 24 ? `${hours / 24} days` : `${hours} hours`
  const shipping = money(meta.data?.shippingMinor ?? n('shipping_flat_minor', 40000))
  const holdMinutes = n('reservation_timeout_minutes', 15)
  const approvalDays = n('seller_approval_days', 5)
  const shipByDays = n('submission_ship_by_days', 10)
  const gst = n('commission_gst_percent', 18)

  return (
    <article className="how">
      <header className="how__hero">
        <p className="how__kick">How it works</p>
        <h1>Every item goes through our workshop.</h1>
        <p className="how__lede">
          Sellers send their gear to us. Our technicians test it, grade it from A+ to D and write down every defect.
          Buyers see exactly what they are getting, and can send it back within {returnWindow}.
        </p>
        <nav className="how__jump" aria-label="On this page">
          <a href="#buy">Buying</a>
          <a href="#sell">Selling</a>
          <a href="#grades">The grades</a>
        </nav>
      </header>

      <section className="how__flow" aria-label="How an item moves">
        <div className="how__col">
          <p className="how__arrow">Seller →</p>
          <h2>You send it in</h2>
          <ul>
            <li>Verify your ID once</li>
            <li>Describe it and set your price</li>
            <li>Ship it to us</li>
          </ul>
        </div>
        <div className="how__col how__col--hub">
          <p className="how__arrow">TrueGlaz workshop</p>
          <h2>We inspect and grade it</h2>
          <ul>
            <li>25-point check for cameras, 27 for lenses</li>
            <li>Every defect written up in the condition report</li>
            <li>Graded A+ to D, priced from real sales</li>
          </ul>
          <div className="how__badges">
            {grades.map((g) => <GradeBadge key={g.code} code={g.code} />)}
          </div>
        </div>
        <div className="how__col">
          <p className="how__arrow">→ Buyer</p>
          <h2>You buy what you see</h2>
          <ul>
            <li>Grade and defects on every listing</li>
            <li>Insured delivery</li>
            <li>{returnWindow} to return it</li>
          </ul>
        </div>
      </section>

      <div className="how__lanes">
        <section className="how__lane" id="buy" aria-labelledby="buy-title">
          <p className="how__kick">Buying</p>
          <h2 id="buy-title">Buy with no guesswork</h2>
          <ol className="how__steps">
            <li>
              <strong>Choose by grade</strong>
              <span>Every listing shows its grade, A+ to D, and filters let you pick the grades you want.</span>
            </li>
            <li className="is-grade">
              <strong>Read the condition report</strong>
              <span>What our technician checked and every defect they found, with photographs of the unit where we have them. Until a listing's own photos are added it shows a picture of the model, labelled "Not this unit".</span>
              <em className="how__tag">Graded by TrueGlaz, not the seller</em>
            </li>
            <li>
              <strong>Pay securely</strong>
              <span>We hold the item for you for {holdMinutes} minutes while you pay. Insured delivery is {shipping}.</span>
            </li>
            <li>
              <strong>We pack and ship it</strong>
              <span>From our workshop, with the tracking number in your orders.</span>
            </li>
            <li>
              <strong>{returnWindow} to check it</strong>
              <span>
                Record yourself opening the parcel. Not as described, or changed your mind? Return it for a full refund,
                delivery included. See our <Link to="/refund-policy">returns and refund policy</Link>.
              </span>
            </li>
            <li>
              <strong>It's yours</strong>
              <span>Once the {returnWindow} pass, the sale is final and the seller is paid.</span>
            </li>
          </ol>
          <Link to="/catalog" className="tg-button tg-button--primary how__cta">Shop all gear</Link>
        </section>

        <section className="how__lane" id="sell" aria-labelledby="sell-title">
          <p className="how__kick">Selling</p>
          <h2 id="sell-title">Sell without the haggling</h2>
          <ol className="how__steps">
            <li>
              <strong>Sign in and verify</strong>
              <span>A one-time ID check. Add a bank account or UPI ID to be paid.</span>
            </li>
            <li>
              <strong>Describe your item</strong>
              <span>Model, accessories and the grade you think it is. Set an asking price and the lowest you'll take.</span>
            </li>
            <li>
              <strong>Send it to us</strong>
              <span>Once we approve it, ship it within {shipByDays} days using the details we give you.</span>
            </li>
            <li className="is-grade">
              <strong>We inspect, grade and price it</strong>
              <span>
                If our grade is lower than yours, or the price is below your lowest, you decide: accept, counter once, or
                decline and we return it. You have {approvalDays} days.
              </span>
              <em className="how__tag">Your grade is a guide; ours goes on the listing</em>
            </li>
            <li>
              <strong>Listed and sold</strong>
              <span>With our grade and every defect, so buyers trust it and returns are rare.</span>
            </li>
            <li>
              <strong>Get paid</strong>
              <span>
                When the buyer's {returnWindow} pass, to your bank or UPI, minus our commission and {gst}% GST on it. You see the
                exact amount before you agree a price.
              </span>
            </li>
          </ol>
          <Link to="/sell" className="tg-button tg-button--primary how__cta">Start selling</Link>
        </section>
      </div>

      <section className="how__grades" id="grades" aria-labelledby="grades-title">
        <p className="how__kick">The grades</p>
        <h2 id="grades-title">One scale, used by everyone</h2>
        <p className="how__muted">
          Sellers estimate the grade when they list. Our technician decides it after inspection, and that is the grade
          buyers see.
        </p>
        <div className="how__grade-grid">
          <table className="how__scale">
            <caption className="tg-visually-hidden">The TrueGlaz grades</caption>
            <tbody>
              {grades.map((g) => (
                <tr key={g.code}>
                  <th scope="row"><GradeBadge code={g.code} /></th>
                  <td>{g.meaning}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="how__checks">
            <h3>What decides the grade</h3>
            <ul>
              <li>Body: marks, dents, worn grips, seals</li>
              <li>Glass: scratches, haze, fungus, dust</li>
              <li>Function: autofocus, shutter, stabilisation, buttons, ports</li>
              <li>Shutter count for cameras</li>
              <li>Serial checked against stolen-goods lists</li>
            </ul>
            <p>Each defect is listed in the item's condition report, whatever the grade.</p>
          </div>
        </div>
      </section>

      <section className="how__faq" aria-label="Questions about grading">
        <div>
          <h3>Who decides the grade?</h3>
          <p>A TrueGlaz technician, after testing the item. A second person checks it before it is listed.</p>
        </div>
        <div>
          <h3>Can a grade change?</h3>
          <p>Before listing, only with the seller's agreement. A listed grade stays unless the item comes back and is inspected again.</p>
        </div>
        <div>
          <h3>Does a lower grade mean it doesn't work?</h3>
          <p>No. A to C all work fully. D means a disclosed fault, explained on the listing.</p>
        </div>
        <div>
          <h3>What if it's not as graded?</h3>
          <p>Return it within {returnWindow} with your unboxing video for a full refund.</p>
        </div>
      </section>
    </article>
  )
}
