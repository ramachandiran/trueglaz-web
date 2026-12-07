import { Link } from 'react-router-dom'
import { useMemo, useState } from 'react'
import { api, ApiError, dateOnly, dateTime, money, useApi, type InventoryRow, type PayoutDestination, type PayoutQueueRow, type RefundDue, type KycReview } from '@trueglaz/core'
import { Empty, ErrorNote, Loading } from '../components/ui'
import { TableFoot } from '../components/TableFoot'
import { KycDocuments } from '../components/KycDocuments'
import { PageHead } from '../components/PageHead'
import { KpiCard, KpiRow } from '../components/KpiCard'
import { Icon, ICONS } from '../components/StaffShell'
import { useHashTarget, useQueryState } from '../components/useQueryState'
import { useSort, SortTh } from '../components/useSort'
import { downloadCsv, rupees } from '../components/csv'
import { ConfirmDialog, useConfirm } from '../components/ConfirmDialog'
import './OpsPage.css'
import '../components/dashboard.css'

const REJECT_REASONS = [
  { code: 'details_unclear', label: 'Document details unclear' },
  { code: 'name_mismatch', label: 'Name does not match the document' },
  { code: 'document_expired', label: 'Document has expired' },
  { code: 'suspected_forgery', label: 'Suspected forgery' },
]

/**
 * The admin dashboard.
 *
 * Every other queue in the app answers one question for one role — what to
 * inspect, what to price, what to pack. This answers the one nobody else is
 * asked: what does the platform have, all of it, and what is each unit doing.
 *
 * Tabs, payouts first (TG-165): paying sellers and refunding buyers is the
 * work; reconciliation is the number that says whether the rest can be
 * believed (escrow holds exactly what has been paid for and not yet accepted);
 * identity checks and the money activity follow. The whole shelf of units is
 * the Inventory page — it used to be repeated here, above everything else.
 */
