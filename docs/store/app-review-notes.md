# TrueGlaz app store submission pack

Drafted for the first submission of the TrueGlaz app (`com.trueglaz.app`) to the Apple App Store and Google Play,
from the compliance audit of 7 December 2026 (mjmirza/app-store-compliance). It follows that project's review notes
template. Anything marked **TO FILL** needs a decision or a value that only the team has. Do not submit until none are left.

---

## 1. App Review notes (paste into App Store Connect, "App Review Information", and the Play Console app access note)

```text
1. SCREEN RECORDING
Demo video URL: TO FILL (record on a physical iPhone, 3 to 5 minutes)
The recording shows:
- Launch, browsing the shop without an account, a listing with its grade and disclosed defects
- Sign-in with the emailed one-time code, and sign-up for a new account
- Buying: add to basket, checkout, the hosted payment page, order tracking, a return request with the unboxing video
- Selling: start selling, the identity check (DigiLocker) and PAN step, adding an item and photos
- Gear Vault: adding a camera you own, requesting an insurance quote
- Every permission prompt: camera, photos, microphone, notifications
- Account deletion: Profile > Your data and account > Delete my account

2. APP PURPOSE
TrueGlaz is a marketplace for pre-owned camera gear in India. Sellers consign their cameras and lenses to us; we inspect
and grade each unit, list it with its defects disclosed, and ship it to the buyer. Buyers get a graded, inspected unit
instead of an unverified listing. The app also has a Gear Vault, a private record of gear you own.

3. ACCESS INSTRUCTIONS AND TEST CREDENTIALS
Browsing needs no account: open the app and use the Shop tab.
To sign in, the app emails a six-digit one-time code (there is no password).
Reviewer account email: TO FILL
Reviewer sign-in code: TO FILL (a fixed code that works only for this email)
The account is a buyer and an approved seller, with sample orders, a return in progress and Gear Vault items,
so every feature can be reached without a real ID check. It has no 2FA and stays active until TO FILL (at least two weeks out).
Steps: Shop tab > open any listing > Add to basket > Checkout > Pay. Sell tab > Start selling or My items.
Profile tab > Your data and account for download and delete.
The payment page is our bank's hosted page. TO FILL: how a reviewer completes it without real money (a test mode or a
zero-value coupon), or state that reviewers should stop at the payment page.

4. EXTERNAL SERVICES
Service / Purpose
Amazon Web Services (Mumbai) / hosting, photo and document storage, email sending
ICICI Bank payment gateway, Razorpay / taking payment on the gateway's own page for physical goods
Cashfree with DigiLocker / seller identity check and payout-account check
Blue Dart / courier for pickups and deliveries
Apple Push Notification service, Google Firebase Cloud Messaging / order notifications
Meta WhatsApp Business / order messages, only if the user opts in
An insurance agent / only if the user asks for a quote on a Gear Vault item and agrees to share their details

5. REGIONAL DIFFERENCES
The app is for customers in India. Prices are in rupees and deliveries are within India. TO FILL: the storefronts
selected in App Store Connect and the countries selected in Play Console.

6. REGULATED INDUSTRY DOCUMENTATION
Payments: card, UPI and net banking are handled by licensed payment gateways. TrueGlaz does not hold card data.
Insurance: TrueGlaz is not an insurer or an insurance intermediary. The Gear Vault passes a quote request to a third-party
agent after the user agrees in the app, and TrueGlaz never prices cover or takes a premium. TO FILL: the agent's name and
IRDAI licence number if you want to attach it.
Company: TO FILL (legal name, GSTIN and registered address as on the Contact page).

Notes for the reviewer
- Physical goods are paid for outside the app on the payment gateway's page (Guideline 3.1.3(e)); there are no digital
  goods or in-app purchases.
- The app has no third-party login, no advertising and no tracking, so there is no tracking prompt.
- Account deletion is in the app and takes effect after a 30-day grace period (signing in again cancels it). Please use
  a different account to test deletion, or expect the reviewer account to be scheduled for erasure.
```

---

## 2. Apple "App Privacy" (nutrition labels): proposed answers

None of this is used for tracking. Everything below is linked to the user's account.

