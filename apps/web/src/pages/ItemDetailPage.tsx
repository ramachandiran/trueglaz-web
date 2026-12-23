import { useMemo, useState, type ReactNode } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { api, ApiError, isOps, isStaff, saleSteps, useSession } from '@trueglaz/core'
import { useApi } from '@trueglaz/core'
import { InspectionReport } from '../components/InspectionReport'
import { ShipmentLegs } from '../components/ShipmentLegs'
import { NextActions } from '../components/NextActions'
import { SellerPriceDecision } from '../components/SellerPriceDecision'
import { ShipToUs } from '../components/ShipToUs'
import { AssignTechnician } from '../components/AssignTechnician'
import { WithdrawListing } from '../components/WithdrawListing'
import { PriceCutDialog } from '../components/PriceCutDialog'
import { Timeline } from '../components/Timeline'
import { SaleBadge, SaleCard } from '../components/SaleCard'
import { ErrorNote, GradeBadge, GradeText, Loading, SeverityBadge, StateBadge } from '../components/ui'
import { buildTimeline, progressOf, STATE_BLURBS, STATE_LABELS } from '@trueglaz/core'
import { courierName, dateOnly, dateTime, money, type Address, type ItemSale, type PriceCutView, type ShipmentLeg } from '@trueglaz/core'
import { StatusNotice } from '../components/StatusNotice'
import './DetailPage.css'
import { ModelPhoto } from '../components/ModelPhoto'

/** Where naming a technician is still a live question. */
// TG-366: a unit sent to a technician but not started can still be reassigned.
const BENCH_STATES = ['RECEIVED', 'AWAITING_INSPECTION', 'IN_INSPECTION', 'RE_INSPECTION', 'RETURN_RECEIVED', 'INSPECTION_FAILED']

