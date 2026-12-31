import { getStorage } from './storage'
import { isOnline, OFFLINE_MESSAGE } from './connectivity'
import { searchQuery, type Filters } from './filters'
import type {
  ActorHint, Brand, Category, ChecklistItem, ChecklistTemplate, ConsignmentItem, Defect,
  FeeQuote, FeeRule, FeeSnapshot, Grade, InboundShipment, BenchReport, InspectionAnswer, InspectionReport,
  Intake, InventoryRow, Invoice, InvoiceDetail, ItemDetail, LedgerAccountBalance, LedgerTransactionView, LensRange, LensType, Listing, ListingDetail, ManagedListing, NewModel,
  AccountDeletionStatus, StaffAccountDeletion, StaffActivity, ReferencePage, PublicInvite, Address, AuthResult, CodeSent, KycReview, KycStatus, Order, OrderDetail, OrderLine, OrderSummary, Page, Payout, PayoutQueueRow, PayoutDestination, PayoutRecord, RefundRecord, RefundDue, SellBlock, SellerHome, BuyerHome, PaymentPreference, PaymentStatusView, PaymentMethods, ModelImageEntry, AdminModelList, ModelImageHistory, FeesView, CommissionBand, CompanyProfile, CompanyProfileView, StaffHome, StaffInsights, ConsoleSearch, ReturnCase, ReturnCaseView, ReturnForBuyer,
  Meta, MyRequests, Notifications, PaymentSessionView, PayoutAccountView, PhotographyGenre, PlatformSetting, Profile, ReviewRequest, InboundClock, PriceDecision, SendHomeRow, SessionInfo, SettingChange, SignUpDetails, WantedRequest, AuditPage, AuditQuery,
  PriceProposal, ProductModel, ProposalOutcome, ReasonCode, Reconciliation, RenderedReport, Reservation, SellerApproval, SensorFormat,
  EkycStarted, HomeView, KycDocumentView, MediaView, Mount, SellerApprovalView, UploadIntent, ReceiveInput, IntakeEvidence, Session, ShipmentLeg, SoldListing, StorageBin, Submission, SubmissionView, TransitionRule,
  ShutterCheck, ShutterSupport, StaffBuyingRow, StaffSellingRow, StaffUserDetail, StaffUserRow, Technician,
  CourierCharge, MonthCount, NewCourierCharge, Statement,
  VaultItem, AddGearInput, InsuranceRequest, InsuranceQueueRow, ListingSearchResult, InsuranceStart, InsuranceTerms, InsuranceDocument, PanView, PanPhoto, StaffPanView, PriceCutView, QuoteRequestInput, AddPolicyInput, InsuranceDeskDetail, NotificationSettings, DigilockerResult, StaffPayoutAccount,
  OrderLineEvent, ReturnEvidence, StaffOrderLine, DispatchInput, Payment, RecordPaymentInput, TeamView, TeamGrantResult, CancelRequest, StaffCancelRow, StaffCancelReason, HeldUnit, CancelDecision,
} from './types'

/**
 * Identity is a bearer token issued by the API's OTP flow.
 *
 * The roles that come back are used only to decide what to SHOW. Every call is
 * enforced server-side against `user_role`, because a browser cannot be trusted
 * to police itself — hiding a button is a courtesy, not a control.
 */
/** Where an uploaded photo belongs. */
export type UploadTarget = { ownerType: 'item' | 'order' | 'kyc' | 'model'; ownerId: string; role: string; defectId?: string }

const SESSION_KEY = 'trueglaz.session'

let session: Session | null = null
/**
 * What the phone app is, sent with every request so the server can refuse an
 * outdated copy a payment (TG-340). The website never sets it.
 */
let clientInfo: { platform: 'ios' | 'android'; version: string } | null = null
export function setClientInfo(info: { platform: 'ios' | 'android'; version: string } | null) {
  clientInfo = info
}

/** Told when the server answers 426: this version of the app may no longer place or pay for an order. */
let onUpdate: (() => void) | null = null
export function onUpdateRequired(handler: (() => void) | null) {
  onUpdate = handler
}

let onExpired: (() => void) | null = null

export const currentSession = (): Session | null => session

/** Called when the API rejects the token, so the app can send the user to sign in. */
export function onSessionExpired(handler: () => void) {
  onExpired = handler
}

export async function loadSession(): Promise<Session | null> {
  try {
    const raw = await getStorage().get(SESSION_KEY)
    session = raw ? (JSON.parse(raw) as Session) : null
  } catch {
    session = null
  }
  return session
}

export async function saveSession(next: Session | null): Promise<void> {
  session = next
  try {
    if (next) await getStorage().set(SESSION_KEY, JSON.stringify(next))
    else await getStorage().remove(SESSION_KEY)
  } catch {
    /* storage unavailable — the session still works for this tab */
  }
}

export function hasRole(s: Session | null, ...roles: string[]): boolean {
  if (!s) return false
  if (s.roles.includes('admin')) return true
  return roles.some((r) => s.roles.includes(r))
}

/**
 * Whether this person has a selling side at all.
 *
 * Not a role: an ordinary buyer and an ordinary seller both hold none. It is
 * the KYC gate's own output, so nobody is ever asked to declare which they are
 * — and nobody can answer it wrong.
 */
export const isSeller = (s: Session | null) => !!s?.sellerActivatedAt

export const isStaff = (s: Session | null) => hasRole(s, 'staff')
export const isTechnician = (s: Session | null) => hasRole(s, 'technician')
export const isAdmin = (s: Session | null) => !!s?.roles.includes('admin')
export const isOps = (s: Session | null) => isStaff(s) || isTechnician(s)

/**
 * Where the API lives. Web stays relative behind the dev proxy; a deployment
 * serving the app from another origin sets this to the API's URL.
 */
let origin = ''
export function setApiOrigin(value: string) {
  origin = value.replace(/\/$/, '')
}
const url = (p: string) => `${origin}/api/v1${p}`

/** A URL the API handed back: absolute (a bucket) as is, relative (this API) against its origin. */
export const apiAbsolute = (u: string) => (u.startsWith('/') ? `${origin}${u}` : u)

/** One notification as the console's live line sends it (TG-208). */
export interface LiveNotice {
  id: string
  code: string
  category: string
  title: string
  body: string
  link: string | null
  at: string
}

/**
 * The console's live line (TG-208): one long GET that the API writes Server-Sent
 * Events down. Read with fetch rather than EventSource so the sign-in goes in
 * the Authorization header like every other call, never in a URL.
 *
 * Resolves when the line ends (the server closed it, or [signal] aborted);
 * rejects when it could not be opened or broke. The caller reconnects.
 */
export async function openStaffStream(
  onNotice: (n: LiveNotice) => void,
  onReady: () => void,
  signal: AbortSignal,
): Promise<void> {
  const res = await fetch(url('/staff/stream'), {
    headers: { Accept: 'text/event-stream', ...(session ? { Authorization: `Bearer ${session.token}` } : {}) },
    signal,
    cache: 'no-store',
  })
  if (!res.ok || !res.body) throw new ApiError(res.status, 'The live line could not be opened')
  const reader = res.body.getReader()
  const text = new TextDecoder()
  let buf = ''
  for (;;) {
    const { value, done } = await reader.read()
    if (done) return
    buf += text.decode(value, { stream: true }).replace(/\r\n/g, '\n')
    let cut: number
    while ((cut = buf.indexOf('\n\n')) >= 0) {
      const block = buf.slice(0, cut); buf = buf.slice(cut + 2)
      let event = 'message'; const data: string[] = []
      for (const line of block.split('\n')) {
        if (line.startsWith(':')) continue // heartbeat
        if (line.startsWith('event:')) event = line.slice(6).trim()
        else if (line.startsWith('data:')) data.push(line.slice(5).replace(/^ /, ''))
      }
      if (event === 'ready') onReady()
      else if (event === 'notification' && data.length) {
        try { onNotice(JSON.parse(data.join('\n')) as LiveNotice) } catch { /* a malformed event is skipped, not fatal */ }
      }
    }
  }
}

/**
 * What to say when nothing answered.
 *
 * Relative calls go through whatever server delivered the page, so the address
 * in the URL is that server, not the API — say so, rather than pointing someone
 * at a port the API was never on.
 */
function unreachable(endpoint: string): string {
  // People using the app see a plain sentence; the technical detail is for a
  // developer running everything on this machine.
  if (origin && !/\/\/(localhost|127\.|10\.|192\.168\.)/.test(origin)) {
    return "Couldn't reach TrueGlaz just now. Check your connection and try again."
  }
  if (origin) return `Could not reach the API at ${origin}. Is it running?`
  if (typeof location === 'undefined') return `No answer for ${url(endpoint)}.`
  return `No answer from ${location.origin}, the server this page came from. ` +
    'The API is reached through it, so check that it is still running and that ' +
    'this tab is on the port it is using.'
}

