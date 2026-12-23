import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { sentBackText,
  api, ApiError, dateOnly, dateTime, money, relative, useApi,
  type OrderLineSummary, type OrderSummary, type ReturnForBuyer, type ReturnEvidence,
} from '@trueglaz/core'
import { photoKindFor } from '../components/GearPhoto'
import { Empty, ErrorNote, GradeBadge, Loading } from '../components/ui'
import './OrdersPage.css'
import { ModelPhoto } from '../components/ModelPhoto'
import { LineHistory } from '../components/LineHistory'
import { courierName } from '../components/couriers'

/**
 * The buyer's orders.
 *
 * Laid out the way an orders page people already know is laid out — a header
 * strip carrying placed / total / ship to / order number, then one row per item
 * with its picture, its name, and the actions beside it. Familiarity is the
 * whole point of that convention; there is nothing to win by inventing another.
 *
 * Two things are deliberately not borrowed.
 *
 * There is no "buy it again". Every item here is one second-hand unit and it has
 * just been sold, so the button would be a lie on every row. The honest version
 * of that wish goes to the catalogue.
 *
 * And acceptance is not a dead line of text. On a general marketplace the
 * nearest equivalent is a return window that has usually already closed. Here
 * the window is live and it moves money: when it runs out the sale is final and
 * the seller is paid, whether or not the buyer did anything. So an open window
 * is the loudest thing on the card, and it says what happens if it is ignored.
 */

type Tab = 'all' | 'open' | 'needs-you' | 'done'

const TABS: { key: Tab; label: string }[] = [
  { key: 'all', label: 'All orders' },
  { key: 'open', label: 'In progress' },
  { key: 'needs-you', label: 'Needs you' },
  { key: 'done', label: 'Completed' },
]

const FINISHED = ['accepted', 'returned', 'cancelled']

/** A line waits on the buyer when it has arrived and not been confirmed. */
function needsYou(line: OrderLineSummary): boolean {
  return line.state === 'delivered'
}

/** "23h 10m", "40m", or null once it has passed (or when no window is running). */
function timeLeft(iso: string | null): string | null {
  if (!iso) return null
  const ms = new Date(iso).getTime() - Date.now()
  if (Number.isNaN(ms) || ms <= 0) return null
  const mins = Math.ceil(ms / 60_000)
  const h = Math.floor(mins / 60)
  const m = mins % 60
  return h > 0 ? `${h}h ${String(m).padStart(2, '0')}m` : `${m}m`
}

const RETURN_REASONS: { code: string; label: string; needsNote: boolean }[] = [
  { code: 'not_as_described', label: 'Not as described', needsNote: true },
  { code: 'damaged_in_transit', label: 'Damaged in transit', needsNote: true },
  { code: 'wrong_item', label: 'Wrong item received', needsNote: true },
  { code: 'change_of_mind', label: 'Changed my mind', needsNote: false },
]

