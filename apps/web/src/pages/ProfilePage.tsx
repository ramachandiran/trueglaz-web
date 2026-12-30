import { ConfirmDialog, useConfirm } from '../components/ConfirmDialog'
import { useEffect, useRef, useState } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import {
  addressProblem, api, ApiError, dateOnly, dateTime, INDIAN_STATES, isOps, payoutProblem, panStatusLabel, useApi, useSession, type PanView,
  type Address, type CodeSent, type Profile, type SellerRequestView, type SessionInfo,
} from '@trueglaz/core'
import { KycPanel } from '../components/KycPanel'
import { PanStep } from '../components/PanStep'
import { NotificationsPanel } from '../components/NotificationsPanel'
import { NotificationChoices } from '../components/NotificationChoices'
import { AccountData } from '../components/AccountData'
import { Reveal, maskPhone, maskIp } from '../components/Reveal'
import { ErrorNote, Loading } from '../components/ui'
import './ProfilePage.css'

type SectionKey = 'overview' | 'details' | 'addresses' | 'security' | 'identity' | 'pan' | 'bank'
  | 'notifications' | 'notification-choices' | 'your-data'
const SECTIONS: SectionKey[] = ['overview', 'details', 'addresses', 'security', 'identity', 'pan', 'bank', 'notifications', 'notification-choices', 'your-data']

/**
 * Everything a person owns about themselves (TG-231): a menu on the left, an
 * overview first, and one section open at a time rather than one very long
 * page. Links like /profile#pan open that section. On a phone the menu is its
 * own screen and each section has a way back to it, as in the app.
 */
export function ProfilePage() {
  const { session } = useSession()
  const profile = useApi(() => api.profile(), [])
  const kyc = useApi(() => api.myKyc(), [])
  // TG-226: the PAN lives in the profile too, for sellers and people becoming one.
  const pan = useApi(() => api.pan(), [])
  const requests = useApi(() => (session ? api.mySellerRequests() : Promise.resolve([])), [session?.userId])
  const showPan = (pan.data?.status ?? 'none') !== 'none' || (kyc.data?.status ?? 'not_started') !== 'not_started'
  const { hash } = useLocation()
  // Friendly/legacy deep links map to the real section keys, so /profile#payments
  // and /profile#data land on the right place instead of falling back to the
  // overview (TG P2 #13).
  const HASH_ALIASES: Record<string, SectionKey> = {
    payments: 'bank', payouts: 'bank', payout: 'bank',
    data: 'your-data', 'my-data': 'your-data',
    notifications_settings: 'notification-choices', 'notification-settings': 'notification-choices',
  }
  const raw = hash.slice(1)
  const key = (HASH_ALIASES[raw] ?? raw) as SectionKey
  const active: SectionKey = SECTIONS.includes(key) ? key : 'overview'
  const top = useRef<HTMLDivElement>(null)

  // Opening a section shows it from its top, not wherever the last one was scrolled to.
  useEffect(() => {
    if (!hash || !profile.data) return
    top.current?.scrollIntoView({ block: 'start' })
  }, [hash, profile.data])

  // Only the first load takes over the page. Reloading after a save must not
  // unmount the section that just saved — that throws away its "Saved" note and
  // flashes a spinner over work the person can see succeeded.
  if (profile.loading && !profile.data) return <Loading label="Loading your account" />
  if (profile.error && !profile.data) return <ErrorNote error={profile.error} onRetry={profile.reload} />
  if (!profile.data) return null

  const me = profile.data
  // Staff, admin and technicians read their notifications in the console (TG-259), not here.
  const consoleUser = isOps(session)
  if (consoleUser && key === 'notifications') return <Navigate to="/admin/notifications" replace />
  const open = requests.data ?? []
  const seller = !!me.sellerActivatedAt || showPan
  const kycTone = kyc.data?.status === 'verified' ? 'good' : kyc.data?.status === 'not_started' || !kyc.data ? 'none' : 'warn'
  const panTone = !pan.data || pan.data.status === 'none' ? 'warn' : pan.data.status === 'verified' ? 'good' : 'warn'
  const bankTone = !me.payoutAccount ? 'warn' : me.payoutAccount.verificationState === 'verified' ? 'good' : 'warn'
  const asked = (k: string) => open.some((r) => r.kind === k)

  const item = (k: SectionKey, label: string, mark?: React.ReactNode) => (
    <li key={k}>
      <a href={`#${k}`} className={`pnav__item${active === k ? ' is-on' : ''}`} aria-current={active === k ? 'page' : undefined}>
        <span>{label}</span>{mark}
      </a>
    </li>
  )
  const tick = <span className="pnav__ok" aria-label="done">✓</span>
  const dot = (label: string) => <span className="pnav__dot" aria-label={label} />
  const count = (n: number) => n > 0 ? <span className="pnav__count" aria-label={`${n} unread`}>{n > 99 ? '99+' : n}</span> : null
  const mark = (tone: string, isAsked: boolean) => isAsked || tone === 'warn' ? dot('needs you') : tone === 'good' ? tick : undefined

  return (
    <div className={`profile pro${active === 'overview' && !hash ? ' pro--home' : ''}`} ref={top}>
      <nav className="pnav" aria-label="Your account">
        <div className="pnav__me">
          <span className="pnav__av" aria-hidden="true">{initials(me.displayName)}</span>
          <div><strong>{me.displayName}</strong>{me.memberSince && <span className="tg-muted">Member since {monthYear(me.memberSince)}</span>}</div>
        </div>
        <ul>
          {item('overview', 'Overview')}
          <li className="pnav__group">Account</li>
          {item('details', 'Personal details')}
          {item('addresses', 'Addresses', me.addressCount > 0 ? <span className="pnav__count pnav__count--quiet">{me.addressCount}</span> : undefined)}
          {item('security', 'Sign-in & security')}
          {seller && <>
            <li className="pnav__group">Selling</li>
            {item('identity', 'Identity check', mark(kycTone, asked('kyc')))}
            {showPan && item('pan', 'PAN card', mark(panTone, asked('pan')))}
            {item('bank', 'Payout account', mark(bankTone, asked('payout_account')))}
          </>}
          <li className="pnav__group">Updates</li>
          {!consoleUser && item('notifications', 'Notifications', count(me.unreadNotifications))}
          {item('notification-choices', 'Notification settings')}
          <li className="pnav__group">Privacy</li>
          {item('your-data', 'Your data')}
          {!seller && <>
            <li className="pnav__group">Selling</li>
            {item('identity', 'Start selling')}
          </>}
        </ul>
      </nav>

      <div className="pro__main">
        {hash && <Link to="/profile" className="pro__back">← Your account</Link>}
        {active !== 'overview' && <h1 className="tg-visually-hidden">Your account</h1>}
        {active === 'overview' && (
          <Overview me={me} seller={seller} requests={open} kycStatus={kyc.data?.status ?? 'not_started'} kycLabel={kycLine(kyc.data)}
            pan={pan.data ?? null} showPan={showPan} />
        )}
        {active === 'notifications' && <NotificationsPanel onChanged={profile.reload} />}
        {active === 'notification-choices' && <NotificationChoices />}
        {active === 'details' && <PersonalDetails me={me} onSaved={profile.reload} />}
        {active === 'addresses' && <Addresses />}
        {active === 'bank' && <>
          <RequestNote requests={open} kind="payout_account" />
          <BankDetails me={me} onSaved={() => { profile.reload(); requests.reload() }} />
        </>}
        {active === 'identity' && (
          <section className="tg-card profile__section" id="identity">
            <h2 className="profile__section-title">Identity check</h2>
            <p className="tg-muted profile__blurb">
              Required before you can consign anything. We keep only the last four digits
              of whatever document you show us.
            </p>
            <KycPanel kyc={kyc} onChanged={() => { profile.reload(); requests.reload() }} />
          </section>
        )}
        {active === 'pan' && (showPan
          ? <PanSection pan={pan} defaultName={kyc.data?.legalName ?? null} />
          : <section className="tg-card profile__section"><h2 className="profile__section-title">PAN card</h2>
              <p className="tg-muted">You add your PAN once your identity check has started. <a href="#identity">Start the identity check</a>.</p></section>)}
        {active === 'security' && <Security me={me} onChanged={profile.reload} />}
        {active === 'your-data' && <AccountData />}
      </div>
    </div>
  )
}

