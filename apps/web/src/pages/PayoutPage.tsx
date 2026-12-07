import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import {
  api, ApiError, dateOnly, dateTime, isAdmin, money, useApi, useSession,
  type PayoutDestination, type PayoutRecord,
} from '@trueglaz/core'
import { PageCrumbs } from '../components/PageHead'
import { Card, RecordHead, RecordTabs } from '../components/OrderRecord'
import { JourneyLine, type JourneyStep } from '../components/JourneyLine'
import { FactGrid } from '../components/SidePanel'
import { ErrorNote, GradeBadge, Loading } from '../components/ui'
import { useQueryState } from '../components/useQueryState'
import { useConfirm } from '../components/ConfirmDialog'
import '../components/OrderRecord.css'
import './PayoutPage.css'

/**
 * One payout as its own page (TG-283), in the same shape as a unit, an order and a
 * return: the header with the figures, where the money is as one line with the next
 * act under it, then tabs and a side rail.
 *
 * Approving stays a one-click act on the Money list (it has its own confirmation).
 * Sending is here, where the account and the bank's reference have room, and where
 * the seller's checks are in front of whoever is releasing the money.
 */

const HOLD_REASONS: Record<string, string> = {
  kyc_redo: 'Identity check to redo',
  kyc_lapsed: 'Identity check lapsed',
  pan_missing: 'No PAN on file',
  pan_unverified: 'PAN not checked yet',
  payout_account_update: 'Payout account being updated',
  payout_account_unverified: 'Payout account not verified',
}

const ACCOUNT_NAMES: Record<string, string> = {
  escrow_liability: 'Held in escrow',
  seller_payable: 'Owed to sellers',
  commission_revenue: 'Commission',
  gst_payable: 'GST payable',
  shipping_revenue: 'Shipping',
  fee_revenue: 'Fees',
  bank: 'Bank',
  gateway_clearing: 'Gateway clearing',
  payment_processing_expense: 'Processing cost',
  refund_expense: 'Refunds',
}
const accountName = (code: string) => ACCOUNT_NAMES[code] ?? code.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase())

