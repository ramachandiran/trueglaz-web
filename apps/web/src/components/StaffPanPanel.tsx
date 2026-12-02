import { useState } from 'react'
import { api, ApiError, dateTime, isAdmin, useApi, useSession } from '@trueglaz/core'
import './PanStep.css'

/**
 * A seller's PAN for staff (TG-225): masked, with the card to check it against.
 * Only an admin can show the full number, and that is recorded in the audit log.
 */
export function StaffPanPanel({ userId, buttonClass = 'tg-button', primaryClass = 'tg-button tg-button--primary' }: {
  userId: string; buttonClass?: string; primaryClass?: string
}) {
  const { session } = useSession()
  const v = useApi(() => api.staffPan(userId), [userId])
  const [full, setFull] = useState<string | null>(null)
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const p = v.data

  async function run(f: () => Promise<unknown>) {
    setBusy(true); setErr(null)
    try { await f(); v.reload() } catch (e) { setErr(e instanceof ApiError ? e.message : 'That did not work') } finally { setBusy(false) }
  }

  if (v.loading && !p) return <p className="tg-muted">Loading…</p>
  if (!p) return <p className="tg-muted">No PAN added yet. Selling cannot be approved, and payouts wait, until the seller adds it.</p>

  return (
    <div>
      <dl className="span__facts">
        <div><dt>Status</dt><dd>{p.status}</dd></div>
        <div><dt>PAN</dt><dd className="span__full">{full ?? p.masked}</dd></div>
        <div><dt>Name on the card</dt><dd>{p.nameOnPan ?? '—'}</dd></div>
        <div><dt>Added</dt><dd>{p.submittedAt ? dateTime(p.submittedAt) : '—'}</dd></div>
        {p.reviewedAt && <div><dt>Checked by</dt><dd>{p.reviewedBy ?? '—'} · {dateTime(p.reviewedAt)}</dd></div>}
        {p.rejectedReason && <div><dt>Why it was turned down</dt><dd>{p.rejectedReason}</dd></div>}
      </dl>
      <div className="span__act">
        {p.photoUrl
          ? <a className={buttonClass} href={p.photoUrl} target="_blank" rel="noreferrer">Open the card</a>
          : p.photoContentType === 'identity_document' && <span className="tg-muted">The card is the identity document above.</span>}
        {isAdmin(session) && !full && (
          <button className={buttonClass} disabled={busy} onClick={() => void run(async () => setFull((await api.staffPanReveal(userId)).pan))}>
            Show full PAN
          </button>
        )}
        {p.status !== 'verified' && (
          <button className={primaryClass} disabled={busy} onClick={() => void run(() => api.staffPanVerify(userId))}>Matches the card</button>
        )}
      </div>
      {p.status !== 'rejected' && (
        <div className="span__act">
          <input className="tg-input" value={reason} placeholder="Why it does not match (sent to the seller)"
            aria-label="Why the PAN does not match" onChange={(e) => setReason(e.target.value)} />
          <button className={buttonClass} disabled={busy || !reason.trim()} onClick={() => void run(async () => { await api.staffPanReject(userId, reason.trim()); setReason('') })}>
            Turn down
          </button>
        </div>
      )}
      {full && <p className="tg-muted">Shown to you and recorded in the audit log.</p>}
      {err && <p className="pan__error" role="alert">{err}</p>}
    </div>
  )
}