function initials(name: string): string {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join('') || '?'
}
function monthYear(iso: string): string {
  return new Date(iso).toLocaleDateString('en-IN', { month: 'short', year: 'numeric' })
}
function kycLine(k: { status: string; idType?: string | null; idLast4?: string | null; expiresAt?: string | null } | null | undefined): string {
  if (!k || k.status === 'not_started') return 'Not started'
  const doc = k.idType ? `${k.idType === 'aadhaar' ? 'Aadhaar' : k.idType.toUpperCase()} ending ${k.idLast4 ?? '····'}` : ''
  if (k.status === 'verified') return [doc, k.expiresAt ? `valid to ${dateOnly(k.expiresAt)}` : ''].filter(Boolean).join(' · ')
  if (k.status === 'in_review') return 'Being reviewed by our team'
  if (k.status === 'expired') return 'Expired. Please do it again.'
  return 'Needs doing again'
}

const REQUEST_HEADING: Record<string, string> = {
  pan: 'Please upload your PAN card again', kyc: 'Please redo your identity check', payout_account: 'Please update your payout account',
}
const REQUEST_LINK: Record<string, string> = { pan: '#pan', kyc: '#identity', payout_account: '#bank' }

/** What our team asked for in this section, at its top (TG-230). */
function RequestNote({ requests, kind }: { requests: SellerRequestView[]; kind: string }) {
  const r = requests.find((x) => x.kind === kind)
  if (!r) return null
  return (
    <div className="panprof__ask" role="alert">
      <strong>{REQUEST_HEADING[kind]}</strong>
      <p>Our team said: “{r.message}” {r.kind === 'pan' ? 'Until then you cannot send in items or accept a price, and payouts wait.' : 'Payouts wait until then.'}</p>
    </div>
  )
}

/* -- Overview (TG-231) ------------------------------------------------------- */

function greeting(): string {
  const h = new Date().getHours()
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'
}

