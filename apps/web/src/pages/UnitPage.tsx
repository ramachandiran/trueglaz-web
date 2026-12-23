import { useMemo, useState, type ReactNode } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import {
  api, buildTimeline, courierName, dateOnly, dateTime, relative, returnProblem, sendHomeWhy, HAPPY_PATH, isOps, isStaff, money, STATE_BLURBS, STATE_LABELS, useApi, useSession,
  type ItemDetail, type RenderedReport, type StaffOrderLine, type StaffUserDetail,
} from '@trueglaz/core'
import { InspectionReport } from '../components/InspectionReport'
import { ShipmentLegs } from '../components/ShipmentLegs'
import { NextActions } from '../components/NextActions'
import { AssignTechnician } from '../components/AssignTechnician'
import { Timeline } from '../components/Timeline'
import { PageCrumbs } from '../components/PageHead'
import { titleFor } from '../components/StaffShell'
import { useUnitOrigin } from '../state/navTrail'
import { FactGrid } from '../components/SidePanel'
import { addressLines } from '../components/orderRecord'
import { ErrorNote, GradeBadge, GradeText, Loading, SeverityBadge } from '../components/ui'
import { ModelPhoto } from '../components/ModelPhoto'
import { ListingPhotos } from '../components/ListingPhotos'
import { useQueryState } from '../components/useQueryState'
import { StatusNotice } from '../components/StatusNotice'
import { ReturnProblemDialog, SendHomeDeliveredDialog, SendHomeDialog } from '../components/OpsDialogs'
import './UnitPage.css'

/**
 * A unit's page inside the console (TG-276). Staff, admin and technicians land
 * here from Inventory, Operations, Fulfilment, search and notifications. Sellers
 * keep their own page (ItemDetailPage) because what they can do differs.
 *
 * Every control is a courtesy: the API enforces who may move a unit and when.
 */

/** Where naming a technician is still a live question. */
// TG-366: a unit sent to a technician but not started can still be reassigned.
const BENCH_STATES = ['RECEIVED', 'AWAITING_INSPECTION', 'IN_INSPECTION', 'RE_INSPECTION', 'RETURN_RECEIVED', 'INSPECTION_FAILED']

/** The 15 stages grouped the way people talk about a unit's life. */
const PHASES: { key: string; name: string; states: readonly string[] }[] = [
  { key: 'intake', name: 'Intake', states: HAPPY_PATH.slice(0, 4) },
  { key: 'bench', name: 'Bench', states: HAPPY_PATH.slice(4, 8) },
  { key: 'selling', name: 'Selling', states: HAPPY_PATH.slice(8, 12) },
  { key: 'delivery', name: 'Delivery', states: HAPPY_PATH.slice(12, 15) },
]

const TABS = [
  { key: 'overview', label: 'Overview' },
  { key: 'report', label: 'Inspection report' },
  { key: 'history', label: 'History' },
  { key: 'shipments', label: 'Shipments' },
  { key: 'listings', label: 'Listings' },
] as const

/** What the money is doing, in words: the seller is paid only after the buyer accepts. */
function payoutText(state: string): string {
  if (state === 'ACCEPTED') return 'Released to the seller'
  if (['SOLD', 'DISPATCHED', 'DELIVERED'].includes(state)) return 'Not yet earned (held until the buyer accepts)'
  return 'Not sold yet'
}

