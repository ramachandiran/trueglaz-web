import { useEffect, useState, type FormEvent } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { api, ApiError, indianMobile, localMobile, useSession, type AuthResult, type PhotographyGenre, type PublicInvite } from '@trueglaz/core'
import { Logo } from '../components/Logo'
import './SignInPage.css'

/** A deliberately loose email shape: enough to catch "notacontact", not a validator. */
const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/
/** A string a person meant as a phone number: digits, maybe a leading +, spaces or dashes. */
function looksLikePhone(value: string): boolean {
  return /^\+?\d[\d\s-]{6,}$/.test(value)
}

/**
 * OTP sign-in.
 *
 * Two steps: ask for a code, then exchange it for a session. The API answers the
 * first step identically whether or not the contact has an account, so this
 * screen must not imply otherwise — "if that address has an account" is
 * deliberate wording, not vagueness.
 */
export function SignInPage() {
  const nav = useNavigate()
  const location = useLocation()
  const { signIn } = useSession()

  const [step, setStep] = useState<'contact' | 'code' | 'details'>('contact')
  const [contact, setContact] = useState('')
  const [code, setCode] = useState('')
  const [devCode, setDevCode] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // When the code stops working, as this browser's Date.now() (TG-97).
  const [deadline, setDeadline] = useState(0)
  const [resendAt, setResendAt] = useState(0)
  const [now, setNow] = useState(() => Date.now())
  const left = Math.max(0, Math.ceil((deadline - now) / 1000))
  const expired = step === 'code' && deadline > 0 && left === 0
  const canResend = resendAt > 0 && now >= resendAt
  useEffect(() => {
    if (step !== 'code') return
    const id = setInterval(() => setNow(Date.now()), 500)
    return () => clearInterval(id)
  }, [step])

  const [firstName, setFirstName] = useState('')
  const [lastName, setLastName] = useState('')
  const [email, setEmail] = useState('')
  const [mobile, setMobile] = useState('')
  const [chosen, setChosen] = useState<string[]>([])
  const [genres, setGenres] = useState<PhotographyGenre[]>([])

  function toggleGenre(code: string) {
    setChosen((prev) => prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code])
  }

  const from = (location.state as { from?: string } | null)?.from ?? '/'

  // A team invite link (TG-133): say whose invite it is and for what, and
  // fill in the address it was sent to - the role only applies to that one.
  const inviteToken = new URLSearchParams(location.search).get('invite')
  const [invite, setInvite] = useState<PublicInvite | null>(null)
  const [inviteError, setInviteError] = useState<string | null>(null)
  useEffect(() => {
    if (!inviteToken) return
    let live = true
    api.teamInvite(inviteToken)
      .then((i) => { if (!live) return; setInvite(i); if (!i.expired && !i.accepted) setContact((c) => c || i.email) })
      .catch((e) => { if (live) setInviteError(e instanceof ApiError ? e.message : 'This invite link could not be read.') })
    return () => { live = false }
  }, [inviteToken])
  // Joining the team, not shopping: the "what do you shoot" question is skipped.
  const teamJoin = !!invite && !invite.expired && !invite.accepted
  const roleName = (r: string) => ({ staff: 'Staff', technician: 'Technician', admin: 'Admin' } as Record<string, string>)[r] ?? r

  // Fetched once, not per render of the step: somebody who mistypes a code
  // three times should not refetch a list that cannot have changed.
  useEffect(() => {
    let live = true
    api.photographyGenres()
      .then((g) => { if (live) setGenres(g) })
      // A failure here loses the dropdown, not the signup: the field still
      // submits whatever is selected, and the server is what validates it.
      .catch(() => {})
    return () => { live = false }
  }, [])

  /** Whichever contact they proved is already known — prefill it, don't ask twice. */
  const provedIsEmail = contact.includes('@')

  async function sendCode(e: FormEvent) {
    e.preventDefault()
    const entered = contact.trim()

    // Phone sign-in has no SMS provider yet: a code would be generated and never
    // arrive, which is indistinguishable from a broken site. Say so here rather
    // than advance to a code screen for a code that cannot come.
    if (!entered.includes('@') && looksLikePhone(entered)) {
      setError('Phone sign-in isn’t available yet — please sign in with your email address.')
      return
    }
    // Neither an email nor a phone: there is nowhere to send a code. Catch it
    // here instead of showing a "code is on its way" screen for an address that
    // can never receive one.
    if (!EMAIL_RE.test(entered)) {
      setError('Enter a valid email address.')
      return
    }

    setBusy(true)
    setError(null)
    try {
      const res = await api.requestCode(entered)
      startCode(res)
      setStep('code')
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not send a code')
    } finally {
      setBusy(false)
    }
  }

  function startCode(res: { devCode: string | null; expiresAt: string; expiresInSeconds?: number; resendInSeconds?: number }) {
    const secs = res.expiresInSeconds ?? Math.max(1, Math.round((Date.parse(res.expiresAt) - Date.now()) / 1000))
    setDevCode(res.devCode)
    setDeadline(Date.now() + secs * 1000)
    setResendAt(Date.now() + (res.resendInSeconds ?? 60) * 1000)
    setNow(Date.now())
    setCode('')
  }

  async function resend() {
    setBusy(true)
    setError(null)
    try {
      startCode(await api.requestCode(contact.trim()))
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not send a code')
    } finally {
      setBusy(false)
    }
  }

  /**
   * Turns either ending of an auth call into a session, or says it was a signup.
   *
   * Returns true when the caller should stop and ask for a name.
   */
  async function land(res: AuthResult): Promise<boolean> {
    if (res.newUser || !res.token || !res.user) {
      // Carry the contact they just proved into the form rather than making
      // them type it a second time, and never into the other field: the one
      // thing we know is which kind it is.
      const proved = contact.trim().toLowerCase()
      if (proved.includes('@')) setEmail(proved); else setMobile(proved)
      setStep('details')
      return true
    }
    await signIn({
      token: res.token,
      expiresAt: res.expiresAt!,
      userId: res.user.userId,
      displayName: res.user.displayName,
      email: res.user.email,
      roles: res.user.roles,
      sellerActivatedAt: res.user.sellerActivatedAt,
    })
    // Signing in during the 30 days cancelled a deletion (TG-125): show them where it says so.
    if (res.deletionCancelled) { nav('/profile?deletion=cancelled#your-data', { replace: true }); return false }
    nav(res.user.sellerActivatedAt ? '/' : from, { replace: true })
    return false
  }

  async function verify(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      await land(await api.verifyCode(contact.trim(), code.trim()))
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not sign in')
    } finally {
      setBusy(false)
    }
  }

  /**
   * The second half of a signup. It sends the same code again, because the
   * server deliberately did not spend it on the verify — that code is still the
   * only proof this person can read that inbox.
   */
  async function createAccount(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      await land(await api.signUp(contact.trim(), code.trim(), {
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        email: email.trim().toLowerCase(),
        mobile: provedIsEmail ? (indianMobile(mobile) ?? mobile.trim()) : mobile.trim(),
        photographyGenres: chosen,
      }))
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not create your account')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="signin">
      <div className="signin__content">
        <section className="signin__details" aria-label="Why TrueGlaz">
          <p className="signin__eyebrow">Built for trust</p>
          <h1 className="signin__headline">TrueGlaz makes buying and selling used gear clear, safe, and worth the next round.</h1>
          <p className="signin__lede">
            We bring together grading, disclosure, and accountability so both sides know exactly what they are getting before the deal closes.
          </p>

          <div className="signin__feature-grid">
            <article className="signin__feature">
              <span className="signin__feature-index">01</span>
              <h2>How trust works</h2>
              <p>Every unit is inspected and described with visible condition notes so your confidence is earned before checkout.</p>
            </article>
            <article className="signin__feature">
              <span className="signin__feature-index">02</span>
              <h2>Verified disclosure</h2>
              <p>Defects, wear, and finish details are surfaced early, which keeps the market honest and the process transparent.</p>
            </article>
            <article className="signin__feature">
              <span className="signin__feature-index">03</span>
              <h2>Safer transactions</h2>
              <p>From inspection to final handoff, the flow is designed to reduce surprises and protect both buyers and sellers.</p>
            </article>
          </div>

          <div className="signin__proofs">
            <div>
              <strong>Grade-first</strong>
              <span>Every item is reviewed before it reaches the market.</span>
            </div>
            <div>
              <strong>Clear by default</strong>
              <span>Honest condition notes and no hidden surprises.</span>
            </div>
            <div>
              <strong>Built for repeat trust</strong>
              <span>Fast, accountable handoffs keep buyers returning.</span>
            </div>
          </div>
        </section>

        <div className="signin__card tg-card">
          <Logo className="signin__logo signin__logo--card" />
          <h2 className="signin__title">
            {step === 'details' ? 'Create your account' : 'Sign in'}
          </h2>

          {inviteToken && step === 'contact' && (invite || inviteError) && (
            <div className={`signin__invite${invite && !invite.expired && !invite.accepted ? '' : ' signin__invite--off'}`} role="status">
              {inviteError ? inviteError
                : invite!.accepted ? <>This invite has already been used. Sign in with <b>{invite!.email}</b> to reach the console.</>
                : invite!.expired ? <>This invite has expired. Ask {invite!.invitedByName ?? 'the admin who invited you'} to send it again.</>
                : <><b>{invite!.invitedByName ?? 'An admin'}</b> invited you to the TrueGlaz team as <b>{roleName(invite!.role)}</b>. Sign in with <b>{invite!.email}</b>; new here, and we&apos;ll create your account after the code.</>}
            </div>
          )}
          {step === 'contact' ? (
            <form onSubmit={sendCode} className="signin__form">
              <p className="tg-muted signin__blurb">
                We'll send a one-time code to your email or phone. The same code
                signs you in or creates your account — there is nothing else to
                remember.
              </p>
              <label className="signin__label" htmlFor="contact">Email or phone</label>
              <input
                id="contact"
                className="tg-input"
                type="text"
                autoComplete="username"
                autoFocus
                required
                value={contact}
                onChange={(e) => setContact(e.target.value)}
                aria-describedby="contact-hint"
              />
              <p id="contact-hint" className="tg-muted signin__hint">Your email address, or your 10-digit mobile number.</p>
              <button className="tg-button tg-button--primary signin__submit" disabled={busy || !contact.trim()}>
                {busy ? 'Sending…' : 'Send code'}
              </button>
              <p className="tg-muted signin__newuser">
                New to TrueGlaz? Enter your email above — we'll create your account after the code.
              </p>
            </form>
          ) : step === 'code' ? (
            <form onSubmit={verify} className="signin__form">
              <p className="tg-muted signin__blurb">
                A code is on its way to <strong>{contact}</strong>. New here? The same
                code signs you up.
              </p>
              <label className="signin__label" htmlFor="code">Code</label>
              <input
                id="code"
                className="tg-input signin__code"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                autoFocus
                required
                disabled={expired}
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
                aria-describedby="code-hint"
              />
              <p id="code-hint" className="tg-muted signin__hint">The 6 digits we sent you.</p>

              {devCode && (
                // Only ever present when the API runs with EXPOSE_DEV_CODE on.
                <p className="signin__dev">
                  Development build — your code is <strong>{devCode}</strong>
                </p>
              )}

              <p className={`signin__timer${expired ? ' signin__timer--out' : ''}`} aria-live={expired || left <= 10 ? 'polite' : 'off'}>
                {expired
                  ? <>Code expired. <button type="button" className="signin__resend" onClick={resend} disabled={busy}>{busy ? 'Sending…' : 'Resend code'}</button></>
                  : <>
                      Code expires in <strong>{Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')}</strong>
                      {canResend && <> · <button type="button" className="signin__resend" onClick={resend} disabled={busy}>Resend code</button></>}
                    </>}
              </p>

              {!expired && (
                <button className="tg-button tg-button--primary signin__submit" disabled={busy || code.length < 4}>
                  {busy ? 'Checking…' : 'Continue'}
                </button>
              )}
              <button
                type="button"
                className="tg-button signin__submit"
                onClick={() => { setStep('contact'); setCode(''); setError(null) }}
              >
                Use a different email
              </button>
            </form>
          ) : (
            <form onSubmit={createAccount} className="signin__form">
              <p className="tg-muted signin__blurb">
                <strong>{contact}</strong> is confirmed and there is no account on it
                yet. A few details and you are in.
              </p>

              <div className="signin__row">
                <div className="signin__field">
                  <label className="signin__label" htmlFor="first-name">First name</label>
                  <input
                    id="first-name"
                    className="tg-input"
                    type="text"
                    autoComplete="given-name"
                    autoFocus
                    required
                    maxLength={80}
                    value={firstName}
                    onChange={(e) => setFirstName(e.target.value)}
                    aria-describedby="name-hint"
                  />
                </div>
                <div className="signin__field">
                  <label className="signin__label" htmlFor="last-name">Last name</label>
                  <input
                    id="last-name"
                    className="tg-input"
                    type="text"
                    autoComplete="family-name"
                    required
                    maxLength={80}
                    value={lastName}
                    onChange={(e) => setLastName(e.target.value)}
                    aria-describedby="name-hint"
                  />
                </div>
              </div>
              <p id="name-hint" className="tg-muted signin__hint">As on your ID, if you plan to sell.</p>

              <label className="signin__label" htmlFor="email">
                Email
                {provedIsEmail && <span className="signin__proved">confirmed</span>}
              </label>
              <input
                id="email"
                className="tg-input"
                type="email"
                autoComplete="email"
                required
                /* The one they just proved is not editable here. Changing it
                   would leave the code they spent pointing at an address that
                   is no longer on the form, and the server refuses that. */
                readOnly={provedIsEmail}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                aria-describedby={provedIsEmail ? undefined : 'email-hint'}
              />
              {!provedIsEmail && <p id="email-hint" className="tg-muted signin__hint">For order updates and receipts.</p>}

              <label className="signin__label" htmlFor="mobile">
                Mobile
                {!provedIsEmail && <span className="signin__proved">confirmed</span>}
              </label>
              {provedIsEmail ? (
                // +91 is fixed (TG-109): people type the ten digits they know.
                <div className="signin__phone">
                  <span className="signin__cc" aria-hidden="true">+91</span>
                  <input
                    id="mobile"
                    className="tg-input"
                    type="tel"
                    inputMode="numeric"
                    autoComplete="tel-national"
                    required
                    aria-label="Mobile number, after +91"
                    aria-describedby="mobile-hint"
                    value={localMobile(mobile)}
                    onChange={(e) => setMobile(localMobile(e.target.value))}
                    maxLength={10}
                  />
                </div>
              ) : (
                <input id="mobile" className="tg-input" type="tel" readOnly value={mobile} />
              )}
              <p id="mobile-hint" className="tg-muted signin__hint">
                {provedIsEmail
                  ? '10 digits. We use your mobile for delivery updates. You will confirm it later, from your profile.'
                  : 'We send order confirmations and invoices to your email. You will confirm it later, from your profile.'}
              </p>

              {/* A group, not a list of inputs: without the fieldset and legend a
                  screen reader reads eleven unrelated checkboxes and never says
                  what the question was. */}
              {!teamJoin && <>
              <fieldset className="signin__genres">
                <legend className="signin__label">
                  What do you shoot?
                  <span className="signin__legend-hint">pick as many as apply</span>
                </legend>
                <div className="signin__genre-grid">
                  {genres.map((g) => (
                    <label
                      key={g.code}
                      className={`signin__genre${chosen.includes(g.code) ? ' signin__genre--on' : ''}`}
                    >
                      <input
                        type="checkbox"
                        className="signin__genre-box"
                        checked={chosen.includes(g.code)}
                        onChange={() => toggleGenre(g.code)}
                      />
                      <span>{g.label}</span>
                    </label>
                  ))}
                </div>
              </fieldset>
              <p className="tg-muted signin__hint">
                It decides what we show you first, and what we go looking for when
                somebody asks what to buy next.
              </p>
              </>}

              <button
                className="tg-button tg-button--primary signin__submit"
                disabled={
                  busy || !firstName.trim() || !lastName.trim() ||
                  !email.trim() || !mobile.trim() || (chosen.length === 0 && !teamJoin)
                }
              >
                {busy ? 'Creating…' : 'Create account'}
              </button>
              <button
                type="button"
                className="tg-button tg-button--subtle"
                onClick={() => {
                  setStep('contact'); setCode(''); setError(null)
                  setFirstName(''); setLastName(''); setEmail(''); setMobile(''); setChosen([])
                }}
              >
                Use a different address
              </button>
            </form>
          )}

          {error && <p className="signin__error" role="alert">{error}</p>}
        </div>
      </div>
    </div>
  )
}
