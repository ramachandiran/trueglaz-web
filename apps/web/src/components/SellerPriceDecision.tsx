import { useState } from 'react'
import { Link } from 'react-router-dom'
import { api, ApiError, money, useApi, useCounterOffer, type SellerApprovalView } from '@trueglaz/core'
import { GradeText } from './ui'
import './SellerPriceDecision.css'

/**
 * The seller's call on a proposed price: accept and list, counter once, or
 * decline and take it back.
 *
 * One component, used both on the Selling page's approvals tab and on the item
 * itself — because the price-proposed notification links to the item, and a
 * seller who lands there must be able to answer right where they are, not be
 * told there is nothing for them to do and sent looking for the right screen.
 */
export function SellerPriceDecision({ a, onDone }: { a: SellerApprovalView; onDone: () => void }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const counter = useCounterOffer(a)
  // Staff turned the PAN down: only declining is open until it is uploaded again (TG-410).
  const pan = useApi(() => api.pan(), [])
  const panBlocked = pan.data?.status === 'rejected'
  // Declining sends the unit home, and return shipping and handling are
  // charged — too much to commit to on one stray tap.
  const [confirmDecline, setConfirmDecline] = useState(false)

  const id = a.approval.id
  const canCounter = a.approval.counterRound < 1

  async function decide(decision: string, amount?: number) {
    setBusy(true); setError(null)
    try {
      await api.decideApproval(id, decision, amount ?? null)
      onDone()
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not record that')
    } finally {
      setBusy(false)
    }
  }

  return (
    <article className="spd tg-card">
      <p className="spd__because">{a.requiredBecause}</p>

      <div className="spd__figures">
        <Figure label="We'd list it at" value={money(a.proposedAmountMinor)} strong />
        <Figure label="Our commission" value={money(a.commissionMinor)} />
        <Figure label="You'd receive" value={money(a.expectedNetMinor)} strong />
      </div>

      <p className="tg-muted spd__fineprint">
        You declared <GradeText code={a.declaredGradeCode} />; we graded <GradeText code={a.assignedGradeCode} />.
        These figures are locked in — changing our fee table later cannot alter them.
      </p>

      {panBlocked && (
        <p className="spd__pan" role="status">
          <strong>Upload your PAN card again to accept or counter.</strong>{' '}
          {pan.data?.rejectedReason} <Link to="/profile#pan">Upload PAN card</Link>
        </p>
      )}
      {error && <p className="spd__error" role="alert">{error}</p>}

      <div className="spd__decide">
        <button className="tg-button tg-button--primary" disabled={busy || panBlocked} onClick={() => decide('accepted')}>
          Accept and list
        </button>

        {canCounter && (
          <div className="spd__counter">
            <input
              className="tg-input spd__counter-input"
              inputMode="numeric"
              placeholder="Your price (₹)"
              aria-label="Your price in rupees"
              aria-describedby={`spd-counter-${id}`}
              aria-invalid={counter.amount !== null && !counter.allowed ? true : undefined}
              disabled={panBlocked}
              value={counter.text}
              onChange={(e) => counter.setText(e.target.value)}
            />
            <button
              className="tg-button"
              disabled={busy || panBlocked || !counter.allowed}
              onClick={() => counter.amount && decide('countered', counter.amount)}
            >
              Counter once
            </button>
          </div>
        )}

        {confirmDecline ? (
          <div className="spd__confirm" role="alert">
            <span>Decline and have it sent back to you? Return shipping and handling fees apply.</span>
            <button className="tg-button spd__decline" disabled={busy} onClick={() => decide('declined')}>
              {busy ? 'Declining…' : 'Yes, decline'}
            </button>
            <button className="tg-button" disabled={busy} onClick={() => setConfirmDecline(false)}>Keep deciding</button>
          </div>
        ) : (
          <button className="tg-button spd__decline" disabled={busy} onClick={() => setConfirmDecline(true)}>
            Decline
          </button>
        )}
      </div>

      {canCounter && (
        <>
          <p id={`spd-counter-${id}`} role="status"
            className={counter.amount !== null && !counter.allowed ? 'spd__error' : 'tg-muted spd__fineprint'}>
            {counter.quote
              ? <>If it sells at {money(counter.quote.amount)}, you would receive <strong>{money(counter.quote.net)}</strong>.</>
              : <>{counter.amount === null && 'To counter: '}{counter.range}</>}
          </p>
          <p className="tg-muted spd__fineprint">
            You get one counter, and it goes on sale at that price straight away. Declining sends the item back to you.
          </p>
        </>
      )}
    </article>
  )
}

function Figure({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className="spd__figure">
      <span className="spd__figure-label tg-muted">{label}</span>
      <span className={strong ? 'spd__figure-value spd__figure-value--strong' : 'spd__figure-value'}>{value}</span>
    </div>
  )
}