export function UnitPage() {
  const { id = '' } = useParams()
  const nav = useNavigate()
  const { session } = useSession()
  const staff = isStaff(session)
  const [tab, setTab] = useQueryState('tab', 'overview')

  const detail = useApi(() => api.item(id), [id])
  const origin = useUnitOrigin(titleFor)
  const models = useApi(() => api.models(), [])
  const report = useApi(() => api.itemReport(id), [id])
  // Paint chips and dents show their photos in the report (TG-368).
  const media = useApi(() => api.itemMedia(id), [id])
  const reasons = useApi(() => api.reasonCodes('item_transition'), [])
  // Staff only: who sold it, and the order it became. A technician needs neither.
  const seller = useApi<StaffUserDetail | null>(
    () => (staff && detail.data ? api.staffUser(detail.data.item.sellerUserId).catch(() => null) : Promise.resolve(null)),
    [staff, detail.data?.item.sellerUserId],
  )
  const lines = useApi<StaffOrderLine[]>(() => (staff ? api.orderLines().catch(() => []) : Promise.resolve([])), [staff, id])
  const roster = useApi(() => api.technicians().catch(() => []), [])

  const steps = useMemo(
    () => (detail.data ? buildTimeline(detail.data.history, detail.data.item.currentState, detail.data.nextLegalStates) : []),
    [detail.data],
  )
  const reasonLabel = useMemo(() => ({ ...detail.data?.reasonLabels, ...Object.fromEntries((reasons.data ?? []).map((r) => [r.code, r.label])) }), [reasons.data, detail.data])

  const crumbs = (sku?: string) => [
    ...origin,
    { label: sku ?? 'Unit' },
  ]

  if (detail.loading && !detail.data) return <><PageCrumbs crumbs={crumbs()} /><Loading label="Loading the unit" /></>
  if (detail.error && !detail.data) return <><PageCrumbs crumbs={crumbs()} /><ErrorNote error={detail.error} onRetry={detail.reload} /></>
  if (!detail.data) return null

  const d: ItemDetail = detail.data
  const { item, history, defects, inspections, listings, currentBinCode } = d
  const modelName = (item.productModelId ? models.data?.content.find((m) => m.id === item.productModelId)?.name : null)
    ?? item.modelFreeText ?? 'Consigned item'
  // The latest sale: a unit that came back and sold again has more than one.
  const line = (lines.data ?? []).filter((l) => l.consignmentItemId === id)
    .sort((a, b) => (b.orderedAt ?? '').localeCompare(a.orderedAt ?? ''))[0] as StaffOrderLine | undefined
  const techName = (roster.data ?? []).find((t) => t.id === item.assignedTechnicianUserId)?.displayName ?? null
  const reload = () => { detail.reload(); report.reload(); lines.reload() }
  const last = history[history.length - 1]

  // Where it stands: how much of each phase has been reached.
  const reached = new Set(steps.filter((s) => s.status === 'done' || s.status === 'current').map((s) => s.state))
  const onPath = HAPPY_PATH.indexOf(item.currentState as (typeof HAPPY_PATH)[number])
  const lastReached = onPath >= 0 ? onPath : Math.max(-1, ...HAPPY_PATH.map((s, i) => (reached.has(s) ? i : -1)))
  const phases = PHASES.map((p) => {
    const first = HAPPY_PATH.indexOf(p.states[0] as (typeof HAPPY_PATH)[number])
    const end = first + p.states.length - 1
    const done = p.states.filter((s) => reached.has(s)).length
    const now = lastReached >= first && lastReached <= end
    const complete = lastReached > end
    return { ...p, done, now, complete, ahead: lastReached < first, label: complete ? 'done' : now ? STATE_LABELS[HAPPY_PATH[lastReached]] ?? '' : 'next' }
  })
  const offPath = onPath < 0

  const tabCount: Record<string, number | null> = {
    report: report.data?.answeredCount ?? null, history: history.length, shipments: null, listings: listings.length,
  }
  const active = TABS.some((t) => t.key === tab) ? tab : 'overview'

  return (
    <div className="unit">
      <PageCrumbs crumbs={crumbs(item.internalSku)} />

      <section className="c-card unit__head" aria-label="Unit">
        <div className="unit__ident">
          <ModelPhoto modelId={item.productModelId} kind="gear" size="thumb" alt="" />
          <div>
            <p className="unit__sku tg-mono">
              {item.internalSku}
              {staff && <> <span aria-hidden="true">·</span> from <Link className="unit__link unit__seller" to={`/admin/people/${item.sellerUserId}`}>{seller.data?.user.displayName ?? 'the seller'}</Link>{seller.data?.user.phone && <> <a className="unit__link unit__tel" href={`tel:${seller.data.user.phone}`}>{seller.data.user.phone}</a></>}</>}
            </p>
            <h1 className="unit__title">{modelName}</h1>
            <div className="unit__chips">
              <span className={`c-chip2 ${chipTone(item.currentState)}`}>{(STATE_LABELS[item.currentState] ?? item.currentState)}</span>
              {item.assignedGradeCode && <GradeBadge code={item.assignedGradeCode} staff />}
              {currentBinCode && <span className="c-chip2">Bin {currentBinCode}</span>}
            </div>
          </div>
        </div>
        <dl className="unit__figs">
          <div><dt>Asking</dt><dd>{money(item.askingAmountMinor)}</dd></div>
          {item.floorAmountMinor != null && <div><dt>Floor</dt><dd>{money(item.floorAmountMinor)}</dd></div>}
          <div><dt>Declared</dt><dd className="unit__fig-s"><GradeText code={item.declaredGradeCode} /></dd></div>
        </dl>
      </section>

      {/* TG-376: a unit going back to its seller says why and how, with the step that sends it. */}
      {staff && item.currentState === 'RETURN_TO_SELLER' && <SendHomePanel itemId={id} onDone={reload} />}

      <section className="c-card unit__card" aria-labelledby="unit-where">
        <h2 id="unit-where">Where this unit is</h2>
        <p className="tg-muted unit__blurb">
          {STATE_BLURBS[item.currentState] ?? `Currently ${STATE_LABELS[item.currentState] ?? item.currentState}.`}
        </p>
        <ol className="unit__phases" aria-label="Phases">
          {phases.map((p) => (
            <li key={p.key} className={`unit__phase${p.now ? ' is-now' : ''}${p.complete ? ' is-done' : ''}${p.ahead ? ' is-ahead' : ''}`}>
              <span className="unit__bar"><u style={{ width: `${(p.done / p.states.length) * 100}%` }} /></span>
              <b>{p.name}{p.now && !offPath ? ` · ${p.label}` : ''}</b>
              <small>{p.done} of {p.states.length}{p.complete ? ' · done' : p.ahead ? ' · next' : ''}</small>
            </li>
          ))}
        </ol>
        {offPath && (
          <p className="unit__offpath">Off the usual route: now <b>{STATE_LABELS[item.currentState] ?? item.currentState}</b>.</p>
        )}
        {last && (
          <p className="unit__last">
            <span>
              Last move: {last.fromState ? `${STATE_LABELS[last.fromState] ?? last.fromState} → ` : ''}
              <b>{STATE_LABELS[last.toState] ?? last.toState}</b> · {last.actorRole ?? 'System'} · {dateTime(last.occurredAt)}
            </span>
          </p>
        )}
        {/* TG-321: every stage is always shown; there is nothing to open. */}
        <div className="unit__stages"><Timeline steps={steps} orientation="horizontal" reasons={reasonLabel} /></div>

        <div className="unit__actions">
          {BENCH_STATES.includes(item.currentState) && (
            <AssignTechnician itemId={id} assignedTo={item.assignedTechnicianUserId} onDone={reload} />
          )}
          <NextActions itemId={id} currentState={item.currentState} nextLegalStates={d.nextLegalStates} onDone={reload}
            suppressEmptyNote={staff && item.currentState === 'RETURN_TO_SELLER'} />
          {staff && line && (
            <Link className="c-btn" to={`/admin/fulfilment/${line.id}`}>Open the order {line.orderNumber ?? ''}</Link>
          )}
        </div>
      </section>

      <div className="c-tbar unit__tabbar">
        <div className="c-tabs" role="tablist" aria-label="Unit">
          {TABS.map((t) => (
            <button key={t.key} type="button" role="tab" id={`unit-tab-${t.key}`} aria-controls="unit-panel"
              aria-selected={active === t.key} className={`c-tabs__tab${active === t.key ? ' c-tabs__tab--on' : ''}`}
              onClick={() => setTab(t.key)}>
              {t.label}{tabCount[t.key] ? <span className="c-tabs__n">{tabCount[t.key]}</span> : null}
            </button>
          ))}
        </div>
      </div>

      <div id="unit-panel" role="tabpanel" aria-labelledby={`unit-tab-${active}`}>
        {active === 'overview' && (
          <div className="unit__cols">
            <div className="unit__main">
              {isOps(session) && (
                <Card id="unit-photos" title="Listing photos" blurb="Add the photographs a buyer will see, before the unit is listed. Swipe or use the arrows to look through them.">
                  <ListingPhotos itemId={id} title={modelName ?? 'This unit'} />
                </Card>
              )}
              <Condition report={report.data} loading={report.loading} defects={defects} onOpenReport={() => setTab('report')} />
              <Card id="unit-recent" title="Recent history" blurb="The latest three moves. Every move records who and when.">
                <HistoryRows rows={[...history].reverse().slice(0, 3)} reasonLabel={reasonLabel} />
                {history.length > 3 && <p className="unit__more"><button type="button" className="unit__linkbtn" onClick={() => setTab('history')}>All {history.length} moves →</button></p>}
              </Card>
            </div>
            <div className="unit__rail">
              {staff && <OrderCard line={line} loading={lines.loading && !lines.data} />}
              {staff && <SellerCard seller={seller.data} sellerId={item.sellerUserId} state={item.currentState} submissionId={item.submissionId} />}
              <Card id="unit-where-it-is" title="Where it is">
                <FactGrid facts={[
                  { label: 'Bin', value: currentBinCode ?? '—', wide: true },
                  { label: 'Technician', value: item.assignedTechnicianUserId ? (techName ?? 'Assigned') : 'Nobody yet', wide: true },
                ]} />
              </Card>
            </div>
          </div>
        )}

        {active === 'report' && (
          <Card id="unit-report" title="Inspection report" blurb="Every check the technician recorded, in the sections they worked through. This is what the grade is an argument about.">
            {report.loading && <Loading label="Loading the report" />}
            {report.data
              ? <InspectionReport report={report.data} audience="internal" media={media.data} />
              : !report.loading && <p className="tg-muted">Not inspected yet.</p>}
            {inspections.length > 1 && (
              <>
                <h3 className="unit__sub">Every report on this unit</h3>
                <div className="unit__scroll" tabIndex={0} role="region" aria-label="Every report on this unit">
                  <table className="q__table">
                    <thead><tr><th>Purpose</th><th>Rubric</th><th>Proposed</th><th>Final</th><th>QC</th><th>Outcome</th><th>When</th></tr></thead>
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
                </div>
              </>
            )}
          </Card>
        )}

        {active === 'history' && (
          <Card id="unit-history" title="Full history" blurb="Append-only, newest first. The current state is only a cache of this.">
            <HistoryRows rows={[...history].reverse()} reasonLabel={reasonLabel} />
          </Card>
        )}

        {active === 'shipments' && (
          <Card id="unit-ship" title="Shipments" blurb="Every leg this unit has travelled: in from the seller, out to a buyer, and home again if it came back.">
            <ShipmentLegs itemId={id} />
          </Card>
        )}

        {active === 'listings' && (
          <Card id="unit-listings" title="Listings">
            {listings.length === 0 ? <p className="tg-muted">Never listed.</p> : (
              <ul className="unit__listings">
                {listings.map((l) => (
                  <li key={l.id}>
                    <Link className="unit__link" to={`/listings/${l.id}`}>{l.title}</Link>
                    <span className="tg-muted">{money(l.priceMinor, l.currency)} · {l.state}</span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        )}
      </div>
      {/* keeps the old Back behaviour for a unit opened in a fresh tab */}
      <p className="unit__back"><button type="button" className="unit__linkbtn" onClick={() => {
        const idx = (window.history.state as { idx?: number } | null)?.idx ?? 0
        if (idx > 0) nav(-1); else nav('/admin/inventory')
      }}>← Back</button></p>
    </div>
  )
}

function chipTone(state: string): string {
  if (['REJECTED_PRE_INTAKE', 'INSPECTION_FAILED', 'QUARANTINED', 'SELLER_DECLINED', 'RETURNED'].includes(state)) return 'c-chip2--bad'
  if (['RETURN_REQUESTED', 'RETURN_TO_SELLER', 'UNSOLD_REVIEW', 'AWAITING_SELLER_APPROVAL', 'RECEIVED'].includes(state)) return 'c-chip2--warn'
  if (['ACCEPTED', 'DELIVERED', 'LISTED'].includes(state)) return 'c-chip2--good'
  return 'c-chip2--navy'
}

function Card({ id, title, blurb, children }: { id: string; title: string; blurb?: string; children: ReactNode }) {
  return (
    <section className="c-card unit__card" aria-labelledby={id}>
      <h2 id={id}>{title}</h2>
      {blurb && <p className="tg-muted unit__blurb">{blurb}</p>}
      {children}
    </section>
  )
}

function HistoryRows({ rows, reasonLabel }: { rows: ItemDetail['history']; reasonLabel: Record<string, string> }) {
  return (
    <ul className="unit__hist" aria-label="Unit history">
      {rows.map((h, i) => (
        <li key={h.id}>
          <span className={`unit__dot${i === 0 ? ' is-new' : ''}`} aria-hidden="true" />
          <div>
            <b>{h.fromState ? `${STATE_LABELS[h.fromState] ?? h.fromState} → ` : ''}{STATE_LABELS[h.toState] ?? h.toState}</b>
            <small>{h.actorRole ?? 'System'} · {dateTime(h.occurredAt)}{h.reasonCode ? ` · ${reasonLabel[h.reasonCode] ?? h.reasonCode}` : ''}</small>
            {h.note && <small className="unit__note">{h.note}</small>}
          </div>
        </li>
      ))}
    </ul>
  )
}

function Condition({ report, loading, defects, onOpenReport }: {
  report: RenderedReport | null; loading: boolean; defects: ItemDetail['defects']; onOpenReport: () => void
}) {
  return (
    <Card id="unit-cond" title="Condition" blurb={report ? 'What the inspection found. The full report is on its own tab.' : undefined}>
      {loading && !report && <Loading label="Loading the report" />}
      {!loading && !report && <p className="tg-muted">Not inspected yet. The seller's declared grade stands until a technician's report replaces it.</p>}
      {report && (
        <>
          <div className="unit__band">
            {report.finalGradeCode && <GradeBadge code={report.finalGradeCode} staff />}
            <span className="c-chip2">{report.answeredCount} of {report.questionCount} checks{report.templateVersion ? ` · checklist v${report.templateVersion}` : ''}</span>
            {report.qcAt && <span className="unit__qc">QC confirmed {dateTime(report.qcAt)}</span>}
          </div>
          <FactGrid facts={[
            { label: 'Verified shutter count', value: report.verifiedShutterCount != null ? `${report.verifiedShutterCount.toLocaleString('en-IN')} actuations` : '—' },
            { label: 'Rubric suggested', value: <GradeText code={report.suggestedGradeCode} staff /> },
            { label: 'Technician proposed', value: <GradeText code={report.proposedGradeCode} staff /> },
            { label: 'Submitted', value: report.submittedAt ? dateOnly(report.submittedAt) : '—' },
          ]} />
        </>
      )}
      {(report || defects.length > 0) && (
        <>
          <h3 className="unit__sub">Disclosed defects</h3>
          {defects.length === 0 ? <p className="tg-muted">The inspection found nothing to disclose.</p> : (
            <ul className="unit__defects">
              {defects.map((x) => (
                <li key={x.id}><div><b>{x.title}</b><SeverityBadge severity={x.severity} /></div><p className="tg-muted">{x.descriptionPublic}</p></li>
              ))}
            </ul>
          )}
        </>
      )}
      {report && <p className="unit__more"><button type="button" className="unit__linkbtn" onClick={onOpenReport}>Open the full report →</button></p>}
    </Card>
  )
}

function OrderCard({ line, loading }: { line: StaffOrderLine | undefined; loading: boolean }) {
  if (loading) return <Card id="unit-order" title="Order"><Loading label="Loading" /></Card>
  if (!line) return <Card id="unit-order" title="Order"><p className="tg-muted">Not sold yet. No order.</p></Card>
  const lines = addressLines(line.deliveryAddress)
  return (
    <Card id="unit-order" title="Order">
      <p className="unit__person"><b>{line.buyerName ?? 'Buyer'}</b><small>Buyer{line.buyerPhone ? ` · ${line.buyerPhone}` : ''}</small></p>
      <FactGrid facts={[
        { label: 'Order', value: <Link className="unit__link tg-mono" to={`/admin/fulfilment/${line.id}`}>{line.orderNumber ?? 'Open'}</Link>, wide: true },
        { label: 'Sale price', value: money(line.itemPriceMinor), wide: true },
        { label: 'Deliver to', value: lines.length ? lines.slice(lines.length > 1 ? 1 : 0).join(', ') : '—', wide: true },
      ]} />
    </Card>
  )
}

/** How to reach the seller, one tap away, for the staff who chase a box (TG-362). */
function SellerContact({ phone, email }: { phone?: string | null; email?: string | null }) {
  if (!phone && !email) return null
  return (
    <p className="unit__contact">
      {phone && <a className="c-btn c-btn--sm" href={`tel:${phone}`}>Call {phone}</a>}
      {email && <a className="c-btn c-btn--sm" href={`mailto:${email}`}>Email {email}</a>}
    </p>
  )
}

function SellerCard({ seller, sellerId, state, submissionId }: { seller: StaffUserDetail | null; sellerId: string; state: string; submissionId: string }) {
  const sellingLabel: Record<string, string> = { approved: 'Approved seller', pending_review: 'Selling under review', rejected: 'Selling declined', not_requested: 'Not a seller yet' }
  return (
    <Card id="unit-seller" title="Seller">
      <p className="unit__person">
        <b><Link className="unit__link" to={`/admin/people/${sellerId}`}>{seller?.user.displayName ?? 'Open the seller'}</Link></b>
        {seller && <small>{sellingLabel[seller.user.sellingState] ?? seller.user.sellingState}</small>}
      </p>
      <SellerContact phone={seller?.user.phone} email={seller?.user.email} />
      <FactGrid facts={[
        { label: 'Payout', value: payoutText(state), wide: true },
        { label: 'Submission', value: <span className="tg-mono">{submissionId.slice(0, 8)}</span>, wide: true },
      ]} />
    </Card>
  )
}

/** TG-376: why this unit is going home, and the next step: pack and ship it, or mark it delivered. */
function SendHomePanel({ itemId, onDone }: { itemId: string; onDone: () => void }) {
  const list = useApi(() => api.sendHomeList(), [itemId])
  const [open, setOpen] = useState<'ship' | 'delivered' | 'problem' | null>(null)
  const row = (list.data ?? []).find((r) => r.itemId === itemId)
  if (!row) return null
  const done = () => { list.reload(); onDone() }
  const who = row.fromState === 'LISTED' || row.fromState === 'UNSOLD_REVIEW' ? 'The seller took this off sale' : sendHomeWhy(row.fromState)
  return (
    <div className="unit__notice">
      <StatusNotice tone="warn" icon="↩" action={row.step === 'problem'
        ? <button className="tg-button tg-button--primary" onClick={() => setOpen('problem')}>Review problem</button>
        : row.step === 'on_the_way' ? <button className="tg-button tg-button--primary" onClick={() => setOpen('delivered')}>Mark delivered</button>
        : row.step === 'packing' && <button className="tg-button tg-button--primary" onClick={() => setOpen('ship')}>Plan return</button>}>
        {row.step === 'problem' ? (
          <>
            <p><strong>The seller reported a problem with the return.</strong> {returnProblem(row.problem?.reason)?.staff}, {relative(row.problem?.reportedAt)}.</p>
            <p className="tg-muted">“{row.problem?.note}”</p>
          </>
        ) : row.step === 'delivered' ? (
          <>
            <p><strong>Waiting for the seller to confirm they have it.</strong> Delivered {dateOnly(row.leg?.deliveredAt)}.</p>
            {row.leg?.answerBy && <p className="tg-muted">With no answer, the return closes by itself on {dateTime(row.leg.answerBy)}.</p>}
          </>
        ) : row.leg ? (
          <>
            <p><strong>On its way back to the seller.</strong> {courierName(row.leg.courierCode)} · tracking <span className="tg-mono">{row.leg.trackingNumber}</span>{row.leg.dispatchedAt ? ` · sent ${dateOnly(row.leg.dispatchedAt)}` : ''}</p>
            <p className="tg-muted">Mark it delivered once the courier shows it delivered. We then ask the seller to confirm.</p>
          </>
        ) : (
          <>
            <p><strong>{who}{row.since ? `, ${relative(row.since)}` : ''}.</strong>{row.note ? <> Note: “{row.note}”.</> : null}</p>
            <p className="tg-muted">
              Pack it{row.binCode ? ` from bin ${row.binCode}` : ''} and send it to {row.address ? `${row.address.name ?? row.sellerName}, ${[row.address.city, row.address.pincode].filter(Boolean).join(' ')}` : `${row.sellerName ?? 'the seller'} (no address on file: call them first)`}.
            </p>
          </>
        )}
      </StatusNotice>
      {open === 'ship' && <SendHomeDialog row={row} onClose={() => setOpen(null)} onDone={done} />}
      {open === 'problem' && <ReturnProblemDialog row={row} onClose={() => setOpen(null)} onDone={done} />}
      {open === 'delivered' && <SendHomeDeliveredDialog row={row} onClose={() => setOpen(null)} onDone={done} />}
    </div>
  )
}
