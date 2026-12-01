import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { api, ApiError, useApi, useSession, type ContactMessage } from '@trueglaz/core'
import './LegalPages.css'

const TOPICS: { value: ContactMessage['topic']; label: string }[] = [
  { value: 'order', label: 'An order or delivery' },
  { value: 'return', label: 'A return or refund' },
  { value: 'selling', label: 'Selling with TrueGlaz' },
  { value: 'account', label: 'My account' },
  { value: 'other', label: 'Something else' },
]

/**
 * Contact us (TG-222). Public: someone with a question about an order may not
 * be signed in. Who we are and how to reach us come from Admin → Settings →
 * Company, so they are edited in one place and match every invoice.
 */
export function ContactPage() {
  const { session } = useSession()
  const meta = useApi(() => api.meta(), [])
  const s = meta.data?.support
  const [form, setForm] = useState<ContactMessage>({
    name: session?.displayName ?? '', email: session?.email ?? '', topic: 'order', orderNumber: '', message: '', website: '',
  })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [sent, setSent] = useState(false)
  const set = (k: keyof ContactMessage) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }))

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      await api.sendContact({ ...form, orderNumber: form.orderNumber?.trim() || undefined })
      setSent(true)
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not send your message. Please email us instead.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <article className="legal">
      <header className="legal__head">
        <h1>Contact us</h1>
        <p className="legal__lede">
          Questions about an order, a return, selling your gear or your account. Write to us and the team replies by email.
        </p>
      </header>

      <div className="contact">
        <section className="tg-card contact__card" aria-labelledby="contact-reach">
          <h2 id="contact-reach">Reach us directly</h2>
          {meta.loading && !s && <p className="tg-muted">Loading…</p>}
          <dl className="contact__list">
            {s?.email && (<div><dt>Email</dt><dd><a href={`mailto:${s.email}`}>{s.email}</a></dd></div>)}
            {s?.phone && (<div><dt>Phone</dt><dd><a href={`tel:${s.phone.replace(/\s/g, '')}`}>{s.phone}</a></dd></div>)}
            {(s?.legalName || s?.name) && (<div><dt>Company</dt><dd>{s.legalName ?? s.name}</dd></div>)}
            {s?.address && (<div><dt>Registered address</dt><dd>{s.address}</dd></div>)}
            {s?.gstin && (<div><dt>GSTIN</dt><dd className="tg-mono">{s.gstin}</dd></div>)}
          </dl>
          <p className="contact__note">
            Have an order number? Include it and we can find your order straight away.
            For returns and cancellations, the quickest way is from <Link to="/orders">your orders</Link>; see
            our <Link to="/refund-policy">returns and refund policy</Link>.
          </p>
          <p className="contact__note">
            Complaints are handled as described under <Link to="/terms#grievances">Grievances</Link> in our terms.
          </p>
        </section>

        <section className="tg-card contact__card" aria-labelledby="contact-form">
          <h2 id="contact-form">Send us a message</h2>
          {sent ? (
            <div className="contact__sent" role="status">
              <strong>Thank you, your message is on its way.</strong>
              <p>We will reply to {form.email}.</p>
              <button type="button" className="tg-button" onClick={() => { setSent(false); setForm((f) => ({ ...f, message: '', orderNumber: '' })) }}>
                Send another message
              </button>
            </div>
          ) : (
            <form className="contact__form" onSubmit={submit} noValidate>
              <label className="contact__field">
                <span>Your name</span>
                <input className="tg-input" value={form.name} onChange={set('name')} required minLength={2} maxLength={80} autoComplete="name" />
              </label>
              <label className="contact__field">
                <span>Email for our reply</span>
                <input className="tg-input" type="email" value={form.email} onChange={set('email')} required maxLength={120} autoComplete="email" />
              </label>
              <label className="contact__field">
                <span>What it's about</span>
                <select className="tg-select" value={form.topic} onChange={set('topic')}>
                  {TOPICS.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
                </select>
              </label>
              <label className="contact__field">
                <span>Order or item number <small className="tg-muted">(optional)</small></span>
                <input className="tg-input" value={form.orderNumber} onChange={set('orderNumber')} maxLength={40} />
              </label>
              <div className="contact__field contact__field--wide">
                <label htmlFor="contact-message">Message</label>
                <textarea id="contact-message" className="tg-input contact__msg" value={form.message} onChange={set('message')}
                  required minLength={10} maxLength={4000} rows={6} aria-describedby="contact-count" />
                <small id="contact-count" className="tg-muted contact__count">{form.message.length} / 4000 characters</small>
              </div>
              {/* Only bots fill this in: hidden from people and from screen readers. */}
              <label className="contact__trap" aria-hidden="true">
                Website <input tabIndex={-1} autoComplete="off" value={form.website} onChange={set('website')} />
              </label>
              {error && <p className="contact__error" role="alert">{error}</p>}
              <div className="contact__actions">
                <button type="submit" className="tg-button tg-button--primary"
                  disabled={busy || form.name.trim().length < 2 || !form.email.includes('@') || form.message.trim().length < 10}>
                  {busy ? 'Sending…' : 'Send message'}
                </button>
                <span className="tg-muted contact__privacy">We use your details only to answer this message.</span>
              </div>
            </form>
          )}
        </section>
      </div>
    </article>
  )
}
