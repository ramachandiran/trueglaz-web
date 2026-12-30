import { useEffect, useMemo, useState } from 'react'
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom'
import { rowOpen } from '../components/rowOpen'
import { GradeBadge } from '../components/ui'
import { api, ApiError, CANCEL_REASONS, dateOnly, dateTime, isAdmin, money, STAFF_CANCEL_REASONS, useApi, useSession, type CancelRequest, type PaymentCapture, type StaffCancelRow, type StaffOrderLine } from '@trueglaz/core'
import { paymentFacts, captureProvenance } from '../components/PaymentCapture'
import { QueueScreen } from '../components/QueueScreen'
import { useQueryState } from '../components/useQueryState'
import { useSort, SortTh } from '../components/useSort'
import { downloadCsv, ExportButton, rupees } from '../components/csv'
import { ModelPhoto } from '../components/ModelPhoto'
import { ConfirmDialog } from '../components/ConfirmDialog'
import { FactGrid } from '../components/SidePanel'
import { PageCrumbs } from '../components/PageHead'
import { Card, DeliverTo, JourneyCard, RecentEvents, RecordHead, RecordTabs, UnitCard, UnitShipments } from '../components/OrderRecord'
import { saleSteps } from '../components/orderRecord'
import { ErrorNote, Loading } from '../components/ui'
import { LineHistory } from '../components/LineHistory'
import { COURIER_CHOICES, courierName } from '../components/couriers'
import './OpsPage.css'
import './FulfilmentPage.css'
import { DateField } from '../components/DateField'
import { goingBackToBuyer, useOrderTabs } from '../components/orderFlow'

type Tab = 'cancel' | 'open' | 'dispatched' | 'delivered' | 'closed'

const TABS: { key: Tab; label: string; states: string[] }[] = [
  { key: 'cancel', label: 'Cancellations', states: [] },
  { key: 'open', label: 'To dispatch', states: ['open', 'packing'] },
  { key: 'dispatched', label: 'In transit', states: ['dispatched'] },
  { key: 'delivered', label: 'Delivered', states: ['delivered'] },
  { key: 'closed', label: 'Closed', states: ['accepted'] },
]

/** What each column sorts by. Newest first unless somebody asks otherwise (TG-263); the date is the last move on the line. */
const LINE_SORTS: Record<string, (l: StaffOrderLine) => string | number | null | undefined> = {
  item: (l) => l.title?.split('·')[0].trim(),
  order: (l) => l.orderNumber,
  shipment: (l) => l.courierCode ? `${courierName(l.courierCode)} ${l.trackingNumber ?? ''}` : null,
  price: (l) => l.itemPriceMinor,
  date: (l) => stamp(l) || null,
}
const CANCEL_SORTS: Record<string, (r: StaffCancelRow) => string | number | null | undefined> = {
  item: (r) => r.itemLabel,
  order: (r) => r.orderNumber,
  price: (r) => r.amountMinor,
  why: (r) => CANCEL_REASONS[r.request.reasonCode] ?? r.request.reasonCode,
  asked: (r) => r.request.requestedAt,
}

/** Today in India, as the yyyy-mm-dd a date input wants. */
const todayIST = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' })

type Dialog =
  | { kind: 'staff-cancel'; line: StaffOrderLine }
  | { kind: 'dispatch'; line: StaffOrderLine }
  | { kind: 'record-payment'; line: StaffOrderLine }
  | { kind: 'deliver'; line: StaffOrderLine }
  | { kind: 'tracking'; line: StaffOrderLine }
  | { kind: 'close'; line: StaffOrderLine }
  | { kind: 'cancel-approve'; row: StaffCancelRow }
  | { kind: 'cancel-decline'; row: StaffCancelRow }

/**
 * Getting sold items to buyers, in the same frame as Operations (TG-86).
 *
 * Every step asks for what the record needs (TG-87, TG-88): dispatch takes the
 * courier, tracking, what the courier charged and a note; delivery takes the
 * date and remarks. The acceptance window starts at delivery, not dispatch, and
 * closing a sale by hand once it has ended is an admin's call (TG-89), because
 * closing releases the seller's money. Each row opens its full history.
 */
/**
 * Whether a line belongs in a tab. "To dispatch" is a paid order's line only:
 * a line of an order still waiting for payment is not packer work, and the
 * Control room counts it the same way (TG-126).
 */
function inTabRule(t: Tab, l: StaffOrderLine): boolean {
  // Closed for the money, but there is still a parcel to mark delivered (TG-421).
  if (goingBackToBuyer(l)) return t === 'dispatched'
  const states = TABS.find((x) => x.key === t)!.states
  if (!states.includes(l.state)) return false
  return t !== 'open' || !l.orderState || l.orderState === 'paid'
}

