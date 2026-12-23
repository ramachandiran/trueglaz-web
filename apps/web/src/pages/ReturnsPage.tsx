import { useState } from 'react'
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom'
import {
  cancelledByUs, STAFF_CANCEL_REASONS,
  api, ApiError, dateOnly, dateTime, isAdmin, isStaff, isTechnician, money, useApi, useSession,
  type ReturnCaseView,
} from '@trueglaz/core'
import { ModelPhoto } from '../components/ModelPhoto'
import { QueueScreen } from '../components/QueueScreen'
import { useQueryState } from '../components/useQueryState'
import { useSort, SortTh } from '../components/useSort'
import { downloadCsv, ExportButton, rupees } from '../components/csv'
import { ConfirmDialog } from '../components/ConfirmDialog'
import { FactGrid } from '../components/SidePanel'
import { PageCrumbs } from '../components/PageHead'
import { Card, DeliverTo, JourneyCard, RecentEvents, RecordHead, RecordTabs, UnitCard, UnitShipments } from '../components/OrderRecord'
import { returnSteps } from '../components/orderRecord'
import { ErrorNote, Loading } from '../components/ui'
import { LineHistory } from '../components/LineHistory'
import { COURIER_CHOICES, courierName } from '../components/couriers'
import { useOrderTabs } from '../components/orderFlow'
import './OpsPage.css'
import './FulfilmentPage.css'
import { usePageTitle } from '../state/usePageTitle'

const REASON_LABELS: Record<string, string> = {
  not_as_described: 'Not as described',
  damaged_in_transit: 'Damaged in transit',
  wrong_item: 'Wrong item received',
  change_of_mind: 'Changed their mind',
  cancelled_in_transit: 'Cancelled while in transit',
}

type Tab = 'requested' | 'approved' | 'received' | 'inspected' | 'escalated' | 'settled'

const SETTLED = ['refunded', 'declined', 'sale_stands']

/**
 * Returns, in the order a return moves, in the same frame as Operations (TG-86).
 *
 * A return is a person with a parcel and money attached, so each stage shows
 * only the one decision that belongs to it and only to the role that makes it:
 * staff watch the buyer's unboxing video and approve or decline (TG-90), receive
 * the parcel and decide the refund; a technician does the bench check; what
 * staff refused lands with an admin. Every row opens its full history (TG-91).
 */
