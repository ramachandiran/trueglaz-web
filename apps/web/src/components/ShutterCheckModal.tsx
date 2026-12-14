import { useRef, useState } from 'react'
import {
  api, dateOnly, useApi, ApiError, shutterCountLabel,
  type ShutterCheck, type VaultItem,
} from '@trueglaz/core'
import { Modal } from './VaultInsurance'

type Step =
  | { kind: 'pick' }
  | { kind: 'uploading'; name: string; bytes: number; progress: number }
  | { kind: 'reading'; name: string }
  | { kind: 'result'; check: ShutterCheck }
  | { kind: 'error'; message: string }

const mb = (b: number) => `${(b / 1024 / 1024).toFixed(1)} MB`
const n = (v: number) => v.toLocaleString('en-IN')

function ago(iso: string): string {
  const days = Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000)
  if (days <= 0) return 'today'
  if (days === 1) return 'yesterday'
  if (days < 30) return `${days} days ago`
  return dateOnly(iso)
}

const TITLES: Record<ShutterCheck['status'], string> = {
  found: 'We found it.',
  not_found: 'No shutter count in this photo.',
  unreadable: 'We could not read this file.',
  too_old: 'This photo is too old.',
  no_date: 'This photo has no date.',
  different_camera: 'This photo is from a different camera.',
  used_before: 'This photo was used before.',
}

/**
 * Read a Vault camera's shutter count from a photo it took recently (TG-334).
 * The file goes straight to the private store; the API reads it and deletes it.
 * Nothing changes in the Vault until the owner chooses "Use".
 */