/** Money with its paise. The page's figures are the ones a bank transfer is made from, so nothing is rounded to rupees here. */
const exact = (minor: number) => `₹${(minor / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

const KIND_TITLES: Record<string, string> = {
  acceptance: 'Sale settled',
  payout: 'Paid the seller',
}

export function PayoutPage() {
  const { id = '' } = useParams()
  const { session } = useSession()
  const admin = isAdmin(session)
  const rec = useApi(() => api.payout(id), [id])
  const [view, setView] = useQueryState('view', 'overview')
  const { ask, dialog } = useConfirm()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const crumbs = [{ label: 'Control room', to: '/admin' }, { label: 'Money', to: '/admin/money' }, { label: rec.data?.orderNumber ? `Payout · ${rec.data.orderNumber}` : 'Payout' }]
  if (rec.loading && !rec.data) return <div className="orr"><PageCrumbs crumbs={crumbs} /><Loading label="Loading the payout" /></div>
  if (rec.error || !rec.data) return <div className="orr"><PageCrumbs crumbs={crumbs} /><ErrorNote error={rec.error ?? new Error('That payout could not be found')} onRetry={rec.reload} /></div>
  const r = rec.data

  const history = historyOf(r)
  const active = ['overview', 'trail', 'history'].includes(view) ? view : 'overview'
  const settled = r.state === 'paid'

  async function approve() {
    const ok = await ask({
      title: `Release ${exact(r.netMinor)} to ${r.seller.name ?? 'this seller'}?`,
      confirmLabel: 'Approve payout',
      body: (
        <>
          <p><strong>{[r.itemTitle, r.itemSku, r.orderNumber && `order ${r.orderNumber}`].filter(Boolean).join(' · ')}</strong></p>
          <p className="tg-muted">
            Gross {exact(r.grossMinor)}, net {exact(r.netMinor)} after fees.
            Approving moves it to "ready to transfer"; the bank transfer itself is recorded separately.
          </p>
        </>
      ),
    })
    if (!ok) return
    setBusy(true); setError(null)
    try { await api.approvePayout(r.id); rec.reload() }
    catch (e) { setError(e instanceof ApiError ? e.message : 'That did not work') }
    finally { setBusy(false) }
  }

  const open = r.checks.filter((c) => c.state !== 'clear')
  const chips = <PayoutChips r={r} />

  return (
    <div className="orr pay">
      {dialog}
      <PageCrumbs crumbs={crumbs} />
      <RecordHead
        sku={r.itemSku ?? 'Payout'} order={r.orderNumber ?? '—'} title={r.itemTitle ?? 'Payout'} modelId={r.productModelId}
        chips={chips}
        figures={[
          { label: 'Net to seller', value: exact(r.netMinor) },
          { label: 'Gross sale', value: exact(r.grossMinor) },
          { label: 'Seller', value: r.seller.name ?? '—' },
        ]}
      />

      <section className="c-card orr__card" aria-labelledby="pay-where">
        <div className="orr__card-head"><h2 id="pay-where">Where this payout is</h2></div>
        <p className="tg-muted orr__blurb">{blurbFor(r, open.length)}</p>
        <JourneyLine steps={stepsOf(r, open.length)} label="Where this payout is" />

        {(r.state === 'pending' || r.state === 'on_hold') && (
          <ul className="pay__checks" aria-label="The seller's checks">
            {r.checks.map((c) => (
              <li key={c.key}>
                <span className={`pay__ic pay__ic--${c.state}`} aria-hidden="true">{c.state === 'clear' ? '✓' : c.state === 'waiting' ? '…' : '!'}</span>
                <div>
                  <b>{c.label}</b>
                  <small>{c.detail}</small>
                  <span className="tg-visually-hidden">{c.state === 'clear' ? ' (clear)' : c.state === 'waiting' ? ' (waiting for a staff check)' : ' (open)'}</span>
                </div>
                {c.state !== 'clear' && <Link className="c-btn c-btn--sm" to={`/admin/people/${r.seller.userId}`}>Open the person</Link>}
              </li>
            ))}
          </ul>
        )}

        {error && <p className="ops__error" role="alert">{error}</p>}

        {(r.state === 'pending' || r.state === 'on_hold') && (
          <div className="orr__actions">
            {admin ? (
              <button type="button" className="c-btn c-btn--cta" disabled={!r.canApprove || busy} onClick={approve}>
                {busy ? 'Approving…' : `Approve payout of ${exact(r.netMinor)}`}
              </button>
            ) : <span className="orr__note">An admin releases payouts</span>}
            {r.state === 'pending' && r.needsAdminSignOff && <span className="orr__note">Above {money(r.autoReleaseLimitMinor)}: an admin signs it off</span>}
            {r.state === 'on_hold' && !r.canApprove && <span className="orr__note">Opens when every check above is clear</span>}
            {r.state === 'pending' && open.length > 0 && <span className="orr__note">A check has opened since this was created; look before releasing</span>}
          </div>
        )}

        {r.state === 'approved' && <TransferPanel r={r} admin={admin} onDone={rec.reload} />}
      </section>

      <RecordTabs label="Payout" idPrefix="pay" active={active} onChange={setView}
        tabs={[{ key: 'overview', label: 'Overview' }, { key: 'trail', label: 'Money trail' }, { key: 'history', label: 'History', count: history.length }]} />

      <div id="pay-panel" role="tabpanel" aria-labelledby={`pay-tab-${active}`}>
        {active === 'overview' && (
          <div className="orr__cols">
            <div className="orr__main">
              <Breakdown r={r} />
              <MoneyGoes r={r} />
            </div>
            <div className="orr__rail">
              <Card id="pay-seller" title="Seller">
                <p className="orr__person"><b>{r.seller.name ?? '—'}</b></p>
                <p className="tg-muted pay__sub">
                  {r.seller.sellingState ? `Selling ${r.seller.sellingState.replace(/_/g, ' ')}` : 'Not a seller'}
                  {r.seller.joinedAt ? ` · joined ${dateOnly(r.seller.joinedAt)}` : ''}
                </p>
                <div className="orr__contact">
                  {r.seller.phone ? <a className="c-btn c-btn--navy" href={`tel:${r.seller.phone}`}>Call {r.seller.phone}</a> : <span className="tg-muted">No phone on file</span>}
                  <Link className="c-btn c-btn--sm" to={`/admin/people/${r.seller.userId}`}>Open the person</Link>
                </div>
              </Card>
              <Card id="pay-sale" title="The sale">
                <FactGrid facts={[
                  { label: 'Order', value: r.orderLineId && r.orderNumber ? <Link className="orr__link tg-mono" to={`/admin/fulfilment/${r.orderLineId}`}>{r.orderNumber}</Link> : (r.orderNumber ?? '—'), wide: true },
                  { label: 'Item', value: r.itemId && r.itemSku ? <><Link className="orr__link tg-mono" to={`/admin/units/${r.itemId}`}>{r.itemSku}</Link>{r.gradeCode && <> <GradeBadge code={r.gradeCode} staff /></>}</> : '—', wide: true },
                  { label: 'Buyer', value: r.buyerName ?? '—', wide: true },
                  { label: 'Accepted', value: r.acceptedAt ? dateTime(r.acceptedAt) : '—', wide: true },
                ]} />
              </Card>
            </div>
          </div>
        )}

        {active === 'trail' && <MoneyTrail r={r} />}

        {active === 'history' && (
          <Card id="pay-hist" title="History" blurb="Who did what to this payout, newest first.">
            <ul className="orr__hist" aria-label="Payout history">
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
      {settled && <p className="tg-visually-hidden" role="status">This payout has been paid.</p>}
    </div>
  )
}

function PayoutChips({ r }: { r: PayoutRecord }) {
  switch (r.state) {
    case 'pending':
      return <><span className="c-chip2 c-chip2--warn">Needs sign-off</span>{r.needsAdminSignOff && <span className="c-chip2">Above {money(r.autoReleaseLimitMinor)}: an admin decides</span>}</>
    case 'on_hold':
      return <><span className="c-chip2 c-chip2--bad">On hold</span>{r.holdReasonCode && <span className="c-chip2">{HOLD_REASONS[r.holdReasonCode] ?? r.holdReasonCode.replace(/_/g, ' ')}</span>}</>
    case 'approved':
      return <span className="c-chip2 c-chip2--good">Approved · ready to transfer</span>
    case 'paid':
      return <span className="c-chip2 c-chip2--navy">Paid</span>
    default:
      return <span className="c-chip2">{r.state.replace(/_/g, ' ')}</span>
  }
}

function blurbFor(r: PayoutRecord, openChecks: number): string {
  switch (r.state) {
    case 'pending':
      return r.needsAdminSignOff
        ? 'The buyer accepted the item. The amount is above the auto-release limit, so a person signs it off.'
        : 'The buyer accepted the item. A person signs it off before it is sent.'
    case 'on_hold':
      return openChecks > 0
        ? "The money is held until the seller's checks are clear. Approving is switched off until then; the server refuses it too."
        : 'The checks are clear now. Approving releases it.'
    case 'approved':
      return `${r.approvedByName ? `Approved by ${r.approvedByName}` : 'Released automatically'}${r.approvedAt ? ` on ${dateOnly(r.approvedAt)}` : ''}. Send the money from the bank, then record the bank's own reference here.`
    case 'paid':
      return `Transferred${r.paidAt ? ` on ${dateOnly(r.paidAt)}` : ''}${r.transferRef ? ` with the bank's reference ${r.transferRef}` : ''}.`
    default:
      return `This payout is ${r.state.replace(/_/g, ' ')}.`
  }
}

