import { useMemo } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import { api, isOps, useSession } from '@trueglaz/core'
import { useApi } from '@trueglaz/core'
import { Timeline } from '../components/Timeline'
import { InspectionReport } from '../components/InspectionReport'
import { photoKindFor } from '../components/GearPhoto'
import { ErrorNote, GradeSummary, Loading, SeverityBadge } from '../components/ui'
import { buildTimeline, type RenderedReport } from '@trueglaz/core'
import { dateOnly, dateTime, money } from '@trueglaz/core'
import './DetailPage.css'
import { Gallery } from '../components/Gallery'
import { WishlistButton } from '../components/WishlistButton'
import { usePageTitle } from '../state/usePageTitle'

export function ListingDetailPage() {
  const { id = '' } = useParams()
  const location = useLocation()
  const nav = useNavigate()
  const { session, ready } = useSession()
  const listing = useApi(() => api.listing(id), [id])
  const meta = useApi(() => api.meta(), [])

  const itemId = listing.data?.listing.consignmentItemId
  // The photographs staff added before listing (TG-328). Public, so a signed-out shopper sees them too.
  const photos = useApi(() => (itemId ? api.itemMedia(itemId) : Promise.resolve([])), [itemId])
  // The lifecycle lives on the item, and the item record is the seller's — it
  // carries their asking price, floor and bin location. Staff see the provenance
  // here; a shopper gets the grade and the disclosed defects, which is what the
  // listing is actually promising them.
  const canSeeProvenance = isOps(session)
  const item = useApi(
    () => (itemId && canSeeProvenance ? api.item(itemId) : Promise.resolve(null)),
    [itemId, canSeeProvenance],
  )

  const steps = useMemo(
    () =>
      item.data
        ? buildTimeline(item.data.history, item.data.item.currentState, item.data.nextLegalStates)
        : [],
    [item.data],
  )
  const canSeeReport = ready && !!session
  // Opened from the buyer's orders ("View your item"): this is theirs, and the
  // buy box says so instead of "this one has been sold".
  const fromOrder = (location.state as { fromOrder?: { orderNumber: string; placedAt: string | null; lineState: string } } | null)?.fromOrder

  // The tab says which unit this is once it has loaded (TG-48).
  usePageTitle(listing.data ? `${listing.data.listing.title.split('·')[0].trim()} (used, graded)` : null)

  if (listing.loading) return <Loading label="Loading listing" />
  if (listing.error) return <ErrorNote error={listing.error} onRetry={listing.reload} />
  if (!listing.data) return null

  const d = listing.data
  const title = d.listing.title.split('·')[0].trim()
  const kind = photoKindFor(categoryOf(d.listing.title, d.inspectionReport))
  const facts = canSeeReport ? aboutThisItem(d.inspectionReport, d.listing.descriptionGenerated) : []

  return (
    <article className="detail">
      <nav className="crumbs" aria-label="Breadcrumb">
        <Link to="/catalog">All gear</Link>
        <span aria-hidden="true">›</span>
        <Link to={`/catalog?cat=${kind === 'camera' ? 'cameras' : 'lenses'}`}>
          {kind === 'camera' ? 'Cameras' : 'Lenses'}
        </Link>
        <span aria-hidden="true">›</span>
        <span className="tg-muted">{title}</span>
      </nav>

      <div className="product">
        <Gallery photos={(photos.data ?? []).filter((m) => m.role === 'listing')} kind={kind} alt={title} modelSlug={d.modelSlug} />

        <div className="product__main">
          <h1 className="product__title">{title}</h1>
          <p className="product__sku tg-mono tg-muted">{d.internalSku}</p>

          <GradeSummary code={d.listing.gradeCode} />

          {d.countryOfOrigin && <p className="product__origin"><span className="tg-muted">Country of origin:</span> <strong>{d.countryOfOrigin}</strong></p>}

          <hr className="product__rule" />

          <h2 className="product__heading">About this item</h2>
          {facts.length > 0 ? (
            <ul className="product__facts">
              {facts.map((f) => (
                <li key={f}>{f}</li>
              ))}
            </ul>
          ) : (
            <p className="tg-muted">
              Sign in to see the inspection-backed details for this unit.
            </p>
          )}

          <h2 className="product__heading">Disclosed defects</h2>
          {d.defects.length === 0 ? (
            <p className="tg-muted">
              The inspection found nothing to disclose. That is a finding, not an absence
              of one — every check is listed below.
            </p>
          ) : (
            <ul className="detail__list">
              {d.defects.map((x) => (
                <li key={x.id} className="detail__defect">
                  <div className="detail__defect-head">
                    <strong>{x.title}</strong>
                    <SeverityBadge severity={x.severity} />
                  </div>
                  <p className="tg-muted detail__defect-body">{x.descriptionPublic}</p>
                </li>
              ))}
            </ul>
          )}
        </div>

        <aside className="buybox" aria-label="Buy">
          <p className="buybox__price">{money(d.listing.priceMinor, d.listing.currency)}</p>
          <p className="buybox__ship tg-muted">+ {meta.data ? money(meta.data.shippingMinor) : ''} delivery · arrives in 3–5 working days</p>

          {fromOrder && (
            <div className="buybox__mine" role="status">
              {fromOrder.lineState === 'returned' ? (
                <><strong>You returned this one.</strong> Your refund is on its way, and the unit is back on sale.</>
              ) : (
                <><strong>You bought this one</strong>{fromOrder.placedAt ? ` on ${dateOnly(fromOrder.placedAt)}` : ''}.</>
              )}
              <span className="tg-muted"> Order <span className="tg-mono">{fromOrder.orderNumber}</span>.</span>
              <Link to="/orders" className="tg-button buybox__back">Back to your orders</Link>
            </div>
          )}

          {d.mine ? (
            // A seller cannot buy their own unit; the reservation refuses it.
            <div className="buybox__mine" role="status">
              <strong>This is your listing.</strong>{' '}
              {d.myItemId
                ? <Link to={`/items/${d.myItemId}`}>Manage it from your item</Link>
                : <Link to="/sell/manage">Manage it from Selling</Link>}
            </div>
          ) : d.listing.state === 'published' ? (
            <>
              <p className="buybox__stock">In stock — and there is only one.</p>
              {meta.data?.checkoutOpen === false ? (
                // Soft launch: payments are disabled, so there is no buy button to
                // dangle. Browsing and saving still work; buying opens later.
                <p className="buybox__soon" role="status">
                  Buying isn’t open yet — we’re still rolling out. Save it and you’ll be ready the moment checkout opens.
                </p>
              ) : (
                <>
                  <button
                    className="tg-button buybox__cta"
                    onClick={() =>
                      session
                        ? nav(`/checkout/${d.listing.id}`)
                        : nav('/sign-in', { state: { from: `/checkout/${d.listing.id}` } })
                    }
                  >
                    Buy this one
                  </button>
                  <p className="buybox__hold tg-muted">
                    Checkout holds it for 15 minutes so nobody buys it from under you.
                  </p>
                </>
              )}
              <WishlistButton key={`${d.listing.id}:${session?.userId ?? ''}`} listingId={d.listing.id} saved={!!d.saved} />
            </>
          ) : fromOrder ? null : (
            <p className="buybox__gone">
              This one has been {d.listing.state}. Nothing else is quite like it —
              <Link to="/"> see what else is in</Link>.
            </p>
          )}


        </aside>
      </div>

      {d.inspectionReport && (canSeeReport ? (
        <section className="tg-card detail__section">
          <h2 className="detail__section-title">The full condition report</h2>
          <p className="detail__blurb tg-muted">
            Every check a TrueGlaz technician recorded on this exact unit, signed off by a
            second pair of eyes. Buying used online means trusting someone else's eyes —
            so here are all of them, not a summary.
          </p>
          <InspectionReport report={d.inspectionReport} audience="buyer" media={photos.data} />
        </section>
      ) : (
        <section className="tg-card detail__section">
          <h2 className="detail__section-title">The full condition report</h2>
          <p className="detail__blurb tg-muted">
            Sign in to see the inspection report for this unit.
          </p>
          <Link
            to="/sign-in"
            state={{ from: location.pathname + location.search }}
            className="tg-button tg-button--primary"
          >
            Sign in to view report
          </Link>
        </section>
      ))}

      {steps.length > 0 && (
        <section className="tg-card detail__section">
          <div className="detail__section-head">
            <h2 className="detail__section-title">Where this unit has been</h2>
            {itemId && <Link to={`/items/${itemId}`}>Full item record →</Link>}
          </div>
          {/* A buyer reads "by the seller" and "by TrueGlaz", not internal role names (TG-338). */}
          <Timeline steps={steps} orientation="horizontal" actorLabel={(r) => (r === 'User' ? 'the seller' : 'TrueGlaz')} />
        </section>
      )}

      {d.priceHistory.length > 0 && (
        <section className="tg-card detail__section">
          <h2 className="detail__section-title">Price history</h2>
          <table className="detail__table">
            <thead>
              <tr><th>From</th><th>To</th><th>Reason</th><th>When</th></tr>
            </thead>
            <tbody>
              {d.priceHistory.map((p) => (
                <tr key={p.id}>
                  <td>{money(p.oldAmountMinor)}</td>
                  <td>{money(p.newAmountMinor)}</td>
                  <td>{p.reason.replace(/_/g, ' ')}</td>
                  <td className="tg-muted">{dateTime(p.changedAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
    </article>
  )
}

/**
 * The handful of answers a buyer wants before scrolling: what it is, how hard
 * it has been used, and whether the paperwork is there.
 *
 * Drawn from the report rather than written by hand, so it cannot drift from
 * what the technician actually recorded.
 */
function aboutThisItem(report: RenderedReport | null | undefined, fallback: string | null): string[] {
  if (!report) return fallback ? [fallback] : []
  const answers = new Map(report.sections.flatMap((s) => s.answers).map((a) => [a.code, a]))
  const say = (code: string, phrase: (value: string, unit: string | null) => string) => {
    const a = answers.get(code)
    return a?.displayValue ? phrase(a.displayValue, a.unit) : null
  }

  return [
    report.verifiedShutterCount != null
      ? `Shutter count verified at ${report.verifiedShutterCount.toLocaleString()} actuations`
      : null,
    say('year_of_manufacture', (v) => `Made in ${v}`),
    say('warranty_status', (v) => v === 'in warranty'
      ? `Still under manufacturer warranty${answers.get('warranty_expiry')?.displayValue ? `, to ${answers.get('warranty_expiry')!.displayValue}` : ''}`
      : `Manufacturer warranty: ${v}`),
    say('purchase_proof', (v) => v === 'both'
      ? 'Original invoice and box included'
      : `Paperwork: ${v.replace(/_/g, ' ')}`),
    say('serial_verified', (v) => v === 'Yes'
      ? 'Serial number checked against the body and the blocklist'
      : 'Serial number could not be verified'),
    say('sensor_condition', (v) => `Sensor ${v}`),
    say('front_element', (v) => `Front element ${v}`),
    say('caps_hood', (v) => v === 'Yes' ? 'Caps and hood included' : 'No caps or hood'),
    say('charger_included', (v) => v === 'Yes' ? 'Charger included' : 'No charger'),
    `${report.answeredCount} checks recorded, signed off by QC`,
  ].filter((x): x is string => x !== null).slice(0, 7)
}

/** The report's own sections say which kind of gear was inspected. */
function categoryOf(title: string, report: RenderedReport | null | undefined): string {
  if (report?.sections.some((s) => s.section === 'Shutter')) return 'Cameras'
  if (report?.sections.some((s) => s.section === 'Optics')) return 'Lenses'
  return /mm|f\/\d/.test(title) ? 'Lenses' : 'Cameras'
}