function Overview({ me, seller, requests, kycStatus, kycLabel, pan, showPan }: {
  me: Profile; seller: boolean; requests: SellerRequestView[]; kycStatus: string; kycLabel: string; pan: PanView | null; showPan: boolean
}) {
  const orders = useApi(() => api.myOrders(), [])
  const home = useApi(() => (seller ? api.sellerHome() : Promise.resolve(null)), [seller])
  const items = useApi(() => (seller ? api.myItems() : Promise.resolve(null)), [seller])
  const vault = useApi(() => api.vault(), [])
  const notes = useApi(() => api.notifications(), [])
  const { session } = useSession()

  const live = (orders.data ?? []).filter((o) => ['pending_payment', 'paid', 'dispatched', 'delivered'].includes(o.state)).length
  const listed = (items.data ?? []).filter((i) => i.currentState === 'LISTED').length
  const money = home.data?.money

  // What is waiting on them, most important first: staff requests, then checks.
  const needs: { text: string; href: string; cta: string }[] = [
    ...requests.map((r) => ({ text: `${REQUEST_HEADING[r.kind]}. ${r.message}`, href: REQUEST_LINK[r.kind], cta: 'Open' })),
    ...(seller && !requests.some((r) => r.kind === 'pan') && pan?.status === 'submitted'
      ? [{ text: 'Our team is checking your PAN card. Payouts wait until it is approved, usually within a working day.', href: '#pan', cta: 'View PAN' }] : []),
    ...(seller && showPan && (pan?.status ?? 'none') === 'none'
      ? [{ text: 'Add your PAN card. We report tax on your sales against it, and payouts wait until it is added.', href: '#pan', cta: 'Add PAN' }] : []),
    ...(seller && !me.payoutAccount ? [{ text: 'Add where we should send your money.', href: '#bank', cta: 'Add account' }] : []),
  ]

  return (
    <div className="ov">
      <section className="ov__banner" aria-labelledby="ov-name">
        <div>
          <span className="ov__hi">{greeting()}</span>
          <h1 id="ov-name" className="ov__name">{me.displayName}</h1>
          <span className="ov__contact">
            {me.email || (!me.phone && 'No contact on file')}
            {me.email && me.phone && ' · '}
            {me.phone && <Reveal value={me.phone} masked={maskPhone(me.phone)} what="phone number" />}
          </span>
        </div>
        <a href="#details" className="tg-button ov__edit">Edit details</a>
      </section>

      {needs.length > 0 && (
        <ul className="ov__needs" aria-label="Needs you">
          {needs.map((n) => (
            <li key={n.text}><span><strong>Needs you:</strong> {n.text}</span><a href={n.href} className="tg-button">{n.cta}</a></li>
          ))}
        </ul>
      )}

      <div className="ov__stats">
        <Link to="/orders" className="ov__stat"><span className="tg-muted">Orders</span><b>{orders.data ? orders.data.length : '–'}</b><small className="tg-muted">{live ? `${live} on the way` : 'None on the way'}</small></Link>
        {seller ? (
          <>
            <Link to="/sell/manage" className="ov__stat"><span className="tg-muted">Selling</span><b>{items.data ? `${listed} listed` : '–'}</b><small className="tg-muted">{money ? `${money.soldCount} sold so far` : ' '}</small></Link>
            <Link to="/sell/manage" className="ov__stat"><span className="tg-muted">Paid out to you</span><b>{money ? fmt(money.paidOutMinor) : '–'}</b><small className="tg-muted">{money && money.owedMinor > 0 ? `${fmt(money.owedMinor)} on its way` : 'Nothing waiting'}</small></Link>
          </>
        ) : (
          <Link to="/sell" className="ov__stat"><span className="tg-muted">Selling</span><b>Start</b><small className="tg-muted">We inspect, price and sell it</small></Link>
        )}
        <Link to="/vault" className="ov__stat"><span className="tg-muted">Gear Vault</span><b>{vault.data ? (vault.data.length ? `${vault.data.length} ${vault.data.length === 1 ? 'item' : 'items'}` : 'Empty') : '–'}</b><small className="tg-muted"> </small></Link>
      </div>

      {seller && (
        <section aria-labelledby="ov-checks">
          <div className="ov__head"><h2 id="ov-checks">Selling checks</h2><span className="tg-muted">Needed to get paid</span></div>
          <div className="ov__checks">
            <Check title="Identity check" href="#identity" asked={requests.some((r) => r.kind === 'kyc')}
              tone={kycStatus === 'verified' ? 'good' : 'warn'} status={kycStatus === 'verified' ? 'Verified' : kycStatus === 'in_review' ? 'Being reviewed' : 'Needs you'}
              line={kycLabel} />
            {showPan && <Check title="PAN card" href="#pan" asked={requests.some((r) => r.kind === 'pan')}
              tone={pan?.status === 'verified' ? 'good' : 'warn'} status={panStatusLabel(pan?.status ?? 'none').text}
              line={pan?.masked ? `${pan.masked}${pan.submittedAt ? ` · added ${dateOnly(pan.submittedAt)}` : ''}` : 'Not added'} cta={pan?.status === 'none' ? 'Add PAN' : 'Update PAN'} />}
            <Check title="Payout account" href="#bank" asked={requests.some((r) => r.kind === 'payout_account')}
              tone={me.payoutAccount?.verificationState === 'verified' ? 'good' : 'warn'}
              status={!me.payoutAccount ? 'Not added' : me.payoutAccount.verificationState === 'verified' ? 'Verified' : me.payoutAccount.verificationState === 'pending' ? 'Being checked' : 'Not accepted'}
              line={me.payoutAccount ? (me.payoutAccount.method === 'upi' ? `UPI · ${me.payoutAccount.upiVpa ?? ''}` : `Bank ··${me.payoutAccount.accountLast4 ?? ''}`) : 'Where we send your money'}
              cta={me.payoutAccount ? 'Change' : 'Add account'} />
          </div>
        </section>
      )}

      <div className="ov__pair">
        <section aria-labelledby="ov-updates">
          <div className="ov__head"><h2 id="ov-updates">Latest updates</h2>{isOps(session) ? <Link to="/admin/notifications">All notifications</Link> : <a href="#notifications">All notifications</a>}</div>
          <ul className="ov__list">
            {(notes.data?.items ?? []).slice(0, 4).map((n) => (
              <li key={n.id}>
                {n.link ? <Link to={n.link}>{!n.readAt && <span className="pnav__dot" aria-label="unread" />}{n.title}</Link>
                  : <span>{!n.readAt && <span className="pnav__dot" aria-label="unread" />}{n.title}</span>}
                <span className="tg-muted">{n.at ? dateOnly(n.at) : ''}</span>
              </li>
            ))}
            {notes.data && notes.data.items.length === 0 && <li><span className="tg-muted">Nothing yet. We tell you here when something happens.</span></li>}
          </ul>
        </section>
        <section aria-labelledby="ov-account">
          <div className="ov__head"><h2 id="ov-account">Account</h2></div>
          <ul className="ov__list">
            <li><a href="#addresses">Addresses</a><span className="tg-muted">{me.addressCount ? `${me.addressCount} saved` : 'None yet'} ›</span></li>
            <li><a href="#security">Sign-in &amp; security</a><span className="tg-muted">Devices ›</span></li>
            <li><a href="#notification-choices">Notification settings</a><span className="tg-muted">Push, email ›</span></li>
            <li><a href="#your-data">Your data</a><span className="tg-muted">Download, delete ›</span></li>
          </ul>
        </section>
      </div>
    </div>
  )
}