export function ItemDetailPage() {
  const { id = '' } = useParams()
  const [cutOpen, setCutOpen] = useState(false)
  const nav = useNavigate()
  const { session } = useSession()
  const { data, error, loading, reload } = useApi(() => api.item(id), [id])
  // The item carries a productModelId, not a name, so the catalogue supplies the
  // words a person would recognise.
  const models = useApi(() => api.models(), [])
  // The recorded answers, joined to their questions by the API. Null until a
  // technician has opened a checklist.
  const report = useApi(() => api.itemReport(id), [id])
  // Four rows, cached by the browser. Without it the history printed the stored
  // codes — ist_grading_error — at the one moment a person is reading for why.
  const reasons = useApi(() => api.reasonCodes('item_transition'), [])
  // The seller's own pending price decisions. Fetched so that if THIS item is
  // one of them, the accept/counter/decline lands right here — the place the
  // price-proposed notification points to — instead of a dead "nothing to do".
  const approvals = useApi(() => (session ? api.myApprovals() : Promise.resolve([])), [session?.userId])
  // TG-375/376: what the owner needs on top of the record. While it is on sale, the price buyers see and when
  // it can be lowered next; once it is going home, the courier leg and where it is going.
  const st = data?.item.currentState
  const owner = !!session && session.userId === data?.item.sellerUserId
  const cutInfo = useApi(() => (owner && st === 'LISTED' ? api.priceCut(id) : Promise.resolve(null)), [id, owner, st])
  const legs = useApi(() => (owner && (st === 'RETURN_TO_SELLER' || st === 'RETURNED') ? api.itemShipments(id) : Promise.resolve([] as ShipmentLeg[])), [id, owner, st])
  const addresses = useApi(() => (owner && st === 'RETURN_TO_SELLER' ? api.myAddresses() : Promise.resolve([] as Address[])), [owner, st])
  // The answer to the cut just made, shown once at the top (TG-375).
  const [cutDone, setCutDone] = useState<PriceCutView | null>(null)

  const steps = useMemo(
    () => (data ? buildTimeline(data.history, data.item.currentState, data.nextLegalStates) : []),
    [data],
  )

  const reasonLabel = useMemo(
    () => Object.fromEntries((reasons.data ?? []).map((r) => [r.code, r.label])),
    [reasons.data],
  )

  const modelName = useMemo(() => {
    if (!data?.item.productModelId) return null
    return models.data?.content.find((m) => m.id === data.item.productModelId)?.name ?? null
  }, [data, models.data])

  if (loading) return <Loading label="Loading item" />
  // Not ours, never was, or a broken link: trying again cannot help, so say so and offer a way on (TG-403).
  if (error instanceof ApiError && [400, 403, 404].includes(error.status)) return <ItemNotFound staff={isStaff(session)} />
  if (error) return <ErrorNote error={error} onRetry={reload} />
  if (!data) return null

  const { item, history, nextLegalStates, defects, inspections, listings, currentBinCode } = data
  const progress = progressOf(steps)
  const mine = session?.userId === item.sellerUserId
  // Set while the last cut is under a day old: the button waits until then (TG-375).
  const nextCut = cutInfo.data?.nextCutAt && new Date(cutInfo.data.nextCutAt) > new Date() ? cutInfo.data.nextCutAt : null

  // A price waiting on this seller, for this item. Only the owner can answer it.
  const pendingApproval = session?.userId === item.sellerUserId
    ? (approvals.data ?? []).find((a) => a.approval.consignmentItemId === id && a.approval.decision === 'pending')
    : undefined

  return (
    <article className="detail">
      <div className="detail__back-row">
        <button
          className="detail__back"
          onClick={() => {
            // React Router numbers history entries; 0 means this tab started here.
            const idx = (window.history.state as { idx?: number } | null)?.idx ?? 0
            if (idx > 0) nav(-1)
            else nav(isStaff(session) ? '/admin/inventory' : '/sell/manage')
          }}
          title="Go back"
        >
          ← Back
        </button>
      </div>

      {mine && cutDone && (
        <StatusNotice icon="✓">
          <p><strong>Price lowered to {money(cutDone.currentMinor)}.</strong> Buyers see the new price now, and anyone who saved this item has been told.</p>
          <p className="tg-muted">
            You would receive {money(cutDone.currentNetMinor)} if it sells at this price.
            {cutDone.nextCutAt ? ` You can lower it again after ${dateTime(cutDone.nextCutAt)}.` : ''}
          </p>
        </StatusNotice>
      )}
      {mine && item.currentState === 'RETURN_TO_SELLER' && <GoingHomeNotice legs={legs.data ?? []} address={(addresses.data ?? []).find((a) => a.isDefault) ?? addresses.data?.[0]} />}
      {mine && item.currentState === 'RETURNED' && <BackHomeNotice legs={legs.data ?? []} />}

      <header className="detail__head">
        <div className="detail__ident">
          <ModelPhoto modelId={item.productModelId} kind="gear" size="thumb" alt={modelName ?? 'Model picture'} />
          <div>
          <p className="detail__eyebrow tg-mono tg-muted">{item.internalSku}</p>
          <h1 className="detail__title">
            {modelName ?? item.modelFreeText ?? 'Consigned item'}
          </h1>
          <div className="detail__badges">
            {mine && data.sale && ['SOLD', 'DISPATCHED', 'DELIVERED', 'ACCEPTED'].includes(item.currentState)
              ? <SaleBadge state={item.currentState} sale={data.sale} />
              : <StateBadge state={item.currentState} />}
            {item.assignedGradeCode && <GradeBadge code={item.assignedGradeCode} />}
            {currentBinCode && <span className="tg-badge">Bin {currentBinCode}</span>}
          </div>
          </div>
        </div>
        <div className="detail__figures">
          {/* TG-375: on sale, the price buyers see comes first; the asking price is the seller's own record. */}
          {mine && item.currentState === 'LISTED' && cutInfo.data ? (
            <>
              <Figure label="On sale at" value={money(cutInfo.data.currentMinor)}
                sub={cutInfo.data.beforeCutsMinor != null ? `Lowered from ${money(cutInfo.data.beforeCutsMinor)}` : undefined} />
              <Figure label="Your asking" value={money(item.askingAmountMinor)} />
            </>
          ) : <Figure label="Asking" value={money(item.askingAmountMinor)} />}
          {item.floorAmountMinor != null && (
            <Figure label="Floor" value={money(item.floorAmountMinor)} />
          )}
          <Figure label="Declared" value={<GradeText code={item.declaredGradeCode} />} />
        </div>
      </header>

      {/* The seller's courier handoff, while the parcel is pre-approved and
          waiting to be sent. Only its owner sees it. */}
      {session?.userId === item.sellerUserId && item.currentState === 'PRE_APPROVED' && (
        <ShipToUs submissionId={item.submissionId} itemId={item.id} onDone={reload} />
      )}

      {/* TG-319: once it has sold, the seller sees Sold and Paid as two steps. */}
      {mine && ['SOLD', 'DISPATCHED', 'DELIVERED', 'ACCEPTED'].includes(item.currentState) && (
        <SaleCard currentState={item.currentState} sale={data.sale} />
      )}

      {/* The requirement: completed and upcoming states on one line. */}
      <section className="tg-card detail__section">
        <div className="detail__section-head">
          <h2 className="detail__section-title">Lifecycle</h2>
          <span className="tg-muted detail__progress">
            {progress.done} of {progress.total} stages
          </span>
        </div>
        <p className="detail__blurb tg-muted">
          {(!isStaff(session) && sellerBlurb(item.currentState, data.sale)) || STATE_BLURBS[item.currentState] || `Currently ${STATE_LABELS[item.currentState] ?? item.currentState}.`}
        </p>
        <Timeline steps={steps} orientation="horizontal" reasons={reasonLabel} actorLabel={(r) => actorLabel(r, isStaff(session))} />

        {/* Only while the unit is anywhere near a bench. On a listed or sold
            item it is a question nobody is asking. Our team only: a seller is not sent
            who has it (TG-378), and "Not assigned to anybody" would be untrue. */}
        {isOps(session) && BENCH_STATES.includes(item.currentState) && (
          <div className="detail__assign">
            <AssignTechnician
              itemId={id}
              assignedTo={item.assignedTechnicianUserId}
              onDone={reload}
            />
          </div>
        )}

        {/* A price waiting on this seller is answered right here: the
            price-proposed notification links to the item, so the decision has to
            live on the item, not only on the Selling page. */}
        {pendingApproval && (
          <SellerPriceDecision
            a={pendingApproval}
            onDone={() => { reload(); report.reload(); approvals.reload() }}
          />
        )}

        {/* The move out of the current state is the only question anyone has
            while looking at the line, so the buttons live on it. */}
        {/* The legal moves are staff work; a seller only ever saw "the seller decides this"
            beside "Nothing here is yours to do" (TG-338). Their own steps have their own panels. */}
        {isStaff(session) && (
          <NextActions
            itemId={id}
            currentState={item.currentState}
            nextLegalStates={nextLegalStates}
            onDone={() => { reload(); report.reload() }}
            suppressEmptyNote={!!pendingApproval}
          />
        )}

        {/* TG-227: the owner can lower the price to sell faster. */}
        {session?.userId === item.sellerUserId && item.currentState === 'LISTED' && (
          <div className="detail__cut">
            <button className="tg-button tg-button--primary" disabled={!!nextCut} onClick={() => setCutOpen(true)}>Lower the price</button>
            {nextCut && <p className="tg-muted">You can lower it again after {dateTime(nextCut)}.</p>}
          </div>
        )}
        {cutOpen && (
          <PriceCutDialog itemId={id} title={modelName ?? item.modelFreeText ?? item.internalSku} onClose={() => setCutOpen(false)}
            onDone={(v) => { setCutOpen(false); setCutDone(v); cutInfo.reload(); reload(); window.scrollTo({ top: 0, behavior: 'smooth' }) }} />
        )}

        {/* The owner's own exit, only while the item is simply on sale. */}
        {session?.userId === item.sellerUserId && ['LISTED', 'UNSOLD_REVIEW'].includes(item.currentState) && (
          <WithdrawListing itemId={id} onDone={reload} />
        )}
        {/* Before it ships, the whole submission can be called off. */}
        {session?.userId === item.sellerUserId && ['SUBMITTED', 'PRE_APPROVED'].includes(item.currentState) && item.submissionId && (
          <WithdrawListing itemId={id} submissionId={item.submissionId} onDone={reload} />
        )}
      </section>

      {/* Directly under the line it explains. It used to sit at the very bottom,
          below a thousand pixels of inspection checklist, so the move somebody
          had just made appeared — to them — not to have been recorded at all. */}
      <section className="tg-card detail__section">
        <div className="detail__section-head">
          <h2 className="detail__section-title">Full history</h2>
          <span className="tg-muted detail__progress">
            {history.length} move{history.length === 1 ? '' : 's'}
          </span>
        </div>
        <p className="tg-muted detail__blurb">
          Every step so far, newest first.
        </p>
        <ul className="detail__history" tabIndex={0} aria-label="Item history">
          {[...history].reverse().map((h) => (
            <li key={h.id} className="detail__history-row">
              <span className="detail__history-move">
                {h.fromState ? `${STATE_LABELS[h.fromState] ?? h.fromState} → ` : ''}
                <strong>{STATE_LABELS[h.toState] ?? h.toState}</strong>
              </span>
              <span className="tg-muted detail__history-meta">
                {actorLabel(h.actorRole, isStaff(session))} · {dateTime(h.occurredAt)}
                {h.reasonCode ? ` · ${reasonLabel[h.reasonCode] ?? h.reasonCode}` : ''}
              </span>
              {/* The whole point of demanding a note on a reversal is that
                  somebody reads it later. This is later. */}
              {h.note && <span className="detail__history-note">{h.note}</span>}
            </li>
          ))}
        </ul>
      </section>

      <section className="tg-card detail__section">
        <h2 className="detail__section-title">Disclosed defects</h2>
        {defects.length === 0 ? (
          <p className="tg-muted">{inspections.length > 0 ? 'The inspection found nothing to disclose.' : 'Not inspected yet. Anything we find will be listed here.'}</p>
        ) : (
          <ul className="detail__list detail__list--grid">
            {defects.map((d) => (
              <li key={d.id} className="detail__defect">
                <div className="detail__defect-head">
                  <strong>{d.title}</strong>
                  <SeverityBadge severity={d.severity} />
                </div>
                <p className="tg-muted detail__defect-body">{d.descriptionPublic}</p>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="tg-card detail__section">
        <h2 className="detail__section-title">Shipments</h2>
        <p className="detail__blurb tg-muted">
          Every leg this unit has travelled — in from the seller, out to a buyer, and home
          again if it came back. A unit may travel any of them more than once.
        </p>
        <ShipmentLegs itemId={id!} />
      </section>

      <section className="tg-card detail__section">
        <h2 className="detail__section-title">Inspection report</h2>
        <p className="detail__blurb tg-muted">
          Every check the technician recorded, in the sections they worked through.
          This is what the grade is an argument about.
        </p>

        {report.loading && <Loading label="Loading the report" />}
        {report.data
          ? <InspectionReport report={report.data} audience="internal" />
          : !report.loading && <p className="tg-muted">Not inspected yet.</p>}

        {inspections.length > 1 && (
          <>
            <h3 className="detail__subheading">Every report on this item</h3>
            <table className="detail__table">
              <thead>
                <tr>
                  <th>Purpose</th><th>Rubric</th><th>Proposed</th><th>Final</th><th>QC</th><th>Outcome</th><th>When</th>
                </tr>
              </thead>
              <tbody>
                {inspections.map((r) => (
                  <tr key={r.id}>
                    <td>{r.purpose}</td>
                    <td><GradeText code={r.suggestedGradeCode} staff /></td>
                    <td><GradeText code={r.proposedGradeCode} staff /></td>
                    <td><GradeText code={r.finalGradeCode} staff /></td>
                    <td>{r.qcState}</td>
                    <td>{r.outcome ?? '—'}</td>
                    <td className="tg-muted">{dateTime(r.submittedAt ?? r.startedAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        )}
      </section>

      <div className="detail__cols">
        <section className="tg-card detail__section">
          <h2 className="detail__section-title">Listings</h2>
          {listings.length === 0 ? (
            <p className="tg-muted">Never listed.</p>
          ) : (
            <ul className="detail__list">
              {listings.map((l) => (
                <li key={l.id} className="detail__listing">
                  <Link to={`/listings/${l.id}`}>{l.title}</Link>
                  <span className="tg-muted">
                    {money(l.priceMinor, l.currency)} · {l.state}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>

      </div>
    </article>
  )
}

function Figure({ label, value, sub }: { label: string; value: ReactNode; sub?: string }) {
  return (
    <div className="detail__figure">
      <span className="detail__figure-label tg-muted">{label}</span>
      <span className="detail__figure-value">{value}</span>
      {sub && <span className="detail__figure-sub tg-muted">{sub}</span>}
    </div>
  )
}

/** TG-376: an item the seller took back (or that failed or went unsold), while we pack it and once it has left. */
function GoingHomeNotice({ legs, address }: { legs: ShipmentLeg[]; address?: Address }) {
  const leg = [...legs].reverse().find((l) => l.direction === 'trueglaz_to_seller' && l.state !== 'delivered')
  const to = address ? `${address.recipientName}, ${[address.line1, address.line2, address.city].filter(Boolean).join(', ')} ${address.pincode}` : null
  if (leg) {
    return (
      <StatusNotice tone="warn" icon="↩">
        <p><strong>On its way back to you.</strong> {courierName(leg.courierCode)} · tracking <span className="tg-mono">{leg.trackingNumber ?? '—'}</span>{leg.dispatchedAt ? ` · sent ${dateOnly(leg.dispatchedAt)}` : ''}</p>
        <p className="tg-muted">
          {to ? `To ${to}.` : ''}{leg.insuredValueMinor != null ? ` Insured at ${money(leg.insuredValueMinor)} until it is delivered.` : ''}{leg.notes ? ` ${sentence(leg.notes)}` : ''}
        </p>
      </StatusNotice>
    )
  }
  return (
    <StatusNotice tone="warn" icon="↩">
      <p><strong>Coming back to you. We are packing it now.</strong></p>
      <p className="tg-muted">
        {to ? `It goes to ${to}. ` : 'Add an address under Your account so we know where to send it. '}
        We will send you the courier and tracking number as soon as it leaves us.
      </p>
    </StatusNotice>
  )
}

/** A staff note as a sentence: closing stop added when they left it off. */
function sentence(t: string): string {
  const x = t.trim()
  return /[.!?…”"]$/.test(x) ? x : `${x}.`
}

/** TG-376: delivered back; our custody has ended. */
function BackHomeNotice({ legs }: { legs: ShipmentLeg[] }) {
  const leg = [...legs].reverse().find((l) => l.direction === 'trueglaz_to_seller' && l.state === 'delivered')
  return (
    <StatusNotice icon="✓">
      <p><strong>Back with you.</strong>{leg?.deliveredAt ? ` Delivered ${dateOnly(leg.deliveredAt)}` : ''}{leg ? ` by ${courierName(leg.courierCode)}.` : ''}</p>
    </StatusNotice>
  )
}

/** Who made a move, in the reader's terms: staff see roles, a seller sees "You" and "TrueGlaz" (TG-338). */
function actorLabel(role: string | null | undefined, staff: boolean): string {
  if (staff) return role ?? 'System'
  if (role === 'User') return 'You'
  if (role === 'Buyer') return 'The buyer'
  return 'TrueGlaz'
}

/** One answer for "not yours" and "not there", so a link does not reveal which (TG-403). */
function ItemNotFound({ staff }: { staff: boolean }) {
  return (
    <article className="detail">
      <header>
        <h1 className="detail__title">We could not find this item</h1>
        <p className="tg-muted">The link may be old or mistyped, or the item may belong to another account.</p>
      </header>
      <p><Link className="tg-button tg-button--primary" to={staff ? '/admin/inventory' : '/sell/manage'}>{staff ? 'Go to inventory' : 'Go to your items'}</Link></p>
    </article>
  )
}

/**
 * The line under "Lifecycle". An accepted item says what its payout is doing, in the
 * same words as the Paid step: it can be on hold, and "on its way" was then untrue (TG-398).
 */
function sellerBlurb(state: string, sale: ItemSale | null | undefined): string | undefined {
  if (state === 'ACCEPTED') return `The buyer accepted it. ${saleSteps(state, sale).paid.desc}`
  return SELLER_BLURBS[state]
}

/** Where the item is, said to the seller who owns it rather than about them (TG-338). */
const SELLER_BLURBS: Record<string, string> = {
  DRAFT: 'You have started this submission but not sent it yet.',
  SUBMITTED: 'Sent to TrueGlaz. We are reviewing it and will tell you how to send it in.',
  PRE_APPROVED: 'Approved. Send it in with the courier label before the ship-by date.',
  IN_TRANSIT_INBOUND: 'With the courier, on its way to us.',
  RECEIVED: 'With us and stored safely.',
  AWAITING_INSPECTION: 'Waiting for a technician to inspect it.',
  IN_INSPECTION: 'A technician is inspecting it now.',
  GRADED: 'Inspected and graded.',
  PRICE_PROPOSED: 'We have priced it.',
  AWAITING_SELLER_APPROVAL: 'We need your answer on the price.',
  LISTED: 'On sale in the shop.',
  RESERVED: 'A buyer is checking out.',
  SOLD: 'Sold. The buyer\'s payment is held until they accept it.',
  DISPATCHED: 'On its way to the buyer.',
  DELIVERED: 'Delivered. The buyer has a few days to check it.',
  QUARANTINED: 'On hold. We will contact you.',
  SELLER_DECLINED: 'You turned down the price.',
  INSPECTION_FAILED: 'It did not pass inspection.',
}