export function FulfilmentPage() {
  const { session } = useSession()
  const admin = isAdmin(session)
  const all = useApi(() => api.orderLines(), [])
  const cancels = useApi(() => api.cancellations('requested'), [])
  // The tab and search live in the address so the Control room can open a
  // queue directly (TG-126).
  const [tabParam, setTabParam] = useQueryState('tab', 'open')
  const tab = (TABS.some((t) => t.key === tabParam) ? tabParam : 'open') as Tab
  const setTab = (t: Tab) => setTabParam(t)
  const [notice, setNotice] = useState<string | null>(null)
  const [search, setSearch] = useQueryState('q')
  const [page, setPage] = useState(1)
  // Newest first unless somebody asks otherwise (TG-263); the column and its direction are kept in the address like the tab.
  const lineSort = useSort<StaffOrderLine>(LINE_SORTS, { key: 'date', dir: 'desc' }, () => setPage(1))
  const cancelSort = useSort<StaffCancelRow>(CANCEL_SORTS, { key: 'asked', dir: 'desc' }, () => setPage(1))
  // A line opens as its own page (TG-264). An old link that still says ?open=<line> lands there.
  const [openParam] = useQueryState('open')
  const nav = useNavigate()
  const setOpen = (id: string) => nav(`/admin/fulfilment/${id}`)
  // The tab row is Buyer orders' (TG-323): Returns sits beside the stages of the sale.
  const orderTabs = useOrderTabs()
  const [dialog, setDialog] = useState<Dialog | null>(null)
  const [, setDone] = useState(0)
  const perPage = 25

  const rows = all.data ?? []
  // Arriving with a search and no tab (the command menu's order results): open
  // the tab the order is actually in, not "To dispatch" with nothing in it.
  const [askedTab] = useState(() => new URLSearchParams(window.location.search).has('tab'))
  useEffect(() => {
    if (askedTab || !search.trim() || !all.data) return
    const t = search.trim().toLowerCase()
    const hit = (l: StaffOrderLine) => [l.orderNumber, l.internalSku, l.title, l.buyerName].some((v) => v?.toLowerCase().includes(t))
    const where = TABS.find((x) => x.key !== 'cancel' && all.data!.some((l) => inTabRule(x.key, l) && hit(l)))
    if (where && where.key !== tab) setTab(where.key)
  }, [all.data]) // eslint-disable-line react-hooks/exhaustive-deps
  const count = (t: Tab) => t === 'cancel' ? (cancels.data?.length ?? 0)
    : rows.filter((l) => inTabRule(t, l)).length
  const cancelRows = cancelSort.apply((cancels.data ?? []).filter((r) => {
    const t = search.trim().toLowerCase()
    return !t || [r.orderNumber, r.itemSku, r.itemLabel, r.buyerName, r.request.note].some((v) => v?.toLowerCase().includes(t))
  }))
  const inTab = useMemo(() => rows.filter((l) => inTabRule(tab, l)), [rows, tab])
  const filtered = lineSort.apply(inTab).filter((l) => {
    const t = search.trim().toLowerCase()
    if (!t) return true
    return [l.orderNumber, l.internalSku, l.title, l.buyerName, l.trackingNumber, courierName(l.courierCode)]
      .some((v) => v?.toLowerCase().includes(t))
  })
  const isCancel = tab === 'cancel'
  const listLen = isCancel ? cancelRows.length : filtered.length
  const pages = Math.ceil(listLen / perPage)
  const p = Math.min(Math.max(1, page), pages || 1)
  const shown = filtered.slice((p - 1) * perPage, p * perPage)
  const shownCancels = cancelRows.slice((p - 1) * perPage, p * perPage)

  const finished = (message?: string) => {
    setDialog(null); setDone((n) => n + 1); all.reload(); cancels.reload(); setNotice(message ?? null)
  }

  if (openParam) return <Navigate to={`/admin/fulfilment/${openParam}`} replace />

  return (
    <>
      <QueueScreen
        title="Buyer orders"
        subtitle="Every order from payment to a closed sale, including returns and cancellations. Each step is recorded: who, when, which courier and what it cost."
        tabs={orderTabs.length ? orderTabs : TABS.map((t) => ({ key: t.key, label: t.label, count: count(t.key) }))}
        active={tab}
        onTab={(k) => { setTab(k as Tab); setPage(1); setNotice(null) }}
        headActions={<ExportButton shown={listLen} total={isCancel ? (cancels.data?.length ?? 0) : inTab.length}
          onExport={() => isCancel ? exportCancels(cancelRows) : exportLines(filtered, tab)} />}
        search={search}
        onSearch={(v) => { setSearch(v); setPage(1) }}
        searchPlaceholder="Search by order, SKU, item, buyer or tracking…"
        shown={listLen}
        total={isCancel ? (cancels.data?.length ?? 0) : inTab.length}
        unit={isCancel ? 'requests' : 'items'}
        loading={isCancel ? cancels.loading && !cancels.data : all.loading && !all.data}
        error={isCancel ? cancels.error : all.error}
        onRetry={isCancel ? cancels.reload : all.reload}
        crumbs={[{ label: 'Control room', to: '/admin' }, { label: 'Buyer orders' }]}
        summary={notice ? <p className="ful__notice" role="status">{notice}</p> : undefined}
        emptyTitle={isCancel ? 'No cancellations waiting' : tab === 'open' ? 'Nothing waiting to be dispatched' : tab === 'dispatched' ? 'Nothing in transit' : tab === 'delivered' ? 'Nothing waiting on a buyer' : 'No closed sales yet'}
        emptyHint="That is the queue being empty, not the page being broken."
        page={p}
        pages={pages}
        onPage={setPage}
      >
        {isCancel ? (
          <table className="q__table ful">
            <thead>
              <tr>
                <SortTh sort={cancelSort} k="item">Item</SortTh>
                <SortTh sort={cancelSort} k="order">Order</SortTh>
                <SortTh sort={cancelSort} k="why">Why</SortTh>
                <th>Where it is</th>
                <th className="ful__act">Decision</th>
              </tr>
            </thead>
            <tbody>
              {shownCancels.map((r) => (
                  <tr key={r.request.id} {...rowOpen(() => setOpen(r.request.orderLineId))}>
                    <td>
                      <div className="ful__item">
                        <span className="ops__pic"><ModelPhoto modelId={r.productModelId} kind="gear" size="mini" alt="" badge={false} /></span>
                        <div>
                          <div className="ful__title">{r.itemLabel}</div>
                          <span className="tg-mono ful__sku">{r.itemSku}</span>
                        </div>
                      </div>
                    </td>
                    <td>
                      <div className="tg-mono">{r.orderNumber}</div>
                      <div className="tg-muted ful__small">{r.buyerName ?? 'Buyer'} · {money(r.amountMinor)}</div>
                    </td>
                    <td className="ful__small ret__reason">
                      <strong>{cap(CANCEL_REASONS[r.request.reasonCode] ?? r.request.reasonCode)}</strong>
                      {r.request.note && <div>“{r.request.note}”</div>}
                      <div className="tg-muted">Asked {dateTime(r.request.requestedAt)}</div>
                    </td>
                    <td className="ful__small">
                      {r.lineState === 'dispatched'
                        ? <><span className="tg-badge tg-badge--warn">With the courier</span><div className="tg-muted">Approving recalls it through Returns</div></>
                        : <><span className="tg-badge">Not dispatched</span><div className="tg-muted">Dispatch is on hold</div></>}
                    </td>
                    <td className="ful__act">
                      <div className="ful__buttons">
                        <button type="button" className="tg-button tg-button--primary" onClick={() => setDialog({ kind: 'cancel-approve', row: r })}>Approve</button>
                        <button type="button" className="tg-button" onClick={() => setDialog({ kind: 'cancel-decline', row: r })}>Decline</button>
                        <button type="button" className="tg-button tg-button--subtle" onClick={() => setOpen(r.request.orderLineId)}>Open</button>
                      </div>
                    </td>
                  </tr>
              ))}
            </tbody>
          </table>
        ) : (
        <>
        <table className="q__table ful">
          <thead>
            <tr>
              <SortTh sort={lineSort} k="item">Item</SortTh>
              <SortTh sort={lineSort} k="order">Order</SortTh>
              <SortTh sort={lineSort} k="price" first="desc" className="q__num">Price</SortTh>
              {tab !== 'open' && <SortTh sort={lineSort} k="shipment">Shipment</SortTh>}
              <SortTh sort={lineSort} k="date" first="desc">{tab === 'open' ? 'Ordered' : tab === 'closed' ? 'Closed' : 'Updated'}</SortTh>
              <th className="ful__act">Action</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((l) => (
                <tr key={l.id} {...rowOpen(() => setOpen(l.id))}>
                  <td>
                    <div className="ful__item">
                      <span className="ops__pic"><ModelPhoto modelId={l.productModelId} kind="gear" size="mini" alt="" badge={false} /></span>
                      <div>
                        <div className="ful__title">{l.title?.split('·')[0].trim() ?? 'Item'}</div>
                        <span className="tg-mono ful__sku">{l.internalSku ?? l.consignmentItemId.slice(0, 8)}</span>
                        {' '}<GradeBadge code={l.gradeCodeAtSale} staff />
                      </div>
                    </div>
                  </td>
                  <td>
                    <div className="tg-mono">{l.orderNumber ?? '—'}</div>
                    <div className="tg-muted ful__small">{l.buyerName ?? 'Buyer'}</div>
                  </td>
                  <td className="q__num">{money(l.itemPriceMinor)}</td>
                  {tab !== 'open' && <td className="ful__small">
                    {l.courierCode ? (
                      <>
                        <div>{courierName(l.courierCode)}{l.trackingNumber ? <> · <span className="tg-mono">{l.trackingNumber}</span></> : <span className="tg-muted"> · no tracking yet</span>}</div>
                        <div className="tg-muted">
                          {l.courierCostMinor != null ? `Cost ${money(l.courierCostMinor)}` : 'Cost not recorded'}
                          {l.deliveredAt && ` · delivered ${dateOnly(l.deliveredAt)}`}
                        </div>
                      </>
                    ) : <span className="tg-muted">Not dispatched</span>}
                  </td>}
                  <td className="ful__small tg-muted">{(tab === 'open' ? l.orderedAt : when(l)) ? dateTime((tab === 'open' ? l.orderedAt : when(l))!) : '—'}</td>
                  <td className="ful__act">
                    <div className="ful__buttons">
                      <RowAction line={l} admin={admin} onOpen={setDialog} />
                      <button type="button" className="tg-button tg-button--subtle" onClick={() => setOpen(l.id)}>Open</button>
                    </div>
                  </td>
                </tr>
            ))}
          </tbody>
        </table>
        </>
        )}
      </QueueScreen>

      {dialog?.kind === 'dispatch' && <DispatchDialog line={dialog.line} onClose={() => setDialog(null)} onDone={finished} onRecordPayment={() => setDialog({ kind: 'record-payment', line: dialog.line })} />}
      {dialog?.kind === 'record-payment' && <RecordPaymentDialog line={dialog.line} onClose={() => setDialog(null)} onDone={finished} />}
      {dialog?.kind === 'deliver' && <DeliverDialog line={dialog.line} onClose={() => setDialog(null)} onDone={finished} />}
      {dialog?.kind === 'tracking' && <TrackingDialog line={dialog.line} onClose={() => setDialog(null)} onDone={finished} />}
      {dialog?.kind === 'close' && <CloseDialog line={dialog.line} onClose={() => setDialog(null)} onDone={finished} />}
      {dialog?.kind === 'cancel-approve' && <ApproveCancelDialog row={dialog.row} onClose={() => setDialog(null)} onDone={finished} />}
      {dialog?.kind === 'cancel-decline' && <DeclineCancelDialog row={dialog.row} onClose={() => setDialog(null)} onDone={finished} />}
    </>
  )
}