| Data type | Collected | Purpose | Notes |
|---|---|---|---|
| Name | Yes | App functionality | |
| Email address | Yes | App functionality | Sign-in code, receipts |
| Phone number | Yes, optional | App functionality | Courier contact, optional |
| Physical address | Yes | App functionality | Delivery and pickup |
| Photos or videos | Yes | App functionality | Item photos, PAN photo, unboxing video |
| Other user content | Yes | App functionality | Gear Vault notes, wanted requests |
| Purchases | Yes | App functionality | Orders and payouts |
| Payment info | Yes, sellers only | App functionality | Bank account or UPI ID for payouts (encrypted). Card data is never seen |
| Sensitive info / government ID | Yes, sellers only | App functionality | PAN, last four digits of the ID from DigiLocker |
| Device ID | Yes | App functionality | Push token |
| Crash data, performance data, product interaction, advertising data | No | | There is no analytics SDK |

Third-party sharing: courier, payment gateways, identity partner, and, only on request, the insurance agent.

## 3. Google Play "Data safety": proposed answers

- Data collected: personal info (name, email, phone, address), financial info (payout account), photos and videos, app activity (none), device or other IDs (push token), government ID (sellers).
- Shared with third parties: name, contact and item details with the courier; details with the insurance agent only when the user requests a quote.
- Data is encrypted in transit: yes. Users can request deletion: yes, in the app. **Deletion URL:** `https://TO FILL/delete-account`.
- No advertising, no data sold, no tracking.
- Privacy policy URL: `https://TO FILL/privacy`.

## 4. Store listing and other forms

- **Privacy policy URL** (both stores): `/privacy` on the production site. Page is built; the production domain is TO FILL.
- **Support URL:** `/contact`. **Marketing URL (optional):** the site root.
- **Apple age rating questionnaire:** no mature content, no user-generated content shared between users, no unrestricted web access, no gambling; Shared Location: No; Dating and Relationships: No. Expected rating 4+. Complete both new questions by 12 January 2027.
- **Google content rating:** same answers; the app handles user-submitted photos reviewed by staff, with no chat or public profiles.
- **Export compliance:** the app uses only standard HTTPS. `ITSAppUsesNonExemptEncryption` is already false.
- **Account type:** enrol as an organisation on both stores (payouts, identity checks and an insurance referral put the app in a regulated area).
- **Screenshots:** show the shop, a listing with its grade, checkout, Gear Vault and an order, not a splash or login screen. No other-platform mentions and no Apple device frames in the icon.
- **Android:** register `com.trueglaz.app` for developer verification before January 2027. Set the target API level Google requires.

## 5. Still open from the audit (needs a decision or build work)

1. ~~A reviewer account with a fixed sign-in code~~ Built (TG-268). It is off until you switch it on: see section 6.
2. A production API and site, with the app's `extra.apiOrigin` pointed at it. The app currently points at the staging site.
3. A grievance officer's name and designation on the privacy page (it currently lists the support email and phone).
4. Android release code shrinking and an explicit iOS privacy manifest, then a check of the Xcode privacy report.

## 6. Switching the reviewer account on and off (TG-268)

The API has a sign-in for store reviewers. It is **off by default** and gives a fixed code to **one named email only**; every
other address still gets a random code by email. It never applies to an address that has a staff, technician or admin role.

To turn it on, set three values in Parameter Store (the same place as the other `/trueglaz/` settings) and restart the API:

| Parameter | Value |
|---|---|
| `/trueglaz/REVIEW_ACCOUNT_EMAIL` | The address reviewers type, for example `appreview@<your domain>`. It does not need a mailbox. |
| `/trueglaz/REVIEW_ACCOUNT_CODE` | 4 to 8 digits, for example six random digits. Treat it as a secret (a SecureString parameter). Put the same digits in the review notes. |
| `/trueglaz/REVIEW_ACCOUNT_UNTIL` | The last day it works, `yyyy-mm-dd`, at most 90 days from today. It stops working on its own after that date. |

What it creates the first time the API starts with it on: a customer called "App Review" (not a staff member) who is an approved seller,
with a delivery address, a made-up UPI payout account and a sandbox identity record marked `app_review`. It has no orders and no money.
Reviewers can browse, sign in, open the Sell and Gear Vault tabs, request a return on anything they buy, and delete the account.

To turn it off: delete the three parameters (or let the date pass) and restart. Sign-ins with the fixed code stop immediately.
Each use of the code is written to the audit log (`auth.review_code_issued`) and the API log warns at startup while it is on.

Still to decide for a smooth review: the payment page. Reviewers cannot pay with real money, so either give them a test way to
complete checkout or tell them in the notes to stop at the payment page.