export function ReturnsPage() {
  const { session } = useSession()
  const staff = isStaff(session)
  const tech = isTechnician(session)
  const admin = isAdmin(session)
  const all = useApi(() => api.returns(), [])
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  // Tab and search in the address, so a Control room count opens its queue (TG-126).
  // A technician's only part in a return is the bench check (TG-169), so that
  // is all they see; staff and admins keep every stage.
  const benchOnly = tech && !staff
  // The route's tab title is staff's (Buyer orders); a technician's is Returns, as their sidebar says (TG-374).
  usePageTitle(benchOnly ? 'Returns · Console' : null)
  const [tabParam, setTabParam] = useQueryState('stage', benchOnly ? 'received' : 'requested')
  const tab = tabParam as Tab
  const setTab = (t: Tab) => setTabParam(t)
  const [search, setSearch] = useQueryState('q')
  const [page, setPage] = useState(1)
  // A return opens as its own page (TG-265). An old link that still says ?open=<line> lands there.
  const [openParam] = useQueryState('open')
  const { lineId } = useParams()
  const nav = useNavigate()
  const setOpen = (id: string) => nav(`/admin/returns/${id}`)
  // The tab row is Buyer orders' (TG-323); this page's own stages are the chips under it.
  const orderTabs = useOrderTabs()
  const [video, setVideo] = useState<ReturnCaseView | null>(null)
  const [done, setDone] = useState(0)
  const [view, setView] = useQueryState('view', 'overview')
  // The open return's history, fetched once for both its journey line and its history card.
  const events = useApi(() => (lineId ? api.lineHistory(lineId) : Promise.resolve([])), [lineId, done])
  const perPage = 25

  async function act(id: string, fn: () => Promise<unknown>) {
    setBusy(id); setError(null)
    try { await fn(); all.reload(); setDone((n) => n + 1) }
    catch (e) { setError(e instanceof ApiError ? e.message : 'That did not work') }
    finally { setBusy(null) }
  }

  const rows = all.data ?? []
  const inState = (t: Tab) => rows.filter((r) => (t === 'settled' ? SETTLED.includes(r.case.state) : r.case.state === t))
  const stages: { key: Tab; label: string; show: boolean; blurb: string }[] = [
    { key: 'requested', label: 'To review', show: staff, blurb: 'Watch the unboxing video. Approving sends the buyer a pickup; declining closes the sale like any delivered one — give a reason, the buyer reads it.' },
    { key: 'approved', label: 'On its way back', show: staff, blurb: 'Mark it received when the parcel arrives.' },
    { key: 'received', label: 'To check', show: tech, blurb: 'Is it the same unit, in the condition it left in, with what it left with?' },
    { key: 'inspected', label: 'To decide', show: staff, blurb: 'Refund relists the unit and cancels the sale; the buyer’s money shows under Refunds due. Refusing sends it to an admin.' },
    { key: 'escalated', label: 'Admin', show: admin, blurb: 'Refund anyway sends the unit home to the seller. Sale stands sends it back to the buyer and pays the seller.' },
    { key: 'settled', label: 'Settled', show: true, blurb: '' },
  ]
  const visible = benchOnly ? stages.filter((s) => s.key === 'received' || s.key === 'settled') : stages
  const stage = stages.find((s) => s.key === tab)!
  const inTab = inState(tab)
  const filtered = inTab.filter((r) => {
    const t = search.trim().toLowerCase()
    if (!t) return true
    return [r.orderNumber, r.itemSku, r.itemLabel, r.buyerName, r.case.buyerNote].some((v) => v?.toLowerCase().includes(t))
  })
  // With no column chosen the queue keeps the order the API sends it in.
  const sort = useSort<ReturnCaseView>(RETURN_SORTS, { key: '', dir: 'asc' }, () => setPage(1))
  const ordered = sort.apply(filtered)
  const pages = Math.ceil(ordered.length / perPage)
  const p = Math.min(Math.max(1, page), pages || 1)
  const shown = ordered.slice((p - 1) * perPage, p * perPage)

  const render = (r: ReturnCaseView) => {
    const b = busy === r.orderLineId
    switch (r.case.state) {
      case 'requested': return <RequestActions row={r} busy={b} act={act} />
      case 'approved': return (
        <button className="tg-button tg-button--primary" disabled={b} onClick={() => act(r.orderLineId, () => api.returnReceive(r.orderLineId))}>
          Mark received
        </button>
      )
      case 'received': return <BenchCheck row={r} busy={b} act={act} />
      case 'inspected': return <Decide row={r} busy={b} act={act} />
      case 'escalated': return <AdminClose row={r} busy={b} act={act} />
      default: return <span className="tg-badge">{r.case.state.replace('_', ' ')}</span>
    }
  }

  if (openParam) return <Navigate to={`/admin/returns/${openParam}`} replace />

  if (lineId) {
    const r = rows.find((x) => x.orderLineId === lineId)
    const crumbs = [
      { label: 'Control room', to: '/admin' },
      // Returns is a tab of Buyer orders, which is what the sidebar and the tab title say (TG-337);
      // a technician's sidebar calls it Returns (TG-374).
      { label: benchOnly ? 'Returns' : 'Buyer orders', to: r ? `/admin/orders?tab=returns&stage=${SETTLED.includes(r.case.state) ? 'settled' : r.case.state}` : '/admin/orders?tab=returns' },
      { label: r ? `Order ${r.orderNumber}` : 'Return' },
    ]
    if (all.loading && !all.data) return <><PageCrumbs crumbs={crumbs} named /><Loading label="Loading the return" /></>
    if (all.error && !all.data) return <><PageCrumbs crumbs={crumbs} named /><ErrorNote error={all.error} onRetry={all.reload} /></>
    if (!r) {
      // A unit's own page links here by the unit: go to its latest return (TG-420).
      const ofUnit = rows.filter((x) => x.case.consignmentItemId === lineId).sort((a, b) => (b.case.requestedAt ?? '').localeCompare(a.case.requestedAt ?? ''))[0]
      if (ofUnit) return <Navigate to={`/admin/returns/${ofUnit.orderLineId}`} replace />
      return <><PageCrumbs crumbs={crumbs} named /><p className="tg-muted">That return is not here any more. <Link to="/admin/orders?tab=returns">Back to Returns</Link></p></>
    }
    const settled = SETTLED.includes(r.case.state)
    const mine = stages.find((x) => x.key === (settled ? 'settled' : r.case.state))
    const f = r.case.inspection
    const active = view === 'history' || view === 'shipments' ? view : 'overview'
    const evs = events.data ?? []
    const recalled = r.case.reasonCode === 'cancelled_in_transit'
    const found = (f || (r.case.decisionNote && !recalled) || r.case.resolutionNote) ? (
      <Card id="ret-found" title="Bench check" blurb="Is it the same unit, in the condition it left in, with what it left with? And what was decided.">
        <FactGrid facts={[
          ...(f ? [
            { label: 'Serial', value: f.serialMatches ? 'Matches' : 'Does not match' },
            { label: 'Condition', value: f.conditionOk ? 'As it left' : 'Worse than it left' },
            { label: 'Accessories', value: f.accessoriesOk ? 'Complete' : 'Missing' },
            ...(f.note ? [{ label: 'Bench note', value: f.note, wide: true }] : []),
          ] : []),
          ...(r.case.decisionNote && !recalled ? [{ label: 'Declined because', value: r.case.decisionNote, wide: true }] : []),
          ...(r.case.resolutionNote ? [{ label: 'Staff note', value: r.case.resolutionNote, wide: true }] : []),
        ]} />
      </Card>
    ) : null
    // TG-425: recalled because we cancelled the order; the buyer said nothing, we did.
    const ours = cancelledByUs(evs)
    const told = evs.find((e) => e.kind === 'cancel_approved')
    const said = ours ? (
      <Card id="ret-said" title="Why it is coming back" blurb="We cancelled this order while it was with the courier.">
        <FactGrid facts={[
          { label: 'Reason', value: STAFF_CANCEL_REASONS[String(told?.data.staffReason)] ?? 'Cancelled by us' },
          { label: 'Cancelled', value: `${dateTime(told?.at)}${told?.actorName ? `, ${told.actorName}` : ''}` },
        ]} />
        {told?.note && <p className="orr__quote">We told the buyer: “{told.note}”</p>}
      </Card>
    ) : (
      <Card id="ret-said" title="What the buyer said" blurb="Why they are sending it back.">
        {r.video ? (
          <button type="button" className="orr__video" onClick={() => setVideo(r)}><span aria-hidden="true">▶</span>Watch the unboxing video</button>
        ) : (
          <p className="orr__novideo">{r.case.reasonCode === 'cancelled_in_transit' ? 'No unboxing video: the parcel was recalled from the courier.' : 'No unboxing video: the return was raised before one was required.'}</p>
        )}
        <FactGrid facts={[
          { label: 'Reason', value: REASON_LABELS[r.case.reasonCode] ?? r.case.reasonCode },
          { label: 'Asked', value: dateTime(r.case.requestedAt) },
        ]} />
        {r.case.buyerNote && <p className="orr__quote">“{r.case.buyerNote}”</p>}
      </Card>
    )
    return (
      <div className="orr">
        <PageCrumbs crumbs={crumbs} />
        <RecordHead
          sku={r.itemSku} order={r.orderNumber} title={r.itemLabel.replace(/\s*·\s*(Grade\s+\S+|TG-\d+)\s*$/, '')} modelId={r.productModelId}
          chips={<span className={`c-chip2 c-chip2--${r.case.state === 'escalated' ? 'bad' : settled ? 'good' : 'warn'}`}>{mine?.label ?? r.case.state.replace('_', ' ')}</span>}
          figures={[
            { label: 'Sale value', value: money(r.amountMinor) },
            { label: 'Buyer', value: r.buyerName ?? 'Buyer' },
            { label: recalled ? 'Recalled' : 'Asked', value: dateOnly(r.case.requestedAt) },
          ]}
        />
        <JourneyCard
          title="Where this return is" blurb={settled ? 'This return is settled.' : mine?.blurb} steps={returnSteps(evs)}
          actions={!settled && mine?.show ? <div className="ret__panel-act">{render(r)}</div> : undefined}
          note={!settled && !mine?.show ? 'This stage belongs to another role' : undefined}
        />
        {error && <p className="ops__error" role="alert">{error}</p>}

        <RecordTabs label="Return" idPrefix="ret" active={active} onChange={setView}
          tabs={[{ key: 'overview', label: 'Overview' }, { key: 'history', label: 'History', count: evs.length }, { key: 'shipments', label: 'Shipments' }]} />

        <div id="ret-panel" role="tabpanel" aria-labelledby={`ret-tab-${active}`}>
          {active === 'overview' && (
            <div className="orr__cols">
              <div className="orr__main">
                {found}
                {said}
                <RecentEvents events={evs} onAll={() => setView('history')} />
              </div>
              <div className="orr__rail">
                <DeliverTo title="Buyer and pickup" blurb="Where the return is collected from." name={r.buyerName} phone={r.buyerPhone} email={r.buyerEmail} address={r.deliveryAddress} />
                <UnitCard itemId={r.case.consignmentItemId} sku={r.itemSku} />
                <Card id="ret-sale" title="The sale">
                  <FactGrid facts={[
                    { label: 'Order', value: staff ? <Link className="orr__link tg-mono" to={`/admin/fulfilment/${r.orderLineId}`}>{r.orderNumber}</Link> : <span className="tg-mono">{r.orderNumber}</span>, wide: true },
                    { label: 'Sale value', value: money(r.amountMinor), wide: true },
                  ]} />
                </Card>
              </div>
            </div>
          )}
          {active === 'history' && (
            <Card id="ret-hist" title="Full history" blurb="Everything that happened to this order line, with who did it and when.">
              <LineHistory lineId={r.orderLineId} staff refreshKey={done} events={events.data ?? undefined} />
            </Card>
          )}
          {active === 'shipments' && <UnitShipments itemId={r.case.consignmentItemId} />}
        </div>
        {video && <VideoDialog row={video} onClose={() => setVideo(null)} />}
      </div>
    )
  }

  return (
    <>
      <QueueScreen
        title={benchOnly ? 'Returns' : 'Buyer orders'}
        subtitle={benchOnly
          ? 'Units buyers sent back. Check each is the same unit, in the condition it left in, with what it left with. Staff then decide the refund.'
          : 'Every order from payment to a closed sale, including returns and cancellations. A return runs from the buyer’s request to the refund, with the unboxing video and a full history.'}
        tabs={benchOnly ? [] : orderTabs}
        active="returns"
        onTab={(k) => nav(`/admin/orders?tab=${k}`)}
        subTabs={{ label: 'Return stage', tabs: visible.map((s) => ({ key: s.key, label: s.label, count: inState(s.key).length })), active: tab,
          onTab: (k) => { setTab(k as Tab); setPage(1); setError(null) } }}
        search={search}
        onSearch={(v) => { setSearch(v); setPage(1) }}
        searchPlaceholder="Search by order, SKU, item, buyer or note…"
        shown={filtered.length}
        total={inTab.length}
        unit="returns"
        loading={all.loading && !all.data}
        error={all.error}
        onRetry={all.reload}
        emptyTitle={tab === 'settled' ? 'No settled returns yet' : 'Nothing at this stage'}
        emptyHint="That is the queue being empty, not the page being broken."
        page={p}
        pages={pages}
        onPage={setPage}
        crumbs={benchOnly ? undefined : [{ label: 'Control room', to: '/admin' }, { label: 'Buyer orders' }]}
        headActions={benchOnly ? undefined : <ExportButton shown={filtered.length} total={inTab.length} onExport={() => exportReturns(ordered, tab)} />}
        summary={(
          <>
            {error && <p className="ops__error" role="alert">{error}</p>}
          </>
        )}
      >
        <table className="q__table ful ret__rows">
          <thead>
            <tr>
              <SortTh sort={sort} k="item">Item</SortTh>
              <SortTh sort={sort} k="order">Order</SortTh>
              <SortTh sort={sort} k="price" first="desc" className="q__num">Sale value</SortTh>
              <SortTh sort={sort} k="reason">Reason</SortTh>
              <SortTh sort={sort} k="asked" first="desc">Asked</SortTh>
              <th className="ful__act">Next</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((r) => (
              <tr key={r.orderLineId} className="ret__row" onClick={() => setOpen(r.orderLineId)}>
                <td><Summary row={r} /></td>
                <td>
                  <div className="tg-mono">{r.orderNumber}</div>
                  <div className="tg-muted ful__small">{r.buyerName ?? 'Buyer'}</div>
                </td>
                <td className="q__num">{money(r.amountMinor)}</td>
                <td className="ful__small ret__reason">
                  <strong>{REASON_LABELS[r.case.reasonCode] ?? r.case.reasonCode}</strong>
                  {r.video && <div className="tg-muted">Unboxing video sent</div>}
                </td>
                <td className="ful__small tg-muted">{dateTime(r.case.requestedAt)}</td>
                <td className="ful__act">
                  <button type="button" className="c-btn c-btn--sm" aria-label={`${stage.show && tab !== 'settled' ? 'Review' : 'Open'} the return for ${r.orderNumber}`}
                    onClick={(e) => { e.stopPropagation(); setOpen(r.orderLineId) }}>
                    {stage.show && tab !== 'settled' ? 'Review' : 'Open'}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </QueueScreen>
      {video && <VideoDialog row={video} onClose={() => setVideo(null)} />}
    </>
  )
}

/** The buyer's unboxing video, played in the console. Opening it is audited by the API. */
function VideoDialog({ row, onClose }: { row: ReturnCaseView; onClose: () => void }) {
  const link = useApi(() => api.returnVideoLink(row.video!.id), [row.video!.id])
  return (
    <ConfirmDialog open title={`Unboxing video · ${row.orderNumber}`} confirmLabel="Done" onConfirm={onClose} onCancel={onClose}>
      <div className="ret__review">
        {link.loading && <p className="tg-muted">Loading the video…</p>}
        {link.error && <p className="ops__error">Could not load the video.</p>}
        {link.data && (
          <>
            <video className="ret__player" src={link.data.url} controls playsInline preload="metadata" />
            <p className="tg-muted ful__small">
              {row.video!.fileName ?? 'video'} · {row.video!.bytes < 1048576 ? `${Math.max(1, Math.round(row.video!.bytes / 1024))} KB` : `${(row.video!.bytes / 1048576).toFixed(1)} MB`} · sent {dateTime(row.video!.createdAt)}.{' '}
              <a href={link.data.url} target="_blank" rel="noopener noreferrer">Open in a new tab</a>
            </p>
          </>
        )}
        <p className="ful__small"><strong>{REASON_LABELS[row.case.reasonCode] ?? row.case.reasonCode}</strong>{row.case.buyerNote ? ` — “${row.case.buyerNote}”` : ''}</p>
      </div>
    </ConfirmDialog>
  )
}

function Summary({ row }: { row: ReturnCaseView }) {
  const f = row.case.inspection
  return (
    <div className="ful__item">
      <span className="ops__pic"><ModelPhoto modelId={row.productModelId} kind="gear" size="mini" alt="" badge={false} /></span>
      <div>
        <div className="ful__title">{row.itemLabel}</div>
        <span className="tg-mono ful__sku">{row.itemSku}</span>
        {f && (
          <div className="tg-muted ful__small">
            Bench: serial {f.serialMatches ? 'matches' : 'DOES NOT match'} · condition {f.conditionOk ? 'ok' : 'WORSE'} ·
            accessories {f.accessoriesOk ? 'complete' : 'MISSING'}{f.note ? ` — ${f.note}` : ''}
          </div>
        )}
      </div>
    </div>
  )
}

type Act = (id: string, fn: () => Promise<unknown>) => void

function RequestActions({ row, busy, act }: { row: ReturnCaseView; busy: boolean; act: Act }) {
  const [mode, setMode] = useState<null | 'approve' | 'decline'>(null)
  const [courier, setCourier] = useState('bluedart')
  const [tracking, setTracking] = useState('')
  const [note, setNote] = useState('')
  if (!mode) {
    return (
      <span style={{ display: 'flex', gap: 8 }}>
        <button className="tg-button tg-button--primary" onClick={() => setMode('approve')}>Approve</button>
        <button className="tg-button" onClick={() => setMode('decline')}>Decline</button>
      </span>
    )
  }
  return (
    <span style={{ display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
      {mode === 'approve' ? (
        <>
          <select className="tg-select" value={courier} onChange={(e) => setCourier(e.target.value)} aria-label="Pickup courier">
            {COURIER_CHOICES.map((c) => <option key={c} value={c}>{courierName(c)}</option>)}
          </select>
          <input className="tg-input" value={tracking} onChange={(e) => setTracking(e.target.value)} placeholder="Tracking (if known)" />
          <button className="tg-button tg-button--primary" disabled={busy} onClick={() => act(row.orderLineId, () => api.returnApprove(row.orderLineId, courier, tracking))}>Approve and book pickup</button>
        </>
      ) : (
        <>
          <input className="tg-input" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Reason the buyer will read" style={{ minWidth: 260 }} />
          <button className="tg-button tg-button--primary" disabled={busy || note.trim().length < 10} onClick={() => act(row.orderLineId, () => api.returnDecline(row.orderLineId, note))}>Decline return</button>
        </>
      )}
      <button className="tg-button" onClick={() => setMode(null)}>Back</button>
    </span>
  )
}

function BenchCheck({ row, busy, act }: { row: ReturnCaseView; busy: boolean; act: Act }) {
  const [serial, setSerial] = useState(true)
  const [cond, setCond] = useState(true)
  const [acc, setAcc] = useState(true)
  const [note, setNote] = useState('')
  const bad = !serial || !cond || !acc
  return (
    <div className="ret__bench">
      <div className="ret__bench-checks" role="group" aria-label="What the bench found">
        <label><input type="checkbox" checked={serial} onChange={(e) => setSerial(e.target.checked)} /> Serial matches</label>
        <label><input type="checkbox" checked={cond} onChange={(e) => setCond(e.target.checked)} /> Condition as it left</label>
        <label><input type="checkbox" checked={acc} onChange={(e) => setAcc(e.target.checked)} /> Accessories complete</label>
      </div>
      <label className="ret__bench-note">
        <span>{bad ? 'What was wrong' : 'Note'} <em className="tg-muted">{bad ? '(required, at least 10 characters)' : '(optional)'}</em></span>
        <input className="tg-input" value={note} onChange={(e) => setNote(e.target.value)} aria-invalid={bad && note.trim().length > 0 && note.trim().length < 10} />
      </label>
      <div>
        <button
          className="tg-button tg-button--primary"
          disabled={busy || (bad && note.trim().length < 10)}
          onClick={() => act(row.orderLineId, () => api.returnInspect(row.orderLineId, { serialMatches: serial, conditionOk: cond, accessoriesOk: acc, note }))}
        >
          Record check
        </button>
      </div>
    </div>
  )
}

function Decide({ row, busy, act }: { row: ReturnCaseView; busy: boolean; act: Act }) {
  const f = row.case.inspection
  const canRefund = !!f?.serialMatches && !!f?.conditionOk
  const [note, setNote] = useState('')
  return (
    <span style={{ display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
      <input className="tg-input" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Note (required to refuse)" style={{ minWidth: 240 }} />
      <button
        className="tg-button tg-button--primary" disabled={busy || !canRefund}
        title={canRefund ? undefined : 'The bench check failed; refuse it and an admin will decide'}
        onClick={() => act(row.orderLineId, () => api.returnResolve(row.orderLineId, 'refund', note))}
      >
        Refund and relist
      </button>
      <button className="tg-button" disabled={busy || note.trim().length < 10} onClick={() => act(row.orderLineId, () => api.returnResolve(row.orderLineId, 'reject', note))}>
        Refuse
      </button>
    </span>
  )
}

function AdminClose({ row, busy, act }: { row: ReturnCaseView; busy: boolean; act: Act }) {
  const [note, setNote] = useState('')
  const ok = note.trim().length >= 10
  return (
    <span style={{ display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
      <input className="tg-input" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Why (the buyer reads this)" style={{ minWidth: 240 }} />
      <button className="tg-button" disabled={busy || !ok} onClick={() => act(row.orderLineId, () => api.returnClose(row.orderLineId, 'refund', note))}>
        Refund anyway
      </button>
      <button className="tg-button tg-button--primary" disabled={busy || !ok} onClick={() => act(row.orderLineId, () => api.returnClose(row.orderLineId, 'sale_stands', note))}>
        Sale stands
      </button>
    </span>
  )
}

/** What each column sorts by. */
const RETURN_SORTS: Record<string, (r: ReturnCaseView) => string | number | null | undefined> = {
  item: (r) => r.itemLabel,
  order: (r) => r.orderNumber,
  price: (r) => r.amountMinor,
  reason: (r) => REASON_LABELS[r.case.reasonCode] ?? r.case.reasonCode,
  asked: (r) => r.case.requestedAt,
}

/** The returns on screen, in the order on screen. */
function exportReturns(rows: ReturnCaseView[], tab: string) {
  downloadCsv(`returns-${tab}`,
    ['Order', 'SKU', 'Item', 'Buyer', 'Sale value (INR)', 'Stage', 'Reason', 'Buyer note', 'Unboxing video', 'Asked'],
    rows.map((r) => [r.orderNumber, r.itemSku, r.itemLabel, r.buyerName, rupees(r.amountMinor), r.case.state,
      REASON_LABELS[r.case.reasonCode] ?? r.case.reasonCode, r.case.buyerNote, r.video ? 'yes' : 'no', r.case.requestedAt]))
}