export function OrdersPage() {
  const orders = useApi(() => api.myOrders(), [])
  const [tab, setTab] = useState<Tab>('all')
  const [query, setQuery] = useState('')
  const [year, setYear] = useState('all')

  const rows = useMemo(() => orders.data ?? [], [orders.data])

  const years = useMemo(() => {
    const seen = new Set<string>()
    rows.forEach((o) => { if (o.createdAt) seen.add(String(new Date(o.createdAt).getFullYear())) })
    return Array.from(seen).sort((a, b) => Number(b) - Number(a))
  }, [rows])

  const attention = useMemo(
    () => rows.reduce((n, o) => n + o.lines.filter(needsYou).length, 0),
    [rows],
  )

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase()
    return rows.filter((o) => {
      if (year !== 'all' && (!o.createdAt || String(new Date(o.createdAt).getFullYear()) !== year)) return false
      if (tab === 'needs-you' && !o.lines.some(needsYou)) return false
      if (tab === 'open' && !o.lines.some((l) => !FINISHED.includes(l.state))) return false
      if (tab === 'done' && !o.lines.every((l) => FINISHED.includes(l.state))) return false
      if (!q) return true
      // Searching orders means searching for the thing you bought, or for a
      // number off an email. Nothing else on the card is something anyone types.
      return o.orderNumber.toLowerCase().includes(q) ||
        o.lines.some((l) => l.title.toLowerCase().includes(q))
    })
  }, [rows, tab, query, year])

  if (orders.loading) return <Loading label="Loading your orders" />
  if (orders.error) return <ErrorNote error={orders.error} onRetry={orders.reload} />

  if (rows.length === 0) {
    return (
      <div className="orders">
        <h1 className="orders__title">Your orders</h1>
        <Empty
          title="No orders yet"
          hint="Anything you buy shows up here, with where it is and when you need to confirm it arrived."
        />
      </div>
    )
  }

  return (
    <div className="orders">
      <div className="orders__masthead">
        <h1 className="orders__title">Your orders</h1>
        <form className="orders__search" role="search" onSubmit={(e) => e.preventDefault()}>
          <label className="tg-visually-hidden" htmlFor="orders-q">Search your orders</label>
          <input
            id="orders-q"
            type="search"
            className="orders__search-input"
            placeholder="Search by item or order number"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </form>
      </div>

      <div className="orders__tabs" role="tablist" aria-label="Filter orders">
        {TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            role="tab"
            aria-selected={tab === t.key}
            className={`orders__tab${tab === t.key ? ' orders__tab--on' : ''}`}
            onClick={() => setTab(t.key)}
          >
            {t.label}
            {t.key === 'needs-you' && attention > 0 && (
              <span className="orders__tab-count">{attention}</span>
            )}
          </button>
        ))}
      </div>

      <div className="orders__filter">
        <span>
          <strong>{shown.length}</strong> {shown.length === 1 ? 'order' : 'orders'}
          {year === 'all' ? '' : ' placed in'}
        </span>
        <label className="tg-visually-hidden" htmlFor="orders-year">Year</label>
        <select
          id="orders-year"
          className="orders__year"
          value={year}
          onChange={(e) => setYear(e.target.value)}
        >
          <option value="all">all time</option>
          {years.map((y) => <option key={y} value={y}>{y}</option>)}
        </select>
      </div>

      {shown.length === 0 ? (
        <Empty title="Nothing matches" hint="Try a different search, year, or tab." />
      ) : (
        shown.map((o) => <OrderCard key={o.id} order={o} onChanged={orders.reload} />)
      )}
    </div>
  )
}

function OrderCard({ order, onChanged }: { order: OrderSummary; onChanged: () => void }) {
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  async function accept(lineId: string) {
    setBusy(lineId); setError(null)
    try {
      await api.acceptLine(lineId)
      onChanged()
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not confirm that')
    } finally {
      setBusy(null)
    }
  }

  return (
    <article className="order">
      <header className="order__strip">
        <div className="order__fact">
          <span className="order__fact-label">Order placed</span>
          <span className="order__fact-value">{dateOnly(order.createdAt)}</span>
        </div>
        <div className="order__fact">
          <span className="order__fact-label">Total</span>
          <span className="order__fact-value order__fact-value--money">{money(order.totalMinor)}</span>
        </div>
        <div className="order__fact">
          <span className="order__fact-label">Ship to</span>
          <span className="order__fact-value">
            {order.shipToName ?? '—'}
            {order.shipToCity && <span className="order__ship-city">, {order.shipToCity}</span>}
          </span>
        </div>
        <div className="order__fact order__fact--end">
          <span className="order__fact-label">
            Order # <span className="tg-mono">{order.orderNumber}</span>
          </span>
          <span className="order__fact-links">
            <OrderInvoice invoiceId={order.invoiceId} invoiceNumber={order.invoiceNumber} />
          </span>
        </div>
      </header>

      {error && <p className="order__error" role="alert">{error}</p>}

      {order.state === 'pending_payment' && order.lines[0]?.listingId && (
        <div className="order__unpaid" role="status">
          <div>
            <strong>Payment not finished</strong>
            <span>{order.holdEndsAt ? `Your item is held for you until ${dateTime(order.holdEndsAt)}. After that it goes back on sale. No money was taken.` : 'Your item is held for you for a short time. No money was taken.'}</span>
          </div>
          <Link className="tg-button tg-button--primary" to={`/checkout/${order.lines[0].listingId}?step=review`}>Pay {money(order.totalMinor)}</Link>
        </div>
      )}

      <div className="order__lines">
        {order.lines.map((line) => (
          <LineRow key={line.id} line={line} order={order} busy={busy === line.id} onAccept={() => accept(line.id)} onChanged={onChanged} />
        ))}
      </div>
    </article>
  )
}

