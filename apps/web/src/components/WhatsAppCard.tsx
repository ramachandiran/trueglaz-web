import { useEffect, useState } from 'react'
import { api, ApiError, dateOnly, WHATSAPP_CONSENT_TEXT, type WhatsAppStatus } from '@trueglaz/core'
import { useEscape } from './useEscape'
import './WhatsAppCard.css'

/**
 * WhatsApp updates (TG-232): off until the person turns them on, and the number
 * is confirmed with a code sent on WhatsApp itself. Two steps: the number and
 * the agreement, then the code.
 */
export function WhatsAppCard({ status, onChanged }: { status: WhatsAppStatus; onChanged: (s: WhatsAppStatus) => void }) {
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const on = status.status === 'on'

  async function off() {
    setBusy(true); setErr(null)
    try { onChanged(await api.whatsappOff()) } catch (e) { setErr(e instanceof ApiError ? e.message : 'That did not work') } finally { setBusy(false) }
  }

  return (
    <div className={`wacard${on ? ' wacard--on' : ''}`}>
      <span className="wacard__icon" aria-hidden="true">W</span>
      <div className="wacard__text">
        <strong>WhatsApp updates <span className={`wacard__tag${on ? ' is-on' : ''}`}>{on ? 'On' : 'Off'}</span></strong>
        <span className="tg-muted">
          {on ? <>Sent to {status.phoneMasked}{status.confirmedAt ? ` · confirmed with a code on ${dateOnly(status.confirmedAt)}` : ''}</>
            : status.status === 'stopped' ? 'You replied STOP, so these are off. You can turn them back on.'
            : 'Get order, payout and selling updates on WhatsApp too. Off until you turn it on.'}
        </span>
        {err && <span className="wacard__err" role="alert">{err}</span>}
      </div>
      <div className="wacard__act">
        {on ? (
          <>
            <button className="tg-button" onClick={() => setOpen(true)} disabled={busy}>Change number</button>
            <button className="tg-button" onClick={() => void off()} disabled={busy}>{busy ? 'Turning off…' : 'Turn off'}</button>
          </>
        ) : (
          <button className="tg-button tg-button--primary" onClick={() => setOpen(true)}>Turn on WhatsApp</button>
        )}
      </div>
      {open && <WhatsAppDialog status={status} onClose={() => setOpen(false)} onDone={(s) => { setOpen(false); onChanged(s) }} />}
    </div>
  )
}

function WhatsAppDialog({ status, onClose, onDone }: { status: WhatsAppStatus; onClose: () => void; onDone: (s: WhatsAppStatus) => void }) {
  const [step, setStep] = useState<1 | 2>(1)
  const [phone, setPhone] = useState(status.suggestedPhone ?? '')
  const [agree, setAgree] = useState(false)
  const [code, setCode] = useState('')
  const [sent, setSent] = useState<{ to: string; dev: string | null } | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  useEscape(onClose)
  useEffect(() => { setErr(null) }, [step])

  const digits = phone.replace(/\D/g, '').replace(/^91(?=\d{10}$)/, '').replace(/^0(?=\d{10}$)/, '')
  const phoneOk = /^[6-9]\d{9}$/.test(digits)

  async function send() {
    setBusy(true); setErr(null)
    try {
      const r = await api.whatsappStart(digits, agree, 'web')
      setSent({ to: r.sentTo, dev: r.devCode }); setCode(''); setStep(2)
    } catch (e) { setErr(e instanceof ApiError ? e.message : 'We could not send the code. Please try again.') } finally { setBusy(false) }
  }
  async function confirm() {
    setBusy(true); setErr(null)
    try { onDone(await api.whatsappConfirm(code)) }
    catch (e) { setErr(e instanceof ApiError ? e.message : 'That did not work. Please try again.') } finally { setBusy(false) }
  }

  return (
    <div className="wadlg__scrim" role="presentation" onClick={onClose}>
      <div className="wadlg" role="dialog" aria-modal="true" aria-labelledby="wadlg-title" onClick={(e) => e.stopPropagation()}>
        <h2 id="wadlg-title">{step === 1 ? 'Turn on WhatsApp updates' : 'Enter the code'}</h2>
        <p className="tg-muted wadlg__sub">
          {step === 1 ? 'Step 1 of 2 · we confirm the number is yours' : <>Step 2 of 2 · sent on WhatsApp to {sent?.to}</>}
        </p>
        {step === 1 ? (
          <>
            <label className="wadlg__field">
              <span>WhatsApp number</span>
              <span className="wadlg__phone"><span aria-hidden="true">+91</span>
                <input className="tg-input" type="tel" inputMode="numeric" autoComplete="tel-national" autoFocus value={phone}
                  onChange={(e) => setPhone(e.target.value)} aria-describedby="wa-phone-hint" />
              </span>
              <span id="wa-phone-hint" className="tg-muted wadlg__hint">
                {status.suggestedPhone ? 'Filled in from your profile. Change it if you use a different number for WhatsApp.' : '10 digits, the number you use on WhatsApp.'}
              </span>
            </label>
            <label className="wadlg__agree">
              <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} />
              <span>{WHATSAPP_CONSENT_TEXT}</span>
            </label>
            {err && <p className="wadlg__err" role="alert">{err}</p>}
            <div className="wadlg__act">
              <button className="tg-button" onClick={onClose}>Cancel</button>
              <button className="tg-button tg-button--primary" disabled={busy || !phoneOk || !agree} onClick={() => void send()}>
                {busy ? 'Sending…' : 'Send me a code'}
              </button>
            </div>
          </>
        ) : (
          <>
            <label className="wadlg__field">
              <span>6-digit code</span>
              <input className="tg-input wadlg__code" type="text" inputMode="numeric" autoComplete="one-time-code" maxLength={6} autoFocus
                value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} aria-describedby="wa-code-hint" />
              <span id="wa-code-hint" className="tg-muted wadlg__hint">
                Valid for 10 minutes. <button type="button" className="wadlg__link" disabled={busy} onClick={() => void send()}>Send it again</button>
              </span>
            </label>
            {sent?.dev && <p className="wadlg__dev">Development build — your code is <strong>{sent.dev}</strong></p>}
            <p className="tg-muted wadlg__hint">You get a short welcome message so you know it works. We record when and how you agreed.</p>
            {err && <p className="wadlg__err" role="alert">{err}</p>}
            <div className="wadlg__act">
              <button className="tg-button" onClick={() => setStep(1)} disabled={busy}>Back</button>
              <button className="tg-button tg-button--primary" disabled={busy || code.length !== 6} onClick={() => void confirm()}>
                {busy ? 'Checking…' : 'Confirm and turn on'}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  )
}
