import { useEffect, useMemo, useState } from 'react'
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom'
import { rowOpen } from '../components/rowOpen'
import { GradeBadge } from '../components/ui'
import { api, ApiError, CANCEL_REASONS, dateOnly, dateTime, isAdmin, money, useApi, useSession, type StaffCancelRow, type StaffOrderLine } from '@trueglaz/core'
import { QueueScreen } from '../components/QueueScreen'
import { KpiCard, KpiRow } from '../components/KpiCard'
import { Icon, ICONS } from '../components/StaffShell'
import { useQueryState } from '../components/useQueryState'
import { BulkBar, BulkResult, runBulk, useSelection, type BulkOutcome } from '../components/BulkBar'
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
  | { kind: 'dispatch'; line: StaffOrderLine }
  | { kind: 'deliver'; line: StaffOrderLine }
  | { kind: 'tracking'; line: StaffOrderLine }
  | { kind: 'close'; line: StaffOrderLine }
  | { kind: 'bulk-dispatch'; lines: StaffOrderLine[] }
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
  const [dialog, setDialog] = useState<Dialog | null>(null)
  const [, setDone] = useState(0)
  const perPage = 25
  // Dispatching several at once (TG-286): only the To dispatch tab, one courier and day for the batch.
  const sel = useSelection()
  const [bulkOutcome, setBulkOutcome] = useState<BulkOutcome<StaffOrderLine> | null>(null)
  useEffect(() => { sel.clear() }, [tab]) // eslint-disable-line react-hooks/exhaustive-deps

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
  const chosen = filtered.filter((l) => sel.picked.has(l.id))
  const listLen = isCancel ? cancelRows.length : filtered.length
  const pages = Math.ceil(listLen / perPage)
  const p = Math.min(Math.max(1, page), pages || 1)
  const shown = filtered.slice((p - 1) * perPage, p * perPage)
  const shownCancels = cancelRows.slice((p - 1) * perPage, p * perPage)

  // What the parcels on the road cost to send.
  const courierSpend = rows.filter((l) => inTabRule('dispatched', l)).reduce((n, l) => n + (l.courierCostMinor ?? 0), 0)

  const finished = (message?: string) => {
    setDialog(null); setDone((n) => n + 1); all.reload(); cancels.reload(); setNotice(message ?? null)
  }

  if (openParam) return <Navigate to={`/admin/fulfilment/${openParam}`} replace />

  return (
    <>
      <QueueScreen
        title="Fulfilment"
        subtitle="Sold items on their way to buyers. Each step is recorded: who, when, which courier and what it cost."
        tabs={TABS.map((t) => ({ key: t.key, label: t.label, count: count(t.key) }))}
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
        crumbs={[{ label: 'Control room', to: '/admin' }, { label: 'Fulfilment' }]}
        summary={<>
          <KpiRow label="Orders by stage">
            <KpiCard icon={ICONS.bag} lead title="To dispatch" value={count('open')} pressed={tab === 'open'}
              onClick={() => { setTab('open'); setPage(1) }}
              chip={count('open') ? <span className="c-chip2 c-chip2--warn"><Icon d={ICONS.clock} /> Pack and ship</span> : <span className="c-chip2 c-chip2--good"><Icon d={ICONS.check} /> All sent</span>}
              note="paid; pack and hand to the courier" />
            <KpiCard icon={ICONS.fulfilment} title="In transit" value={count('dispatched')} pressed={tab === 'dispatched'}
              onClick={() => { setTab('dispatched'); setPage(1) }} note={courierSpend ? `${money(courierSpend)} courier cost` : 'with the courier'} />
            <KpiCard icon={ICONS.check} title="Delivered" value={count('delivered')} pressed={tab === 'delivered'}
              onClick={() => { setTab('delivered'); setPage(1) }} note="buyer's acceptance window is open" />
            <KpiCard icon={ICONS.returns} title="Cancellations" value={count('cancel')} pressed={tab === 'cancel'} tone={count('cancel') ? 'bad' : undefined}
              onClick={() => { setTab('cancel'); setPage(1) }}
              chip={count('cancel') ? <span className="c-chip2 c-chip2--bad"><Icon d={ICONS.alert} /> Decide first</span> : undefined}
              note={count('cancel') ? 'dispatch is on hold' : 'nothing to decide'} />
          </KpiRow>
          {notice && <p className="ful__notice" role="status">{notice}</p>}
        </>}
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
        {tab === 'open' && (
          <BulkBar count={chosen.length} onClear={sel.clear}>
            <button type="button" className="c-btn c-btn--sm c-btn--cta" disabled={chosen.length === 0} onClick={() => setDialog({ kind: 'bulk-dispatch', lines: chosen })}>
              Dispatch {chosen.length}
            </button>
          </BulkBar>
        )}
        {bulkOutcome && <BulkResult outcome={bulkOutcome} verb="dispatched" label={(l) => `${l.orderNumber ?? l.internalSku}`} onClose={() => setBulkOutcome(null)} />}
        <table className="q__table ful">
          <thead>
            <tr>
              {tab === 'open' && (
                <th className="ops__pick">
                  <input type="checkbox" aria-label="Select every order on this page" checked={shown.length > 0 && shown.every((l) => sel.picked.has(l.id))}
                    onChange={() => sel.setAll(shown.map((l) => l.id), !shown.every((l) => sel.picked.has(l.id)))} />
                </th>
              )}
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
                <tr key={l.id} {...rowOpen(() => setOpen(l.id), sel.picked.has(l.id) ? 'ops__row--picked' : '')}>
                  {tab === 'open' && (
                    <td className="ops__pick">
                      <input type="checkbox" aria-label={`Select order ${l.orderNumber ?? ''}, ${l.internalSku ?? ''}`} checked={sel.picked.has(l.id)} onChange={() => sel.toggle(l.id)} />
                    </td>
                  )}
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

      {dialog?.kind === 'bulk-dispatch' && <BulkDispatchDialog lines={dialog.lines} onClose={() => setDialog(null)} onDone={(o) => { setDialog(null); setBulkOutcome(o); sel.clear(); setDone((n) => n + 1); all.reload(); cancels.reload() }} />}
      {dialog?.kind === 'dispatch' && <DispatchDialog line={dialog.line} onClose={() => setDialog(null)} onDone={finished} />}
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
  if (l.state === 'dispatched') {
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
        : d.refund === 'refund_due' ? `Cancelled and the item is back on sale. The refund could not go out automatically (${d.refundNote}) — it is waiting under Money → Refunds due.`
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

/**
 * Dispatching several orders in one go (TG-286): one courier and one handover day for the batch, and
 * for each parcel its own tracking number and what it cost. Each is dispatched on its own, as if
 * done by hand, so an order that has since been cancelled or already sent is left and listed.
 */
function BulkDispatchDialog({ lines, onClose, onDone }: { lines: StaffOrderLine[]; onClose: () => void; onDone: (o: BulkOutcome<StaffOrderLine>) => void }) {
  const [courier, setCourier] = useState('bluedart')
  const [other, setOther] = useState('')
  const [on, setOn] = useState(todayIST())
  const [fill, setFill] = useState('')
  const [tracking, setTracking] = useState<Record<string, string>>({})
  const [cost, setCost] = useState<Record<string, string>>({})
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const code = courier === 'other' ? other.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '') : courier
  const costOf = (id: string) => cost[id] ?? fill
  const bad = (id: string) => { const t = costOf(id).trim(); return t === '' || !Number.isFinite(Number(t)) || Number(t) < 0 }
  const valid = code.length >= 2 && lines.every((l) => !bad(l.id))

  async function go() {
    if (!valid) { setErr('Choose the courier and enter what each parcel cost.'); return }
    setErr(null); setProgress({ done: 0, total: lines.length })
    const out = await runBulk(
      lines,
      (l) => api.dispatchLine(l.id, {
        courierCode: code, trackingNumber: (tracking[l.id] ?? '').trim() || null,
        courierCostMinor: Math.round(Number(costOf(l.id)) * 100), dispatchedOn: on, notes: null,
      }),
      (done, total) => setProgress({ done, total }),
    )
    onDone(out)
  }

  return (
    <ConfirmDialog
      open title={`Dispatch ${lines.length} order${lines.length === 1 ? '' : 's'}`} confirmLabel={progress ? `Dispatching… ${progress.done} of ${progress.total}` : `Dispatch ${lines.length}`}
      busy={!!progress} onCancel={onClose} onConfirm={go}
    >
      <p className="tg-muted">Each buyer is told the courier and tracking number; the cost stays with staff. Each order is checked again as it goes.</p>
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
        <label className="ful__field"><span>Handed over on</span>
          <DateField aria-label="Handed over on" value={on} max={todayIST()} onChange={setOn} />
        </label>
        <label className="ful__field"><span>Same cost for every parcel (₹) <em className="tg-muted">(change any below)</em></span>
          <input className="tg-input" inputMode="decimal" value={fill} onChange={(e) => setFill(e.target.value.replace(/[^0-9.]/g, ''))} placeholder="e.g. 180" />
        </label>
      </div>
      <div className="c-table-wrap ful__bulk">
        <table className="c-table">
          <thead><tr><th>Order</th><th>Tracking number <span className="tg-muted">(or later)</span></th><th className="c-num">Cost (₹)</th></tr></thead>
          <tbody>
            {lines.map((l) => (
              <tr key={l.id}>
                <td className="c-wrap"><b className="tg-mono">{l.orderNumber ?? '—'}</b><span className="c-sub">{l.title?.split('·')[0].trim()} · {l.buyerName ?? 'Buyer'}</span></td>
                <td><input className="tg-input tg-mono" aria-label={`Tracking number for order ${l.orderNumber}`} value={tracking[l.id] ?? ''} onChange={(e) => setTracking({ ...tracking, [l.id]: e.target.value })} /></td>
                <td className="c-num"><input className="tg-input" inputMode="decimal" aria-label={`Courier cost for order ${l.orderNumber}`} aria-invalid={bad(l.id) && (cost[l.id] !== undefined || fill !== '')}
                  value={costOf(l.id)} onChange={(e) => setCost({ ...cost, [l.id]: e.target.value.replace(/[^0-9.]/g, '') })} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {err && <p className="ops__error" role="alert">{err}</p>}
    </ConfirmDialog>
  )
}

function DispatchDialog({ line, onClose, onDone }: { line: StaffOrderLine; onClose: () => void; onDone: () => void }) {
  const [courier, setCourier] = useState('bluedart')
  const [other, setOther] = useState('')
  const [tracking, setTracking] = useState('')
  const [cost, setCost] = useState('')
  const [on, setOn] = useState(todayIST())
  const [notes, setNotes] = useState('')
  const s = useSubmit(onDone)
  const code = courier === 'other' ? other.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '') : courier
  const rupees = Number(cost)
  const valid = code.length >= 2 && cost.trim() !== '' && Number.isFinite(rupees) && rupees >= 0

  return (
    <ConfirmDialog
      open title={`Dispatch ${line.title?.split('·')[0].trim() ?? 'item'}`} confirmLabel="Dispatch" busy={s.busy}
      onCancel={onClose}
      onConfirm={() => {
        if (!valid) { s.setError('Choose the courier and enter what it cost.'); return }
        s.run(() => api.dispatchLine(line.id, {
          courierCode: code, trackingNumber: tracking.trim() || null, courierCostMinor: Math.round(rupees * 100),
          dispatchedOn: on, notes: notes.trim() || null,
        }))
      }}
    >
      <p className="tg-muted">Order {line.orderNumber} · to {line.buyerName ?? 'the buyer'}. The buyer is told the courier and tracking number; the cost and note stay with staff.</p>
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
        The buyer’s return window starts now, whatever date you enter, so a late entry never costs them time.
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

  const l = (all.data ?? []).find((x) => x.id === lineId)
  const c = (cancels.data ?? []).find((x) => x.request.orderLineId === lineId)
  const stage = l ? TABS.find((x) => x.key !== 'cancel' && inTabRule(x.key, l)) : null
  const back = `/admin/fulfilment${c ? '?tab=cancel' : stage ? `?tab=${stage.key}` : ''}`
  const order = l?.orderNumber ?? c?.orderNumber ?? ''
  const crumbs = [{ label: 'Control room', to: '/admin' }, { label: 'Fulfilment', to: back }, { label: order ? `Order ${order}` : 'Order' }]

  if ((all.loading && !all.data) || (cancels.loading && !cancels.data)) return <><PageCrumbs crumbs={crumbs} named /><Loading label="Loading the order" /></>
  if (all.error && !all.data) return <><PageCrumbs crumbs={crumbs} named /><ErrorNote error={all.error} onRetry={all.reload} /></>
  if (!l) {
    return (
      <>
        <PageCrumbs crumbs={crumbs} named />
        <p className="tg-muted">That order line is not here any more. <Link to="/admin/fulfilment">Back to Fulfilment</Link></p>
      </>
    )
  }

  const title = l.title?.split('·')[0].trim() ?? 'Item'
  const st = lineStage(l)
  const finished = (message?: string) => {
    setDialog(null); setDone((n) => n + 1); all.reload(); cancels.reload(); setNotice(message ?? null)
  }
  const blurb = c || l.cancelRequested ? 'The buyer has asked to cancel. Decide that first: dispatch is on hold until you do.'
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
        </div>}
        note={c ? undefined : 'No cancellation request is open'}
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

      {dialog?.kind === 'dispatch' && <DispatchDialog line={dialog.line} onClose={() => setDialog(null)} onDone={finished} />}
      {dialog?.kind === 'deliver' && <DeliverDialog line={dialog.line} onClose={() => setDialog(null)} onDone={finished} />}
      {dialog?.kind === 'tracking' && <TrackingDialog line={dialog.line} onClose={() => setDialog(null)} onDone={finished} />}
      {dialog?.kind === 'close' && <CloseDialog line={dialog.line} onClose={() => setDialog(null)} onDone={finished} />}
      {dialog?.kind === 'cancel-approve' && <ApproveCancelDialog row={dialog.row} onClose={() => setDialog(null)} onDone={finished} />}
      {dialog?.kind === 'cancel-decline' && <DeclineCancelDialog row={dialog.row} onClose={() => setDialog(null)} onDone={finished} />}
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