export function AdminPage() {
  const inventory = useApi(() => api.inventory(), [])
  const recon = useApi(() => api.reconciliation(), [])
  const pending = useApi(() => api.payoutQueue('pending'), [])
  const onHold = useApi(() => api.payoutQueue('on_hold'), [])
  const approved = useApi(() => api.payoutQueue('approved'), [])
  const accounts = useApi(() => api.ledgerAccounts(), [])

  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  // Releasing money always goes through a confirmation that names the seller,
  // the item and the amount: the row alone is one click from paying anyone.
  const [confirming, setConfirming] = useState<{ payout: PayoutQueueRow; held: boolean } | null>(null)

  async function act(id: string, fn: () => Promise<unknown>) {
    setBusy(id); setError(null)
    try {
      await fn()
      pending.reload(); onHold.reload(); approved.reload(); recon.reload(); accounts.reload()
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'That did not work')
    } finally { setBusy(null) }
  }

  const kyc = useApi(() => api.kycQueue(), [])
  const refunds = useApi(() => api.refundsDue(), [])

  // Payouts first (TG-165): paying sellers is the job here, and it used to sit
  // ~4,000 px down under a copy of the inventory. A link from the Control room
  // that names a section (#kyc, #payouts-approved, #refunds) opens its tab.
  const hash = typeof window !== 'undefined' ? window.location.hash : ''
  const [tab, setTab] = useQueryState('tab', hash === '#kyc' ? 'identity' : 'payouts')
  const waiting = (onHold.data?.length ?? 0) + (pending.data?.length ?? 0) + (approved.data?.length ?? 0) + (refunds.data?.length ?? 0)
  const tabs: { key: string; label: string; count?: number }[] = [
    { key: 'payouts', label: 'Payouts & refunds', count: waiting },
    { key: 'reconciliation', label: 'Reconciliation' },
    { key: 'identity', label: 'Identity checks', count: kyc.data?.length ?? 0 },
    { key: 'activity', label: 'Activity' },
  ]

  const w = useBooks(inventory.data, recon.data)
  useHashTarget(!pending.loading && !onHold.loading && !approved.loading && !refunds.loading && !kyc.loading)
  const payoutsLoading = pending.loading || onHold.loading || approved.loading || refunds.loading

  return (
    <div className="c-stack money">
      <PageHead title="Money" subtitle="Payouts, refunds and the books"
        crumbs={[{ label: 'Control room', to: '/admin' }, { label: 'Money' }]}
        actions={<>
          <Link to="/admin/balance-sheet" className="c-btn"><Icon d={ICONS.balance} /> Balance sheet</Link>
          <Link to="/admin/inventory" className="c-btn">Every unit in Inventory <Icon d={ICONS.chevron} /></Link>
        </>} />
      {error && <p className="ops__error" role="alert">{error}</p>}

      <Widgets w={w} recon={recon.data} waiting={waiting} onPayouts={() => setTab('payouts')} />

      <div className="c-tbar money__bar">
        <div className="c-tabs" role="tablist" aria-label="Money">
          {tabs.map((t) => (
            <button key={t.key} type="button" role="tab" id={`money-tab-${t.key}`} aria-controls="money-panel"
              aria-selected={tab === t.key}
              className={`c-tabs__tab${tab === t.key ? ' c-tabs__tab--on' : ''}`}
              onClick={() => setTab(t.key)}>
              {t.label}{t.count ? <span className="c-tabs__n">{t.count}</span> : null}
            </button>
          ))}
        </div>
      </div>

      <div id="money-panel" role="tabpanel" aria-labelledby={`money-tab-${tab}`} className="money__panel">
        {tab === 'payouts' && (
          <>
            {payoutsLoading && <Loading label="Loading payouts" />}
            {!payoutsLoading && waiting === 0 && (
              <Empty title="Nothing to pay or refund" hint="A seller's payout appears here once the buyer accepts the item; a refund once a paid order is cancelled." />
            )}
            <PayoutSection
              id="payouts-approved"
              status={{ label: 'Approved', tone: 'good' }}
              title="Approved — ready to transfer"
              blurb="Paying marks the transfer and clears the seller's balance."
              state={approved}
              busy={busy}
              render={(p) => <TransferRow payout={p} busy={busy === p.id} onPay={(ref) => act(p.id, () => api.payPayout(p.id, ref))} />}
            />

            <PayoutSection
              id="payouts-pending"
              status={{ label: 'Needs sign-off', tone: 'warn' }}
              title="Waiting on approval"
              blurb="Above the auto-release threshold, so a human signs them off."
              state={pending}
              busy={busy}
              render={(p) => (
                <button className="tg-button tg-button--primary" disabled={busy === p.id} onClick={() => setConfirming({ payout: p, held: false })}>
                  Approve
                </button>
              )}
            />

            <PayoutSection
              id="payouts-held"
              status={{ label: 'On hold', tone: 'bad' }}
              title="On hold"
              blurb="Held because the seller has no verified payout account."
              state={onHold}
              busy={busy}
              render={(p) => (
                <button className="tg-button" disabled={busy === p.id} onClick={() => setConfirming({ payout: p, held: true })}>
                  Approve anyway
                </button>
              )}
            />

            <RefundsDue due={refunds} onChanged={() => { refunds.reload(); recon.reload(); accounts.reload() }} />
          </>
        )}

        {tab === 'reconciliation' && (
          <section className="tg-card ops__card">
            <h2 className="ops__subtitle">Escrow reconciliation</h2>
            <p className="tg-muted ops__fineprint">
              Balances are summed from the ledger at read time — there is no balance
              column anywhere, which is what makes this answerable at all.
            </p>
            {recon.loading && <Loading label="Loading" />}
            {recon.error && <ErrorNote error={recon.error} onRetry={recon.reload} />}
            {recon.data && (
              <div className="ops__recon">
                <Stat label="Held in escrow" value={money(recon.data.escrow_liability_held)} highlight />
                <Stat label="Owed to sellers" value={money(recon.data.seller_payable_total)} />
                <Stat label="Bank" value={money(recon.data.bank)} />
                <Stat label="Gateway clearing" value={money(recon.data.gateway_clearing)} />
                <Stat label="Commission" value={money(recon.data.commission_revenue)} />
                <Stat label="Shipping" value={money(recon.data.shipping_revenue)} />
                <Stat label="Processing cost" value={money(recon.data.payment_processing_expense)} />
              </div>
            )}
            <p className="tg-muted ops__fineprint">
              Profit per sold item is in the <Link to="/admin/balance-sheet">Balance sheet</Link>; fees and the
              company on invoices are in <Link to="/admin/settings">Settings</Link>.
            </p>
          </section>
        )}

        {tab === 'identity' && <KycQueue queue={kyc} />}

        {tab === 'activity' && <LedgerFeed />}
      </div>

      <ConfirmDialog
        open={confirming !== null}
        title={confirming ? `Release ${money(confirming.payout.netMinor)} to ${confirming.payout.sellerName ?? 'this seller'}?` : ''}
        confirmLabel="Approve payout"
        busy={confirming !== null && busy === confirming.payout.id}
        onCancel={() => setConfirming(null)}
        onConfirm={() => {
          if (!confirming) return
          const id = confirming.payout.id
          act(id, () => api.approvePayout(id)).finally(() => setConfirming(null))
        }}
      >
        {confirming && (
          <>
            <p><strong>{payoutLabel(confirming.payout)}</strong></p>
            <p className="tg-muted">
              Gross {money(confirming.payout.grossMinor)}, net {money(confirming.payout.netMinor)} after fees.
              Approving moves it to "ready to transfer"; the bank transfer itself is recorded separately.
            </p>
            {confirming.held && (
              <p className="tg-badge tg-badge--warn">
                On hold: {(confirming.payout.holdReasonCode ?? 'reason not given').replace(/_/g, ' ')}
              </p>
            )}
          </>
        )}
      </ConfirmDialog>
    </div>
  )
}

