import { useState } from 'react'
import {
  api, ApiError, courierName, dateOnly, dateTime, money, openReturnProblem, RETURN_PROBLEMS, returnLeg, returnProblem,
  type Address, type ShipmentLeg,
} from '@trueglaz/core'
import { ConfirmDialog } from './ConfirmDialog'
import { PhotoPicker } from './PhotoPicker'
import { StatusNotice } from './StatusNotice'
import './SellerRequestDialog.css'
import './SellerReturn.css'

const words = (e: unknown) => (e instanceof ApiError || e instanceof Error ? e.message : 'That did not work. Please try again.')

/** A note as a sentence: closing stop added when they left it off. */
function sentence(t: string): string {
  const x = t.trim()
  return /[.!?…”"]$/.test(x) ? x : `${x}.`
}

/**
 * An item going back to its seller, from packing until they say they have it (TG-376, TG-413).
 * Once it has shipped they can confirm it or report a problem; after the delivery is recorded
 * they have until answerBy, then the return closes by itself.
 */
export function GoingHomeNotice({ itemId, title, legs, address, onDone }: {
  itemId: string; title: string; legs: ShipmentLeg[]; address?: Address; onDone: () => void
}) {
  const [open, setOpen] = useState<'received' | 'problem' | null>(null)
  const leg = returnLeg(legs)
  const problem = openReturnProblem(leg)
  const to = address ? `${address.recipientName}, ${[address.line1, address.line2, address.city].filter(Boolean).join(', ')} ${address.pincode}` : null

  if (!leg) {
    return (
      <StatusNotice tone="warn" icon="↩">
        <p><strong>Coming back to you. We are packing it now.</strong></p>
        <p className="tg-muted">
          {to ? `It goes to ${to}. ` : 'Add an address under Your account so we know where to send it. '}
          We will send you the courier and tracking number as soon as it leaves us.
        </p>
      </StatusNotice>
    )
  }

  const has = <button type="button" className={`tg-button${problem ? '' : ' tg-button--primary'}`} onClick={() => setOpen('received')}>I have received it</button>
  const wrong = <button type="button" className="tg-button" onClick={() => setOpen('problem')}>Report a problem</button>
  const sent = <>{courierName(leg.courierCode)} · tracking <span className="tg-mono">{leg.trackingNumber ?? '—'}</span></>
  return (
    <>
      {problem ? (
        <StatusNotice tone="warn" icon="!" action={has}>
          <p><strong>{returnProblem(problem.reason)?.told ?? 'You told us about a problem.'}</strong> Sent {dateTime(problem.reportedAt)}.</p>
          <p>“{problem.note}”</p>
          <p className="tg-muted">Our team is looking into it and will contact you. The return stays open until this is settled.</p>
        </StatusNotice>
      ) : leg.state === 'delivered' ? (
        <StatusNotice tone="warn" icon="↩" action={<>{wrong}{has}</>}>
          <p><strong>{courierName(leg.courierCode)} says it was delivered on {dateOnly(leg.deliveredAt)}. Do you have it?</strong></p>
          <p className="tg-muted">
            Check the item, then confirm. If something is wrong, tell us{leg.answerBy ? <> before {dateTime(leg.answerBy)}. After that we close the return.</> : '.'}
          </p>
        </StatusNotice>
      ) : (
        <StatusNotice tone="warn" icon="↩" action={<>{wrong}{has}</>}>
          <p><strong>On its way back to you.</strong> {sent}{leg.dispatchedAt ? ` · sent ${dateOnly(leg.dispatchedAt)}` : ''}</p>
          {leg.problem?.settleNote && <p>Our team replied: “{leg.problem.settleNote}”</p>}
          <p className="tg-muted">
            {to ? `To ${to}.` : ''}{leg.insuredValueMinor != null ? ` Insured at ${money(leg.insuredValueMinor)} until it is delivered.` : ''}{leg.notes ? ` ${sentence(leg.notes)}` : ''} Tell us when it reaches you.
          </p>
        </StatusNotice>
      )}
      {open === 'received' && <ReceivedDialog itemId={itemId} title={title} leg={leg} onClose={() => setOpen(null)} onDone={onDone} />}
      {open === 'problem' && <ProblemDialog itemId={itemId} title={title} onClose={() => setOpen(null)} onDone={onDone} />}
    </>
  )
}

/** The return has closed: how, and when. */
export function BackHomeNotice({ legs }: { legs: ShipmentLeg[] }) {
  const leg = returnLeg(legs)
  return (
    <StatusNotice icon="✓">
      <p><strong>Back with you.</strong>{leg?.confirmedAt
        ? ` You confirmed you received it on ${dateOnly(leg.confirmedAt)}.`
        : leg?.deliveredAt ? ` Delivered ${dateOnly(leg.deliveredAt)} by ${courierName(leg.courierCode)}.` : ''}</p>
      {!leg?.confirmedAt && leg?.problem?.settleNote && <p className="tg-muted">Our team replied: “{leg.problem.settleNote}”</p>}
      {!leg?.confirmedAt && !leg?.problem && leg?.answerBy && new Date(leg.answerBy) <= new Date() && (
        <p className="tg-muted">We did not hear from you by {dateTime(leg.answerBy)}, so we closed the return.</p>
      )}
    </StatusNotice>
  )
}

function ReceivedDialog({ itemId, title, leg, onClose, onDone }: { itemId: string; title: string; leg: ShipmentLeg; onClose: () => void; onDone: () => void }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  async function send() {
    setBusy(true); setError(null)
    try { await api.confirmReturn(itemId); onClose(); onDone() } catch (e) { setError(words(e)); setBusy(false) }
  }
  return (
    <ConfirmDialog open title="Have you received your item?" confirmLabel="Yes, I have it" busy={busy} error={error} onConfirm={() => void send()} onCancel={onClose}>
      <div className="sret">
        <dl className="sret__facts">
          <div><dt>Item</dt><dd>{title}</dd></div>
          <div><dt>Courier</dt><dd>{courierName(leg.courierCode)} · {leg.trackingNumber ?? '—'}</dd></div>
        </dl>
        <p className="sret__hint">Open the parcel and check the item first. Confirming closes the return.</p>
      </div>
    </ConfirmDialog>
  )
}

function ProblemDialog({ itemId, title, onClose, onDone }: { itemId: string; title: string; onClose: () => void; onDone: () => void }) {
  const [reason, setReason] = useState<string | null>(null)
  const [note, setNote] = useState('')
  const [files, setFiles] = useState<File[]>([])
  // The report goes first; a photo that fails can then be tried again without sending it twice.
  const [sent, setSent] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const close = () => { onClose(); if (sent) onDone() }

  async function send() {
    if (!reason) return
    setBusy(true); setError(null)
    let reported = sent
    let left = files
    try {
      if (!reported) { await api.reportReturnProblem(itemId, reason, note.trim()); reported = true; setSent(true) }
      while (left.length) {
        await api.uploadPhoto(left[0], { ownerType: 'item', ownerId: itemId, role: 'return_problem' })
        left = left.slice(1); setFiles(left)
      }
      onClose(); onDone()
    } catch (e) {
      setError(reported ? `We have your report, but ${left.length === 1 ? 'a photo' : `${left.length} photos`} did not upload. ${words(e)}` : words(e))
      setBusy(false)
    }
  }

  return (
    <ConfirmDialog open wide title="What is wrong?" confirmLabel={sent ? 'Send the photos' : 'Send to TrueGlaz'} cancelLabel={sent ? 'Close' : 'Cancel'}
      confirmDisabled={!reason || note.trim().length < 5} busy={busy} error={error} onConfirm={() => void send()} onCancel={close}>
      <div className="sret">
        <p className="sret__hint">{title}</p>
        {!sent && (
          <>
            <div className="sreq__reasons" role="radiogroup" aria-label="What is wrong">
              {RETURN_PROBLEMS.map((p) => (
                <button key={p.code} type="button" role="radio" aria-checked={reason === p.code} className={`sreq__reason${reason === p.code ? ' is-on' : ''}`} onClick={() => setReason(p.code)}>{p.label}</button>
              ))}
            </div>
            <label className="sreq__field">
              <span>Tell us what happened <span aria-hidden="true">*</span></span>
              <textarea className="tg-input sreq__note" rows={3} maxLength={1000} required aria-required value={note} onChange={(e) => setNote(e.target.value)} />
            </label>
          </>
        )}
        <div className="sreq__field">
          <span>Photos of the item and the parcel</span>
          <PhotoPicker files={files} onChange={setFiles} />
        </div>
      </div>
    </ConfirmDialog>
  )
}