export function ShutterCheckModal({ item, onClose, onSaved }: {
  item: VaultItem; onClose: () => void; onSaved: () => void
}) {
  const support = useApi(() => api.shutterSupport(item.id), [item.id])
  const s = support.data
  const [step, setStep] = useState<Step>({ kind: 'pick' })
  const [file, setFile] = useState<File | null>(null)
  const [over, setOver] = useState(false)
  const [saving, setSaving] = useState(false)
  const [typed, setTyped] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const abort = useRef<AbortController | null>(null)
  const days = s?.maxAgeDays ?? 7
  const blocked = s && (s.support === 'not_recorded' || s.support === 'not_yet')

  function take(f: File | undefined) {
    if (!f) return
    const ext = f.name.split('.').pop()?.toLowerCase() ?? ''
    if (s && !s.extensions.includes(ext)) {
      setStep({ kind: 'error', message: 'Choose the original photo from the camera: a RAW file (such as CR3, NEF or ARW) or the camera’s own JPEG.' })
      return
    }
    if (s && f.size > s.maxBytes) {
      setStep({ kind: 'error', message: `That file is ${mb(f.size)}. The limit is ${mb(s.maxBytes)} — try the camera’s JPEG.` })
      return
    }
    setFile(f); setStep({ kind: 'pick' })
  }

  async function read() {
    if (!file) return
    const ctl = new AbortController()
    abort.current = ctl
    try {
      setStep({ kind: 'uploading', name: file.name, bytes: file.size, progress: 0 })
      const check = await api.readShutterCount(item.id, file, file.name, {
        signal: ctl.signal,
        onProgress: (p) => setStep({ kind: 'uploading', name: file.name, bytes: file.size, progress: p }),
        onReading: () => setStep({ kind: 'reading', name: file.name }),
      })
      setStep({ kind: 'result', check }); setFile(null)
    } catch (e) {
      if (ctl.signal.aborted) { setStep({ kind: 'pick' }); return }
      setStep({ kind: 'error', message: e instanceof ApiError ? e.message : 'The upload did not go through. Please try again.' })
    } finally { abort.current = null }
  }

  async function use(c: ShutterCheck) {
    setSaving(true)
    try { await api.applyShutterCount(item.id, c.id); onSaved() }
    catch (e) { setStep({ kind: 'error', message: e instanceof ApiError ? e.message : 'Could not save that. Please try again.' }) }
    finally { setSaving(false) }
  }

  async function saveTyped() {
    if (!typed) return
    setSaving(true)
    try { await api.updateGear(item.id, { shutterCount: Number(typed) }); onSaved() }
    catch (e) { setStep({ kind: 'error', message: e instanceof ApiError ? e.message : 'Could not save that.' }) }
    finally { setSaving(false) }
  }

  const close = () => { abort.current?.abort(); onClose() }
  const again = () => { setStep({ kind: 'pick' }); setFile(null); input.current?.click() }

  const typeIt = (
    <div className="shut__type">
      <label className="vault__field"><span>Enter it by hand</span>
        <input className="tg-input" inputMode="numeric" value={typed} placeholder="From the camera's menu or a shutter-count app"
          onChange={(e) => setTyped(e.target.value.replace(/[^0-9]/g, ''))} /></label>
      <button className="tg-button" disabled={!typed || saving} onClick={saveTyped}>Save</button>
    </div>
  )

  return (
    <Modal title="Find the shutter count" onClose={close}>
      <p className="shut__sub">{item.modelLabel}{item.serial ? ` · serial ends ${item.serial.slice(-4)}` : ''}</p>
      <input ref={input} type="file" hidden accept={(s?.extensions ?? []).map((e) => `.${e}`).join(',')}
        onChange={(e) => { take(e.target.files?.[0]); e.target.value = '' }} />

      {step.kind === 'pick' && (blocked ? (
        <div className="shut__refuse">
          <h3>We can’t read the count from this camera.</h3>
          <p>{s!.support === 'not_recorded'
            ? `${s!.modelLabel} does not record its shutter count in photos. An authorised service centre can read it for you.`
            : `We cannot read the count from ${s!.modelLabel} photos yet.`}</p>
          {typeIt}
        </div>
      ) : (
        <>
          <div className={`shut__drop${over ? ' shut__drop--over' : ''}${file ? ' shut__drop--has' : ''}`}
            onDragOver={(e) => { e.preventDefault(); setOver(true) }} onDragLeave={() => setOver(false)}
            onDrop={(e) => { e.preventDefault(); setOver(false); take(e.dataTransfer.files?.[0]) }}>
            {file ? (
              <>
                <strong>{file.name}</strong>
                <span>{mb(file.size)} · <button type="button" className="shut__link" onClick={() => input.current?.click()}>choose another</button></span>
              </>
            ) : (
              <>
                <strong>Drop a photo file here</strong>
                <span>or <button type="button" className="shut__link" onClick={() => input.current?.click()}>choose one</button></span>
              </>
            )}
            <small>RAW (CR3, NEF, ARW, RAF, PEF…) or the camera’s original JPEG · taken in the last {days} days{s ? ` · up to ${Math.round(s.maxBytes / 1024 / 1024)} MB` : ''}</small>
          </div>
          <p className="vault__hint">Easiest from a computer: copy the file from the memory card. Not one sent through WhatsApp or edited: those lose the count.
            We read the count and camera details, then delete the file. We never keep your photo or its location.</p>
          {s?.kind === 'total' && <p className="vault__hint">Canon counts every shot, electronic shutter included, so it shows as total shots.</p>}
          <div className="vault__modal-actions">
            <button className="tg-button" onClick={close}>Cancel</button>
            <button className="tg-button tg-button--primary" disabled={!file} onClick={read}>Read the count</button>
          </div>
        </>
      ))}

      {step.kind === 'uploading' && (
        <div className="shut__busy">
          <strong>Uploading {step.name}</strong>
          <div className="shut__bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(step.progress * 100)}>
            <span style={{ width: `${Math.round(step.progress * 100)}%` }} />
          </div>
          <span className="vault__hint">{mb(step.bytes)} · {Math.round(step.progress * 100)}% · then we read the count, which takes a few seconds.</span>
          <div className="vault__modal-actions"><button className="tg-button" onClick={() => abort.current?.abort()}>Cancel</button></div>
        </div>
      )}

      {step.kind === 'reading' && (
        <div className="shut__busy" role="status"><strong>Reading the count…</strong><span className="vault__hint">The file is deleted as soon as it is read.</span></div>
      )}

      {step.kind === 'result' && step.check.status === 'found' && (
        <div className="shut__found">
          <h3>We found it.</h3>
          <p className="vault__hint">Check this is your camera.</p>
          <div className="shut__card">
            <span className="shut__lab">{shutterCountLabel(step.check.kind)}</span>
            <span className="shut__count">{n(step.check.shutterCount ?? 0)}</span>
            {step.check.previousCount != null && step.check.previousCount !== step.check.shutterCount &&
              <span className="vault__hint">Was {n(step.check.previousCount)} in your Vault</span>}
            <dl>
              <dt>Camera</dt><dd>{step.check.cameraModel ?? '—'} <Tick ok={step.check.modelMatches} /></dd>
              <dt>Serial</dt><dd>{step.check.serialLast4 ? `ends ${step.check.serialLast4}` : 'not in the photo'} <Tick ok={step.check.serialMatches} /></dd>
              {step.check.capturedAt && <><dt>Photo taken</dt><dd>{ago(step.check.capturedAt)}</dd></>}
            </dl>
          </div>
          {!step.check.modelMatches && <p className="shut__warn">The photo says {step.check.cameraModel}; your Vault says {item.modelLabel}. Use it only if this is the same camera.</p>}
          {step.check.kind === 'total' && <p className="vault__hint">Canon counts every shot, electronic shutter included.</p>}
          <p className="vault__hint">It will show as “From a photo” on this camera in your Vault.</p>
          <div className="vault__modal-actions">
            <button className="tg-button" disabled={saving} onClick={again}>Not my camera · choose another file</button>
            <button className="tg-button tg-button--primary" disabled={saving} onClick={() => use(step.check)}>{saving ? 'Saving…' : `Use ${n(step.check.shutterCount ?? 0)}`}</button>
          </div>
        </div>
      )}

      {step.kind === 'result' && step.check.status !== 'found' && (
        <div className="shut__refuse">
          <h3>{TITLES[step.check.status]}</h3>
          <p>{step.check.message}</p>
          {step.check.status === 'not_found' && typeIt}
          <div className="vault__modal-actions">
            <button className="tg-button tg-button--primary" onClick={again}>{step.check.status === 'too_old' ? 'Choose a newer photo' : 'Choose another file'}</button>
          </div>
        </div>
      )}

      {step.kind === 'error' && (
        <div className="shut__refuse">
          <h3>That did not work.</h3>
          <p role="alert">{step.message}</p>
          <div className="vault__modal-actions"><button className="tg-button tg-button--primary" onClick={again}>Choose a file</button></div>
        </div>
      )}
    </Modal>
  )
}

function Tick({ ok }: { ok: boolean | null }) {
  if (ok === true) return <span className="shut__ok" aria-label="matches">✓</span>
  if (ok === false) return <span className="shut__no" aria-label="does not match">!</span>
  return null
}

/** The count on a Vault card: "Total shots 133,035 · from a photo, 31 Jan 2025". */
export function shutterLine(item: VaultItem): string | null {
  if (item.shutterCount == null) return null
  const photo = item.shutterCountSource === 'photo'
  return `${photo ? shutterCountLabel(item.shutterCountKind) : 'Shutter count'} ${n(item.shutterCount)}${photo ? ` · from a photo${item.shutterCountReadAt ? `, ${dateOnly(item.shutterCountReadAt)}` : ''}` : ''}`
}
