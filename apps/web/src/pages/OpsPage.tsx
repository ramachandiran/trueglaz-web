import { useMemo, useState, type ReactNode } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import { rowOpen } from '../components/rowOpen'
import {
  gradeStaffText, gradeText, titleWithoutGrade,
  api, ApiError, dateOnly, dateTime, isStaff, money, relative, STATE_LABELS, useApi, useSession,
  RETURN_STEP_STAFF, returnProblem, sendHomeWhy, courierName,
  type BenchReport, type ConsignmentItem, type InboundClock, type ManagedListing, type PriceDecision, type ReviewRequest, type SendHomeRow, type Submission, type Technician, STAFF_CANCEL_REASONS, type HeldUnit } from '@trueglaz/core'
import { GradeBadge, StateBadge } from '../components/ui'
import { QueueScreen } from '../components/QueueScreen'
import { pageOf, useClearParams, useQueryState } from '../components/useQueryState'
import { useSort, SortTh, type SortState, type SortValue } from '../components/useSort'
import { downloadCsv, ExportButton, rupees } from '../components/csv'
import { useStaffNotice } from '../components/staffNotice'
import { ActionDialog, Comment, Facts, Field, ReceiveDialog, ReopenDialog, ReturnProblemDialog, SendHomeDeliveredDialog, SendHomeDialog, sendHomeAddress } from '../components/OpsDialogs'
import './OpsPage.css'

// TG-367: a technician works three queues of their own (waiting, progress, closed); staff see the whole bench (inspect).
type Queue = 'intake' | 'shipping' | 'inbound' | 'inspect' | 'waiting' | 'progress' | 'closed' | 'price' | 'decision' | 'listed' | 'home' | 'wanted'

/** How a widget's state filter reads in the "Showing …" line. */
const STATE_NAMES: Record<string, string> = {
  RECEIVED: 'Received, ready to inspect',
  AWAITING_INSPECTION: 'Queued for a technician',
  IN_INSPECTION: 'On the bench',
}

/** Where a buyer's request can end up (TG-326), and the order the tabs show them in. */
const REQUEST_STATES: Array<{ key: string; label: string }> = [
  { key: 'submitted', label: 'To review' }, { key: 'published', label: 'On the board' }, { key: 'fulfilled', label: 'Fulfilled' },
  { key: 'rejected', label: 'Turned down' }, { key: 'withdrawn', label: 'Withdrawn' }, { key: 'expired', label: 'Expired' }, { key: 'all', label: 'All' },
]
const REQUEST_STATE_LABEL: Record<string, string> = Object.fromEntries(REQUEST_STATES.map((x) => [x.key, x.label]))

const REJECT_REASONS = [
  { code: 'too_vague', label: 'Too vague to act on' },
  { code: 'not_our_category', label: "Not something TrueGlaz deals in" },
  { code: 'unrealistic_budget', label: 'Budget far below what these sell for' },
  { code: 'duplicate_request', label: 'Already asked for by this buyer' },
  { code: 'contact_details', label: 'Contains contact details or an off-platform offer' },
  { code: 'inappropriate', label: 'Inappropriate wording' },
]

const INTAKE_REASONS = ['insufficient_detail', 'prohibited_item', 'price_unrealistic']

/**
 * The operations floor, organised by what is waiting rather than by entity.
 *
 * Four queues, one shape. It used to be a column of cards per queue, each laid
 * out differently from the next and from Inventory, so a staff member moving
 * between screens had to relearn where things were and could not tell how big a
 * queue was until they opened it. It now wears the same chrome as Inventory —
 * counted tabs, a search box, a table, pagination — from QueueScreen, so a
 * change to the shape reaches both.
 *
 * What stays different is the row, because a submission, an item and a buyer's
 * request have nothing in common but the frame around them.
 */
/**
 * Seller intake (TG-323): gear coming in from sellers, from approval to on sale. With mode="requests" the same
 * frame shows the one queue that is not that, the buyers' Wanted-board posts, as its own screen (Buyer requests).
 */