function fmt(minor: number): string { return `₹${Math.round(minor / 100).toLocaleString('en-IN')}` }

function Check({ title, href, tone, status, line, cta, asked }: {
  title: string; href: string; tone: 'good' | 'warn'; status: string; line: string; cta?: string; asked: boolean
}) {
  return (
    <a href={href} className={`ov__check${tone === 'warn' || asked ? ' is-warn' : ''}`}>
      <span className={`panprof__chip panprof__chip--${asked ? 'warn' : tone}`}>{asked ? 'Our team asked' : status}</span>
      <strong>{title}</strong>
      <span className="tg-muted">{line}</span>
      {cta && <u>{cta}</u>}
    </a>
  )
}

/* -- PAN card (TG-226) -------------------------------------------------------- */

/**
 * The seller's PAN: its status, what staff asked for if they asked, and a way
 * to update it. Every update goes back to our team, and payouts wait for it.
 */
function PanSection({ pan, defaultName }: { pan: ReturnType<typeof useApi<PanView>>; defaultName: string | null }) {
  const [editing, setEditing] = useState(false)
  const v = pan.data
  if (!v) return null
  const label = panStatusLabel(v.status)
  const needs = v.status === 'none' || v.status === 'rejected'
  return (
    <section className="tg-card profile__section" id="pan">
      <div className="panprof__head">
        <h2 className="profile__section-title">PAN card</h2>
        <span className={`panprof__chip panprof__chip--${label.tone}`}>{label.text}</span>
      </div>
      {v.status === 'rejected' && (
        <div className="panprof__ask" role="alert">
          <strong>Please upload your PAN card again</strong>
          {v.rejectedReason && <p>Our team said: “{v.rejectedReason}”</p>}
          <p>Until then you cannot send in items or accept a price, and payouts wait.</p>
        </div>
      )}
      {v.status !== 'none' && (
        <dl className="panprof__facts">
          <div><dt>PAN</dt><dd className="span__full">{v.masked}</dd></div>
          <div><dt>Name on the card</dt><dd>{v.nameOnPan ?? '—'}</dd></div>
          <div><dt>Added</dt><dd>{v.submittedAt ? dateOnly(v.submittedAt) : '—'}</dd></div>
          <div><dt>Payouts</dt><dd>{v.status === 'verified' ? 'Released as normal' : v.status === 'submitted' ? 'Waiting for our check' : 'Waiting for your PAN'}</dd></div>
        </dl>
      )}
      {v.status === 'none' && <p className="tg-muted profile__blurb">We report tax on what you earn from sales against your PAN. Payouts wait until you add it.</p>}
      {!editing ? (
        <>
          <button className={`tg-button${needs ? ' tg-button--primary' : ''}`} onClick={() => setEditing(true)}>
            {v.status === 'rejected' ? 'Upload again' : v.status === 'none' ? 'Add PAN card' : 'Update PAN'}
          </button>
          {v.status === 'verified' && (
            <p className="tg-muted profile__blurb">Changing it sends the new PAN to our team. Payouts wait until they check it, usually within a working day.</p>
          )}
        </>
      ) : (
        <PanStep current={v} defaultName={v.nameOnPan ?? defaultName} onSaved={() => { setEditing(false); pan.reload() }} onCancel={() => setEditing(false)} />
      )}
    </section>
  )
}

/* -- refer & earn ----------------------------------------------------------- */

/* -- personal details ------------------------------------------------------ */

function PersonalDetails({ me, onSaved }: { me: Profile; onSaved: () => void }) {
  const [name, setName] = useState(me.displayName)
  const [mobile, setMobile] = useState(phoneForField(me.phone))
  const [busy, setBusy] = useState(false)
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [phoneError, setPhoneError] = useState<string | null>(null)
  const { refresh } = useSession()
  const meta = useApi(() => api.meta(), [])
  const support = meta.data?.support?.email

  const nameChanged = name.trim() !== me.displayName.trim()
  const phoneChanged = mobile.replace(/\s/g, '') !== phoneForField(me.phone).replace(/\s/g, '')
  const foreign = mobile.trim().startsWith('+')

  async function save() {
    const m = mobile.replace(/[\s-]/g, '')
    if (phoneChanged && !(foreign ? /^\+[1-9]\d{7,14}$/.test(m) : /^[6-9]\d{9}$/.test(m))) {
      setPhoneError(foreign ? 'Enter the number with its country code, like +44 7911 123456.' : 'Enter a 10-digit mobile number.')
      return
    }
    setBusy(true); setError(null); setPhoneError(null); setSaved(false)
    try {
      if (nameChanged) {
        await api.updateProfile(name.trim())
        // The header shows this name, so it has to change there too.
        await refresh()
      }
      if (phoneChanged) {
        try { await api.updatePhone(m) } catch (e) { setPhoneError(e instanceof ApiError ? e.message : 'Could not save that number'); return }
      }
      setSaved(true)
      onSaved()
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not save that')
    } finally { setBusy(false) }
  }

  return (
    <section className="tg-card profile__section" id="details">
      <h2 className="profile__section-title">Personal details</h2>

      <div className="profile__grid">
        <label className="profile__field">
          <span className="profile__label">Name</span>
          <input className="tg-input" value={name} autoComplete="name" onChange={(e) => { setName(e.target.value); setSaved(false) }} />
          <span className="tg-muted profile__hint">Shown on your orders and to our team.</span>
        </label>

        {/* Saved straight away, no code (TG-178). */}
        <label className="profile__field">
          <span className="profile__label">Mobile number</span>
          <span className="profile__contact-input">
            {!foreign && <span className="profile__prefix" aria-hidden="true">+91</span>}
            <input className="tg-input" value={mobile} type="tel" inputMode="tel" autoComplete={foreign ? 'tel' : 'tel-national'}
              placeholder="98765 43210" aria-label={foreign ? 'Mobile number' : 'Mobile number, after +91'}
              aria-invalid={!!phoneError} aria-describedby="mobile-hint"
              onChange={(e) => { setMobile(e.target.value); setSaved(false); setPhoneError(null) }} />
          </span>
          <span id="mobile-hint" className={phoneError ? 'profile__error' : 'tg-muted profile__hint'} role={phoneError ? 'alert' : undefined}>
            {phoneError ?? 'For order and delivery updates by SMS.'}
          </span>
        </label>

        {/* The email signs you in, so it is not changed here (TG-179). */}
        <div className="profile__field">
          <span className="profile__label">Sign-in email</span>
          <p className="profile__value profile__locked">{me.email ?? <span className="tg-muted">Not set</span>}</p>
          <span className="tg-muted profile__hint">
            This is how you sign in, so it cannot be changed here. To change it, write to{' '}
            {support ? <a href={`mailto:${support}?subject=Change%20my%20sign-in%20email`}>{support}</a> : 'our support team'}.
          </span>
        </div>
      </div>

      <div className="profile__actions">
        <button className="tg-button tg-button--primary" disabled={busy || (!nameChanged && !phoneChanged) || name.trim().length < 2} onClick={save}>
          {busy ? 'Saving…' : 'Save changes'}
        </button>
        {saved && <span className="profile__ok">Saved</span>}
        {error && <span className="profile__error" role="alert">{error}</span>}
      </div>
    </section>
  )
}