/** "bluedart" is a code; the buyer is told to hand a parcel to Blue Dart. */
/** What the buyer bought, without the grade the listing title ends in: "EOS R5 · Grade A" -> "EOS R5". */
function modelText(title: string): string {
  return title.split('·')[0].trim()
}

function LineRow({
  line, order, busy, onAccept, onChanged,
}: {
  line: OrderLineSummary
  order: OrderSummary
  busy: boolean
  onAccept: () => void
  onChanged: () => void
}) {
  const left = timeLeft(line.acceptanceWindowEndsAt)
  const waiting = needsYou(line) && left != null
  // The listing they bought from, not the item record: that one is the
  // seller's and staff's (asking price, floor, bin) and a buyer is refused it.
  // The listing carries what was promised — photos, grade, defects, the
  // condition report — and is told it was opened from this order.
  const itemLink = line.listingId
    ? { pathname: `/listings/${line.listingId}`, state: { fromOrder: { orderNumber: order.orderNumber, placedAt: order.createdAt, lineState: line.state } } }
    : null

  return (
    <div className={`line${waiting ? ' line--waiting' : ''}`}>
      {itemLink ? (
        <Link to={itemLink.pathname} state={itemLink.state} className="line__photo" tabIndex={-1} aria-hidden="true">
          <ModelPhoto slug={line.modelSlug} kind={photoKindFor(line.categoryName)} size="thumb" alt={line.title} />
        </Link>
      ) : (
        <span className="line__photo" aria-hidden="true">
          <ModelPhoto slug={line.modelSlug} kind={photoKindFor(line.categoryName)} size="thumb" alt={line.title} />
        </span>
      )}

      <div className="line__main">
        {itemLink
          ? <Link to={itemLink.pathname} state={itemLink.state} className="line__title">{modelText(line.title)}</Link>
          : <span className="line__title">{modelText(line.title)}</span>}

        <p className="line__facts">
          <GradeBadge code={line.gradeCodeAtSale} />
          <span className="line__price">{money(line.itemPriceMinor)}</span>
        </p>

        <Progress line={line} unpaid={order.state === 'pending_payment'} />

        {waiting ? (
          <p className="line__window" role="status">
            <strong className="line__window-head">{left} left to return it</strong>{' '}
            Your payment is held. If it is not what you expected, return it now. If you do
            nothing it is released to the seller automatically at {dateTime(line.acceptanceWindowEndsAt)}.
          </p>
        ) : (
          !(line.state === 'cancelled' && line.cancelRequest?.initiatedBy === 'staff') && <p className="line__status">{order.state === 'pending_payment' ? 'Waiting for your payment.' : statusLine(line)}</p>
        )}

        <CancelPanel line={line} order={order} onChanged={onChanged} />
        <ReturnPanel line={line} canRaise={waiting} onChanged={onChanged} />
        <HistoryToggle lineId={line.id} state={line.state} />
      </div>

      <div className="line__actions">
        {waiting && (
          <button
            type="button"
            className="tg-button tg-button--primary line__cta"
            disabled={busy}
            onClick={onAccept}
          >
            {busy ? 'Confirming…' : 'Confirm it arrived'}
          </button>
        )}
        {line.trackingNumber && (
          <span className="line__tracking">
            <span className="line__tracking-label">{courierName(line.courierCode) ?? 'Courier'}</span>
            <span className="tg-mono line__tracking-number">{line.trackingNumber}</span>
          </span>
        )}
        {itemLink && line.state !== 'cancelled' && (
          <Link className="tg-button line__action" to={itemLink.pathname} state={itemLink.state}>
            View your item
          </Link>
        )}
        {/* Not "buy it again": there is exactly one of each of these and it has
            just been sold. The catalogue is the honest version of that wish —
            searched by the model, since a search for the category's name
            ("Cameras") matches no title and always came back empty. */}
        <AddToVaultButton line={line} />
        <Link className="tg-button line__action" to={`/catalog?q=${encodeURIComponent(modelText(line.title))}`}>
          Find another like this
        </Link>
      </div>
    </div>
  )
}

