import { useEffect, useState } from 'react'
import {
  api, ApiError, dateTime, KYC_REDO_REASONS, PAN_REUPLOAD_REASONS, PAYOUT_UPDATE_REASONS, useApi,
  type SellerRequestKind,
} from '@trueglaz/core'
import { useEscape } from './useEscape'
import './SellerRequestDialog.css'

/** The seller-facing words for each PAN reason, kept in step with the API (TG-226). */
const PAN_TEXT: Record<string, string> = {
  blurred: 'The photo is blurred, so we cannot read the number.',
  corners: 'Part of the card is cut off. Show all four corners.',
  glare: 'Light is reflecting off the card. Take it again away from lights and windows.',
  name_mismatch: 'The name on the card does not match the name you gave.',
  number_mismatch: 'The number you typed does not match the card.',
  other: '',
}

const KINDS: Record<SellerRequestKind, {
  title: (n: string) => string; landing: string; heading: string; preview: string
  reasons: { code: string; label: string; text: string }[]; effects: string[]
}> = {
  pan: {
    title: (n) => `Ask ${n} for a new PAN upload`, landing: 'Profile → PAN card', heading: 'Please upload your PAN card again',
    preview: 'Tap to upload it again. Until then you cannot send in items or accept a price, and payouts wait.',
    reasons: PAN_REUPLOAD_REASONS.map((r) => ({ ...r, text: PAN_TEXT[r.code] ?? '' })),
    effects: ['They cannot send in items or accept a price until the new card is uploaded.', 'Payouts wait until it is uploaded and approved.'],
  },
  kyc: {
    title: (n) => `Ask ${n} to redo the identity check`, landing: 'Profile → Identity check', heading: 'Please redo your identity check',
    preview: 'Tap to redo it. Payouts and new items wait until then.',
    reasons: KYC_REDO_REASONS,
    effects: ['New items cannot be sent in. Items already on sale stay on sale.', 'Payouts wait (shown to them as “Waiting for your identity check”).'],
  },
  payout_account: {
    title: (n) => `Ask ${n} to update the payout account`, landing: 'Profile → Payout account', heading: 'Please update your payout account',
    preview: 'Tap to add the right account. Payouts wait until then.',
    reasons: PAYOUT_UPDATE_REASONS,
    effects: ['Payouts wait until a new account is added and verified (shown as “Waiting for new bank details”).'],
  },
}

/**
 * Staff asking a seller to redo a step (TG-230): why, an optional note, what
 * happens until they do it, and a preview of exactly what the seller reads.
 */
export function SellerRequestDialog({ userId, kind, name, onClose, onSent }: {
  userId: string; kind: SellerRequestKind; name: string; onClose: () => void; onSent: () => void
}) {
  const k = KINDS[kind]
  const [reason, setReason] = useState<string | null>(null)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  useEscape(onClose)
  const first = name.split(' ')[0] || 'the seller'
  const text = reason ? [k.reasons.find((r) => r.code === reason)?.text, note.trim()].filter(Boolean).join(' ') : ''
  const ready = !!reason && (reason !== 'other' || !!note.trim())

  async function send() {
    if (!ready) return
    setBusy(true); setErr(null)
    try {
      await api.staffCreateRequest(userId, kind, reason!, note.trim() || undefined)
      window.dispatchEvent(new Event('tg:seller-requests'))
      onSent()
    } catch (e) { setErr(e instanceof ApiError ? e.message : 'That did not work') } finally { setBusy(false) }
  }

  return (
    <div className="sreq__scrim" role="presentation" onClick={onClose}>
      <div className="sreq" role="dialog" aria-modal="true" aria-labelledby="sreq-title" onClick={(e) => e.stopPropagation()}>
        <h2 id="sreq-title">{k.title(first)}</h2>
        <p className="tg-muted sreq__sub">They are told why, by app, email and push, and land on {k.landing}.</p>
        <fieldset className="sreq__field">
          <legend>Why</legend>
          <div className="sreq__reasons" role="radiogroup" aria-label="Why">
            {k.reasons.map((r) => (
              <button key={r.code} type="button" role="radio" aria-checked={reason === r.code}
                className={`sreq__reason${reason === r.code ? ' is-on' : ''}`} onClick={() => setReason(r.code)}>{r.label}</button>
            ))}
          </div>
        </fieldset>
        <label className="sreq__field">
          <span>Note for the seller <span className="tg-muted">({reason === 'other' ? 'required' : 'optional'})</span></span>
          <textarea className="tg-input sreq__note" rows={3} maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} />
        </label>
        <div className="sreq__effect">
          <strong>Until they do it</strong>
          <ul>
            {k.effects.map((e) => <li key={e}>{e}</li>)}
            <li>A reminder goes after 48 hours. You can cancel the request.</li>
          </ul>
        </div>
        <div className="sreq__field">
          <span>What the seller sees</span>
          <div className="sreq__preview">
            <strong>{k.heading}</strong>
            <span className="tg-muted">{text ? `${text} ${k.preview}` : 'Choose a reason to see the message.'}</span>
          </div>
        </div>
        {err && <p className="sreq__error" role="alert">{err}</p>}
        <div className="sreq__act">
          <button className="tg-button" onClick={onClose}>Cancel</button>
          <button className="tg-button tg-button--primary" disabled={!ready || busy} onClick={() => void send()}>
            {busy ? 'Sending…' : 'Send request'}
          </button>
        </div>
      </div>
    </div>
  )
}

const WHAT: Record<string, string> = { pan: 'PAN: new upload', kyc: 'Identity check: redo', payout_account: 'Payout account: update' }

/** Open requests to this seller, with a way to cancel each (TG-230). */
export function OpenSellerRequests({ userId }: { userId: string }) {
  const list = useApi(() => api.staffRequests(userId), [userId])
  const [busy, setBusy] = useState<string | null>(null)
  const [err, setErr] = useState<string | null>(null)
  // Requests sent from any panel on the page show here straight away.
  const reload = list.reload
  useEffect(() => {
    const on = () => reload()
    window.addEventListener('tg:seller-requests', on)
    return () => window.removeEventListener('tg:seller-requests', on)
  }, [reload])
  const open = (list.data ?? []).filter((r) => r.status === 'open')
  if (open.length === 0) return null

  async function cancel(id: string) {
    setBusy(id); setErr(null)
    try { await api.staffCancelRequest(userId, id); list.reload(); window.dispatchEvent(new Event('tg:seller-requests-changed')) }
    catch (e) { setErr(e instanceof ApiError ? e.message : 'That did not work') } finally { setBusy(null) }
  }

  return (
    <div className="sreq__open" role="status">
      <strong>{open.length} open {open.length === 1 ? 'request' : 'requests'} to the seller</strong>
      <ul>
        {open.map((r) => (
          <li key={r.id}>
            <span><b>{WHAT[r.kind]}</b> · {r.message} <span className="tg-muted">· asked by {r.requestedBy ?? 'staff'}, {dateTime(r.requestedAt)}{r.remindedAt ? ' · reminder sent' : ''}</span></span>
            <button className="tg-button tg-button--subtle" disabled={busy === r.id} onClick={() => void cancel(r.id)}>Cancel request</button>
          </li>
        ))}
      </ul>
      {err && <p className="sreq__error" role="alert">{err}</p>}
    </div>
  )
}
