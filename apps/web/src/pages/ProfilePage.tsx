import { ConfirmDialog, useConfirm } from '../components/ConfirmDialog'
import { useEffect, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import {
  api, ApiError, dateOnly, dateTime, panStatusLabel, useApi, useSession, type PanView,
  type Address, type CodeSent, type Profile, type SessionInfo,
} from '@trueglaz/core'
import { KycPanel } from '../components/KycPanel'
import { PanStep } from '../components/PanStep'
import { NotificationsPanel } from '../components/NotificationsPanel'
import { NotificationChoices } from '../components/NotificationChoices'
import { AccountData } from '../components/AccountData'
import { ErrorNote, Loading } from '../components/ui'
import './ProfilePage.css'

/**
 * Everything a person owns about themselves, in one place.
 *
 * Grouped by what someone would come here to change rather than by which table
 * it lives in, and ordered by how often that is: name first, then where parcels
 * go, then where money goes, then the things you touch once.
 */
export function ProfilePage() {
  const profile = useApi(() => api.profile(), [])
  const kyc = useApi(() => api.myKyc(), [])
  // TG-226: the PAN lives in the profile too, for sellers and people becoming one.
  const pan = useApi(() => api.pan(), [])
  const showPan = (pan.data?.status ?? 'none') !== 'none' || (kyc.data?.status ?? 'not_started') !== 'not_started'
  const { hash } = useLocation()

  // The account menu links straight to a section; without this the page just
  // opens at the top and the person has to hunt for what they clicked.
  useEffect(() => {
    if (!hash || !profile.data) return
    document.getElementById(hash.slice(1))?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }, [hash, profile.data])

  // Only the first load takes over the page. Reloading after a save must not
  // unmount the section that just saved — that throws away its "Saved" note and
  // flashes a spinner over work the person can see succeeded.
  if (profile.loading && !profile.data) return <Loading label="Loading your account" />
  if (profile.error && !profile.data) return <ErrorNote error={profile.error} onRetry={profile.reload} />
  if (!profile.data) return null

  const me = profile.data

  return (
    <div className="profile">
      <header className="profile__head">
        <div>
          <h1 className="profile__title">Your account</h1>
          <p className="tg-muted profile__sub">
            {me.email ?? me.phone ?? 'No contact on file'}
            {me.memberSince && ` · with TrueGlaz since ${dateOnly(me.memberSince)}`}
          </p>
        </div>
        {me.roles.length > 0 && (
          <div className="profile__roles">
            {me.roles.map((r) => <span key={r} className="tg-badge tg-badge--accent">{r}</span>)}
          </div>
        )}
      </header>

      <nav className="profile__jump" aria-label="Sections">
        <a href="#notifications">
          Notifications
          {me.unreadNotifications > 0 && ` (${me.unreadNotifications})`}
        </a>
        <a href="#notification-choices">Notification settings</a>
        <a href="#details">Personal details</a>
        <a href="#addresses">Addresses</a>
        <a href="#bank">Bank details</a>
        <a href="#identity">Identity</a>
        {showPan && <a href="#pan">PAN card</a>}
        <a href="#security">Sign-in &amp; security</a>
        <a href="#your-data">Your data</a>
      </nav>

      {/* First, above the details: it is the only section that can be waiting on
          them, and the one they came here to check. */}
      <NotificationsPanel onChanged={profile.reload} />
      <NotificationChoices />

      <PersonalDetails me={me} onSaved={profile.reload} />
      <Addresses />
      <BankDetails me={me} onSaved={profile.reload} />

      <section className="tg-card profile__section" id="identity">
        <h2 className="profile__section-title">Identity check</h2>
        <p className="tg-muted profile__blurb">
          Required before you can consign anything. We keep only the last four digits
          of whatever document you show us.
        </p>
        <KycPanel kyc={kyc} onChanged={profile.reload} />
      </section>

      {showPan && <PanSection pan={pan} defaultName={kyc.data?.legalName ?? null} />}

      <Security me={me} onChanged={profile.reload} />
      <AccountData />
    </div>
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
        <PanStep current={v} defaultName={v.nameOnPan ?? defaultName} onSaved={() => { setEditing(false); pan.reload() }} />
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

const INDIAN_STATES = [
  'Andhra Pradesh',
  'Arunachal Pradesh',
  'Assam',
  'Bihar',
  'Chhattisgarh',
  'Goa',
  'Gujarat',
  'Haryana',
  'Himachal Pradesh',
  'Jharkhand',
  'Karnataka',
  'Kerala',
  'Madhya Pradesh',
  'Maharashtra',
  'Manipur',
  'Meghalaya',
  'Mizoram',
  'Nagaland',
  'Odisha',
  'Punjab',
  'Rajasthan',
  'Sikkim',
  'Tamil Nadu',
  'Telangana',
  'Tripura',
  'Uttar Pradesh',
  'Uttarakhand',
  'West Bengal',
  'Andaman and Nicobar Islands',
  'Chandigarh',
  'Dadra and Nagar Haveli and Daman and Diu',
  'Delhi',
  'Jammu and Kashmir',
  'Ladakh',
  'Lakshadweep',
  'Puducherry',
] as const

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
  const validationError = validateAddressForm(form)

  async function act(fn: () => Promise<Address[]>) {
    setBusy(true); setError(null)
    try {
      await fn()
      list.reload()
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'That did not work')
    } finally { setBusy(false) }
  }

  function close() { setEditing(null); setForm(EMPTY_ADDRESS); setMakeDefault(false); setError(null) }

  function startAdd() {
    setError(null)
    setForm(EMPTY_ADDRESS)
    setMakeDefault(false)
    setEditing('new')
  }

  function startEdit(a: Address) {
    setError(null)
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
    if (validationError) { setError(validationError); return }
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
      {error && <p className="profile__error" role="alert">{error}</p>}

      {sorted.length > 0 && (
        <ul className="profile__addresses">
          {sorted.map((a) => (
            <li key={a.id} className={`profile__address${a.isDefault ? ' profile__address--default' : ''}`}>
              <div>
                <strong>{a.label || a.recipientName}</strong>
                {a.isDefault && <span className="tg-badge tg-badge--good profile__default">Default</span>}
                <p className="tg-muted profile__address-body">
                  {a.recipientName} · {a.line1}{a.line2 ? `, ${a.line2}` : ''}, {a.city}
                  {a.state ? `, ${a.state}` : ''} {a.pincode}
                  {a.phoneE164 ? ` · ${a.phoneE164}` : ''}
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
          <div className="profile__actions">
            <button className="tg-button tg-button--primary" disabled={busy || !!validationError} onClick={save}>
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
        or phone, so the contact below <em>is</em> your credential and nothing we store
        can be stolen and reused. What that makes worth checking instead is the list of
        live sessions — end anything you do not recognise.
      </p>

      <h3 className="profile__subheading">The contact that signs you in</h3>
      <div className="profile__contacts">
        <div>
          <span className="profile__label">Email</span>
          <p className="profile__value">{me.email ?? <span className="tg-muted">Not set</span>}</p>
        </div>
        <div>
          <span className="profile__label">Phone</span>
          <p className="profile__value">{me.phone ?? <span className="tg-muted">Not set</span>}</p>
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
          {session.ipAddress ?? 'unknown address'}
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
  const browser = ua.includes('edg/') ? 'Edge'
    : ua.includes('chrome') ? 'Chrome'
      : ua.includes('safari') ? 'Safari'
        : ua.includes('firefox') ? 'Firefox'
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

function validateAddressForm(form: typeof EMPTY_ADDRESS): string | null {
  if (!form.recipientName.trim() || !form.line1.trim() || !form.city.trim() || !form.state.trim() || !form.pincode.trim()) {
    return 'Recipient, address line 1, city, state, and PIN code are required.'
  }

  if (!/^[A-Za-z0-9 .,'&()/-]*$/.test(form.label)) {
    return 'Label has unsupported special characters.'
  }

  if (!/^[A-Za-z .'-]+$/.test(form.recipientName.trim())) {
    return 'Recipient name can only contain letters, spaces, apostrophes, periods, and hyphens.'
  }

  if (!/^[A-Za-z0-9 ,./#'()-]+$/.test(form.line1.trim())) {
    return 'Address line 1 has unsupported special characters.'
  }

  if (form.line2.trim() && !/^[A-Za-z0-9 ,./#'()-]+$/.test(form.line2.trim())) {
    return 'Address line 2 has unsupported special characters.'
  }

  if (!/^[A-Za-z .'-]+$/.test(form.city.trim())) {
    return 'City can only contain letters, spaces, apostrophes, periods, and hyphens.'
  }

  if (!/^\d{6}$/.test(form.pincode.trim())) {
    return 'PIN code must be exactly 6 digits.'
  }

  if (form.phone.trim() && !/^\+?[0-9 ]{10,15}$/.test(form.phone.trim())) {
    return 'Phone must be 10 to 15 digits, with an optional leading +.'
  }

  return null
}