/** Where a line is, in the words of the tabs. */
function lineStage(l: StaffOrderLine): { label: string; tone: 'good' | 'warn' | 'bad' | 'navy' } {
  if (goingBackToBuyer(l)) return { label: 'Going back to the buyer', tone: 'navy' }
  // Not a stage of the sale any more: these are worked on the return, or are over (TG-420).
  if (l.state === 'return_requested') return { label: l.cancelledByUs ? 'Recalled by us' : 'Being returned', tone: 'warn' }
  if (l.state === 'returned') return { label: 'Returned', tone: 'bad' }
  if (l.state === 'cancelled') return { label: l.cancelledByUs ? 'Cancelled by us' : 'Cancelled', tone: 'bad' }
  const t = TABS.find((x) => x.key !== 'cancel' && inTabRule(x.key, l))
  const tone = t?.key === 'open' ? 'warn' : t?.key === 'closed' ? 'good' : 'navy'
  return { label: t?.label ?? l.state.replace(/_/g, ' '), tone }
}

const when = (l: StaffOrderLine) => l.acceptedAt ?? l.deliveredAt ?? l.dispatchedAt ?? null
/**
 * What the queue sorts on: the last step recorded, and before anything has
 * shipped, when the order was placed. Without that fallback every line waiting
 * to be dispatched sorted as "never" and came out in no order at all (TG-263).
 */
const stamp = (l: StaffOrderLine) => { const w = when(l) ?? l.orderedAt ?? null; return w ? new Date(w).getTime() : 0 }

function RowAction({ line: l, admin, onOpen }: { line: StaffOrderLine; admin: boolean; onOpen: (d: Dialog) => void }) {
  if (l.state === 'open' || l.state === 'packing') {
    if (l.cancelRequested) {
      // TG-93: never post something the buyer has asked us not to.
      return <span className="tg-badge tg-badge--warn" title="Decide the cancellation first, on the Cancellations tab">Buyer asked to cancel — on hold</span>
    }
    return <button type="button" className="tg-button tg-button--primary" onClick={() => onOpen({ kind: 'dispatch', line: l })}>Dispatch</button>
  }
  if (l.state === 'return_requested' || l.state === 'returned') {
    return <Link className="tg-button" to={`/admin/returns/${l.id}`}>Open the return</Link>
  }
  if (l.state === 'cancelled') return null
  if (l.state === 'dispatched' || goingBackToBuyer(l)) {
    return (
      <>
        {!l.trackingNumber && <button type="button" className="tg-button" onClick={() => onOpen({ kind: 'tracking', line: l })}>Add tracking</button>}
        <button type="button" className="tg-button tg-button--primary" onClick={() => onOpen({ kind: 'deliver', line: l })}>Mark delivered</button>
      </>
    )
  }
  if (l.state === 'delivered') {
    const ended = !!l.acceptanceWindowEndsAt && new Date(l.acceptanceWindowEndsAt) <= new Date()
    return (
      <span className="ful__window">
        <span className="tg-muted ful__small">
          {ended ? 'Window ended — closes within a minute' : `Window closes ${dateTime(l.acceptanceWindowEndsAt)}`}
        </span>
        {/* TG-89: closing releases the seller's money, so only an admin may do it by hand. */}
        {admin && (
          <button type="button" className="tg-button" disabled={!ended} onClick={() => onOpen({ kind: 'close', line: l })}
            title={ended ? undefined : 'Available once the buyer’s window has ended'}>
            Close now
          </button>
        )}
      </span>
    )
  }
  return <span className="tg-badge tg-badge--good">{l.acceptedBy === 'return_declined' ? 'Closed · return declined' : 'Closed'}</span>
}