/** Once a buyer owns a unit, one tap files it in their Gear Vault, pre-filled. */
const OWNED_STATES = ['delivered', 'accepted']
function AddToVaultButton({ line }: { line: OrderLineSummary }) {
  const [status, setStatus] = useState<'idle' | 'adding' | 'added' | 'error'>('idle')
  if (!OWNED_STATES.includes(line.state)) return null
  if (status === 'added') {
    return <span className="line__action" style={{ color: 'var(--tg-good)', fontWeight: 600, alignSelf: 'center' }}>✓ In your Gear Vault</span>
  }
  async function add() {
    setStatus('adding')
    try { await api.addGearFromOrderLine(line.id); setStatus('added') } catch { setStatus('error') }
  }
  return (
    <button type="button" className="tg-button line__action" disabled={status === 'adding'} onClick={add}>
      {status === 'adding' ? 'Adding…' : status === 'error' ? 'Try again' : '+ Add to my Vault'}
    </button>
  )
}

/** Where the parcel is, in the four steps it actually has. */
function Progress({ line, unpaid }: { line: OrderLineSummary; unpaid?: boolean }) {
  // A returned or cancelled line never walked this path, and drawing it part
  // of the way along would say it is still coming.
  if (['returned', 'cancelled'].includes(line.state)) return null
  // An order still waiting for its money has not reached "Paid"; the bar would
  // light that step and read as a purchase. The banner above says where it stands.
  if (unpaid) return null

  const steps = ['Paid', 'Dispatched', 'Delivered', 'Confirmed']
  const done = line.state === 'accepted'
  const reached = done ? 3
    // A return can only be asked for once it has arrived, so it got this far.
    // One recalled from the courier never did (TG-425).
    : line.state === 'return_requested' && line.cancelRequest?.outcome === 'recall' ? 1
    : line.state === 'delivered' || line.state === 'return_requested' ? 2
      : line.state === 'dispatched' ? 1
        : 0

  return (
    <ol className="rail" aria-label="Progress">
      {steps.map((s, i) => (
        <li
          key={s}
          className={
            'rail__step' +
            (i <= reached ? ' rail__step--done' : '') +
            // A finished line has no step in progress — every one of them is
            // behind it. Marking the last one "now" as well drew a live
            // highlight on a sale that closed days ago.
            (!done && i === reached ? ' rail__step--now' : '')
          }
          aria-current={!done && i === reached ? 'step' : undefined}
        >
          <span className="rail__dot" aria-hidden="true" />
          <span className="rail__label">{s}</span>
        </li>
      ))}
    </ol>
  )
}