/** The number as the field shows it: the ten digits after +91, or a foreign number whole. */
function phoneForField(phone: string | null): string {
  if (!phone) return ''
  return phone.startsWith('+91') ? phone.slice(3) : phone
}

/* -- addresses ------------------------------------------------------------- */

const EMPTY_ADDRESS = {
  label: '', recipientName: '', line1: '', line2: '', city: '', state: '', pincode: '', phone: '',
}

/** Matches the API's cap (ProfileService.MAX_ADDRESSES). */
const MAX_ADDRESSES = 10

/**
 * Saved delivery addresses: home, office, family. Checkout offers the default
 * one first and lets the buyer pick any other; an order copies the address it
 * was given, so editing or removing one here never rewrites an order.
 */
function Addresses() {
  const { ask, dialog } = useConfirm()
  const list = useApi(() => api.myAddresses(), [])
  const [form, setForm] = useState(EMPTY_ADDRESS)
  const [makeDefault, setMakeDefault] = useState(false)
  // null: no form open; 'new': adding one; otherwise the id being edited.
  const [editing, setEditing] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const rows = list.data ?? []
  // The default first, then the rest in the order they were saved.
  const sorted = [...rows].sort((a, b) => Number(b.isDefault) - Number(a.isDefault))
  const formOpen = editing !== null || (!list.loading && rows.length === 0)
  // What is wrong with the form, shown beside Save once Save has been pressed and kept
  // up to date after that. It used to disable the button without saying why (TG-389).
  const [tried, setTried] = useState(false)
  const problem = tried ? addressProblem(form) : null

  async function act(fn: () => Promise<Address[]>) {
    setBusy(true); setError(null)
    try {
      await fn()
      list.reload()
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'That did not work')
    } finally { setBusy(false) }
  }

  function close() { setTried(false); setEditing(null); setForm(EMPTY_ADDRESS); setMakeDefault(false); setError(null) }

  function startAdd() {
    setError(null); setTried(false)
    setForm(EMPTY_ADDRESS)
    setMakeDefault(false)
    setEditing('new')
  }

  function startEdit(a: Address) {
    setError(null); setTried(false)
    setEditing(a.id)
    setMakeDefault(a.isDefault)
    setForm({
      label: a.label ?? '',
      recipientName: a.recipientName,
      line1: a.line1,
      line2: a.line2 ?? '',
      city: a.city,
      state: a.state ?? '',
      pincode: a.pincode,
      phone: a.phoneE164 ?? '',
    })
  }

  async function save() {
    setTried(true); setError(null)
    if (addressProblem(form)) return
    const body = {
      ...form,
      label: form.label.trim() || null,
      line2: form.line2.trim() || null,
      phone: form.phone.trim() || null,
      // The first address is the default whatever is ticked; the API does the same.
      isDefault: rows.length === 0 || makeDefault,
    }
    setBusy(true); setError(null)
    try {
      if (editing && editing !== 'new') await api.updateAddress(editing, body)
      else await api.addAddress(body)
      close()
      list.reload()
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'That did not work')
    } finally { setBusy(false) }
  }

  async function remove(a: Address) {
    const name = a.label || a.recipientName
    const ok = await ask({
      title: 'Delete address?', body: `"${name}" is removed from your addresses. Orders already placed keep their address.`,
      confirmLabel: 'Delete', destructive: true,
    })
    if (!ok) return
    if (editing === a.id) close()
    act(() => api.removeAddress(a.id))
  }

  return (
    <section className="tg-card profile__section" id="addresses">
      {dialog}
      <h2 className="profile__section-title">Delivery addresses</h2>
      <p className="tg-muted profile__blurb">
        Keep home, office or anywhere else you have gear sent. Checkout offers your
        default first and lets you pick any other. An order keeps the address it was
        sent to, so changing one here never rewrites an order already placed.
      </p>

      {list.loading && <Loading label="Loading addresses" />}
      {error && !formOpen && <p className="profile__error" role="alert">{error}</p>}

      {sorted.length > 0 && (
        <ul className="profile__addresses">
          {sorted.map((a) => (
            <li key={a.id} className={`profile__address${a.isDefault ? ' profile__address--default' : ''}`}>
              <div>
                <strong>{a.label || a.recipientName}</strong>
                {a.isDefault && <span className="tg-badge tg-badge--good profile__default">Default</span>}
                <p className="tg-muted profile__address-body">
                  {a.recipientName} ·{' '}
                  <Reveal
                    value={`${a.line1}${a.line2 ? `, ${a.line2}` : ''}, ${a.city}${a.state ? `, ${a.state}` : ''} ${a.pincode}${a.phoneE164 ? ` · ${a.phoneE164}` : ''}`}
                    masked={`•••, ${a.city}${a.state ? `, ${a.state}` : ''} ${a.pincode}`}
                    label="Show full address"
                    what="address"
                  />
                </p>
              </div>
              <div className="profile__address-actions">
                {!a.isDefault && (
                  <button className="tg-button" disabled={busy} onClick={() => act(() => api.makeDefaultAddress(a.id))}>
                    Make default
                  </button>
                )}
                <button className="tg-button" disabled={busy} onClick={() => startEdit(a)}>Edit</button>
                <button className="tg-button tg-button--subtle" disabled={busy} onClick={() => remove(a)}>Remove</button>
              </div>
            </li>
          ))}
        </ul>
      )}

      {formOpen ? (
        <div className="profile__address-form">
          <h3 className="profile__form-title">
            {editing && editing !== 'new' ? 'Edit address' : rows.length === 0 ? 'Add your delivery address' : 'Add another address'}
          </h3>
          <div className="profile__grid">
            <Field label="Label" hint="Home, office — whatever you'll recognise" value={form.label} onChange={(v) => setForm({ ...form, label: v })} />
            <Field label="Recipient" value={form.recipientName} onChange={(v) => setForm({ ...form, recipientName: v })} />
            <Field label="Address line 1" wide value={form.line1} onChange={(v) => setForm({ ...form, line1: v })} />
            <Field label="Address line 2" wide value={form.line2} onChange={(v) => setForm({ ...form, line2: v })} />
            <Field label="City" value={form.city} onChange={(v) => setForm({ ...form, city: v })} />
            <SelectField
              label="State"
              value={form.state}
              onChange={(v) => setForm({ ...form, state: v })}
              options={INDIAN_STATES}
            />
            <Field label="PIN code" value={form.pincode} onChange={(v) => setForm({ ...form, pincode: v })} />
            <Field label="Phone" hint="For the courier" value={form.phone} onChange={(v) => setForm({ ...form, phone: v })} />
          </div>
          {rows.length > 0 && !(editing && rows.find((r) => r.id === editing)?.isDefault) && (
            <label className="profile__check">
              <input type="checkbox" checked={makeDefault} onChange={(e) => setMakeDefault(e.target.checked)} />
              Use this as my default address
            </label>
          )}
          {(problem ?? error) && <p className="profile__error" role="alert">{problem ?? error}</p>}
          <div className="profile__actions">
            <button className="tg-button tg-button--primary" disabled={busy} onClick={save}>
              {busy ? 'Saving…' : editing && editing !== 'new' ? 'Save changes' : 'Save address'}
            </button>
            {rows.length > 0 && <button className="tg-button" onClick={close}>Cancel</button>}
          </div>
        </div>
      ) : rows.length >= MAX_ADDRESSES ? (
        <p className="tg-muted profile__hint">You have {MAX_ADDRESSES} addresses, the most you can keep. Remove one to add another.</p>
      ) : (
        <div className="profile__actions">
          <button className="tg-button" onClick={startAdd}>+ Add another address</button>
        </div>
      )}
    </section>
  )
}

