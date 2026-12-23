import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { api, ApiError, CANCEL_REASONS, STAFF_CANCEL_REASONS, dateOnly, dateTime, isAdmin, useApi, useSession, type RefundRecord } from '@trueglaz/core'
import { PageCrumbs } from '../components/PageHead'
import { Card, RecordHead, RecordTabs } from '../components/OrderRecord'
import { JourneyLine, type JourneyStep } from '../components/JourneyLine'
import { exact, LedgerTrail } from '../components/LedgerTrail'
import { FactGrid } from '../components/SidePanel'
import { ErrorNote, Loading } from '../components/ui'
import { invalidateStaffHome } from '../components/consoleTitle'
import { DateField } from '../components/DateField'
import { useQueryState } from '../components/useQueryState'
import { useConfirm } from '../components/ConfirmDialog'
import '../components/OrderRecord.css'
import './PayoutPage.css'

/**
 * One cancelled order's refund as its own page (TG-284), shaped like the payout, unit and
 * return pages. The refund itself is made here, where the buyer, what they paid and why the
 * order was cancelled are in front of whoever sends the money back.
 */

const KIND_TITLES: Record<string, string> = {
  capture: 'Payment received',
  refund: 'Refund sent',
  settlement: 'Sale settled',
}
const OUTCOMES: Record<string, string> = {
  pre_dispatch: 'Cancelled before it was dispatched',
  recall: 'Cancelled after dispatch: the courier is bringing it back',
}