function statusLine(line: OrderLineSummary): string {
  switch (line.state) {
    case 'accepted':
      return line.acceptedBy === 'window_expired'
        ? `Closed automatically on ${dateOnly(line.acceptedAt)} — the return window passed.`
        : line.acceptedBy === 'return_declined'
          ? `Sale closed on ${dateOnly(line.acceptedAt)}, after your return was declined.`
          : line.acceptedBy === 'return_refused'
            ? `Sale closed on ${dateOnly(line.acceptedAt)}, after your return was reviewed.`
            : `Confirmed on ${dateOnly(line.acceptedAt)}. The seller has been paid.`
    case 'dispatched':
      return line.dispatchedAt ? `On its way — sent ${relative(line.dispatchedAt)}.` : 'On its way to you.'
    case 'delivered':
      return 'Delivered. The return window has ended and the sale is closing.'
    case 'return_requested':
      return line.cancelRequest?.outcome === 'recall' ? 'On its way back to us — it was called off while it was with the courier. Your payment stays held until it is checked.' : 'Return in progress — the clock is stopped while we deal with it. Your payment stays held.'
    case 'returned':
      return line.cancelRequest?.outcome === 'recall' ? 'Cancelled, and back with us.' : 'Returned. Your refund is on its way.'
    case 'cancelled':
      return 'Cancelled.'
    default:
      return 'Paid and held. We will dispatch it shortly.'
  }
}

/**
 * The invoice, fetched rather than linked.
 *
 * The session token lives in a header and a browser following a link sends
 * none, so the document is pulled and opened as a blob — where every browser
 * already has a better "save as PDF" than we would ship.
 */
function OrderInvoice({
  invoiceId, invoiceNumber,
}: {
  invoiceId: string | null
  invoiceNumber: string | null
}) {
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  if (!invoiceId) return null

  async function open() {
    if (!invoiceId) return
    setBusy(true); setFailed(false)
    let href: string | null = null
    try {
      href = URL.createObjectURL(await api.invoiceDocument(invoiceId))
      window.open(href, '_blank', 'noopener')
    } catch {
      setFailed(true)
    } finally {
      // Revoked on a timer: revoking at once races the tab that is opening it,
      // and never revoking leaks the blob for the life of the page.
      if (href) setTimeout(() => URL.revokeObjectURL(href as string), 60_000)
      setBusy(false)
    }
  }

  return (
    <button
      type="button"
      className="order__link"
      onClick={open}
      disabled={busy}
      title={invoiceNumber ?? undefined}
    >
      {busy ? 'Opening…' : failed ? 'Try the invoice again' : 'Invoice'}
    </button>
  )
}

/** Where a return is, in the steps it actually has (TG-91). */
/** A parcel recalled from the courier: nobody asked for a return and nobody approved one (TG-425). */
const RECALL_STEPS = ['Cancelled', 'On its way back', 'Received', 'Checked', 'Refunded']
const RETURN_STEPS = ['Requested', 'Approved', 'Received', 'Checked', 'Refunded']
const RETURN_REACHED: Record<string, number> = { requested: 0, approved: 1, received: 2, inspected: 3, escalated: 3, refunded: 4 }

function HistoryToggle({ lineId, state }: { lineId: string; state: string }) {
  const [open, setOpen] = useState(false)
  return (
    <div className="line__history">
      <button type="button" className="order__link" aria-expanded={open} onClick={() => setOpen(!open)}>
        {open ? 'Hide history' : 'History'}
      </button>
      {open && <LineHistory lineId={lineId} refreshKey={state} />}
    </div>
  )
}

const MAX_VIDEO = 200 * 1024 * 1024
const fileSize = (b: number) => (b < 1024 * 1024 ? `${Math.max(1, Math.round(b / 1024))} KB` : `${(b / (1024 * 1024)).toFixed(1)} MB`)

/**
 * Returning an item: asking, and then following it.
 *
 * Asking is only on offer while the window is open, and needs the unboxing
 * video (TG-90): the video is what our team judges the request on. Once a
 * return exists the panel shows where it stands, as a rail and in words, and
 * keeps showing it after the sale closes — including a decline and why (TG-92).
 */