/* -- bank details ---------------------------------------------------------- */

const STATE_LABEL: Record<string, string> = { verified: 'Verified', pending: 'Being checked', failed: 'Not accepted' }
const STATE_BADGE: Record<string, string> = { verified: 'tg-badge--good', pending: 'tg-badge--warn', failed: 'tg-badge--bad' }

/**
 * What the bank told us when we asked who holds the account. Shown plainly so a
 * seller who typed a family member's account understands why payouts wait.
 */
function BankSays({ account }: { account: NonNullable<Profile['payoutAccount']> }) {
  if (account.verificationState === 'failed') {
    return <p className="profile__bank-note profile__bank-note--bad">{account.reviewReason ?? 'Our team could not accept this account.'} Add an account in your own name.</p>
  }
  if (account.verificationState === 'pending') {
    return (
      <p className="profile__bank-note">
        {account.nameAtBank
          ? <>Your bank has this account as <strong>{account.nameAtBank}</strong>, which doesn't clearly match {account.checkedAgainstName ? <strong>{account.checkedAgainstName}</strong> : 'your verified name'}. </>
          : <>We couldn't confirm the name with your bank just now. </>}
        Our team will check it within a working day; payouts wait until then.
      </p>
    )
  }
  if (account.nameAtBank) {
    return <p className="profile__bank-note tg-muted">Your bank confirmed the holder: {account.nameAtBank}</p>
  }
  return null
}

function BankDetails({ me, onSaved }: { me: Profile; onSaved: () => void }) {
  // Prefilled from what is already on file: a change is usually one field, and
  // retyping your own name to correct an IFSC is busywork. The account number
  // is never prefilled — we only keep its last four digits, by design — so a
  // blank number keeps the saved one (TG-151).
  const [form, setForm] = useState({
    method: me.payoutAccount?.method ?? 'upi',
    accountHolderName: me.payoutAccount?.accountHolderName ?? '',
    upiVpa: me.payoutAccount?.upiVpa ?? '',
    accountNumber: '',
    ifsc: me.payoutAccount?.ifsc ?? '',
  })
  const [sent, setSent] = useState<CodeSent | null>(null)
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const account = me.payoutAccount
  const savedLast4 = account?.method === 'bank' ? account.accountLast4 : null
  const [askRemove, setAskRemove] = useState(false)
  // Cancel leaves this page without saving. Changed fields are asked about first.
  const navigate = useNavigate()
  const [askDiscard, setAskDiscard] = useState(false)
  const dirty = form.method !== (account?.method ?? 'upi') || form.accountHolderName !== (account?.accountHolderName ?? '') ||
    form.upiVpa !== (account?.upiVpa ?? '') || form.accountNumber !== '' || form.ifsc !== (account?.ifsc ?? '')
  function cancel() { if (dirty) setAskDiscard(true); else navigate('/profile') }

  async function remove() {
    setBusy(true); setError(null)
    try {
      await api.removePayoutAccount()
      setAskRemove(false); setDone(false)
      onSaved()
    } catch (e) {
      setAskRemove(false)
      setError(e instanceof ApiError ? e.message : 'Could not remove it')
    } finally { setBusy(false) }
  }

  async function requestCode() {
    // Before the code goes out, so a typo does not cost one (TG-399).
    const problem = payoutProblem(form, !!savedLast4 && form.method === 'bank')
    if (problem) { setError(problem); return }
    setBusy(true); setError(null)
    try {
      const res = await api.requestPayoutCode()
      setSent(res)
      if (res.devCode) setCode(res.devCode)
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not send a code')
    } finally { setBusy(false) }
  }

  async function save() {
    setBusy(true); setError(null)
    try {
      await api.savePayoutAccount({
        code: code.trim(),
        method: form.method,
        accountHolderName: form.accountHolderName,
        upiVpa: form.method === 'upi' ? form.upiVpa : null,
        accountNumber: form.method === 'bank' ? form.accountNumber : null,
        ifsc: form.method === 'bank' ? form.ifsc : null,
      })
      setSent(null); setCode(''); setDone(true)
      setForm((f) => ({ ...f, accountNumber: '' }))
      onSaved()
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not save that')
    } finally { setBusy(false) }
  }

  return (
    <section className="tg-card profile__section" id="bank">
      <h2 className="profile__section-title">Bank details</h2>
      <p className="tg-muted profile__blurb">
        Where we send your money when something you consigned sells. Changing this
        needs a code sent to your own contact — a stolen session on its own must not
        be able to redirect a payout.
      </p>

      {account ? (
        <div className="profile__account">
          <span className="tg-badge tg-badge--accent">{account.method.toUpperCase()}</span>
          <strong>
            {account.upiVpa ?? (account.accountLast4 ? `Account ending ${account.accountLast4}` : '—')}
          </strong>
          <span className="tg-muted">
            {account.accountHolderName}
            {account.ifsc && ` · ${account.ifsc}`}
            {account.createdAt && ` · added ${dateOnly(account.createdAt)}`}
          </span>
          <span className={`tg-badge ${STATE_BADGE[account.verificationState] ?? 'tg-badge--warn'}`}>
            {STATE_LABEL[account.verificationState] ?? account.verificationState}
          </span>
          <BankSays account={account} />
        </div>
      ) : (
        <p className="tg-muted">
          Nothing on file. Payouts are held until an account is here and verified.
        </p>
      )}

      {done && account?.verificationState === 'verified' && (
        <p className="profile__ok">Saved and checked with your bank. Payouts from now on go to this account.</p>
      )}

      <h3 className="profile__subheading">{account ? 'Change where it goes' : 'Add an account'}</h3>

      <div className="profile__grid">
        <label className="profile__field">
          <span className="profile__label">Method</span>
          <select className="tg-select" value={form.method} onChange={(e) => setForm({ ...form, method: e.target.value })}>
            <option value="upi">UPI</option>
            <option value="bank">Bank transfer</option>
          </select>
        </label>

        <Field
          label="Account holder's name"
          hint="Your own name, as your bank has it. We check it with the bank."
          value={form.accountHolderName}
          onChange={(v) => setForm({ ...form, accountHolderName: v })}
        />

        {form.method === 'upi' ? (
          <Field label="UPI id" value={form.upiVpa} onChange={(v) => setForm({ ...form, upiVpa: v })} />
        ) : (
          <>
            <Field
              label="Account number"
              hint={savedLast4 && form.method === account?.method ? `Leave blank to keep the account ending ${savedLast4}.` : undefined}
              value={form.accountNumber}
              onChange={(v) => setForm({ ...form, accountNumber: v })}
            />
            <Field label="IFSC" value={form.ifsc} onChange={(v) => setForm({ ...form, ifsc: v })} />
          </>
        )}
      </div>

      {!sent ? (
        <div className="profile__actions">
          <button
            className="tg-button tg-button--primary"
            disabled={busy || !form.accountHolderName.trim() || (form.method === 'upi' ? !form.upiVpa.trim() : (!form.accountNumber.trim() && !savedLast4) || !form.ifsc.trim())}
            onClick={requestCode}
          >
            {busy ? 'Sending…' : account ? 'Send a code to change this' : 'Send a code to save this'}
          </button>
          <button className="tg-button" disabled={busy} onClick={cancel}>Cancel</button>
          {account && (
            <button className="tg-button tg-button--subtle profile__remove" disabled={busy} onClick={() => setAskRemove(true)}>
              Remove payout account
            </button>
          )}
        </div>
      ) : (
        <div className="profile__confirm">
          <p className="tg-muted">
            We sent a code to <strong>{sent.contact}</strong>. It expires at {dateTime(sent.expiresAt)}.
          </p>
          <div className="profile__actions">
            <input
              className="tg-input profile__code"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              inputMode="numeric"
              placeholder="6-digit code"
              aria-label="Confirmation code"
            />
            <button className="tg-button tg-button--primary" disabled={busy || code.trim().length < 4} onClick={save}>
              {busy ? 'Saving…' : 'Confirm and save'}
            </button>
            <button className="tg-button tg-button--subtle" disabled={busy} onClick={requestCode}>Send a new code</button>
            <button className="tg-button" onClick={() => { setSent(null); setCode('') }}>Cancel</button>
          </div>
        </div>
      )}

      {error && <p className="profile__error" role="alert">{error}</p>}

      <ConfirmDialog open={askDiscard} title="Discard your changes?" confirmLabel="Discard" cancelLabel="Keep editing"
        onConfirm={() => { setAskDiscard(false); navigate('/profile') }} onCancel={() => setAskDiscard(false)}>
        Nothing has been saved. Your payout account stays as it is.
      </ConfirmDialog>

      <ConfirmDialog
        open={askRemove}
        title="Remove payout account?"
        confirmLabel={busy ? 'Removing…' : 'Remove'}
        busy={busy}
        onConfirm={remove}
        onCancel={() => setAskRemove(false)}
      >
        Payouts will wait until you add a new account. You can add one again at any time.
      </ConfirmDialog>
    </section>
  )
}

/* -- sign-in and security -------------------------------------------------- */

function Security({ me }: { me: Profile; onChanged: () => void }) {
  const sessions = useApi(() => api.mySessions(), [])
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  async function signOutOthers() {
    setBusy(true); setError(null)
    try {
      const { revoked } = await api.signOutOtherSessions()
      setDone(revoked === 0 ? 'Nothing else was signed in.' : `Signed out of ${revoked} other ${revoked === 1 ? 'place' : 'places'}.`)
      sessions.reload()
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'That did not work')
    } finally { setBusy(false) }
  }

  const rows = sessions.data ?? []

  return (
    <section className="tg-card profile__section" id="security">
      <h2 className="profile__section-title">Sign-in &amp; security</h2>

      <p className="tg-muted profile__blurb">
        There is no password to change: signing in sends a one-time code to your email
        address, so the email below <em>is</em> your credential and nothing we store
        can be stolen and reused. What that makes worth checking instead is the list of
        live sessions — end anything you do not recognise.
      </p>

      <h3 className="profile__subheading">The email that signs you in</h3>
      <div className="profile__contacts">
        <div>
          <span className="profile__label">Email</span>
          <p className="profile__value">{me.email ?? <span className="tg-muted">Not set</span>}</p>
        </div>
        <div>
          <span className="profile__label">Phone</span>
          <p className="profile__value">{me.phone ? <Reveal value={me.phone} masked={maskPhone(me.phone)} what="phone number" /> : <span className="tg-muted">Not set</span>}</p>
        </div>
      </div>

      <p className="tg-muted profile__hint">
        To change either, use <a href="#details">Change</a> beside it in Personal details: a code goes to the new one first.
      </p>

      {done && <p className="profile__ok">{done}</p>}
      {error && <p className="profile__error" role="alert">{error}</p>}

      <h3 className="profile__subheading">Where you're signed in</h3>
      {sessions.loading && <Loading label="Loading sessions" />}
      {rows.length > 0 && (
        <ul className="profile__sessions">
          {rows.map((s) => <SessionRow key={s.id} session={s} />)}
        </ul>
      )}

      <div className="profile__actions">
        <button className="tg-button" disabled={busy || rows.length < 2} onClick={signOutOthers}>
          Sign out everywhere else
        </button>
        <span className="tg-muted profile__hint">
          {rows.length < 2 ? 'This is the only live session.' : 'Keeps this one, so you can carry on here.'}
        </span>
      </div>

      <p className="tg-muted profile__blurb">
        Lost your account entirely, or think someone else has it? <Link to="/sign-in">Sign in again</Link> from
        the device you trust and end the rest from here.
      </p>
    </section>
  )
}