/**
 * The numbers worth knowing before scrolling, counted from the inventory
 * rather than asked for separately, so a tile and the table beneath it can
 * never disagree — a dashboard whose headline says eleven above a list of nine
 * is worse than no headline.
 */
function useBooks(inventory: InventoryRow[] | null, _recon: unknown) {
  return useMemo(() => {
    const rows = inventory ?? []
    const inState = (...states: string[]) => rows.filter((r) => states.includes(r.currentState))

    const onSale = inState('LISTED', 'RESERVED')
    const inCustody = inState('RECEIVED', 'AWAITING_INSPECTION', 'IN_INSPECTION', 'GRADED', 'PRICE_PROPOSED', 'AWAITING_SELLER_APPROVAL', 'LISTED', 'RESERVED', 'UNSOLD_REVIEW')
    const inbound = inState('SUBMITTED', 'PRE_APPROVED', 'IN_TRANSIT_INBOUND')
    const sold = inState('SOLD', 'DISPATCHED', 'DELIVERED', 'ACCEPTED', 'ARCHIVED')

    // What an admin has to act on personally, as opposed to merely watch.
    const attention = rows.filter((r) =>
      r.currentState === 'QUARANTINED' ||
      r.currentState === 'AWAITING_SELLER_APPROVAL' ||
      r.currentState === 'RETURN_REQUESTED' ||
      r.currentState === 'INSPECTION_FAILED' ||
      r.payoutState === 'pending' || r.payoutState === 'on_hold')

    const sum = (xs: InventoryRow[], f: (r: InventoryRow) => number | null) =>
      xs.reduce((t, r) => t + (f(r) ?? 0), 0)

    return {
      total: rows.length,
      onSale: onSale.length,
      onSaleValue: sum(onSale, (r) => r.listingPriceMinor ?? r.askingAmountMinor),
      inCustody: inCustody.length,
      inbound: inbound.length,
      sold: sold.length,
      soldValue: sum(sold, (r) => r.listingPriceMinor),
      attention: attention.length,
    }
  }, [inventory])
}