export function OpsPage({ mode = 'intake' }: { mode?: 'intake' | 'requests' }) {
  const { session } = useSession()
  // ?tab= lets the control room open the exact queue a piece of work sits in.
  const [tabParam, setTabParam] = useQueryState('tab', 'intake')
  const queue = tabParam as Queue
  const [search, setSearch] = useQueryState('q')
  const [pageParam, setPageParam] = useQueryState('page', '1')
  const page = pageOf(pageParam)
  const setPage = (n: number) => setPageParam(String(n))
  // Filters a Control room widget can open a queue with (TG-126).
  const [stateParam] = useQueryState('state')
  const [overdueParam] = useQueryState('overdue')
  // My bench (TG-203): a technician starts on their own units; staff on everyone's.
  const [benchParam, setBenchParam] = useQueryState('bench')
  // Buyer requests: which outcome is on screen (TG-326). New requests first, because they are the ones waiting on a person.
  const [statusParam, setStatusParam] = useQueryState('status', 'submitted')
  // The outcome of a bulk action, kept here because the table reloads under it.
  const clearParams = useClearParams()
  const perPage = 25

  // Intake and pricing are staff work. A technician asking for them gets a 403,
  // so they are not asked for: an error where a queue should be reads as the
  // page being broken, not as a role they do not hold.
  const staff = isStaff(session)
  const pending = useApi(() => (staff ? api.pendingSubmissions() : Promise.resolve([])), [staff])
  const received = useApi(() => api.itemQueue('RECEIVED'), [])
  const awaitingInspection = useApi(() => api.itemQueue('AWAITING_INSPECTION'), [])
  const inInspection = useApi(() => api.itemQueue('IN_INSPECTION'), [])
  const graded = useApi(() => (staff ? api.itemQueue('GRADED') : Promise.resolve([])), [staff])
  // Buyer requests (TG-326) shows every request, whatever became of it; Seller intake does not read them at all.
  const wanted = useApi(() => (staff && mode === 'requests' ? api.allRequests() : Promise.resolve([] as ReviewRequest[])), [staff, mode])
  const roster = useApi(() => api.technicians(), [])
  // The bench clock (TG-198): how long each unit has waited since it arrived, and the week's figures.
  const insights = useApi(() => api.staffInsights(), [])
  // TG-425: units back here because we cancelled their order, so whoever checks one knows what to look for.
  const heldList = useApi(() => api.heldUnits(), [])
  const held = useMemo(() => new Map((heldList.data ?? []).map((h) => [h.itemId, h] as const)), [heldList.data])
  const arrived = useMemo(
    () => new Map((insights.data?.bench ?? []).map((b) => [b.itemId, b.receivedAt] as const)),
    [insights.data],
  )
  // Approved boxes still at the seller's (Awaiting shipment, TG-361) and boxes on their way (Inbound) are two
  // queues: staff chase the first, and receive the second.
  const preApproved = useApi(() => (staff ? api.itemQueue('PRE_APPROVED') : Promise.resolve([])), [staff])
  const inTransit = useApi(() => (staff ? api.itemQueue('IN_TRANSIT_INBOUND') : Promise.resolve([])), [staff])
  // The ship-by clock for each box. Kept out of the queue's own error: an API
  // without it should still show and receive boxes, just without the dates.
  const shipClock = useApi(() => (staff ? api.inboundClock() : Promise.resolve([] as InboundClock[])), [staff])
  const clock = useMemo(
    () => new Map((shipClock.data ?? []).map((c) => [c.submissionId, c] as const)),
    [shipClock.data],
  )
  // Prices waiting on the seller (TG-365): the units, and the approval that says why and until when. As with the
  // ship-by clock, an API without the second still shows the units, just without the dates.
  const awaitingPrice = useApi(() => (staff ? api.itemQueue('AWAITING_SELLER_APPROVAL') : Promise.resolve([])), [staff])
  const decisionList = useApi(() => (staff ? api.priceDecisions() : Promise.resolve([] as PriceDecision[])), [staff])
  const decisions = useMemo(() => new Map((decisionList.data ?? []).map((x) => [x.itemId, x] as const)), [decisionList.data])
  // TG-376: units going back to their sellers, to pack and then to see delivered.
  const sendHome = useApi(() => (staff ? api.sendHomeList() : Promise.resolve([] as SendHomeRow[])), [staff])
  // Live listings, so staff can reprice one without leaving Operations.
  const listed = useApi(() => (staff ? api.managedListings() : Promise.resolve([])), [staff])
  // The catalogue, to turn an item's productModelId into a readable model name.
  const models = useApi(() => api.models(), [])
  // TG-210: the seller's name on Intake and Inbound rows.
  const people = useApi(() => (staff ? api.staffUsers('', '') : Promise.resolve([])), [staff])
  const sellers = useMemo(() => new Map((people.data ?? []).map((u) => [u.userId, u.displayName])), [people.data])
  // TG-363: a phone number on the rows staff chase, so a call is one tap.
  const phones = useMemo(() => new Map((people.data ?? []).filter((u) => u.phone).map((u) => [u.userId, u.phone as string])), [people.data])
  const names = useMemo(
    () => new Map((models.data?.content ?? []).map((m) => [m.id, m.name] as const)),
    [models.data],
  )

  /** One row per submission, because a box is received whole, not item by item. */
  const boxesOf = (list: ConsignmentItem[]) => {
    const by = new Map<string, ConsignmentItem[]>()
    for (const i of list) by.set(i.submissionId, [...(by.get(i.submissionId) ?? []), i])
    return [...by.entries()].map(([id, items]) => ({ id, items }))
  }
  const shippingRows = useMemo(() => boxesOf(preApproved.data ?? []), [preApproved.data])
  const inboundRows = useMemo(() => boxesOf(inTransit.data ?? []), [inTransit.data])

  // TG-367: each unit's report, with how many required answers are in and whether the technician has closed it.
  // A technician gets their own (and what they closed lately); staff get everyone's open and waiting reports.
  const benchList = useApi(() => api.inspectionBench(), [])
  const reportOf = useMemo(() => new Map((benchList.data ?? []).map((b) => [b.itemId, b] as const)), [benchList.data])
  const isClosed = (b: BenchReport | undefined) => !!b?.submittedAt
  const techs = useMemo(() => new Map((roster.data ?? []).map((t) => [t.id, t.displayName] as const)), [roster.data])

  // A closed inspection has left the bench: it waits for listing, where staff confirm the grade (TG-367).
  const inspectRows = useMemo(
    () => [...(received.data ?? []), ...(awaitingInspection.data ?? []), ...(inInspection.data ?? [])]
      .filter((i) => !isClosed(reportOf.get(i.id))),
    [received.data, awaitingInspection.data, inInspection.data, reportOf],
  )
  // Waiting for listing: closed inspections whose grade staff have yet to confirm, then graded units to price.
  const listingRows = useMemo(
    () => [...(benchList.data ?? []).filter((b) => isClosed(b) && b.qcState === 'pending').map((b) => b.item), ...(graded.data ?? [])],
    [benchList.data, graded.data],
  )
  // The technician's three tabs hold only their own units.
  const me = session?.userId
  const waitingRows = useMemo(
    () => (awaitingInspection.data ?? []).filter((i) => i.assignedTechnicianUserId === me),
    [awaitingInspection.data, me],
  )
  const progressRows = useMemo(() => (benchList.data ?? []).filter((b) => !isClosed(b)).map((b) => b.item), [benchList.data])
  const closedRows = useMemo(() => (benchList.data ?? []).filter(isClosed).map((b) => b.item), [benchList.data])

  // The session arrives after the first render, so the open queue is derived
  // rather than stored — a technician must never land on a tab that is not there.
  const allowed: Queue[] = mode === 'requests' ? ['wanted'] : staff ? ['intake', 'shipping', 'inbound', 'inspect', 'price', 'decision', 'listed', 'home'] : ['waiting', 'progress', 'closed']
  // A seller took an item off sale while this page is open: it moves from On sale to Return to seller (TG-412).
  useStaffNotice(['staff_item_withdrawn', 'staff_return_confirmed', 'staff_return_problem'], () => { if (staff && mode === 'intake') { listed.reload(); sendHome.reload() } })
  const active = allowed.includes(queue) ? queue : allowed[0]

  const statusTabs = REQUEST_STATES.map((st) => ({
    key: st.key, label: st.label,
    count: st.key === 'all' ? (wanted.data?.length ?? 0) : (wanted.data ?? []).filter((r) => r.state === st.key).length,
  }))
  const requestStatus = REQUEST_STATES.some((x) => x.key === statusParam) ? statusParam : 'submitted'
  const tabs = mode === 'requests' ? statusTabs : [
    staff && { key: 'intake', label: 'Intake', count: pending.data?.length ?? 0 },
    staff && { key: 'shipping', label: 'Awaiting shipment', count: shippingRows.length },
    staff && { key: 'inbound', label: 'Inbound', count: inboundRows.length },
    { key: 'inspect', label: 'Inspection', count: inspectRows.length },
    !staff && { key: 'waiting', label: 'Waiting for inspection', count: waitingRows.length },
    !staff && { key: 'progress', label: 'In inspection', count: progressRows.length },
    !staff && { key: 'closed', label: 'Closed', count: closedRows.length },
    staff && { key: 'price', label: 'Waiting for listing', count: listingRows.length },
    staff && { key: 'decision', label: 'Seller price', count: awaitingPrice.data?.length ?? 0 },
    staff && { key: 'listed', label: 'On sale', count: listed.data?.length ?? 0 },
    staff && { key: 'home', label: 'Return to seller', count: sendHome.data?.length ?? 0 },
    staff && { key: 'wanted', label: 'Requests', count: wanted.data?.length ?? 0 },
  ].filter(Boolean).filter((t) => allowed.includes((t as { key: Queue }).key)) as Array<{ key: string; label: string; count: number }>

  const source = {
    intake: pending,
    shipping: { ...preApproved, data: shippingRows, error: preApproved.error ?? shipClock.error,
                // Chasing, extending or lapsing a box changes this queue and only this one; receiving it early moves it on.
                reload: () => { preApproved.reload(); inTransit.reload(); received.reload(); shipClock.reload() } },
    inbound: { ...inTransit, data: inboundRows,
               // Receiving a box empties this queue and fills the next one, so
               // the Inspection count has to be refreshed with it or the tab
               // row contradicts the table underneath it.
               reload: () => { inTransit.reload(); received.reload(); shipClock.reload() } },
    inspect: { ...received, data: inspectRows, error: received.error ?? awaitingInspection.error ?? inInspection.error,
               loading: received.loading || awaitingInspection.loading || inInspection.loading,
               reload: () => { received.reload(); awaitingInspection.reload(); inInspection.reload(); insights.reload(); benchList.reload() } },
    waiting: { ...awaitingInspection, data: waitingRows, reload: () => { awaitingInspection.reload(); benchList.reload() } },
    progress: { ...benchList, data: progressRows },
    closed: { ...benchList, data: closedRows },
    price: { ...graded, data: listingRows, error: graded.error ?? benchList.error, loading: graded.loading || benchList.loading,
             reload: () => { graded.reload(); benchList.reload(); inInspection.reload() } },
    decision: { ...awaitingPrice, reload: () => { awaitingPrice.reload(); decisionList.reload() } },
    listed: { ...listed, loading: listed.loading && !listed.data },
    // Reloaded behind an open dialog when news arrives, so the table stays while it loads (TG-412).
    home: { ...sendHome, loading: sendHome.loading && !sendHome.data },
    wanted,
  }[active]

  const lateFor = (r: any): number => clock.get(r.id)?.daysOverdue ?? 0
  const stateSet = stateParam ? new Set(stateParam.split(',')) : null
  const widget = active === 'inspect' && stateSet
    ? { label: STATE_NAMES[stateParam] ?? stateParam.replace(/_/g, ' ').toLowerCase(), test: (r: any) => stateSet.has(r.currentState) }
    : active === 'shipping' && overdueParam
      ? { label: 'Boxes past their ship-by date', test: (r: any) => lateFor(r) > 0 }
      : null
  // My bench / Everyone is staff's: a technician's own tabs already hold only their units (TG-367).
  const bench = staff ? (benchParam || 'all') : 'all'
  const mineOnly = active === 'inspect' && bench === 'mine'
  const rows: any[] = ((source.data as any[]) ?? [])
    .filter(widget?.test ?? (() => true))
    .filter((r) => mode !== 'requests' || requestStatus === 'all' || r.state === requestStatus)
    .filter((r) => !mineOnly || r.assignedTechnicianUserId === session?.userId)

  // One predicate per queue: the thing a person would actually type.
  const matches = (r: any) => {
    const t = search.trim().toLowerCase()
    if (!t) return true
    const hay = active === 'intake' ? [r.id, sellers.get(r.sellerUserId) ?? null]
      : active === 'shipping' || active === 'inbound' ? [r.id, sellers.get(r.items[0]?.sellerUserId) ?? null, ...r.items.map((i: ConsignmentItem) => i.internalSku)]
      : active === 'decision' ? [r.internalSku, r.serialNumber, sellers.get(r.sellerUserId) ?? null]
      : active === 'home' ? [r.internalSku, r.model, r.sellerName, r.sellerPhone, r.binCode, r.leg?.trackingNumber ?? null]
      // A grade is searched by what people read ("excellent", "A+"), not its code (TG-370).
      : active === 'wanted' ? [r.wanted, r.buyerName, r.note, gradeText(r.minGradeCode)]
      : active === 'listed' ? [r.internalSku, titleWithoutGrade(r.title), r.brandName, r.modelName, gradeText(r.gradeCode), r.sellerName]
        : [r.internalSku, r.serialNumber, gradeText(r.declaredGradeCode), gradeText(r.assignedGradeCode)]
    return hay.some((v: string | null) => v?.toLowerCase().includes(t))
  }
  const filtered = rows.filter(matches)

  // Most recently touched first, so the latest activity is at the top of every
  // queue — except Awaiting shipment, where the box most past its ship-by date
  // leads, because that is the one somebody has to chase today.
  const timeOf = (r: any): number => {
    const v = lastUpdated(active, r, clock)
    return v ? new Date(v).getTime() : 0
  }
  // Only a box still at the seller's is late in a way anyone can act on; one a
  // courier has picked up is coming regardless, so it sorts by time as usual.
  const lateness = (r: any): number => (active === 'shipping' ? lateFor(r) : 0)
  // Seller price: the proposal that lapses soonest leads, because that is the seller to chase today.
  const deadline = (r: any): number => { const x = decisions.get(r.id)?.expiresAt; return x ? new Date(x).getTime() : Infinity }
  // Closed: the inspection closed most recently leads.
  const closedAt = (r: any): number => { const x = reportOf.get(r.id)?.submittedAt; return x ? new Date(x).getTime() : 0 }
  // Return to seller: reported problems first, then units to pack, on the way and waiting for the seller; the oldest leading (TG-376, TG-413).
  const since = (r: any): number => (r.since ? new Date(r.since).getTime() : 0)
  const byDefault = (rs: any[]) => [...rs].sort(active === 'decision'
    ? (a, b) => deadline(a) - deadline(b) || timeOf(b) - timeOf(a)
    : active === 'home' ? (a, b) => HOME_ORDER.indexOf(a.step) - HOME_ORDER.indexOf(b.step) || since(a) - since(b)
    : active === 'closed' ? (a, b) => closedAt(b) - closedAt(a)
    : (a, b) => lateness(b) - lateness(a) || timeOf(b) - timeOf(a))
  // A column the person picked replaces that order; with none picked the queue keeps its own.
  const columns = useMemo(
    () => opsColumns(active, { names, sellers, clock, arrived, decisions, reports: reportOf, techs }),
    [active, names, sellers, clock, arrived, decisions, reportOf, techs],
  )
  const sort = useSort<any>(columns, { key: '', dir: 'asc' })
  const sorted = sort.key ? sort.apply(filtered) : byDefault(filtered)

  const pages = Math.ceil(sorted.length / perPage)
  const validPage = Math.min(Math.max(1, page), pages || 1)
  const shown = sorted.slice((validPage - 1) * perPage, validPage * perPage)

  const go = (next: string) => setTabParam(next, ['state', 'overdue', 'q', 'page', 'sort', 'dir'])
  const onSearch = (v: string) => setSearch(v, ['page'])

  const unit = active === 'intake' || active === 'shipping' || active === 'inbound' ? 'submissions'
    : active === 'wanted' ? 'requests' : active === 'listed' ? 'listings' : 'items'
  const placeholder = active === 'intake' ? 'Search by seller or submission id…'
    : active === 'shipping' || active === 'inbound' ? 'Search by seller, submission or SKU…'
    : active === 'decision' ? 'Search by SKU, serial or seller…'
    : active === 'home' ? 'Search by SKU, seller, bin or tracking…'
    : active === 'wanted' ? 'Search by buyer or what they asked for…'
    : active === 'listed' ? 'Search by item, SKU, grade or seller…'
      : 'Search by SKU, serial or grade…'
  const empty = {
    intake: 'Nothing waiting on approval',
    shipping: 'No approved box is waiting on a seller',
    inbound: 'Nothing on its way in',
    inspect: 'Nothing to inspect',
    waiting: 'Nothing is waiting for you to inspect',
    progress: 'No inspection in progress',
    closed: 'You have not closed an inspection in the last 14 days',
    price: 'Nothing waiting for listing',
    decision: 'No price is waiting on a seller',
    listed: 'Nothing is on sale right now',
    home: 'Nothing is going back to a seller',
    wanted: requestStatus === 'submitted' ? 'Nothing waiting for review' : requestStatus === 'all' ? 'No buyer has asked for anything yet' : 'Nothing here',
  }[active]

  // An old link to late boxes (Inbound with ?overdue) lands on Awaiting shipment, where they are now (TG-361).
  if (mode === 'intake' && queue === 'inbound' && overdueParam && staff) return <Navigate to="/admin/operations?tab=shipping&overdue=1" replace />
  // An old link to the Requests tab lands on its own screen now.
  if (mode === 'intake' && queue === 'wanted' && staff) return <Navigate to="/admin/requests" replace />

  return (
    <>
      <QueueScreen
        title={mode === 'requests' ? 'Buyer requests' : 'Seller intake'}
        subtitle={mode === 'requests' ? 'Every request buyers have made: review the new ones, and see what is on the Wanted board and how the rest ended.' : `Gear coming in from sellers, and going back to them. ${STAGE[active].line}`}
        crumbs={[{ label: 'Control room', to: '/admin' }, { label: mode === 'requests' ? 'Buyer requests' : 'Seller intake' }]}
        headActions={<>
          {mode === 'requests' && <Link to="/wanted" className="c-btn">View the board</Link>}
          <ExportButton shown={filtered.length} total={rows.length}
          onExport={() => exportQueue(active, sorted, { names, sellers, clock, arrived, decisions, reports: reportOf, techs })} />
        </>}
        actions={active === 'inspect' && staff ? (
          <div className="ops__bench" role="group" aria-label="Whose units">
            <button type="button" aria-pressed={bench === 'mine'} onClick={() => setBenchParam(staff ? 'mine' : '', ['page'])}>
              My bench <span>{inspectRows.filter((i) => i.assignedTechnicianUserId === session?.userId).length}</span>
            </button>
            <button type="button" aria-pressed={bench === 'all'} onClick={() => setBenchParam(staff ? '' : 'all', ['page'])}>
              Everyone <span>{inspectRows.length}</span>
            </button>
          </div>
        ) : undefined}
        filter={widget ? { label: widget.label, onClear: () => clearParams('state', 'overdue', 'page') } : null}
        tabs={tabs}
        active={mode === 'requests' ? requestStatus : active}
        onTab={mode === 'requests' ? (k) => setStatusParam(k, ['q', 'page', 'sort', 'dir']) : go}
        search={search}
        onSearch={onSearch}
        searchPlaceholder={placeholder}
        shown={filtered.length}
        total={rows.length}
        unit={unit}
        loading={source.loading}
        error={source.error}
        onRetry={source.reload}
        emptyTitle={mineOnly ? 'Nothing on your bench' : empty}
        emptyHint={mineOnly ? 'Units assigned to you appear here. Switch to Everyone to see the whole bench.' : undefined}
        page={validPage}
        pages={pages}
        onPage={setPage}
      >
        {active === 'intake' && <IntakeTable rows={shown} names={names} sellers={sellers} sort={sort} reload={pending.reload} />}
        {active === 'shipping' && <ShippingTable rows={shown} names={names} sellers={sellers} phones={phones} clock={clock} sort={sort} reload={source.reload} />}
        {active === 'inbound' && <InboundTable rows={shown} names={names} sellers={sellers} phones={phones} clock={clock} sort={sort} reload={source.reload} />}
        {active === 'inspect' && (
          <InspectTable rows={shown} names={names} roster={roster.data ?? []} staff={staff} reports={reportOf} held={held} arrived={arrived} windowHours={insights.data?.inspection.windowHours ?? 48} sort={sort} reload={source.reload} />
        )}
        {(active === 'waiting' || active === 'progress') && (
          <InspectTable rows={shown} names={names} roster={roster.data ?? []} staff={false} reports={reportOf} held={held} arrived={arrived} windowHours={insights.data?.inspection.windowHours ?? 48} sort={sort} reload={source.reload} />
        )}
        {active === 'closed' && <ClosedTable rows={shown} names={names} reports={reportOf} sort={sort} />}
        {active === 'price' && <PricingTable rows={shown} names={names} reports={reportOf} techs={techs} sort={sort} reload={source.reload} />}
        {active === 'decision' && <DecisionTable rows={shown} names={names} sellers={sellers} phones={phones} decisions={decisions} sort={sort} reload={source.reload} />}
        {active === 'listed' && <ListedTable rows={shown} sort={sort} reload={listed.reload} />}
        {active === 'home' && <SendHomeTable rows={shown} sort={sort} reload={sendHome.reload} />}
        {active === 'wanted' && <RequestTable rows={shown} sort={sort} reload={wanted.reload} />}
      </QueueScreen>

    </>
  )
}