export function RefundPage() {
  const { orderId = '' } = useParams()
  const { session } = useSession()
  const admin = isAdmin(session)
  const rec = useApi(() => api.refundRecord(orderId), [orderId])
  const [view, setView] = useQueryState('view', 'overview')
  const { ask, dialog } = useConfirm()
  // The transaction detail, as the bank or gateway shows it (TG-288).
  const [ref, setRef] = useState('')
  const [on, setOn] = useState(todayIST())
  const [how, setHow] = useState('bank_transfer')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const crumbs = [{ label: 'Control room', to: '/admin' }, { label: 'Money', to: '/admin/money' }, { label: rec.data ? `Refund · ${rec.data.orderNumber}` : 'Refund' }]
  if (rec.loading && !rec.data) return <div className="orr"><PageCrumbs crumbs={crumbs} named /><Loading label="Loading the refund" /></div>
  if (rec.error || !rec.data) return <div className="orr"><PageCrumbs crumbs={crumbs} named /><ErrorNote error={rec.error ?? new Error('That order could not be found')} onRetry={rec.reload} /></div>
  const r = rec.data

  const history = historyOf(r)
  const active = ['overview', 'trail', 'history'].includes(view) ? view : 'overview'
  const first = r.lines[0]
  const title = first ? `${first.title ?? first.sku}${r.lines.length > 1 ? ` +${r.lines.length - 1} more` : ''}` : r.orderNumber

  const refValid = /^[A-Za-z0-9][A-Za-z0-9 _/.:-]{2,63}$/.test(ref.trim())

  /** The refund was sent outside this system (bank, gateway dashboard); this records it and marks the order refunded. */
  async function markRefunded() {
    const ok = await ask({
      title: `Mark ${exact(r.payment?.amountMinor ?? r.totalMinor)} as refunded to ${r.buyer.name ?? 'the buyer'}?`,
      confirmLabel: 'Mark as refunded',
      body: (
        <>
          <p><strong>{r.orderNumber}</strong> · {METHODS[how]} · reference <span className="tg-mono">{ref.trim()}</span> · {dateOnly(on)}</p>
          <p className="tg-muted">This clears the money held for the buyer and tells them it has been sent. It cannot be undone here, so check the reference against the transaction.</p>
        </>
      ),
    })
    if (!ok) return
    setBusy(true); setError(null)
    try { await api.refundOrder(r.orderId, { reference: ref, refundedOn: on, method: how, note }); invalidateStaffHome(); rec.reload() }
    catch (e) { setError(e instanceof ApiError ? e.message : 'That did not work'); setBusy(false) }
  }

  return (
    <div className="orr pay">
      {dialog}
      <PageCrumbs crumbs={crumbs} />
      <RecordHead
        sku={r.lines.map((l) => l.sku).join(', ') || 'Order'} order={r.orderNumber} title={title} modelId={first?.productModelId}
        chips={r.state === 'due' ? <span className="c-chip2 c-chip2--warn">Refund due</span>
          : r.state === 'refunded' ? <span className="c-chip2 c-chip2--good">Refunded</span>
          : <span className="c-chip2">Nothing to refund</span>}
        figures={[
          { label: 'Refund amount', value: exact(r.payment?.amountMinor ?? r.totalMinor) },
          { label: 'Buyer', value: r.buyer.name ?? '—' },
          { label: 'Paid', value: r.payment?.capturedAt ? dateOnly(r.payment.capturedAt) : '—' },
        ]}
      />

      <section className="c-card orr__card" aria-labelledby="ref-where">
        <div className="orr__card-head"><h2 id="ref-where">Where this refund is</h2></div>
        <p className="tg-muted orr__blurb">{blurbFor(r)}</p>
        <JourneyLine steps={stepsOf(r)} label="Where this refund is" />
        {error && <p className="ops__error" role="alert">{error}</p>}

        {r.state === 'due' && (admin ? (
          <form className="pay__xfer" onSubmit={(e) => { e.preventDefault(); if (refValid && !busy) void markRefunded() }}>
            <h3>Record the refund of {exact(r.payment?.amountMinor ?? r.totalMinor)} to {r.buyer.name ?? 'the buyer'}</h3>
            <p className="tg-muted pay__sub">
              Send it from your bank or the gateway's dashboard, then enter the transaction here. That marks the order as refunded and clears the money held for the buyer.
            </p>
            <div className="pay__grid">
              <label className="pay__field pay__field--wide">
                <span>Transaction reference</span>
                <input className="tg-input tg-mono" value={ref} onChange={(e) => setRef(e.target.value)} placeholder="e.g. UTR 4059… or rfnd_…" autoComplete="off" aria-invalid={ref.trim() !== '' && !refValid} />
                {ref.trim() !== '' && !refValid && <em className="pay__hint pay__hint--bad">3 to 64 letters, digits or - _ / . :</em>}
              </label>
              <label className="pay__field">
                <span>Refunded on</span>
                <DateField aria-label="Refunded on" value={on} max={todayIST()} onChange={setOn} />
              </label>
              <label className="pay__field">
                <span>Sent by</span>
                <select className="tg-select" value={how} onChange={(e) => setHow(e.target.value)}>
                  {Object.entries(METHODS).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
                </select>
              </label>
              <label className="pay__field">
                <span>Amount</span>
                <input className="tg-input" value={exact(r.payment?.amountMinor ?? r.totalMinor)} readOnly aria-readonly="true" />
                <em className="pay__hint">The whole payment goes back.</em>
              </label>
              <label className="pay__field pay__field--wide">
                <span>Note <em className="tg-muted">(optional)</em></span>
                <input className="tg-input" value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Sent from the HDFC current account" />
              </label>
            </div>
            <div className="orr__actions pay__xfer-open">
              <button type="submit" className="c-btn c-btn--cta" disabled={busy || !refValid || !on}>{busy ? 'Recording…' : 'Mark as refunded'}</button>
            </div>
          </form>
        ) : <div className="orr__actions"><span className="orr__note">An admin sends refunds</span></div>)}
      </section>

      <RecordTabs label="Refund" idPrefix="ref" active={active} onChange={setView}
        tabs={[{ key: 'overview', label: 'Overview' }, { key: 'trail', label: 'Money trail' }, { key: 'history', label: 'History', count: history.length }]} />

      <div id="ref-panel" role="tabpanel" aria-labelledby={`ref-tab-${active}`}>
        {active === 'overview' && (
          <div className="orr__cols">
            <div className="orr__main">
              {r.state === 'refunded' && (
                <Card id="ref-detail" title="Transaction detail" blurb="What was recorded when the refund was sent.">
                  <FactGrid facts={[
                    { label: 'Transaction reference', value: <span className="tg-mono">{r.refundReference ?? '—'}</span> },
                    { label: 'Refunded on', value: r.refundedOn ? dateOnly(r.refundedOn) : (r.refundedAt ? dateOnly(r.refundedAt) : '—') },
                    { label: 'Sent by', value: r.refundMethod ? (METHODS[r.refundMethod] ?? r.refundMethod) : 'Not recorded' },
                    { label: 'Amount', value: exact(r.payment?.amountMinor ?? r.totalMinor) },
                    { label: 'Recorded by', value: `${r.refundedBy ?? '—'}${r.refundedAt ? ` · ${dateTime(r.refundedAt)}` : ''}` },
                  ]} />
                  {r.refundNote && <p className="orr__quote">“{r.refundNote}”</p>}
                </Card>
              )}
              <Card id="ref-paid" title="What the buyer paid" blurb="The payment this refund returns, in full.">
                {!r.payment ? <p className="tg-muted">No captured payment is on file for this order.</p> : (
                  <FactGrid facts={[
                    { label: 'Amount', value: exact(r.payment.amountMinor) },
                    { label: 'Paid on', value: r.payment.capturedAt ? dateTime(r.payment.capturedAt) : '—' },
                    { label: 'Through', value: `${r.payment.gateway.replace(/_/g, ' ')}${r.payment.method ? ` · ${r.payment.method}` : ''}` },
                    { label: 'Gateway reference', value: <span className="tg-mono">{r.payment.gatewayRef}</span> },
                  ]} />
                )}
              </Card>
              <Card id="ref-why" title="Why it was cancelled" blurb={r.cancellation?.initiatedBy === 'staff' ? 'We cancelled it. Why, and what the buyer was told.' : 'What the buyer asked, and what was decided.'}>
                {!r.cancellation ? <p className="tg-muted">No cancellation request is on record: the order was cancelled another way.</p> : (
                  <>
                    <FactGrid facts={[
                      { label: 'Reason', value: cap(STAFF_CANCEL_REASONS[r.cancellation.reasonCode] ?? CANCEL_REASONS[r.cancellation.reasonCode] ?? r.cancellation.reasonCode) },
                      { label: r.cancellation.initiatedBy === 'staff' ? 'Cancelled' : 'Asked', value: r.cancellation.requestedAt ? dateTime(r.cancellation.requestedAt) : '—' },
                      { label: 'Decision', value: r.cancellation.outcome ? (OUTCOMES[r.cancellation.outcome] ?? r.cancellation.outcome) : 'Approved' },
                      { label: r.cancellation.initiatedBy === 'staff' ? 'Cancelled by' : 'Decided by', value: `${r.cancellation.decidedBy ?? '—'}${r.cancellation.decidedAt ? ` · ${dateOnly(r.cancellation.decidedAt)}` : ''}` },
                    ]} />
                    {r.cancellation.note && <p className="orr__quote">{r.cancellation.initiatedBy === 'staff' ? 'We told the buyer: ' : ''}“{r.cancellation.note}”</p>}
                    {r.cancellation.decisionNote && <p className="tg-muted pay__sub">Staff note: {r.cancellation.decisionNote}</p>}
                  </>
                )}
              </Card>
              <Card id="ref-items" title="What was on the order">
                <ul className="pay__lines">
                  {r.lines.map((l) => (
                    <li key={l.lineId}>
                      <span><Link className="orr__link tg-mono" to={`/admin/units/${l.itemId}`}>{l.sku}</Link> {l.title ?? ''}</span>
                      <b>{exact(l.priceMinor)}</b>
                    </li>
                  ))}
                  {r.shippingMinor > 0 && <li><span className="tg-muted">Shipping</span><b>{exact(r.shippingMinor)}</b></li>}
                </ul>
              </Card>
            </div>
            <div className="orr__rail">
              <Card id="ref-buyer" title="Buyer">
                <p className="orr__person"><b>{r.buyer.name ?? '—'}</b></p>
                <div className="orr__contact">
                  {r.buyer.phone ? <a className="c-btn c-btn--navy" href={`tel:${r.buyer.phone}`}>Call {r.buyer.phone}</a> : <span className="tg-muted">No phone on file</span>}
                  {r.buyer.email && <a className="c-btn c-btn--sm" href={`mailto:${r.buyer.email}`}>Email {r.buyer.email}</a>}
                  <Link className="c-btn c-btn--sm" to={`/admin/people/${r.buyer.userId}`}>Open the person</Link>
                </div>
              </Card>
              <Card id="ref-order" title="The order">
                <FactGrid facts={[
                  { label: 'Order', value: first ? <Link className="orr__link tg-mono" to={`/admin/fulfilment/${first.lineId}`}>{r.orderNumber}</Link> : r.orderNumber, wide: true },
                  { label: 'Placed', value: r.placedAt ? dateTime(r.placedAt) : '—', wide: true },
                  { label: 'Total', value: exact(r.totalMinor), wide: true },
                ]} />
              </Card>
            </div>
          </div>
        )}

        {active === 'trail' && <LedgerTrail id="ref-trail" rows={r.trail} titles={KIND_TITLES} blurb="The ledger entries on this order: the payment coming in, and the refund going back out." />}

        {active === 'history' && (
          <Card id="ref-hist" title="History" blurb="Who did what on this order, newest first.">
            <ul className="orr__hist" aria-label="Refund history">
              {history.map((h, i) => (
                <li key={`${h.at}-${h.title}`}>
                  <span className={`orr__dot${i === 0 ? ' is-new' : ''}`} aria-hidden="true" />
                  <div><b>{h.title}</b><small>{dateTime(h.at)}{h.by ? ` · ${h.by}` : ''}</small></div>
                </li>
              ))}
            </ul>
          </Card>
        )}
      </div>
    </div>
  )
}

/** Today in India, as the yyyy-mm-dd a date field wants. */
const todayIST = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' })

const METHODS: Record<string, string> = {
  bank_transfer: 'Bank transfer',
  upi: 'UPI',
  original: "Gateway dashboard (buyer's original method)",
  other: 'Other',
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

function blurbFor(r: RefundRecord): string {
  if (r.state === 'due') return 'The order was cancelled after the buyer paid, so their money is still held here. Send it back from your bank or the gateway, then record the transaction to mark it refunded.'
  if (r.state === 'refunded') return `The money went back${r.refundedAt ? ` on ${dateOnly(r.refundedAt)}` : ''}${r.refundReference ? ` with the transaction reference ${r.refundReference}` : ''}.`
  return 'There is nothing to send back: this order is not cancelled, or it was never paid.'
}

function stepsOf(r: RefundRecord): JourneyStep[] {
  const paid: JourneyStep = { label: 'Paid', sub: r.payment?.capturedAt ? dateOnly(r.payment.capturedAt) : undefined, status: 'done' }
  const cancelled: JourneyStep = {
    label: 'Cancelled',
    sub: [r.cancellation?.decidedAt ? dateOnly(r.cancellation.decidedAt) : null, r.cancellation?.decidedBy].filter(Boolean).join(' · ') || undefined,
    status: r.orderState === 'cancelled' ? 'done' : 'upcoming',
  }
  if (r.state === 'due') return [paid, cancelled, { label: 'Refunded', sub: 'Waiting for you', status: 'current' }]
  if (r.state === 'refunded') return [paid, cancelled, { label: 'Refunded', sub: [r.refundedAt ? dateOnly(r.refundedAt) : null, r.refundedBy].filter(Boolean).join(' · ') || undefined, status: 'done' }]
  return [paid, cancelled, { label: 'Refunded', sub: 'Not needed', status: 'upcoming' }]
}

interface HistoryItem { at: string; title: string; by?: string }

function historyOf(r: RefundRecord): HistoryItem[] {
  const out: HistoryItem[] = []
  for (const e of r.events) {
    const who = `${e.byName}${e.byRole ? ` (${e.byRole})` : ''}`
    if (e.kind === 'paid') out.push({ at: e.at, title: 'The buyer paid', by: who })
    else if (e.kind === 'cancel_requested') out.push({ at: e.at, title: `Cancellation requested${e.note ? `: ${e.note}` : ''}`, by: who })
    else if (e.kind === 'cancel_approved') out.push({ at: e.at, title: r.cancellation?.initiatedBy === 'staff' ? 'We cancelled the order' : 'Cancellation approved', by: who })
    else if (e.kind === 'refunded') out.push({ at: e.at, title: `Marked as refunded${e.reference ? ` · reference ${e.reference}` : ''}${e.method ? ` · ${METHODS[e.method] ?? e.method}` : ''}`, by: who })
  }
  return out.sort((a, b) => b.at.localeCompare(a.at))
}