function stepsOf(r: PayoutRecord, openChecks: number): JourneyStep[] {
  const accepted: JourneyStep = { label: 'Sale accepted', sub: r.acceptedAt ? dateOnly(r.acceptedAt) : undefined, status: 'done' }
  const checked: JourneyStep = { label: 'Seller checks', sub: 'All clear', status: 'done' }
  const notYet = (label: string): JourneyStep => ({ label, sub: 'Not yet', status: 'upcoming' })
  const by = (name: string | null, at: string | null) => [at ? dateOnly(at) : null, name ?? 'automatic'].filter(Boolean).join(' · ')
  switch (r.state) {
    case 'on_hold':
      return [accepted, { label: 'Seller checks', sub: openChecks > 0 ? `${openChecks} open` : 'All clear', status: openChecks > 0 ? 'bad' : 'current' }, notYet('Sign-off'), notYet('Transferred')]
    case 'pending':
      return [accepted, checked, { label: 'Sign-off', sub: 'Waiting for you', status: 'current' }, notYet('Transferred')]
    case 'approved':
      return [accepted, checked, { label: 'Approved', sub: by(r.approvedByName, r.approvedAt), status: 'done' }, { label: 'Transferred', sub: 'Waiting for the bank', status: 'current' }]
    case 'paid':
      return [accepted, checked, { label: 'Approved', sub: by(r.approvedByName, r.approvedAt), status: 'done' }, { label: 'Transferred', sub: by(r.paidByName, r.paidAt), status: 'done' }]
    default:
      return [accepted, { label: r.state.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase()), status: 'current' }]
  }
}