/** The order of the Return to seller tab: what needs staff first. */
const HOME_ORDER = ['problem', 'packing', 'on_the_way', 'delivered']

/** Each stage's heading and its one line (TG-198). */
const STAGE: Record<Queue, { title: string; line: string }> = {
  intake: { title: 'Intake', line: 'New submissions to approve or reject. A rejection gives the seller a reason.' },
  shipping: { title: 'Awaiting shipment', line: 'Approved boxes the seller has not posted yet. Remind them, give more time, or let the label lapse. The one most past its ship-by date leads.' },
  inbound: { title: 'Inbound', line: 'Boxes the seller has posted and that are on their way to the hub. Receive each one when it arrives.' },
  inspect: { title: 'Inspection', line: 'Units on the bench, oldest first. Assign, inspect, grade or log defects.' },
  waiting: { title: 'Waiting for inspection', line: 'Units staff have sent to your bench. Start the inspection when you pick one up.' },
  progress: { title: 'In inspection', line: 'Inspections you have started. Answers save as you go; close the inspection once every required answer is in.' },
  closed: { title: 'Closed', line: 'Inspections you closed in the last 14 days, and where each unit is now.' },
  price: { title: 'Waiting for listing', line: 'Inspections the technician has closed: confirm the grade, then set the price to list it.' },
  decision: { title: 'Seller price', line: 'Prices waiting on the seller: below their floor, a downgrade, or manual pricing. Remind them before the deadline, because when it passes the unit moves to Seller declined. The nearest deadline leads.' },
  listed: { title: 'Listed', line: 'Everything on sale now. Reprice without leaving Seller intake.' },
  home: { title: 'Return to seller', line: 'Units going back to their sellers: taken off sale, unsold, declined or failed. Pack and ship each one, then mark it delivered. It closes when the seller confirms they have it.' },
  wanted: { title: 'Requests', line: 'What buyers have asked for. Publish to the Wanted board or turn down.' },
}

/** Hours since a unit arrived, red past the window. */
function WaitingCell({ at, windowHours }: { at: string | null | undefined; windowHours: number }) {
  if (!at) return <td className="tg-muted">—</td>
  const h = Math.max(0, Math.floor((Date.now() - Date.parse(at)) / 3600000))
  const late = h > windowHours
  const text = h < 1 ? 'under 1 h' : h < 48 ? `${h} h` : `${Math.floor(h / 24)} d ${h % 24} h`
  return <td className={late ? "c-late ops__wait" : "ops__wait"} title={`Arrived ${dateTime(at)}`}>{text}{late && <span className="tg-visually-hidden"> (past {windowHours} hours)</span>}</td>
}

/**
 * The best human name for an item: its catalogue model, else what the seller
 * typed, else null — the caller then uses the SKU as the title.
 */
function itemTitle(i: { productModelId: string | null; modelFreeText: string | null }, names: Map<string, string>): string | null {
  return (i.productModelId ? names.get(i.productModelId) ?? null : null) || i.modelFreeText || null
}

/**
 * The leading cell every item queue shares: the model as the row title, the SKU
 * as a muted second line. The SKU only appears there when there is a real name
 * above it — otherwise it is the title, and printing it twice was the bug this
 * replaces.
 */
function ItemCell({ item, names, meta }: { item: ConsignmentItem; names: Map<string, string>; meta?: ReactNode }) {
  const name = itemTitle(item, names)
  return (
    <td>
      <span className="ops__model">{name ?? item.internalSku}</span>
      {(name || meta) && (
        <span className="ops__gear">
          {name && <span className="tg-mono">{item.internalSku}</span>}
          {name && meta ? ' · ' : null}
          {meta}
        </span>
      )}
    </td>
  )
}

/** The newest of several timestamps, ignoring the missing ones. */
function latest(...at: Array<string | null | undefined>): string | null {
  return at.reduce<string | null>((m, v) => (v && (!m || new Date(v) > new Date(m)) ? v : m), null)
}

/**
 * What each column of each queue sorts by, and what each queue exports. The
 * Intake rows carry no item detail of their own (the table fetches it per row),
 * so that queue sorts and exports by seller and date only.
 */
interface OpsCtx {
  names: Map<string, string>; sellers: Map<string, string>; clock: Map<string, InboundClock>; arrived: Map<string, string | null>; decisions: Map<string, PriceDecision>
  /** TG-367: each unit's inspection report, and technicians' names. */
  reports: Map<string, BenchReport>; techs: Map<string, string>
}

/** A closed inspection whose grade staff have yet to confirm (TG-367). */
function gradeToConfirm(b: BenchReport | undefined): boolean {
  return !!b?.submittedAt && b.qcState === 'pending'
}

/** Where a closed inspection's unit is now, in the technician's words. */
function closedStatus(i: ConsignmentItem, b: BenchReport | undefined): string {
  if (gradeToConfirm(b) || ['IN_INSPECTION', 'GRADED', 'PRICE_PROPOSED', 'AWAITING_SELLER_APPROVAL'].includes(i.currentState)) return 'Waiting for listing'
  return STATE_LABELS[i.currentState] ?? i.currentState.replace(/_/g, ' ').toLowerCase()
}