/** Carries the server's own explanation, which is usually the useful part. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    /** A machine-readable reason, where the status alone is ambiguous. */
    readonly code?: string,
  ) {
    super(message)
    this.name = 'ApiError'
  }
}

async function request<T>(endpoint: string, init?: RequestInit): Promise<T> {
  const method = (init?.method ?? 'GET').toUpperCase()
  // Anything that changes something needs the server there and then. Nothing
  // is queued to send later, so a payment or an order cannot go twice (TG-156).
  if (method !== 'GET' && !isOnline()) throw new ApiError(0, OFFLINE_MESSAGE, 'offline')
  let res: Response
  try {
    res = await fetch(url(endpoint), {
      ...init,
      headers: {
        Accept: 'application/json',
        ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
        ...(session ? { Authorization: `Bearer ${session.token}` } : {}),
        ...(clientInfo ? { 'X-App-Platform': clientInfo.platform, 'X-App-Version': clientInfo.version } : {}),
        ...(init?.headers as Record<string, string> | undefined),
      },
    })
  } catch {
    // fetch only rejects when the request never got an answer at all: nothing
    // listening, DNS gone, the connection dropped. That is a different fault
    // from the API returning an error, and naming it precisely matters —
    // the old message read "Could not reach the API at http://localhost:5174/…"
    // when the API was on 8080 and the thing that had gone away was the dev
    // server the page itself came from.
    throw isOnline()
      ? new ApiError(0, unreachable(endpoint), 'unreachable')
      : new ApiError(0, OFFLINE_MESSAGE, 'offline')
  }

  if (!res.ok) {
    let detail = `${res.status} ${res.statusText}`
    let code: string | undefined
    try {
      const body = await res.json()
      if (body?.message) detail = body.message
      if (body?.code) code = body.code
    } catch {
      /* non-JSON error body; the status line is all we have */
    }

    // Two very different things answer 401: the session is gone, and the
    // one-time code you just typed was wrong. Signing someone out for a typo
    // loses whatever they were in the middle of, so only the first clears it.
    if (res.status === 401 && session && code !== 'code_invalid') {
      void saveSession(null)
      onExpired?.()
    }

    // This copy of the app is too old to take a payment: the app puts up its update page.
    if (res.status === 426 && code === 'app_update_required') onUpdate?.()

    throw new ApiError(res.status, detail, code)
  }

  if (res.status === 204) return undefined as T
  const text = await res.text()
  return (text ? JSON.parse(text) : undefined) as T
}

const get = <T,>(p: string) => request<T>(p)

/**
 * A direct upload with progress where the platform reports it (XMLHttpRequest,
 * in browsers and React Native), falling back to fetch. Used for the unboxing
 * video, where a 100 MB upload without a progress bar reads as a hung screen.
 */
function putWithProgress(
  url: string, method: string, headers: Record<string, string>, body: Blob, onProgress?: (f: number) => void, signal?: AbortSignal,
): Promise<void> {
  const fail = (status: number) => new ApiError(status, 'The upload did not go through — please check your connection and try again')
  if (typeof XMLHttpRequest === 'undefined' || !onProgress) {
    return fetch(url, { method, headers, body, signal }).then((r) => { if (!r.ok) throw fail(r.status) })
  }
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    signal?.addEventListener('abort', () => { xhr.abort(); reject(new ApiError(0, 'Upload cancelled')) })
    xhr.open(method, url)
    Object.entries(headers).forEach(([k, v]) => xhr.setRequestHeader(k, v))
    xhr.upload.onprogress = (e) => { if (e.lengthComputable) onProgress(e.loaded / e.total) }
    xhr.onload = () => (xhr.status >= 200 && xhr.status < 300 ? (onProgress(1), resolve()) : reject(fail(xhr.status)))
    xhr.onerror = () => reject(fail(0))
    xhr.send(body)
  })
}
const post = <T,>(p: string, body?: unknown) =>
  request<T>(p, { method: 'POST', body: JSON.stringify(body ?? {}) })
const patch = <T,>(p: string, body?: unknown) =>
  request<T>(p, { method: 'PATCH', body: JSON.stringify(body ?? {}) })
const del = <T,>(p: string) => request<T>(p, { method: 'DELETE' })
const put = <T,>(p: string, body?: unknown) =>
  request<T>(p, { method: 'PUT', body: JSON.stringify(body ?? {}) })

/**
 * Fetches a file rather than JSON.
 *
 * The statement is an attachment, so the JSON helpers do not fit — but it still
 * has to carry the bearer token, which is why this is not simply a link the
 * browser follows. The caller gets the bytes and the name the server chose.
 */
async function download(endpoint: string, fallbackName = 'download'): Promise<{ blob: Blob; filename: string }> {
  let res: Response
  try {
    res = await fetch(url(endpoint), {
      headers: session ? { Authorization: `Bearer ${session.token}` } : {},
    })
  } catch {
    throw isOnline() ? new ApiError(0, unreachable(endpoint), 'unreachable') : new ApiError(0, OFFLINE_MESSAGE, 'offline')
  }
  if (!res.ok) {
    let detail = `${res.status} ${res.statusText}`
    try { const body = await res.json(); if (body?.message) detail = body.message } catch { /* status line only */ }
    throw new ApiError(res.status, detail)
  }
  // filename*= is the encoded form; filename= the plain one. Either will do for
  // a name made of ASCII, which the server's is.
  const disposition = res.headers.get('Content-Disposition') ?? ''
  const filename = /filename\*?=(?:UTF-8'')?"?([^";]+)"?/i.exec(disposition)?.[1] ?? fallbackName
  return { blob: await res.blob(), filename: decodeURIComponent(filename) }
}

const dateRange = (from?: string | null, to?: string | null) => {
  const q = new URLSearchParams()
  if (from) q.set('from', from)
  if (to) q.set('to', to)
  const text = q.toString()
  return text ? `?${text}` : ''
}

export interface BrowseParams {
  q?: string
  grade?: string
  maxPriceMinor?: number
  page?: number
  size?: number
}

/** One item a seller is consigning: what the sell form sends to add or edit it. */
export interface SellItemInput {
  productModelId?: string | null
  modelFreeText?: string | null
  categoryId: string
  brandId: string
  // The API refuses an item with any of these blank: they are what a buyer
  // reads and what we check the serial against, so they are not optional.
  description: string
  reasonToSell: string
  underWarranty: boolean
  hasBill: boolean
  hasBox: boolean
  hasAccessories: boolean
  serialNumber: string
  declaredGradeCode: string
  askingAmountMinor: number
  floorAmountMinor: number
  declaredValueMinor?: number | null
  includedAccessories?: string[] | null
}