/** What the sale was worth, what came off it, and what the seller gets. Any difference the snapshot does not name is shown, so the rows always add up. */
function Breakdown({ r }: { r: PayoutRecord }) {
  const b = r.breakdown
  const other = b.salePriceMinor - b.commissionMinor - b.commissionTaxMinor - b.taxWithheldMinor - b.netMinor
  return (
    <Card id="pay-math" title="How the amount is made" blurb="Worked out when the buyer accepted the item, from the fees in force that day. A later fee change does not touch it.">
      <table className="pay__math">
        <tbody>
          <tr><th scope="row">Sale price<small>What the buyer paid for the item</small></th><td>{exact(b.salePriceMinor)}</td></tr>
          <tr><th scope="row">Commission{b.commissionPercent != null ? ` (${b.commissionPercent}%)` : ''}<small>TrueGlaz fee</small></th><td>− {exact(b.commissionMinor)}</td></tr>
          <tr><th scope="row">GST on the commission</th><td>− {exact(b.commissionTaxMinor)}</td></tr>
          <tr><th scope="row">Tax withheld at source{b.taxWithheldMinor === 0 && <small>None applies to this sale</small>}</th><td>− {exact(b.taxWithheldMinor)}</td></tr>
          {other !== 0 && <tr><th scope="row">Other deductions<small>Named in the fee snapshot</small></th><td>{other > 0 ? '− ' : '+ '}{exact(Math.abs(other))}</td></tr>}
          <tr className="pay__math-total"><th scope="row">Net to the seller</th><td>{exact(b.netMinor)}</td></tr>
        </tbody>
      </table>
    </Card>
  )
}