/**
 * TG-425: we call off a paid order we cannot fulfil. The message goes to the buyer word for word. Before
 * dispatch the item is held for a check unless staff put it back on sale; with the courier it is recalled.
 */
function StaffCancelDialog({ line: l, onClose, onDone }: { line: StaffOrderLine; onClose: () => void; onDone: (m?: string) => void }) {
  const reasons = useApi(() => api.staffCancelReasons(), [])
  const [reason, setReason] = useState('')
  const [message, setMessage] = useState('')
  const [item, setItem] = useState<'hold' | 'relist'>('hold')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const recall = l.state === 'dispatched'
  const amount = money(l.orderTotalMinor ?? l.itemPriceMinor)
  const holdOnly = (reasons.data ?? []).find((r) => r.code === reason)?.canRelist === false
  const outcome = holdOnly ? 'hold' : item
  async function go() {
    setBusy(true); setError(null)
    try {
      const d = await api.cancelByStaff(l.id, { reasonCode: reason, message: message.trim(), ...(recall ? {} : { item: outcome }) })
      onDone(d.refund === 'recall' ? 'Order cancelled and the buyer told. The parcel is recalled and waits under Returns; the buyer is refunded once it is back and checked.'
        : `Order cancelled and the buyer told. ${amount} is waiting under Money, Refunds due, for an admin to send. ${outcome === 'hold' ? 'The item is held for a check.' : 'The item is back on sale.'}`)
    } catch (e) { setError(e instanceof ApiError ? e.message : 'That did not work') } finally { setBusy(false) }
  }
  return (
    <ConfirmDialog open wide destructive title={`Cancel order ${l.orderNumber ?? ''}?`} cancelLabel="Keep the order"
      confirmLabel={recall ? 'Cancel and recall it' : `Cancel and refund ${amount}`}
      busy={busy} confirmDisabled={!reason || message.trim().length < 10} error={error ?? (reasons.error ? 'Could not load the reasons. Close this and try again.' : null)}
      onCancel={onClose} onConfirm={go}>
      <p>{recall
        ? `It is already with the courier. Cancelling recalls it: it shows under Returns as on its way back, and the buyer is refunded ${amount} once it is back and checked.`
        : `The buyer paid ${amount}. All of it is refunded to how they paid, and the order and its invoice are cancelled.`}</p>
      <label className="ful__field"><span>Why are we cancelling?</span>
        <select className="tg-select" value={reason} onChange={(e) => setReason(e.target.value)}>
          <option value="" disabled>Choose a reason</option>
          {(reasons.data ?? []).map((r) => <option key={r.code} value={r.code}>{r.label}</option>)}
        </select>
      </label>
      <label className="ful__field ful__field--next"><span>Message to the buyer <em className="tg-muted">(the buyer reads this)</em></span>
        <textarea className="tg-input" rows={3} maxLength={1000} value={message} onChange={(e) => setMessage(e.target.value)}
          placeholder="Say what happened, in your own words. At least 10 characters." />
      </label>
      {!recall && (
        <fieldset className="ful__choice">
          <legend>What happens to the item?</legend>
          <label><input type="radio" name="cancel-item" checked={outcome === 'hold'} onChange={() => setItem('hold')} />
            <span><b>Hold it for a check</b><small>Off sale. A technician looks at it before it can be listed again.</small></span></label>
          <label><input type="radio" name="cancel-item" checked={outcome === 'relist'} disabled={holdOnly} onChange={() => setItem('relist')} />
            <span><b>Put it back on sale</b><small>{holdOnly ? 'Not for this reason: it has to be checked first.' : 'Same listing, same price, straight away.'}</small></span></label>
        </fieldset>
      )}
    </ConfirmDialog>
  )
}

/** Who called a cancelled order off, why, and where the item and the money went (TG-425). */
function CancellationCard({ line: l, request: r }: { line: StaffOrderLine; request: CancelRequest }) {
  const ours = r.initiatedBy === 'staff'
  const amount = money(l.orderTotalMinor ?? l.itemPriceMinor)
  const by = [r.decidedByName, r.decidedAt ? dateTime(r.decidedAt) : null].filter(Boolean).join(', ') || '\u2014'
  return (
    <Card id="ful-cancelled" title="Cancellation" blurb={ours ? 'Who cancelled it, why, and what the buyer was told.' : 'Why the buyer asked to cancel, and who approved it.'}>
      <FactGrid facts={[
        { label: 'Why', value: ours ? (STAFF_CANCEL_REASONS[r.reasonCode] ?? r.reasonCode) : cap(CANCEL_REASONS[r.reasonCode] ?? r.reasonCode) },
        { label: ours ? 'Cancelled by' : 'Approved by', value: by },
        { label: 'Item', value: r.outcome === 'recall' ? (l.state === 'returned' ? 'Came back to us' : 'Recalled from the courier') : r.itemOutcome === 'hold' ? 'Held for a check' : 'Put back on sale' },
        { label: 'Refund', value: r.refundRef ? `${amount}, sent (${r.refundRef})` : l.state === 'return_requested' ? `${amount}, once it is back and checked` : `${amount}, waiting to be sent` },
        ...(r.note ? [{ label: ours ? 'Message to the buyer' : 'In their words', value: `\u201c${r.note}\u201d`, wide: true }] : []),
        ...(!ours && r.decisionNote ? [{ label: 'Staff note', value: r.decisionNote, wide: true }] : []),
      ]} />
    </Card>
  )
}

const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1)