function ReturnPanel({
  line, canRaise, onChanged,
}: {
  line: OrderLineSummary
  canRaise: boolean
  onChanged: () => void
}) {
  const hasCase = ['return_requested', 'returned'].includes(line.state) ||
    line.acceptedBy === 'return_refused' || line.acceptedBy === 'return_declined'
  const found = useApi<ReturnForBuyer | null | undefined>(
    () => (hasCase ? api.returnForLine(line.id) : Promise.resolve(null)),
    [line.id, line.state],
  )
  const [open, setOpen] = useState(false)
  const [reason, setReason] = useState('not_as_described')
  const [note, setNote] = useState('')
  const [video, setVideo] = useState<ReturnEvidence | null>(null)
  const [progress, setProgress] = useState<number | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const spec = RETURN_REASONS.find((r) => r.code === reason)!

  async function pick(file: File | undefined) {
    if (!file) return
    setError(null); setVideo(null)
    const type = file.type || (file.name.toLowerCase().endsWith('.mov') ? 'video/quicktime' : 'video/mp4')
    if (!['video/mp4', 'video/quicktime', 'video/webm'].includes(type)) { setError('Choose an MP4, MOV or WebM video.'); return }
    if (file.size > MAX_VIDEO) { setError('That video is over 200 MB. Record a shorter clip, or lower the camera resolution.'); return }
    setProgress(0)
    try {
      setVideo(await api.uploadReturnVideo(line.id, file, type, file.name, setProgress))
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'The video did not upload — please try again')
    } finally { setProgress(null) }
  }

  async function submit() {
    if (!video) return
    setBusy(true); setError(null)
    try {
      await api.returnRequest(line.id, reason, note, video.id)
      setOpen(false); setNote(''); setVideo(null)
      onChanged(); found.reload()
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'That did not go through')
    } finally { setBusy(false) }
  }

  const rc = found.data
  if (rc) {
    const c = rc.case
    const text: Record<string, string> = {
      requested: 'Requested — we’re reviewing your unboxing video and will reply within a working day.',
      approved: c.reasonCode === 'cancelled_in_transit'
        ? line.cancelRequest?.initiatedBy === 'staff' ? 'The courier is bringing it back to us. There is nothing for you to send.' : 'Cancellation approved — the courier is bringing it back to us. We refund you once it is back and checked.'
        : `Approved. Send it back with ${courierName(rc.courierCode) ?? 'the courier'}${rc.trackingNumber ? `, tracking ${rc.trackingNumber}` : ''}. We refund you once it has arrived and been checked.`,
      received: 'We have your parcel and are checking it.',
      inspected: 'Checked. We are finishing up.',
      refunded: c.reasonCode === 'cancelled_in_transit' ? 'It is back with us and checked. Your refund is being processed.' : 'Return accepted. Your refund is being processed.',
      escalated: 'The item did not pass our check on arrival. A senior member of our team is reviewing it and will contact you.',
      sale_stands: `${sentBackText(rc)}${c.resolutionNote ? ` ${c.resolutionNote}` : ''}`,
      declined: `Declined — ${(c.decisionNote ?? 'see the history for details').replace(/[.\s]+$/, '')}. The sale has closed as delivered.`,
    }
    const reached = RETURN_REACHED[c.state]
    const bad = c.state === 'declined' || c.state === 'sale_stands'
    return (
      <div className={`line__return${bad ? ' line__return--bad' : ''}`} role="status">
        {reached !== undefined && (
          <ol className="rail rail--return" aria-label="Return progress">
            {(c.reasonCode === 'cancelled_in_transit' ? RECALL_STEPS : RETURN_STEPS).map((step, i) => (
              <li key={step} className={'rail__step' + (i <= reached ? ' rail__step--done' : '') + (i === reached && c.state !== 'refunded' ? ' rail__step--now' : '')}>
                <span className="rail__dot" aria-hidden="true" />
                <span className="rail__label">{step}</span>
              </li>
            ))}
          </ol>
        )}
        <p className="line__status"><strong>Return:</strong> {text[c.state] ?? c.state}</p>
      </div>
    )
  }

  if (!canRaise) return null
  if (!open) {
    return (
      <p className="line__status">
        <button type="button" className="tg-button" onClick={() => setOpen(true)}>Return this item</button>
      </p>
    )
  }
  return (
    <div className="line__status line__return-form">
      <label className="tg-label">
        Why are you returning it?
        <select className="tg-input" value={reason} onChange={(e) => setReason(e.target.value)}>
          {RETURN_REASONS.map((r) => <option key={r.code} value={r.code}>{r.label}</option>)}
        </select>
      </label>
      <label className="tg-label">
        {spec.needsNote ? 'What is wrong?' : 'Anything you would like to tell us?'}
        {!spec.needsNote && <span className="tg-muted"> (optional)</span>}
        <textarea className="tg-input" rows={3} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} />
      </label>
      <div className="line__video">
        <span className="tg-label">Unboxing video <span className="tg-muted">(required)</span></span>
        <p className="tg-muted line__video-hint">
          The video you took opening the parcel, showing the seal, the item and the problem. MP4, MOV or WebM, up to 200 MB.
          Only you and our team can see it.
        </p>
        {video ? (
          <p className="line__video-ok">✓ {video.fileName ?? 'Video'} uploaded ({fileSize(video.bytes)})
            {' '}<button type="button" className="order__link" onClick={() => setVideo(null)}>Replace</button></p>
        ) : progress !== null ? (
          <div className="line__progress" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress * 100)}>
            <span style={{ width: `${Math.round(progress * 100)}%` }} />
            <em>Uploading… {Math.round(progress * 100)}%</em>
          </div>
        ) : (
          <input type="file" accept="video/mp4,video/quicktime,video/webm,video/*" onChange={(e) => pick(e.target.files?.[0])} aria-label="Unboxing video" />
        )}
      </div>
      {error && <p className="order__error" role="alert">{error}</p>}
      <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
        <button
          type="button" className="tg-button tg-button--primary"
          disabled={busy || !video || progress !== null || (spec.needsNote && note.trim().length < 10)}
          onClick={submit}
          title={video ? undefined : 'Add your unboxing video first'}
        >
          {busy ? 'Sending…' : 'Request the return'}
        </button>
        <button type="button" className="tg-button" disabled={busy || progress !== null} onClick={() => setOpen(false)}>Cancel</button>
      </div>
    </div>
  )
}