function opsColumns(queue: Queue, c: OpsCtx): Record<string, (r: any) => SortValue> {
  const title = (i: ConsignmentItem) => itemTitle(i, c.names) ?? i.internalSku
  const updated = (r: any) => lastUpdated(queue, r, c.clock)
  switch (queue) {
    case 'intake': return { seller: (r) => c.sellers.get(r.sellerUserId), submitted: (r) => r.submittedAt, updated }
    case 'shipping':
    case 'inbound': return {
      item: (r) => title(r.items[0]), seller: (r) => c.sellers.get(r.items[0]?.sellerUserId),
      shipby: (r) => c.clock.get(r.id)?.shipBy, status: (r) => r.items[0]?.currentState, updated,
    }
    case 'inspect':
    case 'waiting':
    case 'progress': return {
      item: title, declared: (i) => i.declaredGradeCode, waiting: (i) => c.arrived.get(i.id), status: (i) => i.currentState, updated,
    }
    case 'closed': return {
      item: title, grade: (i) => c.reports.get(i.id)?.finalGradeCode ?? c.reports.get(i.id)?.proposedGradeCode,
      closed: (i) => c.reports.get(i.id)?.submittedAt, status: (i) => closedStatus(i, c.reports.get(i.id)),
    }
    case 'price': return {
      item: title, grade: (i) => i.assignedGradeCode ?? c.reports.get(i.id)?.proposedGradeCode,
      closedby: (i) => c.techs.get(c.reports.get(i.id)?.technicianUserId ?? i.assignedTechnicianUserId ?? ''),
      asking: (i) => i.askingAmountMinor, floor: (i) => i.floorAmountMinor, status: (i) => (gradeToConfirm(c.reports.get(i.id)) ? 0 : 1), updated,
    }
    case 'decision': return {
      item: title, seller: (i) => c.sellers.get(i.sellerUserId), proposed: (i) => c.decisions.get(i.id)?.proposedAmountMinor,
      floor: (i) => i.floorAmountMinor, decideby: (i) => c.decisions.get(i.id)?.expiresAt, updated,
    }
    case 'listed': return {
      item: (l) => titleWithoutGrade(l.title), grade: (l) => l.gradeCode, seller: (l) => l.sellerName,
      floor: (l) => l.floorMinor, price: (l) => l.priceMinor, updated,
    }
    case 'home': return {
      item: (r) => r.model ?? r.internalSku, seller: (r) => r.sellerName, why: (r) => sendHomeWhy(r.fromState), since: (r) => r.since,
      bin: (r) => r.binCode, status: (r) => HOME_ORDER.indexOf(r.step),
    }
    case 'wanted': return { wanted: (r) => r.wanted, buyer: (r) => r.buyerName, upto: (r) => r.maxPriceMinor, asked: (r) => r.createdAt, status: (r) => r.state, updated }
  }
}

/** The queue on screen, in the order on screen. */
function exportQueue(queue: Queue, rows: any[], c: OpsCtx) {
  const title = (i: ConsignmentItem) => itemTitle(i, c.names) ?? ''
  const when = (r: any) => lastUpdated(queue, r, c.clock)
  switch (queue) {
    case 'intake':
      return downloadCsv('intake', ['Submission', 'Seller', 'Submitted', 'Last updated'],
        rows.map((r) => [r.id, c.sellers.get(r.sellerUserId), r.submittedAt, when(r)]))
    case 'shipping':
    case 'inbound':
      return downloadCsv(queue === 'shipping' ? 'awaiting-shipment' : 'inbound', ['Submission', 'Seller', 'Units', 'Item', 'Status', 'Ship by', 'Last updated'],
        rows.map((r) => [r.id, c.sellers.get(r.items[0]?.sellerUserId), r.items.map((i: ConsignmentItem) => i.internalSku).join(' '),
          title(r.items[0]), r.items[0]?.currentState, c.clock.get(r.id)?.shipBy, when(r)]))
    case 'closed':
      return downloadCsv('closed-inspections', ['SKU', 'Item', 'Grade', 'Closed', 'Status'],
        rows.map((i) => [i.internalSku, title(i), gradeText(c.reports.get(i.id)?.finalGradeCode ?? c.reports.get(i.id)?.proposedGradeCode),
          c.reports.get(i.id)?.submittedAt, closedStatus(i, c.reports.get(i.id))]))
    case 'inspect':
    case 'waiting':
    case 'progress':
      return downloadCsv('inspection', ['SKU', 'Item', 'Declared grade', 'Status', 'Arrived', 'Last updated'],
        rows.map((i) => [i.internalSku, title(i), gradeText(i.declaredGradeCode), i.currentState, c.arrived.get(i.id), when(i)]))
    case 'price':
      return downloadCsv('waiting-for-listing', ['SKU', 'Item', 'Grade', 'Status', 'Asking (INR)', 'Floor (INR)', 'Last updated'],
        rows.map((i) => [i.internalSku, title(i), gradeText(i.assignedGradeCode ?? c.reports.get(i.id)?.proposedGradeCode),
          gradeToConfirm(c.reports.get(i.id)) ? 'Grade to confirm' : 'Ready to price', rupees(i.askingAmountMinor), rupees(i.floorAmountMinor), when(i)]))
    case 'decision':
      return downloadCsv('seller-price', ['SKU', 'Item', 'Seller', 'Why', 'Proposed (INR)', 'Floor (INR)', 'Decide by', 'Last updated'],
        rows.map((i) => [i.internalSku, title(i), c.sellers.get(i.sellerUserId), DECISION_WHY[c.decisions.get(i.id)?.requiredReason ?? ''] ?? '',
          rupees(c.decisions.get(i.id)?.proposedAmountMinor), rupees(i.floorAmountMinor), c.decisions.get(i.id)?.expiresAt, when(i)]))
    case 'listed':
      return downloadCsv('listed', ['SKU', 'Item', 'Grade', 'Seller', 'Floor (INR)', 'Price (INR)', 'Listed', 'Last updated'],
        rows.map((l) => [l.internalSku, titleWithoutGrade(l.title), gradeText(l.gradeCode), l.sellerName, rupees(l.floorMinor), rupees(l.priceMinor), l.listedAt, when(l)]))
    case 'home':
      return downloadCsv('return-to-seller', ['SKU', 'Item', 'Seller', 'Phone', 'Why', 'Note', 'Since', 'Bin', 'Status', 'Courier', 'Tracking', 'Address'],
        rows.map((r: SendHomeRow) => [r.internalSku, r.model, r.sellerName, r.sellerPhone, sendHomeWhy(r.fromState), r.note, r.since, r.binCode,
          RETURN_STEP_STAFF[r.step], courierName(r.leg?.courierCode), r.leg?.trackingNumber, sendHomeAddress(r.address)]))
    case 'wanted':
      return downloadCsv('buyer-requests', ['Wanted', 'Buyer', 'Up to (INR)', 'Minimum grade', 'Note', 'Status', 'Asked', 'Last updated'],
        rows.map((r) => [r.wanted, r.buyerName, rupees(r.maxPriceMinor), gradeText(r.minGradeCode), r.note, REQUEST_STATE_LABEL[r.state] ?? r.state, r.createdAt, when(r)]))
  }
}

/**
 * When a row last changed, one rule per queue. Submissions and requests fall
 * back to when they were made if the API predates their updatedAt; an inbound
 * box is the newest of its items and its own ship-by changes.
 */
function lastUpdated(queue: Queue, r: any, clock: Map<string, InboundClock>): string | null {
  switch (queue) {
    case 'intake': return latest(r.updatedAt, r.submittedAt, r.createdAt)
    case 'shipping':
    case 'inbound': return latest(clock.get(r.id)?.updatedAt, ...r.items.map((i: ConsignmentItem) => i.updatedAt))
    case 'listed': return latest(r.updatedAt, r.listedAt)
    case 'home': return latest(r.problem?.reportedAt, r.leg?.deliveredAt, r.leg?.dispatchedAt, r.since)
    case 'wanted': return latest(r.updatedAt, r.createdAt)
    default: return r.updatedAt ?? null
  }
}

/**
 * The ship-by date, and how it stands: due in a few days, late by some, or
 * already posted. A late box also says when it lapses on its own, so nobody
 * chases a seller the sweep is about to void anyway.
 */
function ShipByCell({ clock, unposted }: { clock?: InboundClock; unposted: boolean }) {
  if (!clock?.shipBy) return <td className="tg-muted">—</td>
  const today = new Date(); today.setHours(0, 0, 0, 0)
  const due = new Date(`${clock.shipBy}T00:00:00`)
  const daysLeft = Math.round((due.getTime() - today.getTime()) / 86400000)
  return (
    <td>
      <span>{dateOnly(clock.shipBy)}</span>
      {!unposted ? (
        <span className="ops__gear">Posted</span>
      ) : clock.daysOverdue > 0 ? (
        <>
          <span className="tg-badge tg-badge--bad ops__late">{clock.daysOverdue} day{clock.daysOverdue === 1 ? '' : 's'} late</span>
          {clock.lapsesOn && <span className="ops__gear">Lapses {dateOnly(clock.lapsesOn)}</span>}
        </>
      ) : (
        <span className="ops__gear">{daysLeft === 0 ? 'Due today' : `Due in ${daysLeft} day${daysLeft === 1 ? '' : 's'}`}</span>
      )}
    </td>
  )
}

/** "3 hours ago", with the exact time underneath and on hover. */
function UpdatedCell({ at }: { at: string | null }) {
  if (!at) return <td className="tg-muted">—</td>
  return (
    <td className="ops__updated">
      <time dateTime={at} title={dateTime(at)}>{relative(at)}</time>
      <span className="ops__gear">{dateTime(at)}</span>
    </td>
  )
}

/** The rows' popups (TG-210): one open at a time, closed by Cancel, Esc or a done action. */
function useDialog() {
  const [dialog, setDialog] = useState<ReactNode>(null)
  return { dialog, open: setDialog, close: () => setDialog(null) }
}

/** Approve (with a comment on the record) or reject (with a reason the seller sees). */
function IntakeTable({ rows, names, sellers, sort, reload }: { rows: Submission[]; names: Map<string, string>; sellers: Map<string, string>; sort: SortState<any>; reload: () => void }) {
  const d = useDialog()
  return (
    <>
      <table className="q__table">
        <thead>
          <tr>
            <th>Item</th>
            <SortTh sort={sort} k="seller">Seller</SortTh>
            <SortTh sort={sort} k="submitted" first="desc">Submitted</SortTh>
            <SortTh sort={sort} k="updated" first="desc">Last updated</SortTh>
            <th>Action</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((s) => <IntakeRow key={s.id} s={s} names={names} seller={sellers.get(s.sellerUserId) ?? '—'} reload={reload} dialog={d} />)}
        </tbody>
      </table>
      {d.dialog}
    </>
  )
}

