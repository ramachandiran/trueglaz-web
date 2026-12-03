import { useEffect, useState } from 'react'
import { api, ApiError, dateTime, isAdmin, useApi, useSession } from '@trueglaz/core'
import { SellerRequestDialog } from './SellerRequestDialog'
import './PanStep.css'

const STATUS: Record<string, string> = {
  submitted: 'Waiting for check',
  verified: 'Approved',
  rejected: 'New upload requested',
}

/**
 * A seller's PAN for staff (TG-225/226): masked, with the card to check it
 * against and the name the identity check confirmed. Approving releases the
 * seller's held payouts; asking for a new upload tells the seller why and puts
 * them back on the PAN step. Only an admin can show the full number, and that
 * is recorded in the audit log.
 */
export function StaffPanPanel({ userId, buttonClass = 'tg-button', primaryClass = 'tg-button tg-button--primary' }: {
  userId: string; buttonClass?: string; primaryClass?: string
}) {
  const { session } = useSession()
  const v = useApi(() => api.staffPan(userId), [userId])
  const [full, setFull] = useState<string | null>(null)
  const [asking, setAsking] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [done, setDone] = useState<string | null>(null)
  const p = v.data
  // A request cancelled elsewhere on the page puts the PAN back as it was.
  const reload = v.reload
  useEffect(() => {
    window.addEventListener('tg:seller-requests-changed', reload)
    return () => window.removeEventListener('tg:seller-requests-changed', reload)
  }, [reload])

  async function run(f: () => Promise<unknown>, said: string) {
    setBusy(true); setErr(null); setDone(null)
    try { await f(); v.reload(); setDone(said) } catch (e) { setErr(e instanceof ApiError ? e.message : 'That did not work') } finally { setBusy(false) }
  }

  if (v.loading && !p) return <p className="tg-muted">Loading…</p>
  if (!p) return <p className="tg-muted">No PAN added yet. Selling cannot be approved, and payouts wait, until the seller adds it.</p>

  const nameDiffers = !!p.identityName && !!p.nameOnPan && p.identityName.trim().toLowerCase() !== p.nameOnPan.trim().toLowerCase()

  return (
    <div>
      <dl className="span__facts">
        <div><dt>Status</dt><dd>{STATUS[p.status] ?? p.status}</dd></div>
        <div><dt>PAN</dt><dd className="span__full">{full ?? p.masked}</dd></div>
        <div><dt>Name on the card</dt><dd>{p.nameOnPan ?? '—'}</dd></div>
        <div><dt>Identity name</dt><dd>{p.identityName ?? '—'}{p.identityName && (nameDiffers ? ' ⚠ differs' : ' ✓')}</dd></div>
        <div><dt>Added</dt><dd>{p.submittedAt ? dateTime(p.submittedAt) : '—'}</dd></div>
        {p.reviewedAt && <div><dt>Last decision</dt><dd>{p.reviewedBy ?? '—'} · {dateTime(p.reviewedAt)}</dd></div>}
        {p.rejectedReason && <div className="span__wide"><dt>Asked the seller</dt><dd>{p.rejectedReason}</dd></div>}
      </dl>
      <div className="span__act">
        {p.photoUrl
          ? <a className={buttonClass} href={p.photoUrl} target="_blank" rel="noreferrer">Open the card</a>
          : p.photoContentType === 'identity_document' && <span className="tg-muted">The card is the identity document above.</span>}
        {isAdmin(session) && !full && (
          <button className={buttonClass} disabled={busy} onClick={() => void run(async () => setFull((await api.staffPanReveal(userId)).pan), '')}>
            Show full PAN
          </button>
        )}
        {p.status !== 'verified' && (
          <button className={primaryClass} disabled={busy} onClick={() => void run(() => api.staffPanVerify(userId), 'Approved. Held payouts are released.')}>
            Approve PAN
          </button>
        )}
      </div>
      {/* TG-230: at any status, also after approval. Rejected means one is already open. */}
      {p.status !== 'rejected' && (
        <div className="sreq__ask">
          <button className={buttonClass} disabled={busy} onClick={() => setAsking(true)}>Ask for a new upload</button>
        </div>
      )}
      {asking && (
        <SellerRequestDialog userId={userId} kind="pan" name={p.identityName ?? p.nameOnPan ?? 'the seller'}
          onClose={() => setAsking(false)} onSent={() => { setAsking(false); v.reload(); setDone('Sent. The seller is asked to upload it again.') }} />
      )}
      {full && <p className="tg-muted">Shown to you and recorded in the audit log.</p>}
      {done && <p className="span__done" role="status">{done}</p>}
      {err && <p className="pan__error" role="alert">{err}</p>}
    </div>
  )
}