const CANCELLABLE = ['open', 'packing', 'dispatched']

/**
 * Calling off a paid order before it arrives (TG-93).
 *
 * The buyer asks with a reason; our team decides, because the parcel may
 * already be packed or with the courier. While the request waits, dispatch is
 * held, so we never post something the buyer has asked us not to. The panel
 * keeps saying what happened after the decision, with the refund reference.
 */
function CancelPanel({ line, order, onChanged }: { line: OrderLineSummary; order: OrderSummary; onChanged: () => void }) {
  const reasons = useApi(() => api.cancelReasons(), [])
  const [open, setOpen] = useState(false)
  const [reason, setReason] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const cr = line.cancelRequest

  async function run(fn: () => Promise<unknown>) {
    setBusy(true); setError(null)
    try { await fn(); setOpen(false); setNote(''); setReason(''); onChanged() }
    catch (e) { setError(e instanceof ApiError ? e.message : 'That did not go through') }
    finally { setBusy(false) }
  }

  // After the decision: say what happened, and where the money is.
  if (cr?.state === 'approved' && cr.initiatedBy === 'staff') {
    // TG-425: our doing, not theirs. Once a recalled parcel is back, the return below carries the story on.
    const recall = cr.outcome === 'recall'
    return (
      <div className="line__return line__return--ours" role="status">
        <p className="line__status">
          <strong>We cancelled this order</strong> on {dateOnly(cr.decidedAt)}.{' '}
          {cr.refundRef
            ? <>Your refund of {money(order.totalMinor)} has been sent to how you paid (reference <span className="tg-mono">{cr.refundRef}</span>). It can take 5–7 working days to show.</>
            : recall && line.state === 'return_requested'
              ? <>It was already with the courier, so it is coming back to us. We refund your {money(order.totalMinor)} once it is back and checked.</>
              : <>Your payment of {money(order.totalMinor)} is being refunded to how you paid.</>}
        </p>
        {cr.note && <p className="line__status">“{cr.note}”</p>}
      </div>
    )
  }
  if (cr?.state === 'approved' && cr.outcome === 'pre_dispatch') {
    return (
      <div className="line__return" role="status">
        <p className="line__status">
          <strong>Cancelled at your request</strong> on {dateOnly(cr.decidedAt)}.{' '}
          {cr.refundRef
            ? <>Your refund of {money(order.totalMinor)} has been sent to how you paid (reference <span className="tg-mono">{cr.refundRef}</span>). It can take 5–7 working days to show.</>
            : <>Your refund of {money(order.totalMinor)} is being processed to how you paid.</>}
        </p>
      </div>
    )
  }
  if (!CANCELLABLE.includes(line.state)) return null
  // Nothing is paid yet, so there is nothing to cancel; the payment banner above says where it stands.
  if (order.state === 'pending_payment') return null

  if (cr?.state === 'requested') {
    return (
      <div className="line__return" role="status">
        <p className="line__status">
          <strong>Cancellation requested</strong> on {dateOnly(cr.requestedAt)}. We’re reviewing it
          {line.state === 'dispatched' ? ' — it is already with the courier, so if we approve, it comes back to us first.' : ' and holding dispatch until we do.'}
        </p>
        {error && <p className="order__error" role="alert">{error}</p>}
        <button type="button" className="order__link" disabled={busy} onClick={() => run(() => api.withdrawCancel(line.id))}>
          {busy ? 'Withdrawing…' : 'Withdraw the request'}
        </button>
      </div>
    )
  }

  const declined = cr?.state === 'declined' ? cr : null
  const needsNote = reason === 'other'
  return (
    <div className="line__cancel">
      {declined && (
        <p className="line__status line__status--bad">
          <strong>We couldn’t cancel this:</strong> {declined.decisionNote}
        </p>
      )}
      {!open ? (
        <button type="button" className="order__link" onClick={() => setOpen(true)}>
          {line.state === 'dispatched' ? 'Cancel — it’s on its way' : 'Cancel order'}
        </button>
      ) : (
        <div className="line__return-form">
          <p className="tg-muted line__video-hint">
            {line.state === 'dispatched'
              ? 'It is already with the courier. If we approve, the courier brings it back to us, and we refund you once it is back and checked.'
              : 'We hold dispatch while we review it, usually within a working day. If we approve, you are refunded in full to how you paid.'}
          </p>
          <label className="tg-label">
            Why are you cancelling?
            <select className="tg-input" value={reason} onChange={(e) => setReason(e.target.value)}>
              <option value="" disabled>Choose a reason</option>
              {(reasons.data ?? []).map((r) => <option key={r.code} value={r.code}>{r.label}</option>)}
            </select>
          </label>
          <label className="tg-label">
            {needsNote ? 'Tell us briefly why' : 'Anything else?'} {!needsNote && <span className="tg-muted">(optional)</span>}
            <textarea className="tg-input" rows={2} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} />
          </label>
          {error && <p className="order__error" role="alert">{error}</p>}
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="tg-button tg-button--primary"
              disabled={busy || !reason || (needsNote && note.trim().length < 5)}
              onClick={() => run(() => api.requestCancel(line.id, reason, note))}>
              {busy ? 'Sending…' : 'Request cancellation'}
            </button>
            <button type="button" className="tg-button" disabled={busy} onClick={() => setOpen(false)}>Keep the order</button>
          </div>
        </div>
      )}
    </div>
  )
}