function MoneyGoes({ r }: { r: PayoutRecord }) {
  const a = r.account
  return (
    <Card id="pay-goes" title="Where the money goes" blurb="The account the seller added. The full number is shown only when you send, and that is recorded.">
      {!a ? <p className="tg-muted">The seller has no payout account on file.</p> : (
        <FactGrid facts={[
          { label: 'Account holder', value: a.holder },
          { label: 'Bank check', value: <span className={`c-chip2 c-chip2--${a.state === 'verified' ? 'good' : 'warn'}`}>{a.state === 'verified' ? 'Verified' : a.state === 'failed' ? 'Failed' : 'Not verified'}</span> },
          { label: 'Account', value: a.method === 'upi' ? <span className="tg-mono">UPI · {a.upiVpa ?? '—'}</span> : <span className="tg-mono">Bank ····{a.last4 ?? '—'}{a.ifsc ? ` · ${a.ifsc}` : ''}</span> },
          { label: 'Name at the bank', value: a.nameAtBank ? <>{a.nameAtBank} <span className={a.nameMatch === 'DIRECT_MATCH' ? 'pay__ok' : 'pay__warn'}>· {matchWords(a.nameMatch)}</span></> : <span className="tg-muted">Not checked</span> },
        ]} />
      )}
    </Card>
  )
}

function matchWords(m: string | null): string {
  if (!m || m === 'UNCHECKED') return 'not checked'
  if (m === 'DIRECT_MATCH') return 'matches'
  if (m === 'NO_MATCH') return 'does not match'
  return m.toLowerCase().replace(/_/g, ' ')
}

/**
 * Sending an approved payout: ask for where it goes (an audited read that shows the
 * full number once), send it from the bank, then enter the bank's own reference.
 */
function TransferPanel({ r, admin, onDone }: { r: PayoutRecord; admin: boolean; onDone: () => void }) {
  const [dest, setDest] = useState<PayoutDestination | null>(null)
  const [ref, setRef] = useState('')
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  if (!admin) return <div className="orr__actions"><span className="orr__note">An admin sends the money</span></div>

  async function reveal() {
    setErr(null); setBusy(true)
    try { setDest(await api.payoutDestination(r.id)) }
    catch (e) { setErr(e instanceof ApiError ? e.message : 'Could not load the destination') }
    finally { setBusy(false) }
  }
  async function record() {
    setErr(null); setBusy(true)
    try { await api.payPayout(r.id, ref.trim()); onDone() }
    catch (e) { setErr(e instanceof ApiError ? e.message : 'That did not work'); setBusy(false) }
  }

  return (
    <div className="pay__xfer">
      {!dest ? (
        <div className="orr__actions pay__xfer-open">
          <button type="button" className="c-btn c-btn--cta" disabled={busy} onClick={reveal}>Show where to send it</button>
          <span className="orr__note">Shown to you now and recorded in the audit log</span>
        </div>
      ) : (
        <>
          <h3>Send {exact(dest.netMinor)} to {dest.accountHolderName}</h3>
          <div className="pay__acct">
            <Row label="Account holder" value={dest.accountHolderName} />
            {dest.method === 'upi'
              ? <Row label="UPI address" value={dest.upiVpa ?? ''} copy />
              : <>
                  <Row label="Account number" value={dest.accountNumber ?? ''} copy />
                  <Row label="IFSC" value={dest.ifsc ?? ''} copy />
                </>}
            <Row label="Amount" value={(dest.netMinor / 100).toFixed(2)} copy />
          </div>
          <p className="tg-muted pay__sub">Shown to you now and recorded in the audit log.</p>
          <div className="pay__ref">
            <label htmlFor="pay-ref">The bank's reference</label>
            <input id="pay-ref" className="tg-input tg-mono" placeholder="e.g. UTR 4059…" value={ref} onChange={(e) => setRef(e.target.value)} autoComplete="off" />
            <button type="button" className="c-btn c-btn--cta" disabled={busy || ref.trim().length < 3} onClick={record}>{busy ? 'Recording…' : 'Record transfer'}</button>
          </div>
        </>
      )}
      {err && <p className="ops__error" role="alert">{err}</p>}
    </div>
  )
}