function SessionRow({ session }: { session: SessionInfo }) {
  return (
    <li className={`profile__session${session.current ? ' profile__session--current' : ''}`}>
      <div>
        <strong>{describe(session.userAgent)}</strong>
        {session.current && <span className="tg-badge tg-badge--good profile__default">This device</span>}
        <p className="tg-muted profile__address-body">
          {session.ipAddress
            ? <Reveal value={session.ipAddress} masked={maskIp(session.ipAddress)} label="Show IP" what="sign-in IP address" />
            : 'unknown address'}
          {session.lastSeenAt && ` · last used ${dateTime(session.lastSeenAt)}`}
          {session.signedInAt && ` · signed in ${dateOnly(session.signedInAt)}`}
        </p>
      </div>
    </li>
  )
}

/**
 * A user-agent string is not something to show a person. This is a guess, and
 * deliberately a rough one — the IP and last-used time below it are what
 * someone actually recognises themselves by.
 */
function describe(userAgent: string | null): string {
  if (!userAgent) return 'Unknown device'
  const ua = userAgent.toLowerCase()
  const os = ua.includes('iphone') ? 'iPhone'
    : ua.includes('ipad') ? 'iPad'
      : ua.includes('android') ? 'Android'
        : ua.includes('mac os') ? 'Mac'
          : ua.includes('windows') ? 'Windows'
            : ua.includes('linux') ? 'Linux'
              : 'Unknown device'
  // On iOS every browser is Safari's engine and reports a distinct token
  // (crios/fxios/edgios); plain 'chrome'/'safari' tests would otherwise label
  // all of them wrong. Order matters: Chrome's UA also contains 'safari', and
  // Edge's contains 'chrome' (TG P2 #18).
  const browser = ua.includes('edgios') || ua.includes('edg/') ? 'Edge'
    : ua.includes('crios') ? 'Chrome'
      : ua.includes('fxios') || ua.includes('firefox') ? 'Firefox'
        : ua.includes('chrome') ? 'Chrome'
          : ua.includes('safari') ? 'Safari'
            : null
  return browser ? `${browser} on ${os}` : os
}

function Field({
  label, value, onChange, hint, wide,
}: {
  label: string
  value: string
  onChange: (v: string) => void
  hint?: string
  wide?: boolean
}) {
  return (
    <label className={`profile__field${wide ? ' profile__field--wide' : ''}`}>
      <span className="profile__label">{label}</span>
      <input className="tg-input" value={value} onChange={(e) => onChange(e.target.value)} />
      {hint && <span className="tg-muted profile__hint">{hint}</span>}
    </label>
  )
}

function SelectField({
  label, value, onChange, options,
}: {
  label: string
  value: string
  onChange: (v: string) => void
  options: readonly string[]
}) {
  return (
    <label className="profile__field">
      <span className="profile__label">{label}</span>
      <select className="tg-select" value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">Select a state</option>
        {options.map((option) => (
          <option key={option} value={option}>{option}</option>
        ))}
      </select>
    </label>
  )
}
