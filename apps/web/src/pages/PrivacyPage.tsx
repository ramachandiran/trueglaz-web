import { Link } from 'react-router-dom'
import { api, LEGAL_VERSIONS, useApi } from '@trueglaz/core'
import './LegalPages.css'

/** Bump whenever the wording changes, so people can see which version they read. */
const UPDATED = LEGAL_VERSIONS.privacy

/**
 * Privacy policy (TG-267): what TrueGlaz collects, why, who else sees it, how
 * long it is kept and what a person can do about it.
 *
 * Written from what the system actually does, not from a template: each list
 * below follows a part of the code (sign-in, checkout, the identity check, the
 * payout account, the Gear Vault, push and WhatsApp, account deletion). Change
 * the behaviour and this page has to change with it. The company's name, address
 * and contact details come from the company profile, like the Terms.
 */
export function PrivacyPage() {
  const meta = useApi(() => api.meta(), [])
  const s = meta.data?.support
  const company = s?.legalName ?? s?.name ?? 'TrueGlaz'
  const email = s?.email

  return (
    <article className="legal">
      <header className="legal__head">
        <h1>Privacy policy</h1>
        <p className="legal__lede">
          What we collect when you use TrueGlaz, why we need it, who else sees it, how long we keep it, and what you can do
          about it. We keep it plain on purpose.
        </p>
        <p className="tg-muted legal__updated">Last updated {UPDATED}</p>
      </header>

      <nav className="tg-card legal__toc" aria-label="On this page">
        <ol>
          <li><a href="#who">Who we are</a></li>
          <li><a href="#collect">What we collect</a></li>
          <li><a href="#why">Why we use it</a></li>
          <li><a href="#share">Who else sees it</a></li>
          <li><a href="#permissions">Camera, photos, microphone and notifications</a></li>
          <li><a href="#keep">How long we keep it</a></li>
          <li><a href="#rights">Your choices and rights</a></li>
          <li><a href="#security">How we protect it</a></li>
          <li><a href="#children">Children</a></li>
          <li><a href="#changes">Changes</a></li>
          <li><a href="#contact">Contact and grievances</a></li>
        </ol>
      </nav>

      <section id="who" className="legal__section">
        <h2>Who we are</h2>
        <p>
          TrueGlaz is a marketplace for pre-owned camera gear, run by <strong>{company}</strong>
          {s?.address ? <>, {s.address}</> : null}. For the personal data described here we decide what is collected and why,
          which makes us the "data fiduciary" under India's Digital Personal Data Protection Act, 2023. This policy covers
          the TrueGlaz website and the TrueGlaz app on iPhone and Android.
        </p>
      </section>

      <section id="collect" className="legal__section">
        <h2>What we collect</h2>

        <h3>When you sign up and sign in</h3>
        <ul>
          <li>Your name and email address, and a mobile number if you add one. Your email is where we send the one-time code you sign in with; there is no password.</li>
          <li>What kind of photography you do, if you tell us, so we can show you relevant gear first.</li>
          <li>For each device you are signed in on: when it signed in, the type of app or browser, and its IP address. You can see these devices in your profile and sign any of them out.</li>
        </ul>

        <h3>When you buy</h3>
        <ul>
          <li>Your delivery address and phone number, so the courier can reach you.</li>
          <li>Your orders, invoices and any cancellation or return, including the unboxing video you record if you ask for a return.</li>
          <li>Whether a payment went through, and the payment gateway's reference. You pay on the gateway's own page. We never see or keep your card number, UPI PIN or net banking login.</li>
          <li>Wanted requests and wishlist items you save.</li>
        </ul>

        <h3>When you sell</h3>
        <ul>
          <li>The gear you send us: details, serial numbers, photos, and our inspection results.</li>
          <li><strong>Identity check.</strong> To sell, you confirm who you are through DigiLocker. We keep the name on your ID, the type of ID, its last four digits and the result. We do not keep the full ID number. We also keep a one-way fingerprint of it, which lets us make sure one ID is used for one seller account; it cannot be turned back into the number.</li>
          <li><strong>PAN.</strong> Your PAN number and a photo of the card, because income tax rules require it before we pay you. The number is stored encrypted.</li>
          <li><strong>Payout account.</strong> Your bank account or UPI ID, stored encrypted, and the payout history.</li>
          <li>The pickup address if we collect your gear from you.</li>
        </ul>

        <h3>Gear Vault</h3>
        <ul>
          <li>Gear you record yourself: serial number, what you paid, notes, and invoices you upload. The serial, cost and notes are stored encrypted and only you can see them.</li>
          <li>If you ask for an insurance quote: the request, your preferred call time, the item and your consent. See "Who else sees it".</li>
        </ul>

        <h3>Notifications</h3>
        <ul>
          <li>Push notifications: a device token and whether the phone is an iPhone or Android, so we can send alerts about your orders. You can turn them off in the app or in your phone's settings.</li>
          <li>WhatsApp: your WhatsApp number and the consent you gave. We message you there only if you turned it on, and "STOP" turns it off.</li>
          <li>Emails about your account and orders, such as sign-in codes, receipts and invoices.</li>
        </ul>

        <h3>Technical information</h3>
        <ul>
          <li>Our servers keep security and error logs (IP address, request, time) to protect accounts and fix problems.</li>
          <li>The website and the app store a sign-in token and your display choices on your device. The app keeps the token in your phone's secure storage.</li>
          <li><strong>We do not use advertising or analytics trackers, we do not build advertising profiles, and we do not track you across other apps or websites.</strong></li>
        </ul>
      </section>

      <section id="why" className="legal__section">
        <h2>Why we use it</h2>
        <ul>
          <li><strong>To run your account and your orders:</strong> sign you in, list and sell gear, ship and deliver, take payment, process returns and pay sellers.</li>
          <li><strong>To meet the law:</strong> invoices and GST, income tax on payouts (PAN), identity checks for sellers, and answering lawful requests from authorities.</li>
          <li><strong>To keep the marketplace safe:</strong> prevent fraud, duplicate seller accounts and account takeover.</li>
          <li><strong>With your consent:</strong> notifications, WhatsApp messages, insurance quote requests, and the camera, photos and microphone. You can withdraw consent at any time, and we stop.</li>
        </ul>
        <p>We do not sell your personal data and we do not use it for advertising.</p>
      </section>

      <section id="share" className="legal__section">
        <h2>Who else sees it</h2>
        <p>Only the companies that help us run TrueGlaz, and only what they need:</p>
        <ul>
          <li><strong>Amazon Web Services</strong>, Mumbai region: hosting, file storage for photos and documents, and sending our emails.</li>
          <li><strong>Payment gateways</strong> (ICICI Bank and Razorpay): they take your payment on their own page and tell us the result.</li>
          <li><strong>Identity and bank-account checks</strong> (Cashfree, working with DigiLocker): to confirm a seller's identity and that a payout account is theirs.</li>
          <li><strong>Couriers</strong> (for example Blue Dart): the name, phone number and address needed to collect or deliver a parcel.</li>
          <li><strong>Push delivery:</strong> Apple (iPhone) and Google Firebase Cloud Messaging (Android) carry a notification to your phone.</li>
          <li><strong>Meta (WhatsApp Business)</strong>, only if you turned WhatsApp messages on.</li>
          <li><strong>An insurance agent</strong>, only if you ask for a quote on a Gear Vault item and agree to share your details. We pass your name, contact details, call time and the item. TrueGlaz does not sell or price insurance; the agent does.</li>
          <li><strong>Authorities and courts</strong>, where the law requires it.</li>
        </ul>
        <p>
          Our hosting is in India. Apple, Google and Meta may process notification and message data outside India under their own
          terms.
        </p>
      </section>

      <section id="permissions" className="legal__section">
        <h2>Camera, photos, microphone and notifications</h2>
        <p>The app asks for each of these only when you use the feature that needs it, and works without them where it can.</p>
        <ul>
          <li><strong>Camera:</strong> your identity check, a photo of your PAN card, and photographs of gear you are selling or tracking.</li>
          <li><strong>Photos:</strong> to pick pictures of your gear or documents you choose to upload. We see only what you select.</li>
          <li><strong>Microphone:</strong> only for the sound on an unboxing video, if you record one for a return.</li>
          <li><strong>Notifications:</strong> order and account alerts. Your phone asks you first, and you can switch them off at any time.</li>
        </ul>
        <p>We do not read your contacts, location, messages or files.</p>
      </section>

      <section id="keep" className="legal__section">
        <h2>How long we keep it</h2>
        <ul>
          <li>We keep your account details for as long as your account is open.</li>
          <li>When you delete your account, we sign you out everywhere and wait 30 days in case you change your mind (signing in again cancels it). After that we erase your name, contact details, addresses, Gear Vault, saved items, notifications, devices and identity documents.</li>
          <li>We keep what the law makes us keep: orders, invoices, payouts and our accounting records, for the period tax and accounting law require. They stay on a record that reads "Deleted user" and can no longer be signed into.</li>
          <li>Security logs are kept only as long as needed to protect the service.</li>
        </ul>
      </section>

      <section id="rights" className="legal__section">
        <h2>Your choices and rights</h2>
        <ul>
          <li><strong>See and download your data:</strong> Profile, then "Your data and account", in the app or the website.</li>
          <li><strong>Correct it:</strong> edit your details in your profile. Ask us if something is locked, such as a verified identity.</li>
          <li><strong>Delete your account:</strong> from the same place. <Link to="/delete-account">How deleting works</Link>.</li>
          <li><strong>Withdraw consent:</strong> turn off push or WhatsApp in your notification settings, or change permissions in your phone's settings.</li>
          <li><strong>Nominate someone</strong> to exercise these rights for you if you die or cannot act, by writing to us.</li>
          <li><strong>Complain:</strong> to us first (below). If we do not resolve it, you can complain to the Data Protection Board of India.</li>
        </ul>
      </section>

      <section id="security" className="legal__section">
        <h2>How we protect it</h2>
        <ul>
          <li>Everything travels over encrypted connections.</li>
          <li>PAN, payout accounts and Gear Vault details are encrypted where they are stored, and the identity number is not stored at all.</li>
          <li>Staff see only what their job needs, and what they do on your record is logged.</li>
          <li>The app keeps your sign-in in the phone's secure storage.</li>
        </ul>
        <p>No system is perfectly secure. If something happens that affects your data, we will tell you and the authorities as the law requires.</p>
      </section>

      <section id="children" className="legal__section">
        <h2>Children</h2>
        <p>TrueGlaz is for people aged 18 and over. We do not knowingly collect data from anyone younger. If you think a child has an account, write to us and we will remove it.</p>
      </section>

      <section id="changes" className="legal__section">
        <h2>Changes</h2>
        <p>If we change this policy, the date at the top changes. If the change matters to you, for example a new kind of data or a new partner, we will tell you in the app or by email before it applies.</p>
      </section>

      <section id="contact" className="legal__section">
        <h2>Contact and grievances</h2>
        <p>
          Questions, requests or complaints about your data: write to our Grievance Officer{s?.grievanceOfficerName ? <>, <strong>{s.grievanceOfficerName}</strong>{s.grievanceOfficerTitle ? <> ({s.grievanceOfficerTitle})</> : null},</> : null} at {email ?? 'the support address on our Contact page'}
          {s?.phone ? <> or call {s.phone}</> : null}. We acknowledge within 48 hours and aim to resolve within one month. All our contact details are on
          the <Link to="/contact">Contact us</Link> page. See also our <Link to="/terms">Terms and conditions</Link>.
        </p>
      </section>
    </article>
  )
}