export const api = {
  // -- what this deployment is ---------------------------------------------
  /**
   * Answers one question: does paying here move real money? The API derives it
   * from the payment provider it actually has wired, so it cannot disagree with
   * reality the way a build-time flag in this bundle could.
   */
  meta: () => get<Meta>('/meta'),

  // -- auth ---------------------------------------------------------------
  requestCode: (contact: string) =>
    post<{ sent: boolean; expiresAt: string; devCode: string | null; expiresInSeconds?: number; resendInSeconds?: number }>('/auth/request-code', { contact }),
  /**
   * A correct code either signs you in or tells you there is no account yet.
   *
   * token and user are null exactly when newUser is true — the code is still
   * live at that point, and signUp is what spends it.
   */
  verifyCode: (contact: string, code: string) =>
    post<AuthResult>('/auth/verify', { contact, code }),
  /**
   * Follows a verify that answered newUser, with the same code.
   *
   * `contact` is whichever one the code went to, and the server refuses the
   * request unless it is one of the two on the form — so an account cannot be
   * registered under contacts nobody proved.
   */
  signUp: (contact: string, code: string, details: SignUpDetails) =>
    post<AuthResult>('/auth/sign-up', { contact, code, ...details }),

  /** Fills the signup form's genre box. Public: nobody is signed in yet. */
  photographyGenres: () => get<PhotographyGenre[]>('/auth/photography-genres'),
  me: () => get<{
    userId: string
    displayName: string
    email: string | null
    roles: string[]
    // Restoring a session on boot rebuilds it from here, so this has to be
    // declared or a later refactor drops the selling side on every reload.
    sellerActivatedAt: string | null
  }>('/auth/me'),
  logout: () => post<{ ok: boolean }>('/auth/logout'),

  // -- catalogue (public) --------------------------------------------------
  /** The shop's search: results, total and the live filter options. */
  searchListings: (f: Filters, page = 0, size = 24) =>
    get<ListingSearchResult>(`/listings/search?${searchQuery(f, page, size)}`),
  listings(p: BrowseParams = {}) {
    const qs = new URLSearchParams()
    if (p.q) qs.set('q', p.q)
    if (p.grade) qs.set('grade', p.grade)
    if (p.maxPriceMinor) qs.set('maxPriceMinor', String(p.maxPriceMinor))
    qs.set('page', String(p.page ?? 0))
    qs.set('size', String(p.size ?? 60))
    return get<Page<Listing>>(`/listings?${qs}`)
  },
  listing: (id: string) => get<ListingDetail>(`/listings/${id}`),
  /** What has recently gone, and for how much. Public; carries no identities. */
  /** The whole shop front in one call. Public; carries no identities. */
  home: () => get<HomeView>('/home'),
  homeBrowse: () => get<import('./types').HomeBrowse>('/home/browse'),
  suggest: (q: string) => get<import('./types').SearchSuggestions>(`/search/suggest?q=${encodeURIComponent(q)}`),

  /** Ask UIDAI to send a code to the mobile registered against this Aadhaar. */
  startEkyc: (aadhaarNumber: string) =>
    post<EkycStarted>('/kyc/ekyc/start', { aadhaarNumber }),

  /** Exchange the code for the identity. Verifies on the spot — no queue. */
  verifyEkyc: (otp: string) => post<KycStatus>('/kyc/ekyc/verify', { otp }),
  /** Aadhaar from DigiLocker: a consent link to open, then finish once the person is back. */
  startDigilocker: (consent: boolean, fromApp = false) =>
    post<{ url: string }>('/kyc/digilocker/start', { consent, fromApp }),
  completeDigilocker: () => post<DigilockerResult>('/kyc/digilocker/complete', {}),

  /** Someone's identity documents. Theirs, or ops — nobody else. */
  kycDocuments: (userId: string) => get<KycDocumentView[]>(`/kyc/${userId}/documents`),
  myKycDocuments: () => get<KycDocumentView[]>('/kyc/mine/documents'),

  /** Gear the signed-in buyer saved, on-sale first (TG-333). */
  wishlist: () => get<import('./types').WishlistEntry[]>('/wishlist/listings'),
  saveToWishlist: (listingId: string) => put<void>(`/wishlist/listings/${listingId}`),
  removeFromWishlist: (listingId: string) => del<void>(`/wishlist/listings/${listingId}`),

  /** The photographs on a unit that the caller is allowed to see. */
  itemMedia: (itemId: string) => get<MediaView[]>(`/items/${itemId}/media`),
  /** Staff and technicians: take a listing photograph off a unit (TG-329). */
  removeListingPhoto: (itemId: string, mediaId: string) =>
    del<void>(`/items/${itemId}/media/listing/${mediaId}`),
  /** The seller takes a photo off their own item, while it is still a draft (TG-395). */
  removeSubmissionPhoto: (itemId: string, mediaId: string) =>
    del<void>(`/items/${itemId}/media/submission/${mediaId}`),
  /** Take a photograph off a defect, while photos can still change (TG-372). */
  removeDefectPhoto: (defectId: string, mediaId: string) =>
    del<void>(`/defects/${defectId}/photos/${mediaId}`),
  /** Staff and technicians: set the order buyers see the listing photographs in (TG-329). */
  reorderListingPhotos: (itemId: string, mediaIds: string[]) =>
    put<MediaView[]>(`/items/${itemId}/media/listing/order`, { mediaIds }),

  /** One cover photograph per unit, batched — the catalogue draws many tiles. */
  covers: (itemIds: string[]) =>
    itemIds.length === 0
      ? Promise.resolve({} as Record<string, MediaView>)
      : get<Record<string, MediaView>>(`/media/covers?itemIds=${itemIds.join(',')}`),

  /**
   * Upload a photograph.
   *
   * Three steps, hidden here because every caller wants the same three: ask the
   * API for somewhere to put the bytes, PUT them straight at it, then have the
   * API check what actually landed.
   *
   * The middle step deliberately does not go through `request` — it carries no
   * Authorization header and no JSON, and in production it is not even our
   * origin. The upload target is signed; that is what authorises it.
   */
  uploadPhoto: (file: File, target: UploadTarget): Promise<MediaView> =>
    api.uploadMedia(
      file,
      file.type || (/\.png$/i.test(file.name) ? 'image/png' : /\.webp$/i.test(file.name) ? 'image/webp' : 'image/jpeg'),
      target,
    ),

  /**
   * The same three steps for any platform. The caller prepares the bytes: the
   * browser passes the picked `File`; the phone app first turns whatever the
   * camera produced (often a large HEIC, which the server cannot read) into a
   * reasonably sized JPEG. That preparation stays in each app, so this package
   * needs nothing platform-specific.
   */
  uploadMedia: async (body: Blob, contentType: string, target: UploadTarget, onProgress?: (f: number) => void): Promise<MediaView> => {
    const intent = await post<UploadIntent>('/media/intent', { ...target, contentType, bytes: body.size })
    // A relative target (the local media store) must go to the API's origin,
    // not the page's: from the app there is no page origin at all.
    const putUrl = apiAbsolute(intent.url)
    if (onProgress) {
      // With progress (the app's photo tiles fill as the bytes go, TG-192).
      await putWithProgress(putUrl, intent.method, intent.headers, body, onProgress)
    } else {
      const put = await fetch(putUrl, { method: intent.method, headers: intent.headers, body })
      if (!put.ok) throw new ApiError(put.status, 'The upload did not go through — please try again')
    }
    return post<MediaView>('/media/seal', { ticket: intent.ticket })
  },
  recentlySold: (limit = 6) => get<SoldListing[]>(`/listings/recently-sold?limit=${limit}`),
  grades: () => get<Grade[]>('/grades'),
  reasonCodes: (domain: string) => get<ReasonCode[]>(`/reason-codes?domain=${encodeURIComponent(domain)}`),
  brands: () => get<Brand[]>('/brands'),
  mounts: () => get<Mount[]>('/mounts'),
  categories: () => get<Category[]>('/categories'),
  models: () => get<Page<ProductModel>>('/models?size=1000'),
  /** Every model's current picture. Public; read once by the web app (see useModelImage). */
  modelImages: () => get<{ models: ModelImageEntry[] }>('/models/images'),
  adminModels: (q: { q?: string; brand?: string; category?: string; show?: string } = {}) =>
    get<AdminModelList>('/admin/models?' + new URLSearchParams(Object.entries(q).filter(([, v]) => v) as [string, string][]).toString()),
  modelImageHistory: (modelId: string) => get<ModelImageHistory[]>(`/admin/models/${modelId}/images`),
  setModelOrigin: (modelId: string, country: string | null) => post<{ country: string | null }>(`/admin/models/${modelId}/origin`, { country }),
  removeModelImage: (modelId: string) => del<{ status: string }>(`/admin/models/${modelId}/image`),
  restoreModelImage: (modelId: string) => post<{ status: string }>(`/admin/models/${modelId}/image/restore`),
  /** Type-ahead for the consignment form. Matches the brand as well as the name. */
  searchModels: (q: string, size = 12) =>
    get<Page<ProductModel>>(`/models?q=${encodeURIComponent(q)}&size=${size}`),
  lensTypes: () => get<LensType[]>('/lens-types'),
  lensRanges: () => get<LensRange[]>('/lens-ranges'),
  sensorFormats: () => get<SensorFormat[]>('/sensor-formats'),
  transitionRules: () => get<TransitionRule[]>('/transition-rules'),
  settings: () => get<PlatformSetting[]>('/settings'),
  /** The application-wide audit trail, newest first. Admin only. */
  /** The trail as a CSV file (admin; the export is itself recorded). The filters are the screen's own. */
  auditExport: (q: Pick<AuditQuery, 'action' | 'source'> = {}) => {
    const p = new URLSearchParams()
    if (q.action) p.set('action', q.action)
    if (q.source) p.set('source', q.source)
    const text = p.toString()
    return download(`/admin/audit/export${text ? `?${text}` : ''}`, 'trueglaz-audit.csv')
  },
  auditLog: (q: AuditQuery = {}) => {
    const p = new URLSearchParams()
    for (const [k, v] of Object.entries(q)) if (v != null && v !== '') p.set(k, String(v))
    const qs = p.toString()
    return get<AuditPage>(`/admin/audit${qs ? `?${qs}` : ''}`)
  },
  feeQuote: (salePriceMinor: number) => get<FeeQuote>(`/fee-quote?salePriceMinor=${salePriceMinor}`),
  feeRules: () => get<FeeRule[]>('/fee-rules'),
  actors: () => get<ActorHint[]>('/dev/actors'),

  // -- buyer ---------------------------------------------------------------
  reserve: (listingId: string) => post<Reservation>(`/listings/${listingId}/reserve`),
  releaseReservation: (id: string) => post<Reservation>(`/reservations/${id}/release`),
  checkout: (
    reservationId: string,
    deliveryAddress: Record<string, unknown>,
    /** Buying for a business: the invoice is made out to it (TG-119). */
    business?: { name: string; gstin: string } | null,
  ) =>
    post<Order>(`/reservations/${reservationId}/checkout`, {
      deliveryAddress,
      ...(business ? { business } : {}),
      // Omitted rather than sent empty: the server treats a blank code as
      // "no code", but a request that says nothing is clearer than one that
      // says nothing twice.
    }),
  /**
   * Opens a payment with the gateway and returns somewhere to pay.
   *
   * It does NOT report success: whether money moved arrives separately and
   * signed, straight from the gateway to the API. There is deliberately no
   * client call that can say "this order is paid" — there used to be, and a
   * buyer could call it without paying.
   */
  paymentSession: (orderId: string, pref?: PaymentPreference) =>
    post<PaymentSessionView>(`/orders/${orderId}/payment-session`, pref),
  /** Where the latest try at paying stands, as the gateway told the API. Read-only. */
  paymentStatus: (orderId: string) => get<PaymentStatusView>(`/orders/${orderId}/payment-status`),
  paymentMethods: () => get<PaymentMethods>('/payments/methods'),
  /**
   * Hands the API what the gateway's in-page checkout (Razorpay) returned. The
   * API checks the gateway's signature and fetches the payment from the gateway
   * before booking anything; this cannot mark an unpaid order paid.
   */
  paymentConfirm: (orderId: string, fields: Record<string, string>) =>
    post<{ status: 'captured' | 'duplicate' | 'failed' | 'pending' | string }>(`/orders/${orderId}/payment-confirm`, fields),
  /** Admin: send a cancelled order's money back through the gateway, and record it. */
  refundViaGateway: (orderId: string, note?: string) =>
    post<{ refundId: string }>(`/orders/${orderId}/refund-via-gateway`, { note: note ?? null }),
  /** A new address for an order that is still waiting for payment. */
  changeOrderAddress: (orderId: string, deliveryAddress: Record<string, unknown>) =>
    put<Order>(`/orders/${orderId}/delivery-address`, { deliveryAddress }),

  /**
   * Pays your own order where the gateway is the stub, which is development and
   * the demo environment. Absent wherever a real gateway is configured — there
   * the browser is sent to the gateway's own page instead, and this is never
   * called.
   */
  stubPay: (orderId: string, outcome: 'approve' | 'decline' = 'approve') =>
    post<{ status: string }>(`/payments/stub/pay/${orderId}`, { outcome }),
  /** Everything the orders list draws, in one call. */
  myOrders: () => get<OrderSummary[]>('/orders'),
  order: (id: string) => get<OrderDetail>(`/orders/${id}`),
  acceptLine: (lineId: string, byWindowExpiry = false, reason?: string) =>
    post<OrderLine>(`/order-lines/${lineId}/accept?byWindowExpiry=${byWindowExpiry}`, byWindowExpiry ? { reason: reason ?? '' } : undefined),
  /** Cancelling a paid line before delivery (TG-93): the buyer asks, staff decide. */
  cancelReasons: () => get<{ code: string; label: string }[]>('/cancellations/reasons'),
  requestCancel: (lineId: string, reasonCode: string, note?: string) =>
    post<CancelRequest>(`/order-lines/${lineId}/cancel-request`, { reasonCode, note: note?.trim() || null }),
  withdrawCancel: (lineId: string) => post<CancelRequest>(`/order-lines/${lineId}/cancel-request/withdraw`, {}),
  cancelRequestFor: (lineId: string) => get<CancelRequest | null>(`/order-lines/${lineId}/cancel-request`),
  cancellations: (state?: string) => get<StaffCancelRow[]>(`/cancellations${state ? `?state=${state}` : ''}`),
  approveCancel: (lineId: string, note?: string) => post<CancelDecision>(`/cancellations/${lineId}/approve`, { note: note?.trim() || null }),
  /** Staff call off a paid order we cannot fulfil (TG-425). */
  staffCancelReasons: () => get<StaffCancelReason[]>('/cancellations/staff-reasons'),
  cancelByStaff: (lineId: string, body: { reasonCode: string; message: string; item?: 'hold' | 'relist' }) =>
    post<CancelDecision>(`/order-lines/${lineId}/cancel`, body),
  heldUnits: () => get<HeldUnit[]>('/cancellations/held'),
  declineCancel: (lineId: string, note: string) => post<CancelRequest>(`/cancellations/${lineId}/decline`, { note }),
  /** Everything that happened to a line: the buyer's part of it, or all of it for staff. */
  lineHistory: (lineId: string) => get<OrderLineEvent[]>(`/order-lines/${lineId}/history`),
  staffHome: () => get<StaffHome>('/staff/home'),
  staffInsights: () => get<StaffInsights>('/staff/insights'),
  staffSearch: (q: string) => get<ConsoleSearch>(`/staff/search?q=${encodeURIComponent(q)}`),
  sellerHome: () => get<SellerHome>('/seller/home'),
  buyerHome: () => get<BuyerHome>('/buyer/home'),

  // -- returns -------------------------------------------------------------
  returnRequest: (lineId: string, reasonCode: string, note: string | undefined, unboxingVideoId: string) =>
    post<ReturnCase>(`/order-lines/${lineId}/return-request`, { reasonCode, note: note?.trim() || null, unboxingVideoId }),
  /**
   * The unboxing video for a return (MP4, MOV or WebM, up to 200 MB): ask, PUT
   * straight to the store, then have the API check what landed. [onProgress]
   * gets 0..1 where the platform can report it.
   */
  uploadReturnVideo: async (
    lineId: string, body: Blob, contentType: string, fileName?: string, onProgress?: (f: number) => void,
  ): Promise<ReturnEvidence> => {
    const intent = await post<UploadIntent>(`/order-lines/${lineId}/return-video/intent`, { contentType, bytes: body.size })
    await putWithProgress(apiAbsolute(intent.url), intent.method, intent.headers, body, onProgress)
    return post<ReturnEvidence>('/return-videos/seal', { ticket: intent.ticket, fileName })
  },
  /** A short-lived link to an unboxing video (the buyer who sent it, or staff). */
  returnVideoLink: async (videoId: string) => {
    const l = await get<{ url: string; contentType: string; fileName: string | null }>(`/return-videos/${videoId}/link`)
    return { ...l, url: apiAbsolute(l.url) }
  },
  returnForLine: (lineId: string) => get<ReturnForBuyer | null>(`/order-lines/${lineId}/return`),
  returns: (state?: string) => get<ReturnCaseView[]>(`/returns${state ? `?state=${state}` : ''}`),
  returnApprove: (lineId: string, courierCode?: string, trackingNumber?: string) =>
    post<ReturnCase>(`/returns/${lineId}/approve`, { courierCode: courierCode || null, trackingNumber: trackingNumber || null }),
  returnDecline: (lineId: string, note: string) => post<ReturnCase>(`/returns/${lineId}/decline`, { note }),
  returnReceive: (lineId: string) => post<ReturnCase>(`/returns/${lineId}/receive`, {}),
  returnInspect: (lineId: string, body: { serialMatches: boolean; conditionOk: boolean; accessoriesOk: boolean; note?: string }) =>
    post<ReturnCase>(`/returns/${lineId}/inspect`, body),
  returnResolve: (lineId: string, outcome: 'refund' | 'reject', note?: string) =>
    post<ReturnCase>(`/returns/${lineId}/resolve`, { outcome, note: note?.trim() || null }),
  returnClose: (lineId: string, outcome: 'refund' | 'sale_stands', note: string) =>
    post<ReturnCase>(`/returns/${lineId}/close`, { outcome, note }),
  /** The seller calls off a submission that has not shipped. */
  withdrawSubmission: (submissionId: string) => post<unknown>(`/submissions/${submissionId}/withdraw`),
  /** The seller takes their own listed item off sale; it is then returned to them. */
  withdrawItem: (itemId: string, note?: string) =>
    post<unknown>(`/items/${itemId}/withdraw`, { note: note?.trim() || null }),
  /** Admin: where an approved payout is to be sent. Audited. */
  payoutDestination: (payoutId: string) => get<PayoutDestination>(`/payouts/${payoutId}/destination`),
  /** Money we hold for cancelled orders, owed back to buyers. */
  refundsDue: () => get<RefundDue[]>('/refunds/due'),
  /** Admin: record a refund sent by hand, with the transaction's reference, the day it went and how (TG-288). */
  refundOrder: (orderId: string, body: { reference: string; refundedOn?: string; method?: string; note?: string }) =>
    post<unknown>(`/orders/${orderId}/refund`, { reference: body.reference.trim(), refundedOn: body.refundedOn || null, method: body.method || null, note: body.note?.trim() || null }),

  // -- admin settings ------------------------------------------------------
  adminSettings: () => get<PlatformSetting[]>('/admin/settings'),
  setSetting: (key: string, value: string) =>
    put<PlatformSetting>(`/admin/settings/${encodeURIComponent(key)}`, { value }),
  settingHistory: () => get<SettingChange[]>('/admin/settings/history'),
  adminFees: () => get<FeesView>('/admin/fees'),
  setCommissionBands: (bands: CommissionBand[]) => put<CommissionBand[]>('/admin/fees/commission', { bands }),
  adminCompany: () => get<CompanyProfileView>('/admin/company'),
  setCompany: (profile: CompanyProfile) => put<CompanyProfileView>('/admin/company', profile),
  companyHistory: () => get<{ profile: CompanyProfile; changedAt: string | null; changedBy: string | null }[]>('/admin/company/history'),
  companyStates: () => get<Record<string, string>>('/admin/company/states'),


  // -- staff: people -------------------------------------------------------
  staffUsers: (q = '', sellingState = '') =>
    get<StaffUserRow[]>(`/staff/users?q=${encodeURIComponent(q)}&sellingState=${encodeURIComponent(sellingState)}`),
  staffUser: (userId: string) => get<StaffUserDetail>(`/staff/users/${userId}`),
  staffActivity: (userId: string, group?: string) =>
    get<StaffActivity>(`/staff/users/${userId}/activity${group ? `?group=${encodeURIComponent(group)}` : ''}`),
  /** The staff price guide: one price per model and condition (TG-254). */
  referencePrices: (q: string, filter: string, page: number) =>
    get<ReferencePage>(`/admin/reference-prices?q=${encodeURIComponent(q)}&filter=${encodeURIComponent(filter)}&page=${page}`),
  setReferencePrice: (modelId: string, grade: string, amountMinor: number) =>
    put<void>(`/admin/reference-prices/${modelId}/${encodeURIComponent(grade)}`, { amountMinor }),
  /** Payout accounts the bank check could not clear, and the decision on them. */
  payoutReviews: () => get<StaffPayoutAccount[]>('/staff/users/payout-reviews'),
  staffPayoutAccount: (userId: string) => get<StaffPayoutAccount | null>(`/staff/users/${userId}/payout-account`),
  approvePayoutAccount: (userId: string, note?: string) =>
    post<StaffPayoutAccount>(`/staff/users/${userId}/payout-account/approve`, { note: note ?? null }),
  rejectPayoutAccount: (userId: string, reason: string) =>
    post<StaffPayoutAccount>(`/staff/users/${userId}/payout-account/reject`, { reason }),
  staffUserSelling: (userId: string) => get<StaffSellingRow[]>(`/staff/users/${userId}/selling`),
  staffUserBuying: (userId: string) => get<StaffBuyingRow[]>(`/staff/users/${userId}/buying`),
  approveSelling: (userId: string, note?: string) =>
    post<StaffUserDetail>(`/staff/users/${userId}/selling/approve`, { note: note ?? null }),
  rejectSelling: (userId: string, note?: string) =>
    post<StaffUserDetail>(`/staff/users/${userId}/selling/reject`, { note: note ?? null }),

  // -- admin: balance sheet ------------------------------------------------
  balanceSheet: (from?: string | null, to?: string | null) =>
    get<Statement>(`/admin/balance-sheet${dateRange(from, to)}`),
  balanceSheetMonths: () => get<MonthCount[]>('/admin/balance-sheet/months'),
  downloadStatement: (from?: string | null, to?: string | null) =>
    download(`/admin/balance-sheet/export${dateRange(from, to)}`, 'statement.xlsx'),
  addCourierCharge: (itemId: string, body: NewCourierCharge) =>
    post<CourierCharge>(`/admin/balance-sheet/items/${itemId}/courier-charges`, body),
  voidCourierCharge: (id: string) => del<void>(`/admin/balance-sheet/courier-charges/${id}`),

  // -- identity ------------------------------------------------------------
  myKyc: () => get<KycStatus>('/kyc/mine'),
  submitKyc: (body: {
    legalName: string; dob?: string | null; idType: string; idNumber: string; gstin?: string | null
  }) => post<KycStatus>('/kyc', body),
  kycQueue: () => get<KycReview[]>('/kyc/queue'),
  verifyKyc: (userId: string) => post<KycReview>(`/kyc/${userId}/verify`),
  rejectKyc: (userId: string, reasonCode: string) =>
    post<KycReview>(`/kyc/${userId}/reject`, { reasonCode }),

  // -- seller --------------------------------------------------------------
  /** Ask before opening the item form: why this seller may not start, or null (TG-411). */
  startCheck: () => get<{ block: SellBlock | null }>('/submissions/start-check'),
  createSubmission: (pricingMode: string) => post<Submission>('/submissions', { pricingMode }),
  mySubmissions: () => get<Submission[]>('/submissions'),
  submission: (id: string) => get<SubmissionView>(`/submissions/${id}`),
  addItem: (
    submissionId: string,
    body: SellItemInput,
  ) => post<ConsignmentItem>(`/submissions/${submissionId}/items`, body),
  /** Change an item still in draft — the review page's Edit (TG-138). Same body as addItem. */
  updateDraftItem: (submissionId: string, itemId: string, body: SellItemInput) =>
    put<ConsignmentItem>(`/submissions/${submissionId}/items/${itemId}`, body),
  submitSubmission: (id: string) => post<Submission>(`/submissions/${id}/submit`),
  /** The seller records the courier handoff for a pre-approved parcel. */
  shipSubmission: (
    id: string,
    body: {
      arrangedBy: 'trueglaz' | 'third_party'
      courierName?: string | null
      consignmentId?: string | null
      shippedDate?: string | null
      weightGrams?: number | null
    },
  ) => post<InboundShipment>(`/submissions/${id}/ship`, body),
  myItems: () => get<ConsignmentItem[]>('/items/mine'),
  item: (id: string) => get<ItemDetail>(`/items/${id}`),
  myApprovals: () => get<SellerApprovalView[]>('/seller-approvals'),
  approval: (id: string) => get<SellerApprovalView>(`/seller-approvals/${id}`),
  decideApproval: (id: string, decision: string, counterAmountMinor?: number | null) =>
    post<SellerApproval>(`/seller-approvals/${id}/decision`, {
      decision,
      counterAmountMinor: counterAmountMinor ?? null,
    }),
  myPayouts: () => get<Payout[]>('/payouts/mine'),
  myPayoutAccount: () => get<PayoutAccountView | null>('/profile/payout-account'),

  // -- my account ----------------------------------------------------------
  profile: () => get<Profile>('/profile'),

  notifications: () => get<Notifications>('/profile/notifications'),
  /** Both of these answer with the whole list, so the badge and the rows stay in step. */
  markNotificationRead: (id: string) =>
    post<Notifications>(`/profile/notifications/${id}/read`),
  markAllNotificationsRead: () => post<Notifications>('/profile/notifications/read-all'),
  updateProfile: (displayName: string) => patch<Profile>('/profile', { displayName }),
  /** Saved unverified, no code (TG-178): SMS updates go there; it does not sign anyone in. */
  updatePhone: (phone: string) => put<Profile>('/profile/phone', { phone }),

  /** Sends a code to the NEW contact: what needs proving is that you can read mail there. */
  requestContactCode: (contact: string) => post<CodeSent>('/profile/contact/request-code', { contact }),
  confirmContact: (contact: string, code: string) =>
    post<Profile>('/profile/contact/confirm', { contact, code }),

  /** Sends a code to the contact already on file, before money is redirected. */
  requestPayoutCode: () => post<CodeSent>('/profile/payout-account/request-code'),
  // -- leaving (TG-125) --
  accountDeletion: () => get<AccountDeletionStatus>('/profile/account-deletion'),
  requestDeletionCode: () => post<CodeSent>('/profile/account-deletion/request-code'),
  confirmDeletion: (code: string) => post<AccountDeletionStatus>('/profile/account-deletion/confirm', { code }),
  cancelDeletion: () => del<AccountDeletionStatus>('/profile/account-deletion'),
  /** Everything held about the account, as the JSON the server would attach. */
  myData: () => get<Record<string, unknown>>('/profile/export'),
  /** The same, as a file (website): bytes plus the server's file name. */
  myDataFile: () => download('/profile/export', `trueglaz-my-data-${new Date().toISOString().slice(0, 10)}.json`),
  staffAccountDeletions: () => get<StaffAccountDeletion[]>('/staff/account-deletions'),
  /**
   * For a bank account already on file, leave accountNumber blank to keep the
   * saved number (only its last four digits are ever sent back to us).
   */
  savePayoutAccount: (body: {
    code: string
    method: string
    accountHolderName: string
    accountNumber?: string | null
    ifsc?: string | null
    upiVpa?: string | null
  }) => post<PayoutAccountView>('/profile/payout-account', body),
  /** Payouts wait until a new account is added; refused (409) while one is being sent to it. */
  removePayoutAccount: () => del<void>('/profile/payout-account'),

  myAddresses: () => get<Address[]>('/profile/addresses'),
  addAddress: (body: {
    label?: string | null
    recipientName: string
    line1: string
    line2?: string | null
    city: string
    state?: string
    pincode: string
    phone?: string | null
    isDefault?: boolean
  }) => post<Address[]>('/profile/addresses', body),
  updateAddress: (id: string, body: {
    label?: string | null
    recipientName: string
    line1: string
    line2?: string | null
    city: string
    state?: string
    pincode: string
    phone?: string | null
    isDefault?: boolean
  }) => put<Address[]>(`/profile/addresses/${id}`, body),
  makeDefaultAddress: (id: string) => post<Address[]>(`/profile/addresses/${id}/default`),
  removeAddress: (id: string) => del<Address[]>(`/profile/addresses/${id}`),

  mySessions: () => get<SessionInfo[]>('/profile/sessions'),
  signOutOtherSessions: () => post<{ revoked: number }>('/profile/sessions/revoke-others'),

  // -- ops -----------------------------------------------------------------
  pendingSubmissions: () => get<Submission[]>('/ops/submissions/pending'),
  inboundClock: () => get<InboundClock[]>('/ops/submissions/inbound-clock'),
  extendShipBy: (id: string, days: number) => post<Submission>(`/ops/submissions/${id}/extend`, { days }),
  /** Staff chasing a seller who has not posted an approved box (TG-361). Once a day per box. */
  remindSeller: (id: string) => post<Submission>(`/ops/submissions/${id}/remind`, {}),
  /** Prices still waiting on a seller, soonest deadline first (TG-365). */
  priceDecisions: () => get<PriceDecision[]>('/ops/price-decisions'),
  sendHomeList: () => get<SendHomeRow[]>('/ops/send-home'),
  /** Settle what a seller reported about their return (TG-413). The note is sent to the seller. */
  settleReturnProblem: (itemId: string, outcome: string, note: string) => post<void>(`/ops/send-home/${itemId}/problem/settle`, { outcome, note }),
  sendHomeDelivered: (itemId: string) => post<void>(`/ops/send-home/${itemId}/delivered`, {}),
  /** Chase a seller who has not answered a price (TG-365). Once a day per item. */
  remindPriceDecision: (approvalId: string) => post<PriceDecision>(`/ops/price-decisions/${approvalId}/remind`, {}),
  lapseSubmission: (id: string) => post<Submission>(`/ops/submissions/${id}/lapse`),
  /** Approve a submission and issue its inbound label; the comment is required and kept on the record (TG-210). */
  preApprove: (id: string, courierCode: string, note: string) =>
    post<InboundShipment>(`/ops/submissions/${id}/pre-approve`, { courierCode, note }),
  rejectSubmission: (id: string, reasonCode: string, note?: string) =>
    post<Submission>(`/ops/submissions/${id}/reject`, { reasonCode, note: note ?? null }),
  markInTransit: (shipmentId: string) =>
    post<InboundShipment>(`/ops/inbound-shipments/${shipmentId}/in-transit`),
  receive: (shipmentId: string, body: ReceiveInput) => post<Intake>(`/ops/inbound-shipments/${shipmentId}/receive`, body),
  /** A photo or video of an arriving box (TG-210): ask, PUT to the store, seal. */
  uploadIntakeEvidence: async (shipmentId: string, file: File, onProgress?: (f: number) => void): Promise<IntakeEvidence> => {
    const intent = await post<UploadIntent>(`/ops/inbound-shipments/${shipmentId}/evidence/intent`, { contentType: file.type, bytes: file.size })
    await putWithProgress(apiAbsolute(intent.url), intent.method, intent.headers, file, onProgress)
    return post<IntakeEvidence>('/ops/inbound-shipments/evidence/seal', { ticket: intent.ticket, fileName: file.name })
  },
  intakeEvidence: (shipmentId: string) => get<IntakeEvidence[]>(`/ops/inbound-shipments/${shipmentId}/evidence`),
  storageBins: () => get<StorageBin[]>('/ops/storage-bins'),
  technicians: () => get<Technician[]>('/ops/technicians'),
  submissionShipments: (submissionId: string) =>
    get<InboundShipment[]>(`/ops/submissions/${submissionId}/shipments`),

  itemQueue: (state?: string) =>
    get<ConsignmentItem[]>(`/items${state ? `?state=${encodeURIComponent(state)}` : ''}`),
  /** Hand a unit to a bench, or pass null to take the assignment off. */
  assignTechnician: (itemId: string, technicianUserId: string | null) =>
    post<ConsignmentItem>(`/items/${itemId}/assign`, { technicianUserId }),

  /** Staff assign a technician and queue the unit: RECEIVED -> AWAITING_INSPECTION. */
  sendToInspection: (itemId: string, technicianUserId: string) =>
    post<ConsignmentItem>(`/items/${itemId}/send-to-inspection`, { technicianUserId }),
  myBench: () => get<ConsignmentItem[]>('/items/mine/to-inspect'),
  startInspection: (itemId: string) =>
    post<InspectionReport>(`/items/${itemId}/inspections?purpose=initial`),
  /** TG-367: open and closed reports on the bench; a technician gets their own, staff everyone's open and waiting ones. */
  inspectionBench: () => get<BenchReport[]>('/inspections/bench'),
  itemInspections: (itemId: string) => get<InspectionReport[]>(`/items/${itemId}/inspections`),
  checklistItems: (templateId: string) => get<ChecklistItem[]>(`/checklist-templates/${templateId}/items`),
  checklistTemplates: () => get<ChecklistTemplate[]>('/checklist-templates'),
  saveAnswers: (
    reportId: string,
    answers: Array<{
      checklistItemCode: string
      valueBoolean?: boolean | null
      valueNumeric?: number | null
      valueText?: string | null
      valueOption?: string | null
    }>,
  ) => put<InspectionAnswer[]>(`/inspections/${reportId}/answers`, answers),
  readAnswers: (reportId: string) => get<InspectionAnswer[]>(`/inspections/${reportId}/answers`),
  /** The item's latest report, rendered for reading. Null until something is inspected. */
  itemReport: (itemId: string) => get<RenderedReport | null>(`/items/${itemId}/inspection-report`),
  renderedReport: (reportId: string) => get<RenderedReport>(`/inspections/${reportId}/report`),
  addDefect: (
    reportId: string,
    body: {
      title: string
      severity: string
      descriptionPublic: string
      descriptionInternal?: string | null
      checklistItemCode?: string | null
    },
  ) => post<Defect>(`/inspections/${reportId}/defects`, body),
  /** TG-368: where on the unit the paint chips or the dent are; the buyer reads it. */
  setAnswerWhere: (reportId: string, code: string, where: string) =>
    put<Defect>(`/inspections/${reportId}/answers/${encodeURIComponent(code)}/where`, { where }),
  suggestedGrade: (reportId: string) =>
    get<{ suggestedGradeCode: string | null }>(`/inspections/${reportId}/suggested-grade`),
  submitReport: (
    reportId: string,
    body: { proposedGradeCode: string; overrideReason?: string | null; verifiedShutterCount?: number | null },
  ) => post<InspectionReport>(`/inspections/${reportId}/submit`, body),
  /** The technician takes a closed inspection back before staff confirm the grade (TG-373). */
  reopenInspection: (reportId: string, note?: string | null) =>
    post<InspectionReport>(`/inspections/${reportId}/reopen`, { note: note || null }),
  qc: (
    reportId: string,
    body: { confirm: boolean; finalGradeCode?: string | null; overrideReason?: string | null; outcome: string;
      /** With outcome 'failed': why, which the seller reads (TG-418). */ sellerNote?: string | null },
  ) => post<InspectionReport>(`/inspections/${reportId}/qc`, body),

  propose: (itemId: string, body: { staffAmountMinor?: number | null; staffOverrideReason?: string | null }) =>
    post<ProposalOutcome>(`/items/${itemId}/price-proposals`, body),
  itemProposals: (itemId: string) => get<PriceProposal[]>(`/items/${itemId}/price-proposals`),
  itemSnapshots: (itemId: string) => get<FeeSnapshot[]>(`/items/${itemId}/fee-snapshots`),
  changeListingPrice: (listingId: string, newAmountMinor: number, reason: string) =>
    post<Listing>(`/listings/${listingId}/price`, { newAmountMinor, reason }),
  /** Every live listing, for the staff reprice screen. */
  managedListings: () => get<ManagedListing[]>('/listings/managed'),

  /** Admin: add to the gear catalogue. A new model is consignable at once. */
  createBrand: (name: string) => post<Brand>('/admin/brands', { name }),
  createModel: (body: NewModel) => post<ProductModel>('/admin/models', body),

  orderLines: (state?: string) =>
    get<StaffOrderLine[]>(`/order-lines${state ? `?state=${encodeURIComponent(state)}` : ''}`),
  dispatchLine: (id: string, body: DispatchInput) => post<OrderLine>(`/order-lines/${id}/dispatch`, body),
  /** Admin: record a payment by hand after matching it on the bank statement (TG). */
  recordPayment: (orderId: string, body: RecordPaymentInput) => post<Payment>(`/orders/${orderId}/pay`, body),
  updateTracking: (id: string, trackingNumber: string) => post<OrderLine>(`/order-lines/${id}/tracking`, { trackingNumber }),
  deliverLine: (id: string, body: { deliveredOn?: string | null; remarks?: string | null } = {}) =>
    post<OrderLine>(`/order-lines/${id}/deliver`, body),

  /** Admin: who holds a role, and open invites. */
  team: () => get<TeamView>('/admin/team'),
  grantRole: (email: string, role: string) => post<TeamGrantResult>('/admin/team/grant', { email, role }),
  revokeRole: (userId: string, role: string) => post<void>('/admin/team/revoke', { userId, role }),
  cancelInvite: (id: string) => post<void>(`/admin/team/invites/${id}/cancel`, {}),
  deactivateMember: (userId: string) => post<void>(`/admin/team/members/${userId}/deactivate`, {}),
  reactivateMember: (userId: string) => post<void>(`/admin/team/members/${userId}/reactivate`, {}),
  resendInvite: (id: string) => post<void>(`/admin/team/invites/${id}/resend`, {}),
  /** Public: what an invite link is for, before signing in (TG-133). */
  teamInvite: (token: string) => get<PublicInvite>(`/team-invites/${encodeURIComponent(token)}`),
  transitionItem: (id: string, toState: string, reasonCode?: string | null, note?: string | null) =>
    post<ConsignmentItem>(`/items/${id}/transition`, {
      toState,
      reasonCode: reasonCode ?? null,
      note: note ?? null,
    }),

  // -- wanted: what buyers are asking for ----------------------------------
  wantedBoard: () => get<WantedRequest[]>('/requests'),
  myRequests: () => get<MyRequests>('/requests/mine'),
  askFor: (body: {
    productModelId?: string | null
    modelFreeText?: string | null
    minGradeCode?: string | null
    maxPriceMinor?: number | null
    note?: string | null
  }) => post<MyRequests>('/requests', body),
  withdrawRequest: (id: string) => post<MyRequests>(`/requests/${id}/withdraw`),
  requestQueue: () => get<ReviewRequest[]>('/requests/queue'),
  /** Every buyer request with the buyer's name and how each ended up (TG-326). */
  allRequests: () => get<ReviewRequest[]>('/requests/all'),
  publishRequest: (id: string) => post<ReviewRequest>(`/requests/${id}/publish`),
  rejectRequest: (id: string, reasonCode: string) =>
    post<ReviewRequest>(`/requests/${id}/reject`, { reasonCode }),

  // -- admin ---------------------------------------------------------------
  payoutQueue: (state?: string) =>
    get<PayoutQueueRow[]>(`/payouts${state ? `?state=${encodeURIComponent(state)}` : ''}`),
  payout: (id: string) => get<PayoutRecord>(`/payouts/${id}`),
  refundRecord: (orderId: string) => get<RefundRecord>(`/refunds/${orderId}`),
  approvePayout: (id: string) => post<Payout>(`/payouts/${id}/approve`),
  payPayout: (id: string, transferRef: string) => post<Payout>(`/payouts/${id}/pay`, { transferRef }),
  ledgerAccounts: () => get<LedgerAccountBalance[]>('/ledger/accounts'),
  ledgerTransactions: (limit = 50) => get<LedgerTransactionView[]>(`/ledger/transactions?limit=${limit}`),
  reconciliation: () => get<Reconciliation>('/ledger/reconciliation'),

  /** Every unit with everything known about it, one row each. Admin only. */
  inventory: () => get<InventoryRow[]>('/admin/inventory'),

  // -- invoices and shipments ----------------------------------------------
  /** Everything addressed to me: purchases, and commission if I sell. */
  // Notification choices and push.
  notificationSettings: () => get<NotificationSettings>('/profile/notification-settings'),
  // TG-232: WhatsApp updates, off until the person agrees and confirms the number.
  whatsappStatus: () => get<import('./types').WhatsAppStatus>('/profile/whatsapp'),
  whatsappStart: (phone: string, consent: boolean, source: 'web' | 'app' = 'web') =>
    post<import('./types').WhatsAppStart>('/profile/whatsapp/start', { phone, consent, source }),
  whatsappConfirm: (code: string) => post<import('./types').WhatsAppStatus>('/profile/whatsapp/confirm', { code }),
  whatsappOff: () => post<import('./types').WhatsAppStatus>('/profile/whatsapp/off', {}),
  updateNotificationSettings: (changes: { category: string; channel: string; enabled: boolean }[]) =>
    put<NotificationSettings>('/profile/notification-settings', changes),
  registerPushDevice: (token: string, platform: 'android' | 'ios', appVersion?: string | null) =>
    post<{ ok: boolean }>('/profile/push-devices', { token, platform, appVersion }),
  removePushDevice: (token: string) => post<{ ok: boolean }>('/profile/push-devices/remove', { token }),
  myInvoices: () => get<Invoice[]>('/invoices'),
  invoice: (id: string) => get<InvoiceDetail>(`/invoices/${id}`),
  /**
   * The printable copy, as a blob.
   *
   * Not a plain link: the session token travels in a header, and a browser
   * following an <a href> sends none of them, so the document came back 401.
   * Fetching it here and handing back a blob keeps authentication where it is
   * rather than inventing a second way in through the URL.
   */
  invoiceDocument: async (id: string): Promise<Blob> => {
    const res = await fetch(url(`/invoices/${id}/download`), {
      headers: session ? { Authorization: `Bearer ${session.token}` } : {},
    })
    if (!res.ok) throw new ApiError(res.status, `Could not fetch that invoice (${res.status})`)
    return res.blob()
  },
  /** The same printable copy as text, for the phone app to show and turn into a PDF (TG-158). */
  invoiceHtml: async (id: string): Promise<string> => {
    let res: Response
    try {
      res = await fetch(url(`/invoices/${id}/download`), {
        headers: session ? { Authorization: `Bearer ${session.token}` } : {},
      })
    } catch {
      throw isOnline() ? new ApiError(0, unreachable(`/invoices/${id}/download`), 'unreachable') : new ApiError(0, OFFLINE_MESSAGE, 'offline')
    }
    if (!res.ok) throw new ApiError(res.status, `Could not fetch that invoice (${res.status})`)
    return res.text()
  },
  itemShipments: (itemId: string) => get<ShipmentLeg[]>(`/items/${itemId}/shipments`),
  /** The seller has their item back (TG-413). */
  confirmReturn: (itemId: string) => post<void>(`/items/${itemId}/return/received`, {}),
  /** The seller says something is wrong with their return; photos follow with role `return_problem`. */
  reportReturnProblem: (itemId: string, reason: string, note: string) => post<void>(`/items/${itemId}/return/problem`, { reason, note }),
  shipToSeller: (itemId: string, body: { courierCode: string; trackingNumber?: string | null; notes?: string | null }) =>
    post(`/items/${itemId}/ship-to-seller`, body),

  // -- gear vault ----------------------------------------------------------
  vault: () => get<VaultItem[]>('/vault'),
  vaultItem: (id: string) => get<VaultItem>(`/vault/${id}`),
  addGear: (body: AddGearInput) => post<VaultItem>('/vault', body),
  updateGear: (id: string, body: AddGearInput) => put<VaultItem>(`/vault/${id}`, body),
  removeGear: (id: string) => del<void>(`/vault/${id}`),
  /** TG-334: can we read this camera's shutter count from a photo? */
  shutterSupport: (id: string) => get<ShutterSupport>(`/vault/${id}/shutter-check`),
  /**
   * TG-334: upload a photo the camera took and read its shutter count. The PUT
   * goes straight to the private store; the API reads the file, then deletes it.
   * `onReading` fires when the upload is done and the reading starts.
   */
  readShutterCount: async (
    id: string, body: Blob, fileName: string,
    opts: { onProgress?: (f: number) => void; onReading?: () => void; signal?: AbortSignal } = {},
  ): Promise<ShutterCheck> => {
    const intent = await post<UploadIntent>(`/vault/${id}/shutter-check/intent`, { fileName, bytes: body.size })
    await putWithProgress(apiAbsolute(intent.url), intent.method, intent.headers, body, opts.onProgress ?? (() => {}), opts.signal)
    opts.onReading?.()
    return post<ShutterCheck>(`/vault/${id}/shutter-check`, { ticket: intent.ticket })
  },
  /** TG-334: save a count read from a photo to the vault. */
  applyShutterCount: (id: string, checkId: string) => post<VaultItem>(`/vault/${id}/shutter-check/${checkId}/apply`, {}),
  // Insurance is a quote referral: we pass the request to a licensed agent.
  insuranceTerms: () => get<InsuranceTerms>('/vault/insurance/terms'),
  insuranceStart: (itemId: string) => get<InsuranceStart>(`/vault/${itemId}/insurance/start`),
  requestInsuranceQuote: (itemId: string, body: QuoteRequestInput) =>
    post<InsuranceRequest>(`/vault/${itemId}/insurance/quote-request`, body),
  addInsurancePolicy: (itemId: string, body: AddPolicyInput) =>
    post<InsuranceRequest>(`/vault/${itemId}/insurance/policy`, body),
  withdrawInsurance: (itemId: string) => post<InsuranceRequest>(`/vault/${itemId}/insurance/withdraw`, {}),
  /**
   * Upload an invoice or policy (PDF, JPG or PNG, up to 10 MB): ask, PUT the
   * bytes straight to the store, then have the API check what landed.
   */
  uploadInsuranceDocument: async (
    itemId: string, kind: 'invoice' | 'policy', body: Blob, contentType: string, fileName?: string,
  ): Promise<InsuranceDocument> => {
    const intent = await post<UploadIntent>('/vault/insurance/documents/intent', { itemId, kind, contentType, bytes: body.size })
    const put = await fetch(apiAbsolute(intent.url), { method: intent.method, headers: intent.headers, body })
    if (!put.ok) throw new ApiError(put.status, 'The upload did not go through — please try again')
    return post<InsuranceDocument>('/vault/insurance/documents/seal', { ticket: intent.ticket, fileName })
  },
  /** TG-225: my PAN, masked. */
  pan: () => get<PanView>('/profile/pan'),
  /** Upload a photo or PDF of the PAN card (up to 10 MB), the same three steps as a document. */
  uploadPanPhoto: async (body: Blob, contentType: string, fileName?: string): Promise<PanPhoto> => {
    const intent = await post<UploadIntent>('/profile/pan/photo/intent', { contentType, bytes: body.size })
    const put = await fetch(apiAbsolute(intent.url), { method: intent.method, headers: intent.headers, body })
    if (!put.ok) throw new ApiError(put.status, 'The upload did not go through — please try again')
    return post<PanPhoto>('/profile/pan/photo/seal', { ticket: intent.ticket, fileName })
  },
  panPhotoLink: async (photoId: string) => {
    const l = await get<{ url: string; contentType: string; fileName: string | null }>(`/profile/pan/photo/${photoId}/link`)
    return { ...l, url: apiAbsolute(l.url) }
  },
  savePan: (body: { pan: string; nameOnPan: string; photoId: string | null; consent: boolean }) => put<PanView>('/profile/pan', body),
  staffPan: async (userId: string) => {
    const v = await get<StaffPanView | null>(`/staff/users/${userId}/pan`)
    return v && v.photoUrl ? { ...v, photoUrl: apiAbsolute(v.photoUrl) } : v
  },
  staffPanReveal: (userId: string) => post<{ pan: string }>(`/staff/users/${userId}/pan/reveal`, {}),
  staffPanVerify: (userId: string) => post<StaffPanView | null>(`/staff/users/${userId}/pan/verify`, {}),
  /** TG-226: ask the seller for a new upload; reason is one of PAN_REUPLOAD_REASONS. */
  // TG-230: staff asking a seller to redo a step, and the seller's own view.
  staffRequests: (userId: string) => get<import('./types').SellerRequestView[]>(`/staff/users/${userId}/requests`),
  staffCreateRequest: (userId: string, kind: string, reason: string, note?: string) =>
    post<import('./types').SellerRequestView>(`/staff/users/${userId}/requests`, { kind, reason, note }),
  staffCancelRequest: (userId: string, requestId: string) =>
    post<import('./types').SellerRequestView>(`/staff/users/${userId}/requests/${requestId}/cancel`, {}),
  mySellerRequests: () => get<import('./types').SellerRequestView[]>('/profile/requests'),
  staffPanRequestUpload: (userId: string, reason: string, note?: string) =>
    post<StaffPanView | null>(`/staff/users/${userId}/pan/request-upload`, { reason, note }),
  /** TG-227: the seller lowers the price of their listed item. */
  priceCut: (itemId: string, amountMinor?: number) =>
    get<PriceCutView>(`/items/${itemId}/price-cut${amountMinor ? `?amount=${amountMinor}` : ''}`),
  lowerPrice: (itemId: string, newAmountMinor: number, tellBuyers: boolean) =>
    post<PriceCutView>(`/items/${itemId}/price-cut`, { newAmountMinor, tellBuyers }),

  /** A short-lived link to an insurance document (the owner, or staff). */
  insuranceDocumentLink: async (docId: string) => {
    const l = await get<{ url: string; contentType: string; fileName: string | null }>(`/vault/insurance/documents/${docId}/link`)
    return { ...l, url: apiAbsolute(l.url) }
  },

  /** Staff insurance desk. */
  insuranceCounts: () => get<Record<string, number>>('/staff/insurance/counts'),
  insuranceQueue: (status?: string) =>
    get<InsuranceQueueRow[]>(`/staff/insurance/requests${status ? `?status=${encodeURIComponent(status)}` : ''}`),
  insuranceDetail: (id: string) => get<InsuranceDeskDetail>(`/staff/insurance/requests/${id}`),
  insuranceSerial: (id: string) => post<{ serial: string }>(`/staff/insurance/requests/${id}/serial`, {}),
  insuranceNote: (id: string, body: { outcome?: string | null; body?: string | null; nextFollowUpOn?: string | null }) =>
    post<InsuranceDeskDetail>(`/staff/insurance/requests/${id}/notes`, body),
  insuranceAgent: (id: string, agentName: string, note?: string) =>
    post<InsuranceDeskDetail>(`/staff/insurance/requests/${id}/agent`, { agentName, note }),
  insuranceQuoteShared: (id: string, note?: string) =>
    post<InsuranceDeskDetail>(`/staff/insurance/requests/${id}/quote-shared`, { note }),
  insuranceVerify: (id: string, checkedNameAndSerial: boolean) =>
    post<InsuranceDeskDetail>(`/staff/insurance/requests/${id}/verify`, { checkedNameAndSerial }),
  insuranceReupload: (id: string, reason: string) =>
    post<InsuranceDeskDetail>(`/staff/insurance/requests/${id}/reupload`, { reason }),
  insuranceClose: (id: string, reason: string) =>
    post<InsuranceDeskDetail>(`/staff/insurance/requests/${id}/close`, { reason }),
  /** Add a just-bought item to the vault, pre-filled from the order line. */
  addGearFromOrderLine: (lineId: string) => post<VaultItem>(`/vault/from-order-line/${lineId}`),
}