function IntakeRow({ s, names, seller, reload, dialog }: { s: Submission; names: Map<string, string>; seller: string; reload: () => void; dialog: ReturnType<typeof useDialog> }) {
  const navigate = useNavigate()
  const view = useApi(() => api.submission(s.id), [s.id])
  const items = view.data?.items ?? []
  const first = items[0]
  const name = first ? itemTitle(first, names) : null
  const title = first ? (name ?? first.internalSku) : 'Loading…'
  const asked = items.reduce((t, i) => t + i.askingAmountMinor, 0)
  const facts = (): Array<[string, ReactNode]> => [
    ['Seller', seller],
    ['Items', items.map((i) => `${itemTitle(i, names) ?? i.internalSku} (${i.internalSku})`).join(', ') || '—'],
    ['Asking', money(asked)],
    ['Submitted', s.submittedAt ? dateOnly(s.submittedAt) : '—'],
  ]

  return (
    <tr className={first ? 'q__row--click' : undefined} onClick={() => { if (first) navigate(`/admin/units/${first.id}`) }}>
      <td>
        <span className="ops__model">{title}{items.length > 1 ? ` +${items.length - 1} more` : ''}</span>
        {first && (
          <span className="ops__gear">
            {name && <span className="tg-mono">{items.map((i) => i.internalSku).join(', ')} · </span>}
            {money(asked)} asked
          </span>
        )}
      </td>
      <td>{seller}</td>
      <td className="tg-muted">{s.submittedAt ? dateOnly(s.submittedAt) : '—'}</td>
      <UpdatedCell at={latest(s.updatedAt, s.submittedAt, s.createdAt)} />
      <td onClick={(e) => e.stopPropagation()}>
        <span className="ops__inline">
          <button className="tg-button tg-button--primary" disabled={!first} onClick={() => dialog.open(
            <ApproveDialog key={s.id} id={s.id} title={title} facts={facts()} onClose={dialog.close} onDone={reload} />,
          )}>Approve</button>
          <button className="tg-button" disabled={!first} onClick={() => dialog.open(
            <RejectSubmissionDialog key={s.id} id={s.id} title={title} facts={facts()} onClose={dialog.close} onDone={reload} />,
          )}>Reject</button>
        </span>
      </td>
    </tr>
  )
}

function ApproveDialog({ id, title, facts, onClose, onDone }: { id: string; title: string; facts: Array<[string, ReactNode]>; onClose: () => void; onDone: () => void }) {
  const [note, setNote] = useState('')
  return (
    <ActionDialog title={`Approve ${title}?`} confirmLabel="Approve" ready={note.trim().length >= 3} onClose={onClose} onDone={onDone}
      run={() => api.preApprove(id, 'bluedart', note.trim())}>
      <Facts rows={facts} />
      <p className="opsd__hint">The seller gets a shipping label and a date to ship by.</p>
      <Comment required label="Comment" value={note} onChange={setNote} placeholder="Why it is approved (kept on the record)" />
    </ActionDialog>
  )
}

const INTAKE_REASON_LABELS: Record<string, string> = {
  insufficient_detail: 'Not enough detail to judge it',
  prohibited_item: 'Not something TrueGlaz accepts',
  price_unrealistic: 'Asking price far from what it sells for',
}

function RejectSubmissionDialog({ id, title, facts, onClose, onDone }: { id: string; title: string; facts: Array<[string, ReactNode]>; onClose: () => void; onDone: () => void }) {
  const [reason, setReason] = useState('')
  const [note, setNote] = useState('')
  return (
    <ActionDialog title={`Reject ${title}?`} confirmLabel="Reject" destructive ready={!!reason} onClose={onClose} onDone={onDone}
      run={() => api.rejectSubmission(id, reason, note.trim() || undefined)}>
      <Facts rows={facts} />
      <Field label="Reason" required hint="The seller sees this.">
        <select className="tg-select" value={reason} onChange={(e) => setReason(e.target.value)} aria-required>
          <option value="">Choose a reason…</option>
          {INTAKE_REASONS.map((r) => <option key={r} value={r}>{INTAKE_REASON_LABELS[r] ?? r.replace(/_/g, ' ')}</option>)}
        </select>
      </Field>
      <Comment label="Note for the seller" value={note} onChange={setNote} placeholder="What exactly was wrong" />
    </ActionDialog>
  )
}

/**
 * What approval produced, shown where the box now waits: the courier and the
 * tracking number the seller is shipping under.
 */
function InboundInfo({ submissionId }: { submissionId: string }) {
  const ships = useApi(() => api.submissionShipments(submissionId), [submissionId])
  const s = ships.data?.[0]
  if (!s) return null
  return (
    <span className="ops__gear">
      Label issued · {s.courierCode}{s.trackingNumber ? ` · ${s.trackingNumber}` : ''}
    </span>
  )
}

/** Boxes the hub is waiting on: receive one (with its details), give the seller more time, or lapse it. */
/**
 * Awaiting shipment (TG-361): approved boxes the seller has not posted yet. The place to follow up and get the
 * shipping done: how long is left, remind them, give more time, or let it lapse.
 */
/** The seller's name with a tap-to-call number under it (TG-363). The cell stops the row click. */
function SellerCell({ name, phone }: { name: string; phone?: string | null }) {
  return (
    <td onClick={(e) => e.stopPropagation()}>
      {name}
      {phone && <a className="ops__tel" href={`tel:${phone}`}>{phone}</a>}
    </td>
  )
}