function ApproveCancelDialog({ row, onClose, onDone }: { row: StaffCancelRow; onClose: () => void; onDone: (m?: string) => void }) {
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const recall = row.lineState === 'dispatched'
  async function go() {
    setBusy(true); setError(null)
    try {
      const d = await api.approveCancel(row.request.orderLineId, note)
      onDone(d.refund === 'refunded' ? `Cancelled. ${money(row.amountMinor)} refunded to the buyer (ref ${d.refundRef}); the item is back on sale.`
        : d.refund === 'refund_due' ? `Cancelled and the item is back on sale. ${money(row.amountMinor)} is waiting under Money → Refunds due for an admin to send to the buyer.`
          : d.refund === 'recall' ? 'Approved. The parcel is recalled and now waits under Returns → On its way back; the buyer is refunded once it is back and checked.'
            : 'Cancelled.')
    } catch (e) { setError(e instanceof ApiError ? e.message : 'That did not work') } finally { setBusy(false) }
  }
  return (
    <ConfirmDialog open title={`Approve cancelling ${row.orderNumber}?`} confirmLabel={recall ? 'Approve and recall' : 'Approve and refund'} busy={busy} onCancel={onClose} onConfirm={go}>
      {recall ? (
        <p>It is already with the courier. Approving recalls it: it shows under Returns as on its way back, and the buyer is refunded once it is back and checked.</p>
      ) : (
        <p>The item goes back on sale, the order and its invoice are cancelled, and {money(row.amountMinor)} is refunded to how the buyer paid.</p>
      )}
      <label className="ful__field"><span>Internal note <em className="tg-muted">(optional)</em></span>
        <input className="tg-input" value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Not yet packed" />
      </label>
      {error && <p className="ops__error" role="alert">{error}</p>}
    </ConfirmDialog>
  )
}

function DeclineCancelDialog({ row, onClose, onDone }: { row: StaffCancelRow; onClose: () => void; onDone: (m?: string) => void }) {
  const [note, setNote] = useState('')
  const s = useSubmit(() => onDone('Declined. The order carries on and the buyer has been told why.'))
  return (
    <ConfirmDialog open title={`Decline cancelling ${row.orderNumber}?`} confirmLabel="Decline" busy={s.busy} onCancel={onClose}
      onConfirm={() => s.run(() => api.declineCancel(row.request.orderLineId, note))}>
      <p>The order carries on as normal and dispatch is released.</p>
      <label className="ful__field"><span>Reason (the buyer reads this)</span>
        <input className="tg-input" value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. It was handed to the courier this morning" />
      </label>
      {s.error && <p className="ops__error" role="alert">{s.error}</p>}
    </ConfirmDialog>
  )
}

function useSubmit(onDone: () => void) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true); setError(null)
    try { await fn(); onDone() } catch (e) { setError(e instanceof ApiError ? e.message : 'That did not work') } finally { setBusy(false) }
  }
  return { busy, error, setError, run }
}

function PaymentBlock({ p }: { p: PaymentCapture }) {
  const captured = p.state === 'captured'
  const note = captureProvenance(p)
  return (
    <div className={`ful__pay${captured ? ' ful__pay--ok' : ''}`}>
      <div className="ful__pay-head">
        <span className="ful__pay-title">Payment</span>
        <span className={`tg-badge${captured ? ' ful__pay-badge' : ''}`}>{captured ? '● Captured' : p.state}</span>
      </div>
      <dl className="ful__pay-facts">
        {paymentFacts(p).map((f) => (
          <div key={f.k}><dt>{f.k}</dt><dd className={f.mono ? 'tg-mono' : undefined}>{f.v}</dd></div>
        ))}
      </dl>
      {note && <p className="ful__pay-note">{note}</p>}
    </div>
  )
}

function DispatchDialog({ line, onClose, onDone, onRecordPayment }: { line: StaffOrderLine; onClose: () => void; onDone: () => void; onRecordPayment: () => void }) {
  const [courier, setCourier] = useState('bluedart')
  const [other, setOther] = useState('')
  const [tracking, setTracking] = useState('')
  const [cost, setCost] = useState('')
  const [on, setOn] = useState(todayIST())
  const [notes, setNotes] = useState('')
  const s = useSubmit(onDone)
  const admin = isAdmin(useSession().session)
  const paid = line.payment?.state === 'captured'
  const code = courier === 'other' ? other.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '') : courier
  const rupees = Number(cost)
  const valid = code.length >= 2 && cost.trim() !== '' && Number.isFinite(rupees) && rupees >= 0

  return (
    <ConfirmDialog
      open title={`Dispatch ${line.title?.split('·')[0].trim() ?? 'item'}`} confirmLabel="Dispatch" busy={s.busy}
      confirmDisabled={!paid}
      onCancel={onClose}
      onConfirm={() => {
        if (!paid) { s.setError('Record the payment against this order before dispatching.'); return }
        if (!valid) { s.setError('Choose the courier and enter what it cost.'); return }
        s.run(() => api.dispatchLine(line.id, {
          courierCode: code, trackingNumber: tracking.trim() || null, courierCostMinor: Math.round(rupees * 100),
          dispatchedOn: on, notes: notes.trim() || null,
        }))
      }}
    >
      <p className="tg-muted">Order {line.orderNumber} · to {line.buyerName ?? 'the buyer'}. The buyer is told the courier and tracking number; the cost and note stay with staff.</p>
      {line.payment
        ? <PaymentBlock p={line.payment} />
        : (
          <div className="ful__pay ful__pay--none" role="note">
            <p><strong>No captured payment is mapped to this order.</strong> It can’t be dispatched until a payment is recorded against it.</p>
            {admin
              ? <button type="button" className="tg-button tg-button--primary" onClick={onRecordPayment}>Record payment…</button>
              : <p className="tg-muted">An admin can record the payment after confirming the bank statement.</p>}
          </div>
        )}
      <div className="ful__form">
        <label className="ful__field">
          <span>Courier</span>
          <select className="tg-select" value={courier} onChange={(e) => setCourier(e.target.value)}>
            {COURIER_CHOICES.map((c) => <option key={c} value={c}>{courierName(c)}</option>)}
            <option value="other">Other…</option>
          </select>
        </label>
        {courier === 'other' && (
          <label className="ful__field"><span>Courier name</span>
            <input className="tg-input" value={other} onChange={(e) => setOther(e.target.value)} placeholder="e.g. Professional Couriers" />
          </label>
        )}
        <label className="ful__field"><span>Tracking number <em className="tg-muted">(or add it later)</em></span>
          <input className="tg-input tg-mono" value={tracking} onChange={(e) => setTracking(e.target.value)} />
        </label>
        <label className="ful__field"><span>Courier cost (₹)</span>
          <input className="tg-input" inputMode="decimal" value={cost} onChange={(e) => setCost(e.target.value.replace(/[^0-9.]/g, ''))} placeholder="e.g. 180" />
        </label>
        <label className="ful__field"><span>Handed over on</span>
          <DateField aria-label="Handed over on" value={on} max={todayIST()} onChange={setOn} />
        </label>
        <label className="ful__field ful__field--wide"><span>Notes / remarks <em className="tg-muted">(staff only, optional)</em></span>
          <textarea className="tg-input" rows={2} maxLength={1000} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Packaging, insurance, anything the next person should know" />
        </label>
      </div>
      {s.error && <p className="ops__error" role="alert">{s.error}</p>}
    </ConfirmDialog>
  )
}