type Books = ReturnType<typeof useBooks>

function Widgets({ w, recon, waiting, onPayouts }: {
  w: Books
  recon: { escrow_liability_held: number; seller_payable_total: number } | null
  waiting: number
  onPayouts: () => void
}) {
  // Money first (TG-199): what we hold, what we owe, what is waiting on an admin.
  // Unit counts live in Inventory and the Control room.
  return (
    <KpiRow label="The books">
      <KpiCard icon={ICONS.insurance} lead title="Held in escrow" value={recon ? money(recon.escrow_liability_held) : '—'} note="paid for, not yet accepted" />
      <KpiCard icon={ICONS.people} title="Owed to sellers" value={recon ? money(recon.seller_payable_total) : '—'} note="after commission" />
      <KpiCard icon={ICONS.money} title="Payouts & refunds" value={waiting} onClick={onPayouts}
        chip={waiting > 0 ? <span className="c-chip2 c-chip2--warn"><Icon d={ICONS.clock} /> Waiting</span> : <span className="c-chip2 c-chip2--good"><Icon d={ICONS.check} /> Clear</span>}
        note={`${w.sold} sold · ${money(w.soldValue)}`} />
      <KpiCard icon={ICONS.alert} title="Needs a decision" value={w.attention} tone={w.attention > 0 ? 'warn' : undefined}
        to={w.attention > 0 ? '/admin' : undefined}
        note="quarantine, approvals, returns, payouts" />
    </KpiRow>
  )
}

/** What a payout is for, in the words an admin checks it against. */
function payoutLabel(p: PayoutQueueRow): string {
  const parts = [p.itemTitle, p.itemSku, p.orderNumber && `order ${p.orderNumber}`].filter(Boolean)
  return parts.length > 0 ? parts.join(' · ') : `payout ${p.id.slice(0, 8)}`
}

const PAYOUTS_PER_PAGE = 25

/** What each column sorts by. */
const PAYOUT_SORTS: Record<string, (p: PayoutQueueRow) => string | number | null | undefined> = {
  seller: (p) => p.sellerName,
  order: (p) => p.orderNumber,
  gross: (p) => p.grossMinor,
  net: (p) => p.netMinor,
}
const REFUND_SORTS: Record<string, (r: RefundDue) => string | number | null | undefined> = {
  order: (r) => r.orderNumber,
  amount: (r) => r.amountMinor,
  paid: (r) => r.paidAt,
}

/** One payout list as a spreadsheet, in the order on screen. Seller names and amounts; no bank details are held on these rows. */
function exportPayouts(rows: PayoutQueueRow[], section: string, status: string) {
  downloadCsv(section.startsWith('payouts') ? section : `payouts-${section}`,
    ['Seller', 'Order', 'SKU', 'Item', 'Gross (INR)', 'Net to seller (INR)', 'Status', 'Hold reason'],
    rows.map((p) => [p.sellerName, p.orderNumber, p.itemSku, p.itemTitle, rupees(p.grossMinor), rupees(p.netMinor), status, p.holdReasonCode]))
}

function exportRefunds(rows: RefundDue[]) {
  downloadCsv('refunds-due', ['Order', 'SKU', 'Amount (INR)', 'Paid'],
    rows.map((r) => [r.orderNumber, r.sku, rupees(r.amountMinor), r.paidAt]))
}