function Row({ label, value, copy }: { label: string; value: string; copy?: boolean }) {
  const [done, setDone] = useState(false)
  async function doCopy() {
    try { await navigator.clipboard.writeText(value); setDone(true); setTimeout(() => setDone(false), 1500) } catch { /* the number is on screen to type */ }
  }
  return (
    <div className="pay__row">
      <span className="pay__k">{label}</span>
      <span className="pay__v tg-mono">{value}</span>
      {copy ? <button type="button" className="c-btn c-btn--sm" aria-label={`Copy ${label.toLowerCase()}`} onClick={doCopy}>{done ? 'Copied' : 'Copy'}</button> : <span />}
    </div>
  )
}

/** The ledger entries this payout caused, one block per transaction, as debits and credits. */
function MoneyTrail({ r }: { r: PayoutRecord }) {
  const groups = new Map<string, PayoutRecord['trail']>()
  for (const t of r.trail) groups.set(t.transactionId, [...(groups.get(t.transactionId) ?? []), t])
  return (
    <Card id="pay-trail" title="Money trail" blurb="The ledger entries for this payout. Every transaction balances: what is debited equals what is credited.">
      {groups.size === 0 ? <p className="tg-muted">Nothing has been recorded in the ledger for this payout yet.</p> : (
        [...groups.values()].map((rows) => (
          <div key={rows[0].transactionId} className="pay__txn">
            <h3>{KIND_TITLES[rows[0].kind] ?? rows[0].kind.replace(/_/g, ' ')} <small>{dateTime(rows[0].at)}</small></h3>
            <div className="c-table-wrap">
              <table className="c-table">
                <thead><tr><th>Account</th><th className="c-num">Debit</th><th className="c-num">Credit</th></tr></thead>
                <tbody>
                  {rows.map((t, i) => (
                    <tr key={i}>
                      <td>{accountName(t.account)}</td>
                      <td className="c-num">{t.direction === 'debit' ? exact(t.amountMinor) : ''}</td>
                      <td className="c-num">{t.direction === 'credit' ? exact(t.amountMinor) : ''}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ))
      )}
    </Card>
  )
}

interface HistoryItem { at: string; title: string; by?: string }

/** The audit trail, plus the two moments the page itself knows: the sale was accepted and settled. */
function historyOf(r: PayoutRecord): HistoryItem[] {
  const out: HistoryItem[] = []
  for (const e of r.events) {
    const who = `${e.byName}${e.byRole ? ` (${e.byRole})` : ''}`
    if (e.action === 'payout.approved') out.push({ at: e.at, title: 'Approved', by: who })
    else if (e.action === 'payout.paid') out.push({ at: e.at, title: `Paid${r.transferRef ? ` · reference ${r.transferRef}` : ''}`, by: who })
    else if (e.action === 'payout.destination.read') out.push({ at: e.at, title: 'Account details shown for sending', by: who })
    else out.push({ at: e.at, title: e.action.replace(/^payout\./, '').replace(/[._]/g, ' ').replace(/^./, (c) => c.toUpperCase()), by: who })
  }
  if (r.approvedAt && !r.events.some((e) => e.action === 'payout.approved')) out.push({ at: r.approvedAt, title: r.approvedByName ? 'Approved' : 'Approved automatically', by: r.approvedByName ?? 'under the auto-release limit' })
  if (r.paidAt && !r.events.some((e) => e.action === 'payout.paid')) out.push({ at: r.paidAt, title: `Paid${r.transferRef ? ` · reference ${r.transferRef}` : ''}`, by: r.paidByName ?? undefined })
  if (r.settledAt) out.push({ at: r.settledAt, title: 'Sale settled to the seller’s account', by: 'automatic' })
  if (r.acceptedAt && r.acceptedAt !== r.settledAt) out.push({ at: r.acceptedAt, title: 'The buyer accepted the item', by: r.buyerName ?? undefined })
  return out.sort((a, b) => b.at.localeCompare(a.at))
}