const PAY_METHODS = ['IMPS', 'NEFT', 'RTGS', 'UPI', 'card', 'netbanking'] as const
const PAY_SOURCES: Array<{ value: string; label: string }> = [
  { value: 'bank_transfer', label: 'Bank transfer' },
  { value: 'icici', label: 'ICICI gateway (confirmed in dashboard)' },
  { value: 'other', label: 'Other' },
]

/**
 * Record a payment by hand (admin): for an order the gateway never auto-captured
 * — a direct bank transfer, or a gateway callback that never arrived. The amount
 * must match the order total, and it can only be saved once the operator confirms
 * they matched it on the bank statement. Posts to the admin pay endpoint, which
 * records a captured payment mapped to the order and holds the money in escrow.
 */
function RecordPaymentDialog({ line, onClose, onDone }: { line: StaffOrderLine; onClose: () => void; onDone: () => void }) {
  const total = line.orderTotalMinor ?? null
  const [amount, setAmount] = useState(total != null ? String(total / 100) : '')
  const [method, setMethod] = useState<string>('IMPS')
  const [source, setSource] = useState<string>('bank_transfer')
  const [reference, setReference] = useState('')
  const [fee, setFee] = useState('')
  const [confirmed, setConfirmed] = useState(false)
  const s = useSubmit(onDone)

  const rupees = Number(amount)
  const amountMatches = total != null && Number.isFinite(rupees) && Math.round(rupees * 100) === total
  const feeNum = fee.trim() === '' ? null : Number(fee)
  const feeOk = feeNum == null || (Number.isFinite(feeNum) && feeNum >= 0)
  const valid = reference.trim().length >= 4 && amountMatches && feeOk && confirmed

  return (
    <ConfirmDialog
      open title={`Record payment — Order ${line.orderNumber ?? ''}`.trim()} confirmLabel="Record payment" busy={s.busy}
      confirmDisabled={!valid}
      onCancel={onClose}
      onConfirm={() => {
        if (!amountMatches) { s.setError('The amount must equal the order total.'); return }
        if (reference.trim().length < 4) { s.setError('Enter the transaction / UTR reference.'); return }
        if (!confirmed) { s.setError('Confirm you have matched this on the bank statement.'); return }
        const ref = reference.trim()
        s.run(() => api.recordPayment(line.orderId, {
          gateway: source,
          gatewayRef: ref,
          method,
          idempotencyKey: `manual:${source}:${ref}`,
          gatewayFeeMinor: feeNum != null ? Math.round(feeNum * 100) : null,
        }))
      }}
    >
      <p className="tg-muted">No gateway capture was received for this order. Enter the payment <strong>only after you have matched it on the bank statement</strong>. The amount must equal the order total.</p>
      <div className="ful__form">
        <label className="ful__field"><span>Amount received (₹)</span>
          <input className="tg-input" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^0-9.]/g, ''))} />
          <em className={amountMatches || total == null ? 'tg-muted' : 'ful__pay-badge'} style={{ fontSize: 12 }}>
            {total != null ? `Order total ${money(total)}${amountMatches ? ' · matches' : ' · must match'}` : 'Order total unknown'}
          </em>
        </label>
        <label className="ful__field"><span>Payment method</span>
          <select className="tg-select" value={method} onChange={(e) => setMethod(e.target.value)}>
            {PAY_METHODS.map((m) => <option key={m} value={m}>{m}</option>)}
          </select>
        </label>
        <label className="ful__field"><span>Source</span>
          <select className="tg-select" value={source} onChange={(e) => setSource(e.target.value)}>
            {PAY_SOURCES.map((x) => <option key={x.value} value={x.value}>{x.label}</option>)}
          </select>
        </label>
        <label className="ful__field"><span>Transaction / UTR reference</span>
          <input className="tg-input tg-mono" value={reference} maxLength={80} onChange={(e) => setReference(e.target.value)} />
        </label>
        <label className="ful__field"><span>Gateway / bank fee (₹) <em className="tg-muted">(optional)</em></span>
          <input className="tg-input" inputMode="decimal" value={fee} onChange={(e) => setFee(e.target.value.replace(/[^0-9.]/g, ''))} placeholder="e.g. 24" />
        </label>
      </div>
      <label className="ful__confirm">
        <input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} />
        <span>I have verified this payment against the bank statement.
          <em className="tg-muted"> Recording a payment marks the order paid, holds the money in escrow and lets it be dispatched.</em></span>
      </label>
      {s.error && <p className="ops__error" role="alert">{s.error}</p>}
    </ConfirmDialog>
  )
}

function DeliverDialog({ line, onClose, onDone }: { line: StaffOrderLine; onClose: () => void; onDone: () => void }) {
  const [on, setOn] = useState(todayIST())
  const [remarks, setRemarks] = useState('')
  const s = useSubmit(onDone)
  const min = line.dispatchedAt ? new Date(line.dispatchedAt).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' }) : undefined
  return (
    <ConfirmDialog
      open title="Mark delivered" confirmLabel="Mark delivered" busy={s.busy} onCancel={onClose}
      onConfirm={() => s.run(() => api.deliverLine(line.id, { deliveredOn: on, remarks: remarks.trim() || null }))}
    >
      <p className="tg-muted">
        {courierName(line.courierCode)}{line.trackingNumber ? ` ${line.trackingNumber}` : ''} · order {line.orderNumber}.
        {goingBackToBuyer(line)
          ? 'This is the parcel sent back after the return was refused. The sale stays closed: no new return window starts and the payout does not change.'
          : 'The buyer’s return window starts now, whatever date you enter, so a late entry never costs them time.'}
      </p>
      <div className="ful__form">
        <label className="ful__field"><span>Delivered on</span>
          <DateField aria-label="Delivered on" value={on} min={min} max={todayIST()} onChange={setOn} />
        </label>
        <label className="ful__field ful__field--wide"><span>Remarks <em className="tg-muted">(staff only)</em></span>
          <textarea className="tg-input" rows={2} maxLength={1000} value={remarks} onChange={(e) => setRemarks(e.target.value)} placeholder="Who received it, proof of delivery, condition of the box" />
        </label>
      </div>
      {s.error && <p className="ops__error" role="alert">{s.error}</p>}
    </ConfirmDialog>
  )
}