function ShippingTable({
  rows, names, sellers, phones, clock, sort, reload,
}: {
  sort: SortState<any>
  rows: Array<{ id: string; items: ConsignmentItem[] }>
  names: Map<string, string>
  sellers: Map<string, string>
  phones: Map<string, string>
  clock: Map<string, InboundClock>
  reload: () => void
}) {
  const navigate = useNavigate()
  const d = useDialog()
  return (
    <>
      <table className="q__table">
        <thead>
          <tr>
            <SortTh sort={sort} k="item">Item</SortTh>
            <SortTh sort={sort} k="seller">Seller</SortTh>
            <SortTh sort={sort} k="shipby">Ship by</SortTh>
            <SortTh sort={sort} k="updated" first="desc">Last updated</SortTh>
            <th>Action</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const first = r.items[0]
            const name = itemTitle(first, names)
            const title = name ?? first.internalSku
            const seller = sellers.get(first.sellerUserId) ?? '—'
            const c = clock.get(r.id)
            // Still at the seller's: the clock applies, so it can be chased, extended or lapsed.
            const unposted = true
            const facts: Array<[string, ReactNode]> = [['Seller', seller], ['In the box', r.items.map((i) => i.internalSku).join(', ')], ['Ship by', c?.shipBy ? dateOnly(c.shipBy) : '—']]
            return (
              <tr key={r.id} className="q__row--click" onClick={() => navigate(`/admin/units/${first.id}`)}>
                <td>
                  <span className="ops__model">{title}{r.items.length > 1 ? ` +${r.items.length - 1} more` : ''}</span>
                  <span className="ops__gear">
                    {name && <span className="tg-mono">{r.items.map((i) => i.internalSku).join(', ')} · </span>}
                    {r.items.length} item{r.items.length === 1 ? '' : 's'}
                  </span>
                  <InboundInfo submissionId={r.id} />
                </td>
                <SellerCell name={seller} phone={phones.get(first.sellerUserId)} />
                <ShipByCell clock={c} unposted={unposted} />
                <UpdatedCell at={latest(c?.updatedAt, ...r.items.map((i) => i.updatedAt))} />
                <td onClick={(e) => e.stopPropagation()}>
                  <span className="ops__inline">
                    <button className="tg-button tg-button--primary" onClick={() => d.open(
                      <ActionDialog key={`${r.id}-remind`} title={`Remind ${seller} to post ${title}?`} confirmLabel="Send reminder"
                        run={() => api.remindSeller(r.id)} onClose={d.close} onDone={reload}>
                        <Facts rows={facts} />
                        <p className="opsd__hint">{seller} gets the ship-by reminder in the app now. You can send one a day.</p>
                      </ActionDialog>,
                    )}>Remind seller</button>
                    <button className="tg-button" onClick={() => d.open(
                      <ActionDialog key={`${r.id}-extend`} title={`Give the seller 7 more days for ${title}?`} confirmLabel="Extend 7 days"
                        run={() => api.extendShipBy(r.id, 7)} onClose={d.close} onDone={reload}>
                        <Facts rows={facts} />
                        <p className="opsd__hint">The ship-by date moves on a week (from today if it has passed) and the seller is told.</p>
                      </ActionDialog>,
                    )}>Extend 7 days</button>
                    <button className="tg-button" onClick={() => d.open(
                      <ActionDialog key={`${r.id}-lapse`} title={`Lapse ${title} now?`} confirmLabel="Lapse it" destructive
                        run={() => api.lapseSubmission(r.id)} onClose={d.close} onDone={reload}>
                        <Facts rows={facts} />
                        <p className="opsd__hint">The label is voided and the seller is told. They can submit again.</p>
                      </ActionDialog>,
                    )}>Lapse now</button>
                    <button className="tg-button" title="Use this when the box arrived before the seller marked it posted" onClick={() => d.open(
                      <ReceiveDialog key={r.id} submissionId={r.id} title={title} seller={seller} items={r.items} onClose={d.close} onDone={reload} />,
                    )}>Receive it</button>
                  </span>
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
      {d.dialog}
    </>
  )
}

function InboundTable({
  rows, names, sellers, phones, clock, sort, reload,
}: {
  sort: SortState<any>
  rows: Array<{ id: string; items: ConsignmentItem[] }>
  names: Map<string, string>
  sellers: Map<string, string>
  phones: Map<string, string>
  clock: Map<string, InboundClock>
  reload: () => void
}) {
  const navigate = useNavigate()
  const d = useDialog()
  return (
    <>
      <table className="q__table">
        <thead>
          <tr>
            <SortTh sort={sort} k="item">Item</SortTh>
            <SortTh sort={sort} k="seller">Seller</SortTh>
            <SortTh sort={sort} k="shipby">Ship by</SortTh>
            <SortTh sort={sort} k="status">Status</SortTh>
            <SortTh sort={sort} k="updated" first="desc">Last updated</SortTh>
            <th>Action</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const first = r.items[0]
            const name = itemTitle(first, names)
            const title = name ?? first.internalSku
            const seller = sellers.get(first.sellerUserId) ?? '—'
            const c = clock.get(r.id)
            const unposted = false
            return (
              <tr key={r.id} className="q__row--click" onClick={() => navigate(`/admin/units/${first.id}`)}>
                <td>
                  <span className="ops__model">{title}{r.items.length > 1 ? ` +${r.items.length - 1} more` : ''}</span>
                  <span className="ops__gear">
                    {name && <span className="tg-mono">{r.items.map((i) => i.internalSku).join(', ')} · </span>}
                    {r.items.length} item{r.items.length === 1 ? '' : 's'}
                  </span>
                  <InboundInfo submissionId={r.id} />
                </td>
                <SellerCell name={seller} phone={phones.get(first.sellerUserId)} />
                <ShipByCell clock={c} unposted={unposted} />
                <td><StateBadge state={first.currentState} /></td>
                <UpdatedCell at={latest(c?.updatedAt, ...r.items.map((i) => i.updatedAt))} />
                <td onClick={(e) => e.stopPropagation()}>
                  <span className="ops__inline">
                    <button className="tg-button tg-button--primary" onClick={() => d.open(
                      <ReceiveDialog key={r.id} submissionId={r.id} title={title} seller={seller} items={r.items} onClose={d.close} onDone={reload} />,
                    )}>Receive</button>
                  </span>
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
      {d.dialog}
    </>
  )
}

/**
 * Staff pick who inspects a unit; the choice is confirmed in a popup. TG-366: until the technician closes the
 * inspection staff can move it to someone else, and a half-written report goes with it. A unit being inspected
 * cannot be left with nobody, so taking it off the bench is only offered before the inspection starts.
 */
function AssignSelect({ item, title, roster, report, reload, dialog }: { item: ConsignmentItem; title: string; roster: Technician[]; report?: BenchReport; reload: () => void; dialog: ReturnType<typeof useDialog> }) {
  const current = roster.find((t) => t.id === item.assignedTechnicianUserId)?.displayName
  const started = item.currentState === 'IN_INSPECTION' || item.currentState === 'RE_INSPECTION'
  // Mid-inspection the report says who holds the unit, whoever it was first assigned to.
  const holder = (started && report?.technicianUserId ? roster.find((t) => t.id === report.technicianUserId)?.displayName : null) ?? current
  const status = started
    ? `In inspection${report ? ` · ${report.answered} of ${report.required} answers saved` : ''}`
    : STATE_NAMES[item.currentState] ?? item.currentState
  return (
    <select
      className="tg-select"
      aria-label="Assign a technician"
      // Mid-inspection the select shows who holds the report (TG-369: it showed a placeholder when the
      // unit had been started without an assignment).
      value={(started ? report?.technicianUserId : null) ?? item.assignedTechnicianUserId ?? ''}
      onChange={(e) => {
        const id = e.target.value
        const who = roster.find((t) => t.id === id)?.displayName
        const again = !!holder && !!id
        dialog.open(
          <ActionDialog key={`${item.id}-${id}`} title={!id ? `Take ${title} off ${holder ?? 'the bench'}?` : again ? `Reassign ${title} to ${who}?` : `Assign ${title} to ${who}?`}
            confirmLabel={!id ? 'Unassign' : again ? 'Reassign' : 'Assign'} run={() => api.assignTechnician(item.id, id || null)} onClose={dialog.close} onDone={reload}>
            <Facts rows={[['Unit', item.internalSku], ['Status', status], ['Now with', holder ?? 'nobody'], ['Goes to', who ?? 'nobody']]} />
            {id && (started
              ? <p className="opsd__hint">Answers, photos and defects stay with the unit. {who} carries on where {holder ?? 'the last technician'} stopped, and is told straight away.</p>
              : <p className="opsd__hint">{who} is told straight away.</p>)}
            {!id && item.currentState === 'AWAITING_INSPECTION' && (
              <p className="opsd__hint">It leaves the inspection queue and goes back to Received, ready to send to someone else.</p>
            )}
          </ActionDialog>,
        )
      }}
    >
      {started ? <option value="" disabled>Assign a technician…</option> : <option value="">{item.assignedTechnicianUserId ? 'Take off the bench' : 'Assign a technician…'}</option>}
      {roster.map((t) => <option key={t.id} value={t.id}>{t.displayName}</option>)}
      {/* A holder who is no longer on the technician roster still reads as someone, not as a blank. */}
      {started && report?.technicianUserId && !roster.some((t) => t.id === report.technicianUserId) && (
        <option value={report.technicianUserId} disabled>Current technician</option>
      )}
    </select>
  )
}

/** TG-369: send a received unit to a technician's bench, choosing the technician here if none is assigned yet. */
function SendDialog({ item, title, roster, onClose, onDone }: { item: ConsignmentItem; title: string; roster: Technician[]; onClose: () => void; onDone: () => void }) {
  const [tech, setTech] = useState(item.assignedTechnicianUserId ?? '')
  const who = roster.find((t) => t.id === tech)?.displayName
  return (
    <ActionDialog title={`Send ${title} to inspection?`} confirmLabel="Send to inspection" ready={!!tech}
      run={() => api.sendToInspection(item.id, tech)} onClose={onClose} onDone={onDone}>
      <Facts rows={[['Unit', item.internalSku], ['Declared', gradeStaffText(item.declaredGradeCode)]]} />
      <label className="opsd__field">
        <span className="opsd__label">Technician<span className="opsd__req"> *</span></span>
        <select className="tg-select" value={tech} onChange={(e) => setTech(e.target.value)} aria-label="Technician">
          <option value="">Choose a technician…</option>
          {roster.map((t) => <option key={t.id} value={t.id}>{t.displayName}</option>)}
        </select>
      </label>
      <p className="opsd__hint">{who ? `It goes on ${who}'s bench as Waiting for inspection, and ${who} is told straight away.` : 'It goes on their bench as Waiting for inspection.'}</p>
    </ActionDialog>
  )
}

/** Received and in progress in one list, because it is one bench. */
function InspectTable({
  rows, names, roster, staff, reports, held, arrived, windowHours, sort, reload,
}: { held: Map<string, HeldUnit>; sort: SortState<any>; rows: ConsignmentItem[]; names: Map<string, string>; roster: Technician[]; staff: boolean; reports: Map<string, BenchReport>; arrived: Map<string, string | null>; windowHours: number; reload: () => void }) {
  const navigate = useNavigate()
  const d = useDialog()
  const bench = (id?: string | null) => roster.find((t) => t.id === id)?.displayName ?? null
  const label = (i: ConsignmentItem) => itemTitle(i, names) ?? i.internalSku

  return (
    <>
    <table className="q__table">
      <thead>
        <tr>
          <SortTh sort={sort} k="item">Item</SortTh>
          <SortTh sort={sort} k="declared">Declared</SortTh>
          {staff && <th>On the bench of</th>}
          <SortTh sort={sort} k="waiting">Waiting</SortTh>
          <SortTh sort={sort} k="status">Status</SortTh>
          <SortTh sort={sort} k="updated" first="desc">Last updated</SortTh>
          <th>Action</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((i) => (
          <tr key={i.id} className="q__row--click" onClick={() => navigate(`/admin/units/${i.id}`)}>
            <ItemCell item={i} names={names}
              meta={reports.get(i.id) && !reports.get(i.id)!.submittedAt ? `${reports.get(i.id)!.answered} of ${reports.get(i.id)!.required} answers saved`
                : held.has(i.id) ? <>Held after we cancelled {held.get(i.id)!.orderNumber}: {STAFF_CANCEL_REASONS[held.get(i.id)!.reasonCode] ?? 'check it again'}</> : undefined} />
            <td><GradeBadge code={i.declaredGradeCode} staff /></td>
            {staff && (
              <td onClick={(e) => e.stopPropagation()}>
                {/* TG-366: staff can move a unit to another technician until the inspection is closed. */}
                {['RECEIVED', 'AWAITING_INSPECTION', 'IN_INSPECTION', 'RE_INSPECTION'].includes(i.currentState)
                  ? <AssignSelect item={i} title={label(i)} roster={roster} report={reports.get(i.id)} reload={reload} dialog={d} />
                  : (bench(i.assignedTechnicianUserId) ?? <span className="tg-muted">unassigned</span>)}
              </td>
            )}
            <WaitingCell at={arrived.get(i.id)} windowHours={windowHours} />
            <td><StateBadge state={i.currentState} /></td>
            <UpdatedCell at={i.updatedAt} />
            <td onClick={(e) => e.stopPropagation()}>
              <span className="ops__inline">
                {/* TG-369: one action per state, and only the one that person can take. Staff queue the
                    work; the technician starts and continues it. */}
                {staff ? (
                  i.currentState === 'RECEIVED' ? (
                    <button className="tg-button tg-button--primary" onClick={() => d.open(
                      <SendDialog key={i.id} item={i} title={label(i)} roster={roster} onClose={d.close} onDone={reload} />,
                    )}>Send to inspection</button>
                  ) : i.currentState === 'AWAITING_INSPECTION' ? (
                    <span className="tg-muted ops__action-note">
                      {bench(i.assignedTechnicianUserId) ? 'Not started yet' : 'Assign a technician'}
                    </span>
                  ) : (
                    <Link className="tg-button" to={`/admin/operations/inspect/${i.id}`}>View progress</Link>
                  )
                ) : i.currentState === 'IN_INSPECTION' || i.currentState === 'RE_INSPECTION' ? (
                  // Already on the bench: the technician resumes their report.
                  <Link className="tg-button tg-button--primary" to={`/admin/operations/inspect/${i.id}`}>Continue →</Link>
                ) : (
                  <button className="tg-button tg-button--primary" onClick={() => d.open(
                    <ActionDialog key={i.id} title={`Start inspecting ${label(i)}?`} confirmLabel="Start inspection"
                      run={() => api.startInspection(i.id)} onClose={d.close} onDone={() => navigate(`/admin/operations/inspect/${i.id}`)}>
                      <Facts rows={[['Unit', i.internalSku], ['Declared', gradeStaffText(i.declaredGradeCode)]]} />
                      <p className="opsd__hint">Opens the inspection report. Answers save as you go.</p>
                    </ActionDialog>,
                  )}>Start inspection</button>
                )}
              </span>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
    {d.dialog}
    </>
  )
}

/**
 * Waiting for listing (TG-367): inspections the technician has closed, whose grade staff confirm on the report,
 * then graded units waiting on a price: the guided price, or one set by hand with the reason.
 */
function PricingTable({ rows, names, reports, techs, sort, reload }: { sort: SortState<any>; rows: ConsignmentItem[]; names: Map<string, string>; reports: Map<string, BenchReport>; techs: Map<string, string>; reload: () => void }) {
  const navigate = useNavigate()
  const d = useDialog()
  const label = (i: ConsignmentItem) => itemTitle(i, names) ?? i.internalSku
  const facts = (i: ConsignmentItem): Array<[string, ReactNode]> => [
    ['Unit', i.internalSku], ['Grade', gradeStaffText(i.assignedGradeCode)], ['Seller asked', money(i.askingAmountMinor)],
    ['Seller floor', i.floorAmountMinor != null ? money(i.floorAmountMinor) : '—'],
  ]
  return (
    <>
      <table className="q__table">
        <thead>
          <tr>
            <SortTh sort={sort} k="item">Item</SortTh>
            <SortTh sort={sort} k="grade">Grade</SortTh>
            <SortTh sort={sort} k="closedby">Closed by</SortTh>
            <SortTh sort={sort} k="asking" first="desc" className="q__num">Asking</SortTh>
            <SortTh sort={sort} k="floor" first="desc" className="q__num">Floor</SortTh>
            <SortTh sort={sort} k="status">Status</SortTh>
            <th>Action</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((i) => {
            const r = reports.get(i.id)
            const confirm = gradeToConfirm(r)
            const by = techs.get(r?.technicianUserId ?? i.assignedTechnicianUserId ?? '')
            return (
            <tr key={i.id} className="q__row--click" onClick={() => navigate(`/admin/units/${i.id}`)}>
              {/* Pricing takes the fee snapshot: it is what the payout will read, whatever the fee table says later. */}
              <ItemCell item={i} names={names} meta={confirm ? `declared ${gradeStaffText(i.declaredGradeCode)}` : `declared ${gradeStaffText(i.declaredGradeCode)} · takes the fee snapshot`} />
              {/* Until staff confirm it, the grade is the technician's proposal. */}
              <td><GradeBadge code={confirm ? r!.proposedGradeCode : i.assignedGradeCode} staff /></td>
              <td>
                {by ?? <span className="tg-muted">—</span>}
                {confirm && r!.submittedAt && <span className="ops__gear">closed {relative(r!.submittedAt)}</span>}
              </td>
              <td className="q__num">{money(i.askingAmountMinor)}</td>
              <td className="q__num">{i.floorAmountMinor != null ? money(i.floorAmountMinor) : '—'}</td>
              <td><span className={`tg-badge${confirm ? ' tg-badge--warn' : ''}`}>{confirm ? 'Grade to confirm' : 'Ready to price'}</span></td>
              <td onClick={(e) => e.stopPropagation()}>
                {confirm ? (
                  // The grade is confirmed on the report itself, by someone other than the technician (TG-367).
                  <span className="ops__inline">
                    <Link className="tg-button tg-button--primary" to={`/admin/operations/inspect/${i.id}`}>Confirm grade</Link>
                  </span>
                ) : (
                <span className="ops__inline">
                  <button className="tg-button tg-button--primary" onClick={() => d.open(
                    <ActionDialog key={i.id} title={`Use the guided price for ${label(i)}?`} confirmLabel="Use guided price"
                      run={async () => {
                        try { await api.propose(i.id, {}) } catch (e) {
                          if (e instanceof ApiError && /guided price/i.test(e.message)) throw new Error('There is no guided price for this model and grade yet. Cancel and use "By hand".')
                          throw e
                        }
                      }} onClose={d.close} onDone={reload}>
                      <Facts rows={facts(i)} />
                      <p className="opsd__hint">The price comes from recent sales of this model and grade. The seller is asked to accept it.</p>
                    </ActionDialog>,
                  )}>Use the guided price</button>
                  <button className="tg-button" onClick={() => d.open(
                    <PriceByHandDialog key={i.id} item={i} title={label(i)} facts={facts(i)} onClose={d.close} onDone={reload} />,
                  )}>By hand</button>
                </span>
                )}
              </td>
            </tr>
            )
          })}
        </tbody>
      </table>
      {d.dialog}
    </>
  )
}

/** A technician's closed inspections (TG-367): the grade they gave, when, and where the unit is now. */
function ClosedTable({ rows, names, reports, sort }: { sort: SortState<any>; rows: ConsignmentItem[]; names: Map<string, string>; reports: Map<string, BenchReport> }) {
  const navigate = useNavigate()
  // TG-373: reopen goes straight to the page, which is editable again.
  const [reopen, setReopen] = useState<{ item: ConsignmentItem; report: BenchReport } | null>(null)
  return (
    <>
    <table className="q__table">
      <thead>
        <tr>
          <SortTh sort={sort} k="item">Item</SortTh>
          <SortTh sort={sort} k="grade">Your grade</SortTh>
          <SortTh sort={sort} k="closed" first="desc">Closed</SortTh>
          <SortTh sort={sort} k="status">Status</SortTh>
          <th>Action</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((i) => {
          const r = reports.get(i.id)
          const status = closedStatus(i, r)
          return (
            <tr key={i.id} className="q__row--click" onClick={() => navigate(`/admin/operations/inspect/${i.id}`)}>
              <ItemCell item={i} names={names} meta={`declared ${gradeStaffText(i.declaredGradeCode)}`} />
              <td><GradeBadge code={r?.finalGradeCode ?? r?.proposedGradeCode ?? null} staff /></td>
              <td>{r?.submittedAt ? <><span>{relative(r.submittedAt)}</span><span className="ops__gear">{dateTime(r.submittedAt)}</span></> : '—'}</td>
              <td><span className={`tg-badge${status === 'Waiting for listing' ? ' tg-badge--warn' : ''}`}>{status}</span></td>
              <td onClick={(e) => e.stopPropagation()}>
                <span className="ops__inline">
                  <Link className="tg-button" to={`/admin/operations/inspect/${i.id}`}>View report</Link>
                  {r && gradeToConfirm(r) && ['IN_INSPECTION', 'RE_INSPECTION'].includes(i.currentState) && (
                    <button type="button" className="tg-button" onClick={() => setReopen({ item: i, report: r })}>Reopen</button>
                  )}
                </span>
              </td>
            </tr>
          )
        })}
      </tbody>
    </table>
    {reopen && (
      <ReopenDialog reportId={reopen.report.reportId} name={itemTitle(reopen.item, names) ?? reopen.item.internalSku}
        sku={reopen.item.internalSku} grade={gradeStaffText(reopen.report.proposedGradeCode)}
        onClose={() => setReopen(null)} onDone={() => navigate(`/admin/operations/inspect/${reopen.item.id}`)} />
    )}
    </>
  )
}

/** Why a price needs the seller's yes, in staff's words (the seller reads their own wording). */
const DECISION_WHY: Record<string, string> = {
  below_floor: 'Below the seller\'s floor',
  grade_downgrade: 'Graded lower than declared',
  manual_mode: 'Seller prices by hand',
}

/** The deadline, and how close it is: within a day is flagged, because the seller is about to be declined for silence. */
function DecideByCell({ expiresAt }: { expiresAt?: string }) {
  if (!expiresAt) return <td className="tg-muted">—</td>
  const left = new Date(expiresAt).getTime() - Date.now()
  const days = Math.ceil(left / 86400000)
  return (
    <td>
      <span>{dateOnly(expiresAt)}</span>
      {left <= 86400000
        ? <span className="tg-badge tg-badge--bad ops__late">{left <= 0 ? 'Lapsing now' : 'Under a day left'}</span>
        : <span className="ops__gear">{days} day{days === 1 ? '' : 's'} left</span>}
    </td>
  )
}

/** Prices the seller has not answered (TG-365): chase them before the proposal lapses. */
function DecisionTable({
  rows, names, sellers, phones, decisions, sort, reload,
}: {
  sort: SortState<any>
  rows: ConsignmentItem[]
  names: Map<string, string>
  sellers: Map<string, string>
  phones: Map<string, string>
  decisions: Map<string, PriceDecision>
  reload: () => void
}) {
  const navigate = useNavigate()
  const d = useDialog()
  return (
    <>
      <table className="q__table">
        <thead>
          <tr>
            <SortTh sort={sort} k="item">Item</SortTh>
            <SortTh sort={sort} k="seller">Seller</SortTh>
            <SortTh sort={sort} k="proposed" first="desc" className="q__num">We proposed</SortTh>
            <SortTh sort={sort} k="floor" first="desc" className="q__num">Seller floor</SortTh>
            <SortTh sort={sort} k="decideby">Decide by</SortTh>
            <SortTh sort={sort} k="updated" first="desc">Last updated</SortTh>
            <th>Action</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((i) => {
            const dec = decisions.get(i.id)
            const seller = sellers.get(i.sellerUserId) ?? '—'
            const title = itemTitle(i, names) ?? i.internalSku
            const facts: Array<[string, ReactNode]> = [
              ['Unit', i.internalSku], ['Seller', seller], ['We proposed', dec ? money(dec.proposedAmountMinor) : '—'],
              ['Seller floor', i.floorAmountMinor != null ? money(i.floorAmountMinor) : '—'], ['Decide by', dec ? dateOnly(dec.expiresAt) : '—'],
            ]
            return (
              <tr key={i.id} className="q__row--click" onClick={() => navigate(`/admin/units/${i.id}`)}>
                <ItemCell item={i} names={names} meta={dec ? DECISION_WHY[dec.requiredReason] ?? dec.requiredReason : 'Waiting on the seller'} />
                <SellerCell name={seller} phone={phones.get(i.sellerUserId)} />
                <td className="q__num">
                  {dec ? money(dec.proposedAmountMinor) : '—'}
                  <span className="ops__gear">asked {money(i.askingAmountMinor)}</span>
                </td>
                <td className="q__num">{i.floorAmountMinor != null ? money(i.floorAmountMinor) : '—'}</td>
                <DecideByCell expiresAt={dec?.expiresAt} />
                <UpdatedCell at={i.updatedAt} />
                <td onClick={(e) => e.stopPropagation()}>
                  <span className="ops__inline">
                    {dec && !dec.remindedToday && (
                      <button className="tg-button tg-button--primary" onClick={() => d.open(
                        <ActionDialog key={`${dec.approvalId}-remind`} title={`Remind ${seller} to answer the price for ${title}?`} confirmLabel="Send reminder"
                          run={() => api.remindPriceDecision(dec.approvalId)} onClose={d.close} onDone={reload}>
                          <Facts rows={facts} />
                          <p className="opsd__hint">{seller} gets a reminder in the app now with the price and the deadline. You can send one a day.</p>
                        </ActionDialog>,
                      )}>Remind seller</button>
                    )}
                    {dec?.remindedToday && <button className="tg-button" disabled title="You can send one reminder a day">Reminded today</button>}
                    <button className="tg-button" onClick={() => navigate(`/admin/units/${i.id}`)}>Open unit</button>
                  </span>
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
      {d.dialog}
    </>
  )
}

/** TG-376: units going home. Pack and ship the ones still here; mark the ones on the road delivered. */
function SendHomeTable({ rows, sort, reload }: { sort: SortState<any>; rows: SendHomeRow[]; reload: () => void }) {
  const navigate = useNavigate()
  const d = useDialog()
  return (
    <>
      <table className="q__table">
        <thead>
          <tr>
            <SortTh sort={sort} k="item">Item</SortTh>
            <SortTh sort={sort} k="seller">Seller</SortTh>
            <SortTh sort={sort} k="why">Why it goes back</SortTh>
            <SortTh sort={sort} k="since">Since</SortTh>
            <SortTh sort={sort} k="bin">Bin</SortTh>
            <SortTh sort={sort} k="status">Status</SortTh>
            <th>Action</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.itemId} className="q__row--click" onClick={() => navigate(`/admin/units/${r.itemId}`)}>
              <td>
                <span className="ops__model">{r.model ?? r.internalSku}</span>
                {r.model && <span className="ops__gear"><span className="tg-mono">{r.internalSku}</span></span>}
              </td>
              <SellerCell name={r.sellerName ?? '—'} phone={r.sellerPhone} />
              <td>
                <span>{sendHomeWhy(r.fromState)}</span>
                {r.note && <span className="ops__gear">“{r.note}”</span>}
              </td>
              <td>
                {r.since ? <><span>{dateOnly(r.since)}</span><span className="ops__gear">{relative(r.since)}</span></> : '—'}
              </td>
              <td>{r.binCode ? <span className="tg-mono">{r.binCode}</span> : <span className="tg-muted">—</span>}</td>
              <td>
                <span className={`tg-badge${r.step === 'problem' ? ' tg-badge--bad' : r.step === 'packing' ? ' tg-badge--warn' : ''}`}>{RETURN_STEP_STAFF[r.step]}</span>
                {r.step === 'problem' ? <span className="ops__gear">{returnProblem(r.problem?.reason)?.staff}</span>
                  : r.step === 'delivered' ? <span className="ops__gear">Delivered {dateOnly(r.leg?.deliveredAt)}{r.leg?.answerBy ? ` · closes ${dateTime(r.leg.answerBy)}` : ''}</span>
                  : r.leg && <span className="ops__gear">{courierName(r.leg.courierCode)} {r.leg.trackingNumber}</span>}
              </td>
              <td onClick={(e) => e.stopPropagation()}>
                <span className="ops__inline">
                  {r.step === 'problem' ? (
                    <button className="tg-button tg-button--primary" onClick={() => d.open(
                      <ReturnProblemDialog key={`${r.itemId}-problem`} row={r} onClose={d.close} onDone={reload} />,
                    )}>Review problem</button>
                  ) : r.step === 'on_the_way' ? (
                    <button className="tg-button tg-button--primary" onClick={() => d.open(
                      <SendHomeDeliveredDialog key={`${r.itemId}-delivered`} row={r} onClose={d.close} onDone={reload} />,
                    )}>Mark delivered</button>
                  ) : r.step === 'packing' && (
                    <button className="tg-button tg-button--primary" onClick={() => d.open(
                      <SendHomeDialog key={`${r.itemId}-ship`} row={r} onClose={d.close} onDone={reload} />,
                    )}>Plan return</button>
                  )}
                  <button className="tg-button" onClick={() => navigate(`/admin/units/${r.itemId}`)}>Open unit</button>
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {d.dialog}
    </>
  )
}

function PriceByHandDialog({ item, title, facts, onClose, onDone }: { item: ConsignmentItem; title: string; facts: Array<[string, ReactNode]>; onClose: () => void; onDone: () => void }) {
  const [amount, setAmount] = useState('')
  const [reason, setReason] = useState('')
  const minor = Math.round(Number(amount) * 100)
  return (
    <ActionDialog title={`Price ${title} by hand`} confirmLabel="Set price" ready={minor > 0 && reason.trim().length >= 3} onClose={onClose} onDone={onDone}
      run={() => api.propose(item.id, { staffAmountMinor: minor, staffOverrideReason: reason.trim() })}>
      <Facts rows={facts} />
      <Field label="Price (₹)" required>
        <input className="tg-input" type="number" min={1} inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value)} aria-required />
      </Field>
      <Comment required label="Why this price" value={reason} onChange={setReason} placeholder="e.g. Priced off comparable recent sales" />
    </ActionDialog>
  )
}

/**
 * Live listings, repriced in a popup. The seller's floor is shown and the new
 * price held above it, because the backend refuses one under the floor.
 */
function ListedTable({ rows, sort, reload }: { sort: SortState<any>; rows: ManagedListing[]; reload: () => void }) {
  const navigate = useNavigate()
  const d = useDialog()
  return (
    <>
      <table className="q__table">
        <thead>
          <tr>
            <SortTh sort={sort} k="item">Item</SortTh>
            <SortTh sort={sort} k="grade">Grade</SortTh>
            <SortTh sort={sort} k="seller">Seller</SortTh>
            <SortTh sort={sort} k="floor" first="desc" className="q__num">Floor</SortTh>
            <SortTh sort={sort} k="price" first="desc" className="q__num">Price</SortTh>
            <SortTh sort={sort} k="updated" first="desc">Last updated</SortTh>
            <th>Reprice</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((l) => (
            <tr key={l.listingId} {...rowOpen(() => navigate(`/listings/${l.listingId}`))}>
              <td>
                <Link to={`/listings/${l.listingId}`} className="ops__id">{titleWithoutGrade(l.title)}</Link>
                <span className="ops__gear tg-mono">{l.internalSku}</span>
              </td>
              <td><GradeBadge code={l.gradeCode} staff /></td>
              <td>{l.sellerName ?? '—'}</td>
              <td className="q__num">{l.floorMinor != null ? money(l.floorMinor) : '—'}</td>
              <td className="q__num"><strong>{money(l.priceMinor)}</strong></td>
              <UpdatedCell at={latest(l.updatedAt, l.listedAt)} />
              <td>
                <button className="tg-button" onClick={() => d.open(<RepriceDialog key={l.listingId} l={l} onClose={d.close} onDone={reload} />)}>
                  Change price
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {d.dialog}
    </>
  )
}

function RepriceDialog({ l, onClose, onDone }: { l: ManagedListing; onClose: () => void; onDone: () => void }) {
  const [amount, setAmount] = useState(String(Math.round(l.priceMinor / 100)))
  const minor = Math.round(Number(amount) * 100)
  const belowFloor = l.floorMinor != null && minor < l.floorMinor
  return (
    <ActionDialog title={`Change the price of ${titleWithoutGrade(l.title)}?`} confirmLabel="Change price" ready={minor > 0 && !belowFloor && minor !== l.priceMinor}
      onClose={onClose} onDone={onDone} run={() => api.changeListingPrice(l.listingId, minor, 'staff_override')}>
      <Facts rows={[['Unit', l.internalSku], ['Seller', l.sellerName ?? '—'], ['Now', money(l.priceMinor)], ['Seller floor', l.floorMinor != null ? money(l.floorMinor) : '—']]} />
      <Field label="New price (₹)" required hint={belowFloor ? "Below the seller's floor; it would be refused." : 'The seller is told.'}>
        <input className="tg-input" type="number" min={1} inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value)} aria-invalid={belowFloor} />
      </Field>
    </ActionDialog>
  )
}

/**
 * What buyers have asked for, waiting to go on the public board. Nothing
 * reaches the board unread: an unmoderated noticeboard on a marketplace becomes
 * a channel for off-platform deals within a week.
 */
function RequestTable({ rows, sort, reload }: { sort: SortState<any>; rows: ReviewRequest[]; reload: () => void }) {
  const d = useDialog()
  const facts = (r: ReviewRequest): Array<[string, ReactNode]> => [
    ['Wanted', r.wanted], ['Up to', r.maxPriceMinor != null ? money(r.maxPriceMinor) : '—'], ['Note', r.note ? `“${r.note}”` : '—'],
  ]
  return (
    <>
      <table className="q__table">
        <thead>
          <tr>
            <SortTh sort={sort} k="wanted">Wanted</SortTh>
            <SortTh sort={sort} k="buyer">Buyer</SortTh>
            <SortTh sort={sort} k="upto" first="desc" className="q__num">Up to</SortTh>
            <SortTh sort={sort} k="asked" first="desc">Asked</SortTh>
            <SortTh sort={sort} k="status">Status</SortTh>
            <SortTh sort={sort} k="updated" first="desc">Last updated</SortTh>
            <th>Action</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id}>
              <td>
                <span className="ops__wanted">{r.wanted}</span>
                {r.fromCatalogue && <span className="tg-badge tg-badge--accent">from the catalogue</span>}
                {r.note && <span className="ops__gear">“{r.note}”</span>}
              </td>
              <td style={{ whiteSpace: 'nowrap' }}>
                {r.buyerUserId && r.buyerName
                  ? <Link to={`/admin/people/${r.buyerUserId}`}>{r.buyerName}</Link>
                  : <span className="tg-muted">{r.buyerName ?? '—'}</span>}
              </td>
              <td className="q__num">
                {r.maxPriceMinor != null ? money(r.maxPriceMinor) : '—'}
                {r.minGradeCode && <span className="ops__gear">{gradeStaffText(r.minGradeCode)} or better</span>}
              </td>
              <td className="tg-muted">{r.createdAt ? dateOnly(r.createdAt) : '—'}</td>
              <td>
                <span className={`tg-badge${r.state === 'published' || r.state === 'fulfilled' ? ' tg-badge--good' : r.state === 'rejected' ? ' tg-badge--bad' : r.state === 'submitted' ? ' tg-badge--warn' : ''}`}>
                  {REQUEST_STATE_LABEL[r.state] ?? r.state}
                </span>
                {r.state === 'published' && r.expiresAt && <span className="ops__gear">until {dateOnly(r.expiresAt)}</span>}
                {r.state === 'rejected' && r.rejectedReasonCode && <span className="ops__gear">{REJECT_REASONS.find((x) => x.code === r.rejectedReasonCode)?.label ?? r.rejectedReasonCode.replace(/_/g, ' ')}</span>}
              </td>
              <UpdatedCell at={latest(r.updatedAt, r.createdAt)} />
              <td>
                {r.state === 'submitted' ? <span className="ops__inline">
                  <button className="tg-button tg-button--primary" onClick={() => d.open(
                    <ActionDialog key={r.id} title="Put this on the Wanted board?" confirmLabel="Put on the board"
                      run={() => api.publishRequest(r.id)} onClose={d.close} onDone={reload}>
                      <Facts rows={facts(r)} />
                      <p className="opsd__hint">Everyone can read it once it is on the board.</p>
                    </ActionDialog>,
                  )}>Put on the board</button>
                  <button className="tg-button" onClick={() => d.open(
                    <TurnDownDialog key={r.id} r={r} facts={facts(r)} onClose={d.close} onDone={reload} />,
                  )}>Turn down</button>
                </span> : <span className="tg-muted">—</span>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {d.dialog}
    </>
  )
}

function TurnDownDialog({ r, facts, onClose, onDone }: { r: ReviewRequest; facts: Array<[string, ReactNode]>; onClose: () => void; onDone: () => void }) {
  const [reason, setReason] = useState('')
  return (
    <ActionDialog title="Turn this request down?" confirmLabel="Turn down" destructive ready={!!reason} onClose={onClose} onDone={onDone}
      run={() => api.rejectRequest(r.id, reason)}>
      <Facts rows={facts} />
      <Field label="Reason" required hint="The buyer sees this.">
        <select className="tg-select" value={reason} onChange={(e) => setReason(e.target.value)} aria-required>
          <option value="">Choose a reason…</option>
          {REJECT_REASONS.map((x) => <option key={x.code} value={x.code}>{x.label}</option>)}
        </select>
      </Field>
    </ActionDialog>
  )
}