function PayoutSection({
  id, title, blurb, state, busy, render, status,
}: {
  id: string; title: string; blurb: string
  state: ReturnType<typeof useApi<PayoutQueueRow[]>>
  busy: string | null
  render: (p: PayoutQueueRow) => React.ReactNode
  /** The chip each row carries, in the console's one set of colours. */
  status: { label: string; tone: 'good' | 'warn' | 'bad' }
}) {
  const [page, setPage] = useState(1)
  // One order for every payout list on the tab: "biggest first" reads the same in each.
  const sort = useSort<PayoutQueueRow>(PAYOUT_SORTS, { key: '', dir: 'asc' }, () => setPage(1))
  if (state.loading) return null
  const all = sort.apply(state.data ?? [])
  if (all.length === 0) return null
  const pages = Math.max(1, Math.ceil(all.length / PAYOUTS_PER_PAGE))
  const current = Math.min(page, pages)
  const rows = all.slice((current - 1) * PAYOUTS_PER_PAGE, current * PAYOUTS_PER_PAGE)
  return (
    <section className="tg-card ops__card" id={id}>
      <div className="c-sechead">
        <h2 className="ops__subtitle">{title} ({all.length})</h2>
        <button type="button" className="c-btn c-btn--sm" onClick={() => exportPayouts(all, id, status.label)}>
          <Icon d={ICONS.export} /> Export {all.length}
        </button>
      </div>
      <p className="tg-muted ops__fineprint">{blurb}</p>
      <div className="c-table-wrap">
        <table className="c-table">
          <thead>
            <tr>
              <SortTh sort={sort} k="seller">Seller and unit</SortTh>
              <SortTh sort={sort} k="order">Order</SortTh>
              <SortTh sort={sort} k="gross" first="desc" className="c-num">Gross</SortTh>
              <SortTh sort={sort} k="net" first="desc" className="c-num">Net to seller</SortTh>
              <th>Status</th>
              <th><span className="tg-visually-hidden">Action</span></th>
            </tr>
          </thead>
          <tbody>
            {rows.map((p) => (
              <tr key={p.id}>
                <td className="c-wrap">
                  <b>{p.sellerName ?? 'Unknown seller'}</b>
                  <span className="c-sub">{[p.itemTitle, p.itemSku].filter(Boolean).join(' · ') || `payout ${p.id.slice(0, 8)}`}</span>
                </td>
                <td className="tg-mono">{p.orderNumber ?? '—'}</td>
                <td className="c-num">{money(p.grossMinor)}</td>
                <td className="c-num"><b>{money(p.netMinor)}</b></td>
                <td>
                  <span className={`c-chip2 c-chip2--${status.tone}`}>{status.label}</span>
                  {p.holdReasonCode && <span className="c-sub">{p.holdReasonCode.replace(/_/g, ' ')}</span>}
                </td>
                <td aria-busy={busy === p.id}>{render(p)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <TableFoot page={current} pages={pages} perPage={PAYOUTS_PER_PAGE} total={all.length} onPage={setPage} />
      </div>
    </section>
  )
}

/**
 * Money we are holding that belongs to a buyer: an order that was cancelled after
 * it was paid. The transfer back is made in the gateway's own dashboard; recording
 * it here, with the gateway's reference, is what clears the escrow.
 */
function RefundsDue({ due, onChanged }: { due: ReturnType<typeof useApi<RefundDue[]>>; onChanged: () => void }) {
  const { ask, dialog } = useConfirm()
  const meta = useApi(() => api.meta(), [])
  const viaGateway = meta.data?.gatewayRefunds === true
  const gatewayName = meta.data?.paymentGateway === 'razorpay' ? 'Razorpay' : 'the gateway'
  const [refs, setRefs] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const sort = useSort<RefundDue>(REFUND_SORTS, { key: '', dir: 'asc' })
  const rows = sort.apply(due.data ?? [])
  if (due.loading || rows.length === 0) return null

  async function refundThroughGateway(orderId: string, orderNumber: string, amount: number) {
    const ok = await ask({
      title: `Refund ${money(amount)} for ${orderNumber}?`,
      body: `It goes through ${gatewayName}, back to the buyer's original payment method.`,
      confirmLabel: 'Refund',
    })
    if (!ok) return
    setBusy(orderId); setError(null)
    try {
      await api.refundViaGateway(orderId)
      due.reload(); onChanged()
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'That did not work')
    } finally { setBusy(null) }
  }

  async function record(orderId: string) {
    setBusy(orderId); setError(null)
    try {
      await api.refundOrder(orderId, (refs[orderId] ?? '').trim())
      due.reload(); onChanged()
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'That did not work')
    } finally { setBusy(null) }
  }

  return (
    <section className="tg-card ops__card" id="refunds">
      {dialog}
      <div className="c-sechead">
        <h2 className="ops__subtitle">Refunds due ({rows.length})</h2>
        <button type="button" className="c-btn c-btn--sm" onClick={() => exportRefunds(rows)}>
          <Icon d={ICONS.export} /> Export {rows.length}
        </button>
      </div>
      <p className="tg-muted ops__fineprint">
        {viaGateway
          ? `Orders cancelled after the buyer paid. Refund each through ${gatewayName} here (it goes back to the buyer's original method and clears escrow), or, if you refunded it in the dashboard, enter that reference instead.`
          : "Orders cancelled after the buyer paid. Refund each in the gateway's dashboard, then enter the gateway's reference here to clear it from escrow."}
      </p>
      {error && <p className="ops__error" role="alert">{error}</p>}
      <div className="c-table-wrap">
        <table className="c-table">
          <thead>
            <tr>
              <SortTh sort={sort} k="order">Order and unit</SortTh>
              <SortTh sort={sort} k="amount" first="desc" className="c-num">Amount</SortTh>
              <SortTh sort={sort} k="paid" first="desc">Paid</SortTh>
              <th><span className="tg-visually-hidden">Refund</span></th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.orderId}>
                <td className="c-wrap"><b className="tg-mono">{r.orderNumber}</b>{r.sku && <span className="c-sub tg-mono">{r.sku}</span>}</td>
                <td className="c-num"><b>{money(r.amountMinor)}</b></td>
                <td>{r.paidAt ? dateTime(r.paidAt) : '—'}</td>
                <td className="c-wrap">
                  <span style={{ display: 'inline-flex', gap: 8, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                    {viaGateway && (
                      <button
                        className="tg-button tg-button--primary"
                        style={{ whiteSpace: 'nowrap' }}
                        disabled={busy === r.orderId}
                        onClick={() => refundThroughGateway(r.orderId, r.orderNumber, r.amountMinor)}
                      >
                        {busy === r.orderId ? 'Refunding…' : `Refund through ${gatewayName}`}
                      </button>
                    )}
                    <input
                      className="tg-input"
                      placeholder="Gateway refund reference"
                      aria-label={`Gateway refund reference for ${r.orderNumber}`}
                      value={refs[r.orderId] ?? ''}
                      onChange={(e) => setRefs({ ...refs, [r.orderId]: e.target.value })}
                    />
                    <button
                      className={`tg-button${viaGateway ? '' : ' tg-button--primary'}`}
                      style={{ whiteSpace: 'nowrap' }}
                      disabled={busy === r.orderId || !(refs[r.orderId] ?? '').trim()}
                      onClick={() => record(r.orderId)}
                    >
                      Record refund
                    </button>
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}

/**
 * Sending one payout: look up where it goes, send it from the bank, then enter the
 * bank's own reference. The reference used to be made up by the screen, which
 * recorded a transfer that nobody had any way to trace.
 */
function TransferRow({ payout, busy, onPay }: { payout: any; busy: boolean; onPay: (ref: string) => void }) {
  const [dest, setDest] = useState<PayoutDestination | null>(null)
  const [ref, setRef] = useState('')
  const [err, setErr] = useState<string | null>(null)

  async function reveal() {
    setErr(null)
    try { setDest(await api.payoutDestination(payout.id)) }
    catch (e) { setErr(e instanceof ApiError ? e.message : 'Could not load the destination') }
  }

  return (
    <span style={{ display: 'flex', flexDirection: 'column', gap: 6, alignItems: 'flex-end' }}>
      {!dest && <button className="tg-button" onClick={reveal}>Show where to send it</button>}
      {dest && (
        <span className="tg-mono" style={{ textAlign: 'right' }}>
          {dest.accountHolderName}<br />
          {dest.method === 'upi'
            ? dest.upiVpa
            : <>A/c {dest.accountNumber}<br />IFSC {dest.ifsc}</>}
          <br /><strong>{money(dest.netMinor)}</strong>
        </span>
      )}
      {err && <span className="ops__error" role="alert">{err}</span>}
      {dest && (
        <span style={{ display: 'flex', gap: 8 }}>
          <input className="tg-input" placeholder="Bank reference (UTR)" value={ref} onChange={(e) => setRef(e.target.value)} />
          <button className="tg-button tg-button--primary" style={{ whiteSpace: 'nowrap' }} disabled={busy || ref.trim().length < 3} onClick={() => onPay(ref.trim())}>
            Mark transferred
          </button>
        </span>
      )}
    </span>
  )
}

function LedgerFeed() {
  const txns = useApi(() => api.ledgerTransactions(25), [])
  if (txns.loading) return null
  if (txns.error) return <ErrorNote error={txns.error} onRetry={txns.reload} />
  const rows = txns.data ?? []
  if (rows.length === 0) return <Empty title="No money has moved yet" />

  return (
    <section className="tg-card ops__card">
      <h2 className="ops__subtitle">Recent money events</h2>
      <p className="tg-muted ops__fineprint">
        Every event balances: debits equal credits, checked by the database at commit.
      </p>
      <div className="ops__txns">
        {rows.map((t) => {
          const debits = t.entries.filter((e) => e.direction === 'debit').reduce((s, e) => s + e.amountMinor, 0)
          const credits = t.entries.filter((e) => e.direction === 'credit').reduce((s, e) => s + e.amountMinor, 0)
          return (
            <details key={t.transaction.id} className="ops__txn">
              <summary>
                <span className="tg-badge tg-badge--accent">{t.transaction.kind}</span>
                <span className="ops__txn-desc">{t.transaction.description}</span>
                <span className={`tg-badge ${debits === credits ? 'tg-badge--good' : 'tg-badge--bad'}`}>
                  {debits === credits ? 'balanced' : 'UNBALANCED'}
                </span>
              </summary>
              <div className="c-table-wrap"><table className="c-table">
                <thead><tr><th>Account</th><th>Direction</th><th className="c-num">Amount</th></tr></thead>
                <tbody>
                  {t.entries.map((e, i) => (
                    <tr key={i}>
                      <td className="tg-mono">{e.accountCode}</td>
                      <td>{e.direction}</td>
                      <td className="c-num">{money(e.amountMinor)}</td>
                    </tr>
                  ))}
                </tbody>
              </table></div>
              {t.transaction.createdAt && <p className="tg-muted ops__fineprint">{dateTime(t.transaction.createdAt)}</p>}
            </details>
          )
        })}
      </div>
    </section>
  )
}

function Stat({ label, value, highlight }: { label: string; value: string; highlight?: boolean }) {
  return (
    <div className={`ops__stat${highlight ? ' ops__stat--highlight' : ''}`}>
      <span className="ops__stat-label">{label}</span>
      <span className="ops__stat-value">{value}</span>
    </div>
  )
}

/**
 * The identity checks waiting on a human.
 *
 * Nothing about a seller's gear moves until this clears — TrueGlaz takes custody
 * of a stranger's property and later wires them money — so the queue sits with
 * the money, where the person who signs off payouts already works.
 */
/**
 * The documents for one check, fetched when the queue draws it.
 *
 * Per row rather than with the queue: the links are short-lived signed URLs to
 * the private bucket, so fetching them all up front would mint a set that
 * expires while somebody works through the list.
 */
function KycDocsFor({ userId }: { userId: string }) {
  const docs = useApi(() => api.kycDocuments(userId), [userId])
  if (docs.loading) return null
  if (docs.error) return <ErrorNote error={docs.error} onRetry={docs.reload} />
  return <KycDocuments docs={docs.data ?? []} />
}

function KycQueue({ queue }: { queue: ReturnType<typeof useApi<KycReview[]>> }) {
  const [busy, setBusy] = useState<string | null>(null)
  const [rejecting, setRejecting] = useState<string | null>(null)
  const [reason, setReason] = useState('')
  const [error, setError] = useState<string | null>(null)

  async function act(userId: string, fn: () => Promise<unknown>) {
    setBusy(userId); setError(null)
    try {
      await fn()
      setRejecting(null); setReason('')
      queue.reload()
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'That did not work')
    } finally { setBusy(null) }
  }

  if (queue.loading) return null
  if (queue.error) return <ErrorNote error={queue.error} onRetry={queue.reload} />
  const rows = queue.data ?? []

  return (
    <section className="tg-card ops__card" id="kyc">
      <h2 className="ops__subtitle">Identity checks ({rows.length})</h2>
      <p className="tg-muted ops__fineprint">
        A seller cannot consign anything until this passes. Open the documents and
        check the name on them against the name typed here — reject anything that does
        not read cleanly rather than guessing. Only the last four digits of the number
        are kept, so the document is the only thing you can check the rest against.
      </p>

      {error && <p className="ops__error" role="alert">{error}</p>}

      {rows.length === 0 ? (
        <p className="tg-muted">Nothing waiting. Every submitted check has been decided.</p>
      ) : rows.map((k) => (
        <div key={k.userId} className="ops__inbound">
          <div>
            <strong>{k.legalName ?? k.displayName}</strong>
            <span className="tg-muted">
              {' '}· {k.displayName}{k.email ? ` · ${k.email}` : ''}
            </span>
            <div className="tg-muted ops__fineprint">
              {k.idType?.toUpperCase() ?? '—'} ending {k.idLast4 ?? '????'}
              {k.gstin && ` · GSTIN ${k.gstin}`}
              {k.submittedAt && ` · submitted ${dateOnly(k.submittedAt)}`}
              {' · '}
              {k.documentCount} document{k.documentCount === 1 ? '' : 's'}
            </div>

            <KycDocsFor userId={k.userId} />
          </div>

          {rejecting === k.userId ? (
            <span className="ops__inbound-actions">
              <select className="tg-select" value={reason} onChange={(e) => setReason(e.target.value)} aria-label="Reason">
                <option value="">Pick a reason…</option>
                {REJECT_REASONS.map((r) => <option key={r.code} value={r.code}>{r.label}</option>)}
              </select>
              <button
                className="tg-button"
                disabled={!reason || busy === k.userId}
                onClick={() => act(k.userId, () => api.rejectKyc(k.userId, reason))}
              >
                Confirm rejection
              </button>
              <button className="tg-button" onClick={() => { setRejecting(null); setReason('') }}>Cancel</button>
            </span>
          ) : (
            <span className="ops__inbound-actions" aria-busy={busy === k.userId}>
              <button
                className="tg-button tg-button--primary"
                disabled={busy === k.userId}
                onClick={() => act(k.userId, () => api.verifyKyc(k.userId))}
              >
                Verify
              </button>
              <button className="tg-button" disabled={busy === k.userId} onClick={() => setRejecting(k.userId)}>
                Reject
              </button>
            </span>
          )}
        </div>
      ))}
    </section>
  )
}