function TrackingDialog({ line, onClose, onDone }: { line: StaffOrderLine; onClose: () => void; onDone: () => void }) {
  const [tracking, setTracking] = useState('')
  const s = useSubmit(onDone)
  return (
    <ConfirmDialog open title="Add the tracking number" confirmLabel="Save and tell the buyer" busy={s.busy} onCancel={onClose}
      onConfirm={() => s.run(() => api.updateTracking(line.id, tracking))}>
      <label className="ful__field"><span>{courierName(line.courierCode)} tracking number</span>
        <input className="tg-input tg-mono" value={tracking} onChange={(e) => setTracking(e.target.value)} autoFocus />
      </label>
      {s.error && <p className="ops__error" role="alert">{s.error}</p>}
    </ConfirmDialog>
  )
}

function CloseDialog({ line, onClose, onDone }: { line: StaffOrderLine; onClose: () => void; onDone: () => void }) {
  const [reason, setReason] = useState('')
  const s = useSubmit(onDone)
  return (
    <ConfirmDialog open title="Close this sale now" confirmLabel="Close the sale" busy={s.busy} onCancel={onClose}
      onConfirm={() => s.run(() => api.acceptLine(line.id, true, reason))}>
      <p>The buyer’s window has ended. Closing now releases the seller’s payout for {money(line.itemPriceMinor)}, as the automatic close would within the minute.</p>
      <label className="ful__field"><span>Reason (kept in the history, staff only)</span>
        <input className="tg-input" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Buyer confirmed by phone" />
      </label>
      {s.error && <p className="ops__error" role="alert">{s.error}</p>}
    </ConfirmDialog>
  )
}


/**
 * One order line as its own page (TG-264, TG-266), laid out like the unit's page
 * in Operations: the header with its figures, the sale's journey as one line
 * with the next action under it, where it goes and how it travels, the full
 * history, every leg of the unit, and the unit itself. It reads the queue's data
 * and finds its line there, so the dialogs and the rules about who may do what
 * are the ones the list uses.
 */
