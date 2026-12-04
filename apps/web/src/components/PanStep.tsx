import { useEffect, useRef, useState } from 'react'
import { ConfirmDialog } from './ConfirmDialog'
import { useEscape } from './useEscape'
import { api, ApiError, isValidPan, normalisePan, type PanPhoto, type PanView } from '@trueglaz/core'
import './PanStep.css'

const TYPES = ['image/jpeg', 'image/png', 'application/pdf']
const MAX_BYTES = 10 * 1024 * 1024

/**
 * The PAN step (TG-225): the number, the name on the card, a photo or PDF of
 * the front, and consent. The file uploads as soon as it is chosen, so Save is
 * one quick call. The full number is sent once and never shown back: everything
 * after this shows ABCDE****F.
 */
export function PanStep({ current, defaultName, onSaved, onCancel }: {
  current: PanView | null
  defaultName?: string | null
  onSaved: (v: PanView) => void
  /** Where Cancel goes (the profile page offers it; the first-time step in Selling does not). */
  onCancel?: () => void
}) {
  const [pan, setPan] = useState('')
  const [name, setName] = useState(current?.nameOnPan ?? defaultName ?? '')
  const [photo, setPhoto] = useState<PanPhoto | null>(null)
  const [preview, setPreview] = useState<string | null>(null)
  const [consent, setConsent] = useState(false)
  const [busy, setBusy] = useState<'upload' | 'save' | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [drag, setDrag] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const [askLeave, setAskLeave] = useState(false)
  // Anything typed, chosen or ticked is lost on Cancel, so say so first.
  const dirty = !!pan || !!photo || consent || name !== (current?.nameOnPan ?? defaultName ?? '')
  function cancel() { if (dirty) setAskLeave(true); else onCancel?.() }
  useEscape(cancel, !!onCancel && !askLeave && !busy)

  useEffect(() => { if (!name && defaultName) setName(defaultName) }, [defaultName]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview) }, [preview])

  const panOk = isValidPan(pan)
  const panHint = pan.length === 10 && !panOk ? 'That does not look like a PAN: 5 letters, 4 numbers, then 1 letter.' : null
  const ready = panOk && name.trim().length >= 2 && !!photo && consent && !busy

  async function choose(f: File | undefined) {
    if (!f) return
    setErr(null)
    if (!TYPES.includes(f.type)) { setErr('Choose a JPG, PNG or PDF.'); return }
    if (f.size > MAX_BYTES) { setErr('That file is over 10 MB. Try a smaller photo.'); return }
    setBusy('upload')
    try {
      const up = await api.uploadPanPhoto(f, f.type, f.name)
      setPhoto(up)
      setPreview(f.type.startsWith('image/') ? URL.createObjectURL(f) : null)
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : 'The upload did not go through — please try again.')
    } finally { setBusy(null) }
  }

  function remove() {
    setPhoto(null); setPreview(null)
    if (input.current) input.current.value = ''
  }

  async function save() {
    if (!ready || !photo) return
    setBusy('save'); setErr(null)
    try {
      onSaved(await api.savePan({ pan, nameOnPan: name.trim(), photoId: photo.id, consent }))
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : 'We could not save your PAN. Please try again.')
    } finally { setBusy(null) }
  }

  return (
    <div className="pan">
      {current?.status === 'rejected' && (
        <p className="pan__rejected" role="alert">
          We could not accept the PAN you sent{current.rejectedReason ? <>: {current.rejectedReason}</> : null}. Please add it again.
        </p>
      )}
      <h2 className="pan__title">Your PAN</h2>
      <p className="pan__why tg-muted">Type it exactly as printed, then add a photo of the front of the card.</p>

      <div className="pan__row">
        <label className="pan__field">
          <span className="pan__label">PAN number</span>
          <input
            className="tg-input pan__number"
            value={pan}
            onChange={(e) => setPan(normalisePan(e.target.value))}
            placeholder="ABCDE1234F"
            inputMode="text"
            autoCapitalize="characters"
            autoComplete="off"
            spellCheck={false}
            aria-invalid={!!panHint}
            aria-describedby="pan-hint"
          />
          <span id="pan-hint" className={`pan__hint${panHint ? ' pan__hint--bad' : ''}`}>
            {panHint ?? '10 characters: 5 letters, 4 numbers, 1 letter'}
          </span>
        </label>
        <label className="pan__field">
          <span className="pan__label">Name on the PAN card</span>
          <input className="tg-input" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" maxLength={100} />
          <span className="pan__hint">{defaultName ? 'Filled in from your identity check. Change it if the card differs.' : 'Exactly as printed on the card.'}</span>
        </label>
      </div>

      <span className="pan__label" id="pan-photo-label">Photo of your PAN card</span>
      {!photo ? (
        <div
          className={`pan__drop${drag ? ' is-drag' : ''}`}
          onDragOver={(e) => { e.preventDefault(); setDrag(true) }}
          onDragLeave={() => setDrag(false)}
          onDrop={(e) => { e.preventDefault(); setDrag(false); void choose(e.dataTransfer.files?.[0]) }}
        >
          <span className="pan__drop-icon" aria-hidden="true">⬆</span>
          <strong>
            {busy === 'upload' ? 'Uploading…' : <>Drag your PAN card here, or{' '}
              <button type="button" className="pan__choose" onClick={() => input.current?.click()} aria-describedby="pan-photo-label">choose a file</button></>}
          </strong>
          <span className="pan__drop-small tg-muted">JPG, PNG or PDF, up to 10 MB. Front side, all four corners visible, no glare.</span>
          <input ref={input} type="file" accept={TYPES.join(',')} hidden onChange={(e) => void choose(e.target.files?.[0])} />
        </div>
      ) : (
        <div className="pan__file">
          {preview ? <img className="pan__thumb" src={preview} alt="Your PAN card" /> : <span className="pan__thumb pan__thumb--pdf" aria-hidden="true">PDF</span>}
          <span className="pan__meta">
            <strong>{photo.fileName ?? 'PAN card'}</strong>
            <span className="tg-muted">{photo.bytes < 1024 * 1024 ? `${Math.max(1, Math.round(photo.bytes / 1024))} KB` : `${(photo.bytes / 1024 / 1024).toFixed(1)} MB`} · uploaded</span>
            <span className="pan__ok">✓ Uploaded. Check the number is easy to read.</span>
          </span>
          <button type="button" className="tg-button" onClick={() => input.current?.click()} disabled={!!busy}>Replace</button>
          <button type="button" className="tg-button tg-button--subtle" onClick={remove} disabled={!!busy}>Remove</button>
          <input ref={input} type="file" accept={TYPES.join(',')} hidden onChange={(e) => void choose(e.target.files?.[0])} />
        </div>
      )}

      <label className="pan__consent">
        <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
        <span>
          I agree to TrueGlaz keeping my PAN and its photo to report tax on my sales and confirm my identity. It is stored
          encrypted and shown to staff only as {panOk ? `${pan.slice(0, 5)}****${pan.slice(-1)}` : 'ABCDE****F'}.
        </span>
      </label>

      {err && <p className="pan__error" role="alert">{err}</p>}

      <div className="pan__actions">
        <button type="button" className="tg-button tg-button--primary pan__save" disabled={!ready} onClick={() => void save()}>
          {busy === 'save' ? 'Saving…' : 'Save PAN and continue'}
        </button>
        {onCancel && <button type="button" className="tg-button" disabled={busy === 'save'} onClick={cancel}>Cancel</button>}
      </div>
      <ConfirmDialog open={askLeave} title="Discard what you entered?" confirmLabel="Discard" cancelLabel="Keep editing"
        onConfirm={() => { setAskLeave(false); onCancel?.() }} onCancel={() => setAskLeave(false)}>
        Nothing has been saved. Your PAN card stays as it is.
      </ConfirmDialog>
      <p className="pan__lock tg-muted">🔒 Stored encrypted in India. Only our finance team can see the full number.</p>
    </div>
  )
}