export function FulfilmentRecordPage() {
  const { lineId = '' } = useParams()
  const { session } = useSession()
  const admin = isAdmin(session)
  const all = useApi(() => api.orderLines(), [])
  const cancels = useApi(() => api.cancellations('requested'), [])
  const [dialog, setDialog] = useState<Dialog | null>(null)
  const [done, setDone] = useState(0)
  const [notice, setNotice] = useState<string | null>(null)
  const [view, setView] = useQueryState('view', 'overview')
  const events = useApi(() => api.lineHistory(lineId), [lineId, done])
  const cancelled = useApi(() => api.cancelRequestFor(lineId), [lineId, done])

  const l = (all.data ?? []).find((x) => x.id === lineId)
  const c = (cancels.data ?? []).find((x) => x.request.orderLineId === lineId)
  const stage = l ? TABS.find((x) => x.key !== 'cancel' && inTabRule(x.key, l)) : null
  const back = `/admin/orders${c ? '?tab=cancel' : stage ? `?tab=${stage.key}` : ''}`
  const order = l?.orderNumber ?? c?.orderNumber ?? ''
  const crumbs = [{ label: 'Control room', to: '/admin' }, { label: 'Buyer orders', to: back }, { label: order ? `Order ${order}` : 'Order' }]

  if ((all.loading && !all.data) || (cancels.loading && !cancels.data)) return <><PageCrumbs crumbs={crumbs} named /><Loading label="Loading the order" /></>
  if (all.error && !all.data) return <><PageCrumbs crumbs={crumbs} named /><ErrorNote error={all.error} onRetry={all.reload} /></>
  if (!l) {
    return (
      <>
        <PageCrumbs crumbs={crumbs} named />
        <p className="tg-muted">That order line is not here any more. <Link to="/admin/orders">Back to Buyer orders</Link></p>
      </>
    )
  }

  const title = l.title?.split('·')[0].trim() ?? 'Item'
  const st = lineStage(l)
  const off = cancelled.data?.state === 'approved' ? cancelled.data : null
  const canCancel = !c && !l.cancelRequested && ['open', 'packing', 'dispatched'].includes(l.state)
  const refund = money(l.orderTotalMinor ?? l.itemPriceMinor)
  const finished = (message?: string) => {
    setDialog(null); setDone((n) => n + 1); all.reload(); cancels.reload(); setNotice(message ?? null)
  }
  const blurb = goingBackToBuyer(l) ? 'The return was refused, so the sale stands and is closed. The item is on its way back to the buyer: mark it delivered when it arrives.'
    : l.state === 'return_requested' && l.cancelledByUs ? 'We cancelled this order after it had left. The courier is bringing it back; the next step is on the return.'
    : l.state === 'return_requested' ? 'The item is coming back from the buyer. The next step is on the return.'
    : l.state === 'returned' && l.cancelledByUs ? 'We cancelled this order after it had left, and the item came back to us.'
    : l.state === 'returned' ? 'The item came back and the return was accepted, so this sale did not stand.'
    : l.state === 'cancelled' ? (l.cancelledByUs ? `We cancelled this order.${off?.itemOutcome === 'hold' ? ' The item was held for a check.' : off?.itemOutcome === 'relist' ? ' The item went back on sale.' : ''}` : 'This order was cancelled.')
    : c || l.cancelRequested ? 'The buyer has asked to cancel. Decide that first: dispatch is on hold until you do.'
    : stage?.key === 'open' ? 'Paid. Pack it and hand it to the courier; the buyer’s acceptance window starts when it is delivered.'
    : stage?.key === 'dispatched' ? 'With the courier. Mark it delivered when it arrives; the acceptance window starts then.'
    : stage?.key === 'delivered' ? `Delivered. The buyer has until ${l.acceptanceWindowEndsAt ? dateTime(l.acceptanceWindowEndsAt) : 'the end of the window'} to accept it or ask for a return.`
    : stage?.key === 'closed' ? 'The sale is complete and the seller’s payout is released.'
    : undefined

  const evs = events.data ?? []
  const active = view === 'history' || view === 'shipments' ? view : 'overview'

  return (
    <div className="orr">
      <PageCrumbs crumbs={crumbs} />
      <RecordHead
        sku={l.internalSku ?? l.consignmentItemId.slice(0, 8)} order={order || '—'} title={title} modelId={l.productModelId}
        chips={<>
          <span className={`c-chip2 c-chip2--${st.tone}`}>{st.label}</span>
          {(c || l.cancelRequested) && <span className="c-chip2 c-chip2--bad">Buyer asked to cancel</span>}
          <GradeBadge code={l.gradeCodeAtSale} staff />
        </>}
        figures={[
          { label: 'Sale price', value: money(l.itemPriceMinor) },
          { label: 'Buyer', value: l.buyerName ?? 'Buyer' },
          { label: 'Ordered', value: l.orderedAt ? dateOnly(l.orderedAt) : '—' },
        ]}
      />
      {notice && <p className="ful__notice" role="status">{notice}</p>}

      <JourneyCard
        title="Where this order is" blurb={blurb} steps={saleSteps(l, evs)}
        actions={<div className="ful__buttons">
          {c && <>
            <button type="button" className="c-btn c-btn--cta" onClick={() => setDialog({ kind: 'cancel-approve', row: c })}>Approve cancellation</button>
            <button type="button" className="c-btn" onClick={() => setDialog({ kind: 'cancel-decline', row: c })}>Decline</button>
          </>}
          {!c && <RowAction line={l} admin={admin} onOpen={setDialog} />}
          {canCancel && <button type="button" className="c-btn" onClick={() => setDialog({ kind: 'staff-cancel', line: l })}>{l.state === 'dispatched' ? 'Cancel and recall' : 'Cancel this order'}</button>}
        </div>}
        note={c ? undefined
          : l.state === 'cancelled' && off ? (off.refundRef ? `${refund} was sent back to the buyer` : `${refund} is waiting under Money, Refunds due`)
          : canCancel ? 'No cancellation request is open' : undefined}
      />

      <RecordTabs label="Order" idPrefix="ful" active={active} onChange={setView}
        tabs={[{ key: 'overview', label: 'Overview' }, { key: 'history', label: 'History', count: evs.length }, { key: 'shipments', label: 'Shipments' }]} />

      <div id="ful-panel" role="tabpanel" aria-labelledby={`ful-tab-${active}`}>
        {active === 'overview' && (
          <div className="orr__cols">
            <div className="orr__main">
              {c && (
                <Card id="ful-cancel" title="Cancellation request" blurb="Why the buyer wants out, and where the parcel is.">
                  <FactGrid facts={[
                    { label: 'Why', value: cap(CANCEL_REASONS[c.request.reasonCode] ?? c.request.reasonCode) },
                    { label: 'Asked', value: dateTime(c.request.requestedAt) },
                    { label: 'Where it is', value: c.lineState === 'dispatched' ? 'With the courier; approving recalls it through Returns' : 'Not dispatched; dispatch is on hold', wide: true },
                    ...(c.request.note ? [{ label: 'In their words', value: `\u201c${c.request.note}\u201d`, wide: true }] : []),
                  ]} />
                </Card>
              )}
              {off && <CancellationCard line={l} request={off} />}
              <Card id="ful-ship" title="Shipment" blurb="The leg to the buyer: courier, tracking and what it cost.">
                <FactGrid facts={[
                  { label: 'Courier', value: l.courierCode ? courierName(l.courierCode) : 'Not dispatched' },
                  { label: 'Tracking', value: l.trackingNumber ? <span className="tg-mono">{l.trackingNumber}</span> : '\u2014' },
                  { label: 'Courier cost', value: l.courierCostMinor != null ? money(l.courierCostMinor) : '\u2014' },
                  { label: 'Dispatched', value: l.dispatchedAt ? dateTime(l.dispatchedAt) : '\u2014' },
                  { label: 'Delivered', value: l.deliveredAt ? dateTime(l.deliveredAt) : '\u2014' },
                  ...(l.dispatchNote ? [{ label: 'Dispatch note', value: l.dispatchNote, wide: true }] : []),
                  ...(l.deliveryRemarks ? [{ label: 'Delivery remarks', value: l.deliveryRemarks, wide: true }] : []),
                ]} />
              </Card>
              <RecentEvents events={evs} onAll={() => setView('history')} />
            </div>
            <div className="orr__rail">
              <DeliverTo name={l.buyerName} phone={l.buyerPhone} address={l.deliveryAddress} />
              <UnitCard itemId={l.consignmentItemId} sku={l.internalSku ?? ''} />
            </div>
          </div>
        )}
        {active === 'history' && (
          <Card id="ful-hist" title="Full history" blurb="Everything that happened to this order line, with who did it and when.">
            <LineHistory lineId={lineId} staff refreshKey={done} events={events.data ?? undefined} />
          </Card>
        )}
        {active === 'shipments' && <UnitShipments itemId={l.consignmentItemId} />}
      </div>

      {dialog?.kind === 'dispatch' && <DispatchDialog line={dialog.line} onClose={() => setDialog(null)} onDone={finished} onRecordPayment={() => setDialog({ kind: 'record-payment', line: dialog.line })} />}
      {dialog?.kind === 'record-payment' && <RecordPaymentDialog line={dialog.line} onClose={() => setDialog(null)} onDone={finished} />}
      {dialog?.kind === 'deliver' && <DeliverDialog line={dialog.line} onClose={() => setDialog(null)} onDone={finished} />}
      {dialog?.kind === 'tracking' && <TrackingDialog line={dialog.line} onClose={() => setDialog(null)} onDone={finished} />}
      {dialog?.kind === 'close' && <CloseDialog line={dialog.line} onClose={() => setDialog(null)} onDone={finished} />}
      {dialog?.kind === 'cancel-approve' && <ApproveCancelDialog row={dialog.row} onClose={() => setDialog(null)} onDone={finished} />}
      {dialog?.kind === 'cancel-decline' && <DeclineCancelDialog row={dialog.row} onClose={() => setDialog(null)} onDone={finished} />}
      {dialog?.kind === 'staff-cancel' && <StaffCancelDialog line={dialog.line} onClose={() => setDialog(null)} onDone={finished} />}
    </div>
  )
}

/** The lines on screen, in the order on screen: what the courier spend and the sales were. */
function exportLines(rows: StaffOrderLine[], tab: string) {
  downloadCsv(`fulfilment-${tab}`,
    ['Order', 'SKU', 'Item', 'Buyer', 'Price (INR)', 'State', 'Courier', 'Tracking', 'Courier cost (INR)', 'Ordered', 'Dispatched', 'Delivered', 'Closed'],
    rows.map((l) => [l.orderNumber, l.internalSku, l.title?.split('·')[0].trim(), l.buyerName, rupees(l.itemPriceMinor), l.state,
      l.courierCode ? courierName(l.courierCode) : '', l.trackingNumber, rupees(l.courierCostMinor),
      l.orderedAt, l.dispatchedAt, l.deliveredAt, l.acceptedAt]))
}

function exportCancels(rows: StaffCancelRow[]) {
  downloadCsv('fulfilment-cancellations',
    ['Order', 'SKU', 'Item', 'Buyer', 'Amount (INR)', 'Reason', 'Note', 'Asked', 'Where it is'],
    rows.map((r) => [r.orderNumber, r.itemSku, r.itemLabel, r.buyerName, rupees(r.amountMinor),
      CANCEL_REASONS[r.request.reasonCode] ?? r.request.reasonCode, r.request.note, r.request.requestedAt, r.lineState]))
}
