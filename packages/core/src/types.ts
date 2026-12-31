/** Types mirroring the TrueGlaz API responses. */

export interface Page<T> {
  content: T[]
  totalElements: number
  totalPages: number
  number: number
  size: number
}

export interface Listing {
  id: string
  consignmentItemId: string
  title: string
  slug: string
  descriptionGenerated: string | null
  gradeCode: string
  priceMinor: number
  currency: string
  state: string
  publishedAt: string | null
  unpublishedAt: string | null
  createdAt: string
}

export interface Defect {
  id: string
  title: string
  severity: 'cosmetic' | 'functional' | 'optical' | string
  descriptionPublic: string
  displayOrder: number
  isDisclosed: boolean
  /** TG-368: set when a checklist answer (paint chips, dents) keeps this defect. */
  checklistItemId?: string | null
  /** The report it was disclosed on; a unit inspected again keeps older ones (TG-372). */
  inspectionReportId?: string | null
}

export interface ListingPriceChange {
  id: string
  oldAmountMinor: number
  newAmountMinor: number
  reason: string
  changedAt: string
}

export interface ListingDetail {
  listing: Listing
  gradeLabel: string | null
  gradeDefinition: string | null
  gradePosition: string | null
  serialNumber: string | null
  internalSku: string
  defects: Defect[]
  /** The QC-passed condition report. Null while nothing has been signed off. */
  inspectionReport: RenderedReport | null
  priceHistory: ListingPriceChange[]
  /** For the stock-image fallback. Null when the unit matched no model. */
  modelSlug: string | null
  /** Where the model is made, when the catalogue says (TG-270). */
  countryOfOrigin?: string | null
  /** True when the signed-in viewer is this unit's seller (they cannot buy it). */
  mine?: boolean
  /** The seller's own item record — only given to the seller. */
  myItemId?: string | null
  /** True when the signed-in viewer has saved this unit to their wishlist (TG-333). */
  saved?: boolean
}

export interface ConsignmentItem {
  id: string
  submissionId: string
  sellerUserId: string
  productModelId: string | null
  modelFreeText: string | null
  categoryId: string | null
  brandId: string | null
  description: string | null
  reasonToSell: string | null
  underWarranty: boolean | null
  hasBill: boolean
  hasBox: boolean
  /** Accessories come with it (strap, caps, charger…), with or without the original box (TG-189). */
  hasAccessories: boolean
  serialNumber: string | null
  internalSku: string
  declaredGradeCode: string
  assignedGradeCode: string | null
  askingAmountMinor: number
  floorAmountMinor: number | null
  currentState: string
  /** Who is MEANT to inspect it. Who did is on the inspection report. */
  assignedTechnicianUserId: string | null
  assignedByUserId: string | null
  assignedAt: string | null
  listedAt: string | null
  soldAt: string | null
  returnedAt: string | null
  createdAt: string
  updatedAt: string
  /** Only in the seller's own list (/items/mine): their last move was withdrawing it (TG-191). */
  withdrawnBySeller?: boolean
  /** Only in the seller's own list: the sale and its payout, once it has sold (TG-319). */
  sale?: ItemSale | null
  /** Only in the seller's own list, while it is on sale: the price buyers see (TG-375). */
  onSale?: OnSale | null
  /** Only in the seller's own list, while it is on its way back to them (TG-413). */
  returnStep?: ReturnStep | null
}

/** TG-375: an item's live price, and what it was before the seller first lowered it. */
export interface OnSale {
  priceMinor: number
  /** Null when the seller has never lowered it. */
  beforeCutsMinor: number | null
  lastCutAt: string | null
}

/** The buyer's side of a sale, and the seller's money for it. Absent until the item sells. */
export interface ItemSale {
  /** open, packing, dispatched, delivered, accepted, return_requested, returned, cancelled */
  lineState: string
  /** Until when the buyer can still return it. */
  windowEndsAt: string | null
  acceptedAt: string | null
  payout: ItemPayout | null
  /** A buyer's return of it: requested, approved, received, inspected, escalated, declined, sale_stands, refunded (TG-416). */
  returnState?: string | null
  /** The buyer cancelled while it was with the courier, rather than returning it. */
  recalled?: boolean
  /** We cancelled the order, rather than the buyer (TG-425). */
  cancelledByUs?: boolean
}

export interface ItemPayout {
  /** pending, approved, processing, paid, failed, on_hold, adjusted */
  state: string
  netMinor: number
  /** pan_missing, pan_unverified, payout_account_unverified, payout_account_update, kyc_redo … */
  holdReasonCode: string | null
  paidAt: string | null
  transferRef: string | null
}

/** A name on the bench roster, for the picker. Not a directory entry. */
export interface Technician {
  id: string
  displayName: string
}

export interface ItemStateTransition {
  id: string
  fromState: string | null
  toState: string
  actorUserId: string | null
  actorRole: string | null
  reasonCode: string | null
  note: string | null
  occurredAt: string
}

export interface NextState {
  toState: string
  allowedRoles: string[]
  requiresReason: boolean
  /** Wants prose as well as a code. Every reversal does. */
  requiresNote: boolean
  /** Undoing rather than progressing, so the UI can say so before the click. */
  isReversal: boolean
  notes: string | null
}

export interface InspectionReport {
  id: string
  consignmentItemId: string
  checklistTemplateId: string
  purpose: string
  technicianUserId: string | null
  qcUserId: string | null
  qcState: string
  proposedGradeCode: string | null
  suggestedGradeCode: string | null
  finalGradeCode: string | null
  outcome: string | null
  startedAt: string | null
  submittedAt: string | null
  qcAt: string | null
}

/** TG-367: one unit's report as the bench sees it (GET /inspections/bench). */
export interface BenchReport {
  reportId: string
  itemId: string
  technicianUserId: string | null
  startedAt: string | null
  /** Set once the technician has closed the inspection. */
  submittedAt: string | null
  qcState: string
  proposedGradeCode: string | null
  finalGradeCode: string | null
  /** Required checklist answers in, and how many there are. */
  answered: number
  required: number
  item: ConsignmentItem
}

export interface ItemDetail {
  item: ConsignmentItem
  currentBinCode: string | null
  history: ItemStateTransition[]
  nextLegalStates: NextState[]
  inspections: InspectionReport[]
  defects: Defect[]
  listings: Listing[]
  /** The sale and its payout, for the seller and staff (TG-319). */
  sale?: ItemSale | null
  /** Why we turned it down or failed it, written for the seller (TG-418). */
  stoppedBecause?: string | null
  /** What each reason code in the history means. */
  reasonLabels?: Record<string, string>
}

export interface Grade {
  code: string
  /** What people see: A+, A, B, C, D (TG-223). `code` stays the key. */
  letter: string
  label: string
  rank: number
  definitionPublic: string | null
  isActive: boolean
}

export interface Brand {
  id: string
  name: string
  isActive: boolean
}

/** A lens mount — what decides whether a lens will physically fit a body. */
export interface Mount {
  id: string
  name: string
  brandId: string | null
}

export interface Category {
  id: string
  name: string
  slug: string
  isActive: boolean
}

export interface ProductModel {
  id: string
  brandId: string | null
  categoryId: string | null
  mountId: string | null
  name: string
  slug: string
  status: string
  sensorFormat: string | null
  focalLengthMinMm: number | null
  focalLengthMaxMm: number | null
  /** prime | zoom | super_zoom. Null on a body. */
  lensTypeCode: string | null
  /** fisheye … super_telephoto, plus macro and tilt-shift. Null on a body. */
  lensRangeCode: string | null
  msrpMinor: number | null
}

/** One live listing, as the staff reprice screen sees it. */
export interface ManagedListing {
  listingId: string
  internalSku: string
  title: string
  brandName: string | null
  modelName: string | null
  gradeCode: string | null
  gradeLabel: string | null
  priceMinor: number
  /** The seller's floor; a reprice cannot go below it. */
  floorMinor: number | null
  sellerName: string | null
  listedAt: string | null
  /** The latest of a change to the unit and a reprice. */
  updatedAt?: string | null
  /** For the model's picture. */
  productModelId?: string | null
}

/** What an admin fills in to add a model to a brand. */
export interface NewModel {
  brandId: string
  categoryId: string
  name: string
  mountId?: string | null
  sensorFormat?: string | null
  lensTypeCode?: string | null
  lensRangeCode?: string | null
  focalLengthMinMm?: number | null
  focalLengthMaxMm?: number | null
  msrpMinor?: number | null
}

/** A code-and-label list the filters and forms draw from. */
export interface LensType {
  code: string
  label: string
  displayOrder: number
  isActive: boolean
}

export type LensRange = LensType

export interface SensorFormat {
  code: string
  label: string
  /** Against full frame — what turns a focal length into what it frames like. */
  cropFactor: number
  displayOrder: number
  isActive: boolean
}

export interface TransitionRule {
  fromState: string
  toState: string
  allowedRoles: string[]
  requiresReason: boolean
  /** Wants prose as well as a code. Every reversal does. */
  requiresNote: boolean
  /** Undoing rather than progressing, so the UI can say so before the click. */
  isReversal: boolean
  notes: string | null
}

/**
 * What /auth/verify and /auth/sign-up both answer with.
 *
 * One shape for both endings: a session, or "nobody has an account on that
 * contact yet, ask them who they are and call sign-up".
 */
export interface AuthResult {
  token: string | null
  expiresAt: string | null
  user: {
    userId: string
    displayName: string
    email: string | null
    roles: string[]
    sellerActivatedAt: string | null
  } | null
  /** This sign-in cancelled a scheduled account deletion (TG-125). */
  deletionCancelled?: boolean
  newUser: boolean
  contact: string | null
}

export interface Session {
  token: string
  expiresAt: string
  userId: string
  displayName: string
  email: string | null
  roles: string[]
  /**
   * When identity cleared and this person became a seller, or null.
   *
   * Set by passing KYC, never self-declared, which is why the app can show a
   * selling side off the back of it without ever asking anyone what they are.
   */
  sellerActivatedAt: string | null
}

export interface Submission {
  id: string
  sellerUserId: string
  state: string
  pricingMode: string
  shipBy: string | null
  submittedAt: string | null
  preApprovedAt: string | null
  rejectedReasonCode: string | null
  rejectedNote: string | null
  expiresAt: string | null
  createdAt: string
  /** Latest change to the submission itself (null from an older API). */
  updatedAt?: string | null
}

export interface SubmissionView {
  submission: Submission
  items: ConsignmentItem[]
}

export interface InboundShipment {
  id: string
  submissionId: string
  courierCode: string
  trackingNumber: string
  state: string
  shippedAt: string | null
  deliveredAt: string | null
  /** trueglaz | third_party — who the seller said arranged the courier. */
  arrangedBy: string | null
  /** The courier's display name when shipped with a third party. */
  courierName: string | null
  packageWeightGrams: number | null
}

export interface Intake {
  id: string
  inboundShipmentId: string
  receivedBy: string | null
  hasDiscrepancy: boolean
  notes: string | null
}

export interface StorageBin {
  id: string
  code: string
  zone: string | null
  isActive: boolean
}

export interface ChecklistTemplate {
  id: string
  categoryId: string | null
  version: number
  status: string
  name: string
}

export interface ChecklistItem {
  id: string
  checklistTemplateId: string
  /** Grouping shown as a heading: Optics, Mechanics, Cosmetics, … */
  section: string
  code: string
  /** The question itself. The column is `label`, not `prompt`. */
  label: string
  /** boolean | enum | numeric | text — `enum`, not `option`. */
  answerType: string
  options: string[] | null
  /** e.g. "actuations" for a shutter count; shown beside the input. */
  unit: string | null
  isMandatory: boolean
  affectsGrade: boolean
  /** For a yes/no question, the answer that means nothing is wrong. */
  desirableBoolean: boolean | null
  displayOrder: number
  /**
   * TG-368: an answer that needs where and photos unless it is one of `unless`
   * (paint chips, dents). `title` names its linked defect; `where` is the prompt.
   */
  requiresPhotoIf?: { unless?: string[]; functional?: string[]; title?: string; where?: string } | null
}

export interface InspectionAnswer {
  id: string
  inspectionReportId: string
  checklistItemId: string
  valueBoolean: boolean | null
  valueNumeric: number | null
  valueText: string | null
  valueOption: string | null
}

export interface Reservation {
  id: string
  listingId: string
  consignmentItemId: string
  userId: string
  expiresAt: string
  releasedAt: string | null
  orderId: string | null
}

export interface Order {
  id: string
  orderNumber: string
  buyerUserId: string
  state: string
  subtotalMinor: number
  shippingMinor: number
  taxMinor: number
  discountMinor: number
  totalMinor: number
  deliveryAddress: Record<string, unknown> | null
  completedAt: string | null
  createdAt: string
}

export interface OrderLine {
  id: string
  orderId: string
  consignmentItemId: string
  listingId: string
  sellerUserId: string
  itemPriceMinor: number
  gradeCodeAtSale: string
  feeSnapshotId: string
  state: string
  acceptanceWindowEndsAt: string | null
  acceptedAt: string | null
  acceptedBy: string | null
  /** Staff queue only (GET /order-lines): what the unit is. */
  internalSku?: string | null
  title?: string | null
  /** For the model's picture. */
  productModelId?: string | null
}

export interface Payment {
  id: string
  orderId: string
  gateway: string
  gatewayRef: string
  method: string | null
  amountMinor: number
  state: string
  capturedAt: string | null
}

/**
 * A captured payment mapped to an order, as staff and admins see it: the money,
 * the gateway's own capture details (txn id, bank RRN, auth code, response),
 * and — for a payment an admin recorded by hand after matching the bank
 * statement — who reconciled it and when. Non-sensitive fields only.
 */
export interface PaymentCapture {
  state: string
  gateway: string
  gatewayRef: string
  method: string | null
  amountMinor: number
  capturedAt: string | null
  responseCode?: string | null
  responseText?: string | null
  txnId?: string | null
  rrn?: string | null
  authCode?: string | null
  paymentMode?: string | null
  paymentDateTime?: string | null
  manuallyReconciled?: boolean
  reconciledByName?: string | null
  reconciledAt?: string | null
}

/** Record a payment by hand (admin): the gateway/bank reference confirmed on the statement. */
export interface RecordPaymentInput {
  gateway: string
  gatewayRef: string
  method?: string | null
  idempotencyKey: string
  gatewayFeeMinor?: number | null
}

export interface OrderDetail {
  order: Order
  lines: OrderLine[]
  /** Order line id to catalogue model id, for each line's model picture. */
  lineModels?: Record<string, string>
  /** Order line id to what the item is called (the listing title). */
  lineTitles?: Record<string, string>
  payments: Payment[]
  /** When an unpaid order's held item goes back on sale; null once it is paid or closed. */
  holdEndsAt?: string | null
}

/**
 * One order as the orders list draws it.
 *
 * Deliberately not `Order`. That shape knows ids; somebody reading their own
 * orders needs names — what the thing was called, what grade it was, who is
 * carrying it. The API joins all of that server-side so the page is one request
 * instead of two per order plus one for invoices.
 */
export interface OrderSummary {
  id: string
  orderNumber: string
  state: string
  createdAt: string | null
  completedAt: string | null

  subtotalMinor: number
  shippingMinor: number
  taxMinor: number
  discountMinor: number
  totalMinor: number

  shipToName: string | null
  shipToCity: string | null

  paidAt: string | null

  /** While the order waits for payment: when the shop stops holding the item for it. */
  holdEndsAt?: string | null

  /** Null until the payment is captured and the invoice raised. */
  invoiceId: string | null
  invoiceNumber: string | null

  lines: OrderLineSummary[]
}

export interface OrderLineSummary {
  id: string
  consignmentItemId: string
  listingId: string | null

  title: string
  /** Picks the placeholder artwork while real photographs are not served. */
  categoryName: string | null
  /** For the model's picture. */
  modelSlug?: string | null

  itemPriceMinor: number
  gradeCodeAtSale: string
  gradeLabel: string | null

  state: string

  /**
   * When silence becomes acceptance — the one deadline on this screen with
   * money behind it. After it the sale is final and the seller is paid,
   * whether or not anybody clicked anything.
   */
  acceptanceWindowEndsAt: string | null
  acceptedAt: string | null
  acceptedBy: string | null

  courierCode: string | null
  trackingNumber: string | null
  dispatchedAt: string | null
  deliveredAt: string | null
  /** The latest cancellation request on this line, if the buyer ever asked. */
  cancelRequest?: CancelRequest | null
}

export interface Payout {
  id: string
  sellerUserId: string
  orderLineId: string
  payoutAccountId: string | null
  grossMinor: number
  taxWithheldMinor: number
  netMinor: number
  state: string
  holdReasonCode: string | null
  approvedAt: string | null
  paidAt: string | null
  transferRef: string | null
}

/**
 * A payout as the staff queue returns it: the payout, plus whose money it is
 * and what sold. Released money is checked against these, not against an id.
 */
export interface PayoutQueueRow extends Payout {
  sellerName: string | null
  orderNumber: string | null
  itemSku: string | null
  itemTitle: string | null
}

/**
 * Where a seller's money goes.
 *
 * Only the last four digits of an account number are ever sent — the API does
 * not keep the rest, which is the point rather than an omission.
 */
export interface PayoutAccountView {
  method: string
  accountHolderName: string
  accountLast4: string | null
  ifsc: string | null
  upiVpa: string | null
  verificationState: string
  verifiedAt: string | null
  createdAt: string | null
  /** The holder's name as the bank has it, when the bank was asked. */
  nameAtBank?: string | null
  /** DIRECT_MATCH … NO_MATCH, or UNCHECKED. */
  nameMatch?: string | null
  /** The name it was compared with (the verified Aadhaar name when there is one). */
  checkedAgainstName?: string | null
  /** Why it waits for a person, or why it was refused. */
  reviewReason?: string | null
}

/** A payout account as staff see it, with what the bank said. */
export interface StaffPayoutAccount {
  id: string
  userId: string
  ownerName: string | null
  method: string
  destination: string
  accountHolderName: string
  nameAtBank: string | null
  checkedAgainstName: string | null
  nameMatch: string | null
  score: number | null
  checkProvider: string | null
  state: string
  reviewReason: string | null
  createdAt: string | null
}

export interface PriceProposal {
  id: string
  consignmentItemId: string
  gradeCode: string
  computedAmountMinor: number
  computedInputs: Record<string, unknown> | null
  staffAmountMinor: number | null
  staffOverrideReason: string | null
  finalAmountMinor: number
  createdAt: string
}

export interface FeeSnapshot {
  id: string
  consignmentItemId: string
  salePriceMinor: number
  commissionMinor: number
  expectedNetMinor: number
  capturedAt: string
}

export interface FeeRule {
  id: string
  feeType: string
  bandMinMinor: number
  bandMaxMinor: number | null
  percent: number | null
  flatMinor: number | null
}

export interface FeeQuote {
  salePriceMinor: number
  commissionMinor: number
  expectedNetMinor: number
  rulesApplied: Array<Record<string, unknown>>
}

export interface SellerApproval {
  id: string
  consignmentItemId: string
  priceProposalId: string
  feeSnapshotId: string
  requiredReason: string
  decision: string
  counterAmountMinor: number | null
  counterRound: number
  expiresAt: string
  decidedAt: string | null
}

export interface SellerApprovalView {
  approval: SellerApproval
  requiredBecause: string
  declaredGradeCode: string
  assignedGradeCode: string | null
  askingAmountMinor: number
  floorAmountMinor: number | null
  proposedAmountMinor: number
  commissionMinor: number
  expectedNetMinor: number
  /** TG-379: the prices a counter-offer may name, both included. */
  counterMinMinor?: number
  counterMaxMinor?: number
}

export interface ProposalOutcome {
  proposal: PriceProposal
  feeSnapshotId: string | null
  sellerApproval: SellerApproval | null
  listing: Listing | null
}

export interface LedgerAccountBalance {
  code: string
  type: string
  ownerUserId: string | null
  balanceMinor: number
}

export interface LedgerTransactionView {
  transaction: {
    id: string
    kind: string
    referenceType: string
    referenceId: string
    description: string
    createdAt?: string
  }
  entries: Array<{ accountCode: string; direction: string; amountMinor: number }>
}

export interface Reconciliation {
  gateway_clearing: number
  bank: number
  escrow_liability_held: number
  seller_payable_total: number
  commission_revenue: number
  shipping_revenue: number
  payment_processing_expense: number
}

export interface PlatformSetting {
  key: string
  value: string
  valueType: string
  description: string
  /** Bounds the server validates against. Absent means unbounded either way. */
  minValue?: string | null
  maxValue?: string | null
  updatedBy?: string | null
  updatedAt?: string | null
  /** Which settings page it belongs on. */
  groupCode?: 'selling' | 'fees' | 'payouts' | 'security' | null
  /** What the page calls it, and the unit its number is in (rupees means paise underneath). */
  label?: string | null
  unit?: string | null
  displayOrder?: number
}

/** One change to a setting, kept because these numbers decide money. */
export interface SettingChange {
  key: string
  oldValue: string | null
  newValue: string
  changedBy: string | null
  changedAt: string | null
}

/** One line in the application-wide audit trail. */
export interface AuditEntry {
  id: string
  occurredAt: string
  actorUserId: string | null
  actorName: string | null
  actorEmail: string | null
  actorRole: string | null
  action: string
  entityType: string | null
  entityId: string | null
  /** 'request' (an HTTP call) or 'domain' (a service describing an event). */
  source: string
  httpMethod: string | null
  httpPath: string | null
  httpStatus: number | null
  reason: string | null
  /** JSON text, for a domain event that carried a before/after. */
  before: string | null
  after: string | null
  ip: string | null
}

export interface AuditPage {
  total: number
  entries: AuditEntry[]
}

export interface AuditQuery {
  actorUserId?: string
  action?: string
  entityType?: string
  entityId?: string
  source?: string
  from?: string
  to?: string
  limit?: number
  offset?: number
}

export interface KycStatus {
  status: 'not_started' | 'in_review' | 'verified' | 'rejected' | 'expired' | string
  canSell: boolean
  legalName: string | null
  /** `uidai` when the name came from the issuer rather than from typing. */
  nameSource: string | null
  /** Masked mobile a code was sent to, while one is outstanding. */
  ekycMobileHint: string | null
  /** True while an Aadhaar code is waiting to be entered. */
  ekycPending: boolean
  idType: string | null
  idLast4: string | null
  gstin: string | null
  submittedAt: string | null
  verifiedAt: string | null
  expiresAt: string | null
  rejectedReasonCode: string | null
  /** The real-time routes this server offers: digilocker, aadhaar_otp, documents. */
  methods?: string[]
  /** The consent the person ticks before a real-time check. */
  consentText?: string
  /** True while a DigiLocker consent is open. */
  digilockerPending?: boolean
}

export interface DigilockerResult {
  state: 'pending' | 'verified'
  kyc: KycStatus
}

export interface KycReview {
  userId: string
  displayName: string
  email: string | null
  status: string
  legalName: string | null
  idType: string | null
  idLast4: string | null
  gstin: string | null
  submittedAt: string | null
  rejectedReasonCode: string | null
  /** Zero means there is nothing to review, and the API will refuse to pass it. */
  documentCount: number
}

export interface ActorHint {
  userId: string
  displayName: string
  email: string | null
  suggestedRoleHeader: string
  useFor: string
}

/**
 * One recorded checklist answer, already joined to the question it answers.
 *
 * The API does the join because an answer row on its own carries a
 * checklist_item_id and a typed value column — correct storage, unreadable
 * screen. `displayValue` is the rendered one; the raw columns are there for
 * anything that needs to compute rather than print.
 */
export interface ReportAnswer {
  code: string
  section: string
  label: string
  answerType: string
  unit: string | null
  affectsGrade: boolean
  /** For a yes/no question, the answer that means nothing is wrong. */
  desirableBoolean: boolean | null
  displayOrder: number
  displayValue: string | null
  valueBoolean: boolean | null
  valueNumeric: number | null
  valueText: string | null
  valueOption: string | null
  answeredAt: string | null
  /** TG-368: the disclosed defect this answer keeps (paint chips, dents), and where on the unit. */
  defectId?: string | null
  location?: string | null
}

export interface ReportSection {
  section: string
  answers: ReportAnswer[]
}

export interface RenderedReport {
  reportId: string
  purpose: string
  qcState: string
  outcome: string | null
  suggestedGradeCode: string | null
  proposedGradeCode: string | null
  finalGradeCode: string | null
  verifiedShutterCount: number | null
  startedAt: string | null
  submittedAt: string | null
  qcAt: string | null
  templateVersion: number | null
  answeredCount: number
  questionCount: number
  sections: ReportSection[]
}

export interface ReasonCode {
  code: string
  domain: string
  label: string
  isActive: boolean
  displayOrder: number
}

export interface Profile {
  userId: string
  displayName: string
  email: string | null
  phone: string | null
  roles: string[]
  accountState: string
  memberSince: string | null
  sellerActivatedAt: string | null
  kycStatus: string
  canSell: boolean
  payoutAccount: PayoutAccountView | null
  addressCount: number
  /** Drives the header badge, so it costs no extra request. */
  unreadNotifications: number
}

/** What happened to the things you are selling or buying. */
export interface Notification {
  id: string
  category: 'selling' | 'buying' | 'payouts' | 'security' | 'rewards' | 'operations' | string
  /** The kind of notice (TG-208), e.g. staff_return_requested. */
  code?: string
  title: string
  body: string
  /** Relative, inside the app. Null when there is nowhere useful to go. */
  link: string | null
  at: string | null
  readAt: string | null
}

export interface Notifications {
  unread: number
  items: Notification[]
}

export interface Address {
  id: string
  userId: string
  label: string | null
  recipientName: string
  line1: string
  line2: string | null
  city: string
  state: string
  pincode: string
  countryCode: string | null
  phoneE164: string | null
  isDefault: boolean
}

/** A one-time code was sent somewhere. `devCode` only exists on a dev server. */
/** TG-125: something that has to finish before an account can be deleted. */
export interface DeletionBlocker { code: string; count: number; message: string }
export interface AccountDeletionStatus {
  /** none | scheduled | deleted */
  state: 'none' | 'scheduled' | 'deleted'
  requestedAt: string | null
  dueAt: string | null
  graceDays: number
  blockers: DeletionBlocker[]
}
export interface StaffAccountDeletion {
  id: string; displayName: string; requestedAt: string | null; dueAt: string | null; deletedAt: string | null; state: 'scheduled' | 'deleted'
}

export interface CodeSent {
  sent: boolean
  contact: string
  expiresAt: string
  devCode: string | null
  /** Seconds the code lasts, from now (server's count). Older APIs omit it. */
  expiresInSeconds?: number
  /** Seconds before another code may be asked for. */
  resendInSeconds?: number
}

export interface SessionInfo {
  id: string
  current: boolean
  userAgent: string | null
  ipAddress: string | null
  signedInAt: string | null
  lastSeenAt: string | null
  expiresAt: string
}

/** A published want. Carries the thing, never the person who wants it. */
export interface WantedRequest {
  id: string
  wanted: string
  productModelId: string | null
  minGradeCode: string | null
  minGradeLabel: string | null
  maxPriceMinor: number | null
  note: string | null
  /** When the buyer asked. A date is not identity; who asked is never sent. */
  createdAt: string | null
  publishedAt: string | null
  /** When it drops off the board, two weeks after it went up. */
  expiresAt: string | null
}

export interface MyRequest {
  id: string
  wanted: string
  state: 'submitted' | 'published' | 'rejected' | 'withdrawn' | 'fulfilled' | 'expired' | string
  minGradeCode: string | null
  minGradeLabel: string | null
  maxPriceMinor: number | null
  note: string | null
  rejectedReasonCode: string | null
  createdAt: string | null
  publishedAt: string | null
  expiresAt: string | null
}

export interface MyRequests {
  limit: number
  openCount: number
  slotsLeft: number
  /** How long an ask lasts, so the form can say so before they write it. */
  expiryDays: number
  requests: MyRequest[]
}

export interface ReviewRequest {
  id: string
  /** Who asked (TG-326); absent from an older API. */
  buyerUserId?: string | null
  buyerName?: string | null
  publishedAt?: string | null
  expiresAt?: string | null
  wanted: string
  state: string
  fromCatalogue: boolean
  minGradeCode: string | null
  maxPriceMinor: number | null
  note: string | null
  rejectedReasonCode: string | null
  createdAt: string | null
  updatedAt?: string | null
}

/** A price waiting on its seller (TG-365): what was proposed, why they must answer, and when it lapses. */
/** TG-376: a unit going back to its seller, as the "Return to seller" tab shows it. */
export interface SendHomeRow {
  itemId: string
  internalSku: string | null
  model: string | null
  sellerName: string | null
  sellerPhone: string | null
  /** LISTED or UNSOLD_REVIEW (the seller), INSPECTION_FAILED, SELLER_DECLINED, RETURN_REJECTED */
  fromState: string | null
  reasonCode: string | null
  note: string | null
  since: string | null
  binCode: string | null
  insuredValueMinor: number | null
  address: { name: string | null; line1: string; line2: string | null; city: string | null; region: string | null; pincode: string | null; phone: string | null } | null
  /** Set once it has left the hub, until the return closes. */
  leg: {
    id: string; courierCode: string | null; trackingNumber: string | null; dispatchedAt: string | null; note: string | null
    /** TG-413: when staff recorded the delivery, and when the return closes with no answer from the seller. */
    deliveredAt: string | null; answerBy: string | null
  } | null
  step: ReturnStep
  /** What the seller reported, while it is open. */
  problem: ReturnProblem | null
}

/** TG-413: where a returning unit is. "delivered" waits for the seller to say they have it. */
export type ReturnStep = 'packing' | 'on_the_way' | 'delivered' | 'problem'

/** TG-413: what a seller told us is wrong with their return, and how it was settled. */
export interface ReturnProblem {
  /** not_arrived | damaged | missing | wrong_item */
  reason: string
  note: string
  reportedAt: string
  /** Null while open; then has_item | still_coming | send_again | seller_confirmed. */
  outcome: string | null
  settledAt: string | null
  settleNote: string | null
}

/** Why a unit is going home, in a sentence (TG-376). */
export function sendHomeWhy(fromState: string | null | undefined): string {
  switch (fromState) {
    case 'LISTED': return 'Seller took it off sale'
    case 'UNSOLD_REVIEW': return 'Unsold, reclaimed by the seller'
    case 'INSPECTION_FAILED': return 'Failed inspection'
    case 'SELLER_DECLINED': return 'Seller declined the price'
    case 'RETURN_REJECTED': return 'Return refused; buyer refunded'
    default: return 'Going back to the seller'
  }
}

export interface PriceDecision {
  approvalId: string
  itemId: string
  /** below_floor | grade_downgrade | manual_mode */
  requiredReason: string
  proposedAmountMinor: number
  presentedAt: string | null
  /** After this the proposal lapses and the unit moves to Seller declined. */
  expiresAt: string
  remindedToday: boolean
}

/** The ship-by clock for one box the hub is waiting on. */
export interface InboundClock {
  submissionId: string
  shipBy: string | null
  /** 0 until the ship-by date has passed. */
  daysOverdue: number
  /** The day the sweep voids it if nobody posts it or extends it. */
  lapsesOn: string | null
  updatedAt: string | null
}

/**
 * One unit as the admin sees it: every fact the platform holds about it,
 * flattened onto one row. Nullable almost throughout, because a DRAFT item has
 * no listing, no sale and no bin, and a null says so more honestly than a zero.
 */
export interface InventoryRow {
  id: string
  internalSku: string
  serialNumber: string | null
  currentState: string

  categoryName: string | null
  brandName: string | null
  modelName: string | null
  modelFreeText: string | null
  fromCatalogue: boolean
  description: string | null
  reasonToSell: string | null

  declaredGradeCode: string | null
  assignedGradeCode: string | null
  underWarranty: boolean | null
  hasBill: boolean
  hasBox: boolean
  hasAccessories: boolean

  askingAmountMinor: number | null
  floorAmountMinor: number | null
  declaredValueMinor: number | null
  listingPriceMinor: number | null
  commissionMinor: number | null
  expectedNetMinor: number | null

  sellerUserId: string | null
  sellerName: string | null
  sellerEmail: string | null

  submissionId: string | null
  submissionState: string | null
  pricingMode: string | null
  courierCode: string | null
  trackingNumber: string | null
  shipmentState: string | null

  binCode: string | null
  binZone: string | null
  isQuarantineBin: boolean | null

  inspectionQcState: string | null
  inspectionOutcome: string | null
  technicianName: string | null
  qcName: string | null
  shutterCount: number | null
  defectCount: number
  disclosedDefectCount: number

  listingState: string | null
  listingTitle: string | null

  orderNumber: string | null
  orderState: string | null
  orderLineState: string | null
  buyerUserId: string | null
  buyerName: string | null

  payoutState: string | null
  payoutNetMinor: number | null
  payoutPaidAt: string | null

  consignmentExpiresAt: string | null
  listedAt: string | null
  soldAt: string | null
  createdAt: string | null
  updatedAt: string | null

  /** The captured payment behind the sale, with the gateway's capture details (admin). */
  orderId?: string | null
  payment?: PaymentCapture | null
}

/** A tax document: what the buyer paid, or what the seller was charged. */
export interface Invoice {
  id: string
  invoiceNumber: string
  kind: 'sale' | 'commission' | string
  state: string
  currency: string | null
  subtotalMinor: number
  taxMinor: number
  totalMinor: number
  orderId: string | null
  consignmentItemId: string | null
  placeOfSupply: string | null
  issuedAt: string | null
  zohoInvoiceId: string | null
  zohoSyncedAt: string | null
  zohoError: string | null
}

export interface InvoiceLine {
  description: string
  hsnSac: string | null
  quantity: number
  unitPriceMinor: number
  amountMinor: number
  taxRatePercent: number
  taxMinor: number
}

export interface InvoiceDetail {
  invoice: Invoice
  partyName: string | null
  lines: InvoiceLine[]
}

/**
 * A sale, as the public may see it: the gear and what it went for, never who
 * bought it. Sold prices are the most useful thing a used-gear buyer can see,
 * and the one thing no listing page can tell them.
 */
/** A stored photograph, and where to fetch each size of it. */
export interface MediaView {
  id: string
  role: string
  width: number | null
  height: number | null
  url: string
  /** Width in pixels to the URL that serves it, ready for a srcset. */
  sizes: Record<number, string>
  /** Which disclosed defect a `defect` photograph shows (TG-167). */
  defectId?: string | null
}

/** Where an Aadhaar code was sent, masked. */
export interface EkycStarted {
  mobileHint: string | null
  /** Development only — a real deployment never echoes the code. */
  devCode: string | null
}

/** One identity document on a KYC check. */
export interface KycDocumentView {
  docType: string
  uploadedAt: string | null
  media: MediaView
}

/** Where to PUT the bytes, and the ticket that seals them afterwards. */
/** What the Receive popup records about how a box arrived (TG-210). */
export interface ReceiveInput {
  outcomes: Record<string, string>
  binCode: string | null
  notes?: string | null
  arrivalMethod: 'courier' | 'handover'
  courierCode?: string | null
  trackingNumber?: string | null
  handoverName?: string | null
  handoverPhone?: string | null
  evidenceIds: string[]
}

/** A photo or video of a box as it reached the hub (TG-210). */
export interface IntakeEvidence {
  id: string
  kind: 'photo' | 'video'
  fileName: string | null
  contentType: string
  bytes: number
  createdAt: string | null
}

export interface UploadIntent {
  url: string
  method: string
  headers: Record<string, string>
  ticket: string
}

/** A piece of gear for sale, with what it saves against buying new. */
export interface HomeListing {
  id: string
  title: string
  gradeCode: string
  gradeLabel: string | null
  priceMinor: number
  msrpMinor: number | null
  savedMinor: number | null
  savedPct: number | null
  brandName: string | null
  categorySlug: string | null
  publishedAt: string | null
  cover: MediaView | null
  /** For the stock-image fallback. Null when the unit matched no model. */
  modelSlug: string | null
}

/** A way into the catalogue, with how much is behind it. */
export interface HomeFacet {
  name: string
  slug: string | null
  liveCount: number
}

/** What a model has done here: how many went, and what is left. */
export interface HomeModel {
  brandName: string
  modelName: string
  modelSlug?: string | null
  soldCount: number
  liveCount: number
  fromPriceMinor: number | null
}

/** An open ask from the Wanted board. */
export interface HomeWanted {
  id: string
  wanted: string
  modelSlug?: string | null
  minGradeCode: string | null
  maxPriceMinor: number | null
}

/** A sale, as the public may see it: the gear and the price, never the people. */
export interface HomeSale {
  id: string
  title: string
  gradeCode: string
  gradeLabel: string | null
  priceMinor: number
  soldAt: string | null
  categorySlug: string | null
  cover: MediaView | null
  /** The catalogue model, for the model picture when the unit has no photograph. */
  modelSlug?: string | null
}

/** Everything the shop front shows, in one answer. */
export interface HomeView {
  /** The platform's return window, so the page promises the real one. */
  returnWindowHours: number
  justIn: HomeListing[]
  bestSavings: HomeListing[]
  recentlySold: HomeSale[]
  /** Top-level departments with stock, slug included for the catalogue link. */
  categories: HomeFacet[]
  brands: HomeFacet[]
  mounts: HomeFacet[]
  topModels: HomeModel[]
  wanted: HomeWanted[]
}

export interface SoldListing {
  id: string
  title: string
  gradeCode: string
  gradeLabel: string | null
  priceMinor: number
  soldAt: string | null
}

/**
 * One leg a unit has travelled. Named from the item's point of view, because
 * "to_buyer" only means something if you already know who is speaking.
 */
export interface ShipmentLeg {
  id: string
  direction: 'seller_to_trueglaz' | 'trueglaz_to_buyer' | 'trueglaz_to_seller' | string
  label: string
  courierCode: string
  trackingNumber: string | null
  state: string
  insuredValueMinor: number | null
  dispatchedAt: string | null
  deliveredAt: string | null
  createdAt: string | null
  notes: string | null
  /** TG-413, on the way home: when it closes with no answer, when the seller confirmed it, and their newest problem. */
  answerBy?: string | null
  confirmedAt?: string | null
  problem?: ReturnProblem | null
}

/** Somebody's own referral code, and what it has earned them. */

/**
 * Somewhere to pay an order.
 *
 * Carries no notion of success. The gateway tells the API whether the payment
 * went through, over a channel this browser is not on.
 */
export interface PaymentSessionView {
  orderId: string
  orderNumber: string
  amountMinor: number
  currency: string
  provider: string
  providerOrderId: string
  token: string | null
  /** The gateway's hosted page. Null for a provider that has none. */
  url: string | null
  expiresAt: string | null
  /** 1 for the first try at paying this order; higher after a decline. */
  attempt: number
  method: PaymentMethod | null
  /** Options for a checkout that opens in the page (Razorpay Standard Checkout). Public values only. */
  checkout: RazorpayCheckout | null
}

export interface RazorpayCheckout {
  kind: 'razorpay'
  key: string
  order_id: string
  amount: number
  currency: string
  name: string
  description: string
  prefill: Record<string, string>
  notes: Record<string, string>
  theme: { color: string }
}

export type PaymentMethod = 'upi' | 'card' | 'netbanking'

/** How the buyer chose to pay: a method and at most one non-secret detail. Never card details. */
export interface PaymentPreference {
  method: PaymentMethod
  upiVpa?: string | null
  bankCode?: string | null
}

export interface PaymentStatusView {
  orderId: string
  orderState: string
  attempts: number
  state: 'none' | 'pending' | 'failed' | 'captured' | 'reversed'
  method: PaymentMethod | null
  reason: string | null
}

export interface PaymentMethods {
  methods: PaymentMethod[]
  banks: { code: string; name: string }[]
}

/* -- staff: people ---------------------------------------------------------- */

/** One person, as the staff queue shows them. */
export interface StaffUserRow {
  userId: string
  displayName: string
  email: string | null
  phone: string | null
  accountState: string
  kycStatus: string
  /** not_requested | pending_review | approved | rejected */
  sellingState: string
  roles: string[]
  itemsListed: number
  ordersPlaced: number
  joinedAt: string | null
}

/** The identity check, as much of it as staff have any business seeing. */
export interface StaffKycView {
  status: string
  legalName: string | null
  /** `uidai` when the name came from the issuer rather than from typing. */
  nameSource: string | null
  idType: string | null
  /** Last four digits only. The number itself is never kept. */
  idLast4: string | null
  provider: string | null
  verifiedAt: string | null
  expiresAt: string | null
  mobileHint: string | null
}

export interface StaffUserDetail {
  user: StaffUserRow
  kyc: StaffKycView | null
  sellingDecidedBy: string | null
  sellingDecidedAt: string | null
  sellingNote: string | null
  /** Masked. Staff confirm a destination exists; they never read it. */
  payoutAccountHint: string | null
}

/** One line of a person's history (TG-248). */
export interface StaffActivityEvent {
  at: string
  group: 'account' | 'identity' | 'pan_payout' | 'selling' | 'buying'
  title: string
  detail: string | null
}

export interface StaffActivity {
  stats: { unitsConsigned: number; ordersBought: number; soldMinor: number; openRequests: number }
  events: StaffActivityEvent[]
}

export interface StaffSellingRow {
  itemId: string
  title: string
  state: string
  gradeCode: string | null
  askingMinor: number | null
  listedPriceMinor: number | null
  soldPriceMinor: number | null
  submittedAt: string | null
  soldAt: string | null
}

export interface StaffBuyingRow {
  orderId: string
  orderNumber: string
  orderState: string
  lineState: string
  title: string
  gradeCode: string | null
  pricePaidMinor: number
  placedAt: string | null
  acceptedAt: string | null
}

/**
 * What kind of deployment is answering.
 *
 * `paymentsAreReal` is false on the demo environment, where the gateway is a
 * stub that approves everything. Everything else there — grading, consignment,
 * the ledger, the state machine — is genuine; only the money is pretend, and
 * the app has to say so before somebody checks out believing otherwise.
 */
export interface Meta {
  paymentsAreReal: boolean
  /** The delivery charge a new order carries, in paise. */
  shippingMinor: number
  /** stub (the demo gateway) or razorpay. */
  paymentGateway: string
  /** Whether an admin can refund through the gateway rather than in its dashboard. */
  gatewayRefunds: boolean
  /**
   * Whether buyers can check out. False on a soft launch where payments are
   * disabled: the site is live for browsing and seller onboarding, but the buy
   * call to action is hidden and the server refuses to open a payment.
   * Absent on older servers; treat a missing value as open.
   */
  checkoutOpen?: boolean
  /** The platform's return window after delivery, in hours. */
  returnWindowHours: number
  /** How to reach us, from the company profile; for Help screens. */
  support?: {
    name: string | null; legalName: string | null; email: string | null; phone: string | null; website: string | null
    /** Registered address and GSTIN, as printed on invoices (TG-222). */
    address?: string | null; gstin?: string | null
    grievanceOfficerName?: string | null; grievanceOfficerTitle?: string | null
  } | null
  /** Which phone-app versions may be used, per platform; empty means no rule (TG-340). */
  app?: { ios: import('./appVersion').AppVersionRules; android: import('./appVersion').AppVersionRules }
}


/** One option on the signup form's genre box. */
export interface PhotographyGenre {
  code: string
  label: string
  displayOrder: number
  isActive: boolean
}

/**
 * Everything signup collects, beyond the contact that was proven.
 *
 * Sign-up is by email only (TG-261): the email is the one the code reached. A
 * mobile number is optional and, if given, stays unverified.
 */
export interface SignUpDetails {
  firstName: string
  lastName: string
  email: string
  mobile?: string
  /** One or more genre codes. People shoot more than one thing. */
  photographyGenres: string[]
  /** The Terms and Privacy dates the sign-up form showed, and where (TG-271). */
  termsVersion?: string
  privacyVersion?: string
  consentSource?: 'web' | 'ios' | 'android'
}


// -- balance sheet --------------------------------------------------------------

export type CourierKind = 'inbound' | 'outbound' | 'return' | 'other'

/** One bill paid to a courier. A unit can carry many. */
export interface CourierCharge {
  id: string
  itemId: string
  kind: CourierKind
  courierCode: string | null
  trackingNumber: string | null
  amountMinor: number
  /** A plain calendar date, YYYY-MM-DD. Not an instant, so never run it through Date. */
  incurredOn: string
  note: string | null
}

export interface NewCourierCharge {
  kind: CourierKind
  courierCode?: string | null
  trackingNumber?: string | null
  amountMinor: number
  incurredOn: string
  note?: string | null
}

/** A closed item: accepted by the buyer, so the money on it is settled in amount if not in time. */
export interface StatementRow {
  orderLineId: string
  itemId: string
  sku: string
  title: string
  orderNumber: string
  closedAt: string
  sellingMinor: number
  /** Postage the buyer paid. Revenue, set against the courier bills. */
  shippingMinor: number
  /** What the seller is paid. Consigned stock is never bought, so this is the nearest thing to a cost. */
  buyingMinor: number
  payoutState: string | null
  /** GST on the commission. Collected for the government; never profit. */
  gstMinor: number
  courierMinor: number
  charges: CourierCharge[]
  profitMinor: number
}

export interface StatementTotals {
  count: number
  sellingMinor: number
  shippingMinor: number
  buyingMinor: number
  gstMinor: number
  courierMinor: number
  profitMinor: number
}

export interface Statement {
  from: string | null
  to: string | null
  rows: StatementRow[]
  totals: StatementTotals
}

export interface MonthCount {
  /** YYYY-MM */
  month: string
  count: number
}

/** A cancelled order whose payment has not been sent back to the buyer yet. */
export interface RefundDue {
  orderId: string
  orderNumber: string
  buyerUserId: string
  amountMinor: number
  paidAt: string | null
  sku: string | null
}

/** One payout as its record page reads it (TG-283). No full account number: that is `PayoutDestination`, fetched only to send the money. */
export interface PayoutRecord {
  id: string
  /** pending | on_hold | approved | paid | … */
  state: string
  holdReasonCode: string | null
  grossMinor: number
  netMinor: number
  approvedAt: string | null
  /** Null on a payout the system released itself (under the auto-release limit). */
  approvedByName: string | null
  paidAt: string | null
  paidByName: string | null
  transferRef: string | null
  settledAt: string | null
  seller: { userId: string; name: string | null; phone: string | null; joinedAt: string | null; sellingState: string | null }
  orderLineId: string | null
  orderNumber: string | null
  buyerName: string | null
  acceptedAt: string | null
  itemId: string | null
  itemSku: string | null
  itemTitle: string | null
  productModelId: string | null
  gradeCode: string | null
  breakdown: {
    salePriceMinor: number
    commissionMinor: number
    commissionPercent: number | null
    commissionTaxMinor: number
    taxWithheldMinor: number
    netMinor: number
  }
  autoReleaseLimitMinor: number
  needsAdminSignOff: boolean
  /** clear | waiting (a staff check is pending) | open (the seller or staff must act) */
  checks: { key: string; label: string; state: 'clear' | 'waiting' | 'open'; detail: string }[]
  /** Whether Approve would be accepted now: the same rule the server applies. */
  canApprove: boolean
  account: {
    method: string; holder: string; last4: string | null; ifsc: string | null; upiVpa: string | null
    state: string; nameAtBank: string | null; nameMatch: string | null
  } | null
  trail: { transactionId: string; kind: string; description: string; at: string; account: string; direction: 'debit' | 'credit'; amountMinor: number }[]
  events: { action: string; at: string; detail: string | null; byName: string; byRole: string | null }[]
}

/** One cancelled order's refund as its record page reads it (TG-284). */
export interface RefundRecord {
  orderId: string
  orderNumber: string
  orderState: string
  placedAt: string | null
  totalMinor: number
  shippingMinor: number
  /** due | refunded | not_due */
  state: 'due' | 'refunded' | 'not_due'
  buyer: { userId: string; name: string | null; email: string | null; phone: string | null }
  payment: { gateway: string; gatewayRef: string; method: string | null; amountMinor: number; state: string; capturedAt: string | null } | null
  lines: { lineId: string; itemId: string; sku: string; title: string | null; productModelId: string | null; priceMinor: number; state: string }[]
  cancellation: { reasonCode: string; note: string | null; requestedAt: string | null; decidedAt: string | null; decidedBy: string | null; decisionNote: string | null; outcome: string | null; initiatedBy?: string; itemOutcome?: string | null } | null
  refundedAt: string | null
  refundedBy: string | null
  refundReference: string | null
  /** original | bank_transfer | upi | other; null on a refund recorded before this was asked. */
  refundMethod: string | null
  /** The day it was sent (ISO date). */
  refundedOn: string | null
  refundNote: string | null
  trail: { transactionId: string; kind: string; at: string; account: string; direction: 'debit' | 'credit'; amountMinor: number }[]
  events: { kind: string; at: string; note: string | null; reference: string | null; method: string | null; refundedOn: string | null; refundNote: string | null; byName: string; byRole: string | null }[]
}

/** Where an approved payout is to be sent. The account number is shown here and nowhere else. */
export interface PayoutDestination {
  payoutId: string
  netMinor: number
  method: 'bank' | 'upi'
  accountHolderName: string
  upiVpa: string | null
  ifsc: string | null
  accountNumber: string | null
  accountLast4: string | null
}

/** One returned line, from the buyer's request to its resolution. */
export interface ReturnCase {
  id: string
  orderLineId: string
  consignmentItemId: string
  buyerUserId: string
  reasonCode: string
  buyerNote: string | null
  /** requested | approved | declined | received | inspected | refunded | escalated | sale_stands */
  state: string
  requestedAt: string | null
  decisionNote: string | null
  inspection: { serialMatches: boolean; conditionOk: boolean; accessoriesOk: boolean; note: string | null } | null
  resolutionNote: string | null
  decidedAt?: string | null
  receivedAt?: string | null
  inspectedAt?: string | null
  resolvedAt?: string | null
  unboxingVideoId?: string | null
}

/** A case as the buyer sees it: with where to send the parcel once it is approved. */
export interface ReturnForBuyer {
  case: ReturnCase
  courierCode: string | null
  trackingNumber: string | null
  video?: ReturnEvidence | null
  /** After a refused return: the parcel going back to the buyer (TG-421). */
  sentBack?: { courierCode: string | null; trackingNumber: string | null; dispatchedAt: string | null; deliveredAt: string | null } | null
}

/** The buyer's unboxing video for a return. */
export interface ReturnEvidence {
  id: string
  kind: string
  fileName: string | null
  contentType: string
  bytes: number
  createdAt: string | null
}

/**
 * One step in an order line's life. Kinds: paid, dispatched, tracking_updated,
 * delivered, return_requested, return_approved, return_declined, return_received,
 * return_checked, return_refunded, return_escalated, return_sale_stands, closed.
 */
export interface OrderLineEvent {
  kind: string
  at: string
  /** Staff only. */
  actorName: string | null
  actorRole: string | null
  note: string | null
  data: Record<string, unknown>
}

/** A buyer's request to cancel a paid line before delivery (TG-93). */
export interface CancelRequest {
  id: string
  orderLineId: string
  reasonCode: string
  note: string | null
  /** requested | approved | declined | withdrawn */
  state: string
  /** open | dispatched: where the line was when the buyer asked. */
  lineStateAtRequest: string
  requestedAt: string | null
  decidedAt: string | null
  decisionNote: string | null
  /** pre_dispatch | recall, once approved. */
  outcome: string | null
  refundRef: string | null
  /** buyer | staff: who called it off (TG-425). For staff, `note` is our message to the buyer. */
  initiatedBy?: string
  /** relist | hold: where the item went when we cancelled before dispatch. Staff only. */
  itemOutcome?: string | null
  /** Staff only. */
  decidedByName?: string | null
}

/** Why staff may cancel a paid order (TG-425); some reasons do not allow the item straight back on sale. */
export interface StaffCancelReason { code: string; label: string; canRelist: boolean }

/** A unit on the bench because we cancelled its order (TG-425). */
export interface HeldUnit { itemId: string; reasonCode: string; note: string | null; orderNumber: string; heldAt: string }

export interface StaffCancelRow {
  request: CancelRequest
  orderNumber: string
  buyerName: string | null
  itemSku: string | null
  itemLabel: string
  amountMinor: number
  lineState: string
  productModelId: string | null
}

export interface CancelDecision {
  request: CancelRequest
  /** refunded | refund_due | recall | none */
  refund: string
  refundRef: string | null
  refundNote: string | null
}

/** An order line as the fulfilment desk sees it. */
export interface StaffOrderLine extends OrderLine {
  /** We cancelled it, rather than the buyer (TG-425). */
  cancelledByUs?: boolean
  /** What the buyer paid for the order: what a cancellation refunds. */
  orderTotalMinor?: number | null
  internalSku: string | null
  title: string | null
  productModelId: string | null
  orderNumber: string | null
  buyerName: string | null
  courierCode: string | null
  trackingNumber: string | null
  /** Paise. Staff only. */
  courierCostMinor: number | null
  dispatchedAt: string | null
  deliveredAt: string | null
  deliveryRemarks: string | null
  dispatchNote: string | null
  /** The buyer has asked to cancel and nobody has decided yet: dispatch is held. */
  cancelRequested?: boolean
  /** The order's state; a line is packer work only once it is paid (TG-126). */
  orderState?: string | null
  /** When the order was placed: the queue sorts on it before anything has shipped. */
  orderedAt?: string | null
  /** Where the parcel goes: the order's own snapshot (recipientName, line1, line2, city, state, pincode...). */
  deliveryAddress?: Record<string, unknown>
  buyerPhone?: string | null
  /** The captured payment behind this order, shown before dispatch; null until paid. */
  payment?: PaymentCapture | null
}

export interface DispatchInput {
  courierCode: string
  trackingNumber?: string | null
  courierCostMinor: number
  dispatchedOn?: string | null
  notes?: string | null
}

export interface TeamRole { role: string; grantedAt: string | null; grantedByName: string | null }
export interface TeamMember {
  userId: string; displayName: string; email: string | null; roles: TeamRole[]; lastSeenAt: string | null
  /** active, or suspended while an admin has switched the login off. */
  accountState?: string
}
export interface TeamInvite {
  id: string; email: string; role: string; invitedByName: string | null; createdAt: string | null
  /** TG-133: emailed invites lapse after a week; resending renews them. */
  expiresAt?: string | null; lastSentAt?: string | null; sendCount?: number; expired?: boolean
  /** The sign-in link the email carries (path only). */
  link?: string | null
}
/** What the sign-in page knows from an invite link alone. */
export interface PublicInvite { email: string; role: string; invitedByName: string | null; expired: boolean; accepted: boolean }
export interface TeamView { members: TeamMember[]; invites: TeamInvite[] }
export interface TeamGrantResult { outcome: 'granted' | 'invited' | 'resent'; member: TeamMember | null; invite: TeamInvite | null }

export interface ReturnCaseView {
  case: ReturnCase
  orderLineId: string
  orderNumber: string
  itemSku: string
  itemLabel: string
  amountMinor: number
  buyerName: string | null
  /** For the model's picture. */
  productModelId?: string | null
  /** The buyer's unboxing video; null on returns raised before it was required. */
  video?: ReturnEvidence | null
  buyerEmail?: string | null
  /** Where it was delivered, so where a pickup goes (TG-266). */
  buyerPhone?: string | null
  deliveryAddress?: Record<string, unknown>
}

/** What staff see first: stage sizes, what is waiting on them, and what just moved. */
export interface StaffHome {
  pipeline: { key: string; label: string; count: number; tone: string; states?: string[] }[]
  totals: { units: number; onSaleCount: number; onSaleValueMinor: number; soldWeekCount: number; soldWeekValueMinor: number }
  today: { received: number; listed: number; sold: number; delivered: number; returns: number }
  last7: { day: string; received: number; listed: number; sold: number }[]
  actions: { key: string; group: string; title: string; hint: string; count: number; href: string; tone: 'urgent' | 'normal' | 'quiet' }[]
  recent: {
    itemId: string; sku: string; title: string; fromState: string | null; toState: string
    actorRole: string | null; at: string | null; grade: string | null; priceMinor: number | null
    modelSlug?: string | null
  }[]
  /** Units sold per month (India time), oldest first, twelve of them. */
  months?: { month: string; units: number; valueMinor: number }[]
  recentOrders?: { id: string; orderNumber: string; state: string; totalMinor: number; at: string | null; buyerName: string | null; lineStates: string[] }[]
}

/** One result in the console's command menu (TG-202). */
export interface ConsoleHit {
  kind: 'unit' | 'order' | 'person'
  id: string
  title: string
  subtitle?: string | null
  /** A state, for units and orders. */
  meta?: string | null
  amountMinor?: number | null
}
export interface ConsoleSearch { query: string; units: ConsoleHit[]; orders: ConsoleHit[]; people: ConsoleHit[] }

/** One period of sales (TG-196). Commission and refunds are null for anyone but an administrator. */
export interface SalesPoint {
  /** `YYYY-MM` for a month, `YYYY-MM-DD` (its Monday) for a week. */
  period: string
  units: number
  salesMinor: number
  commissionMinor: number | null
  refundsMinor: number | null
}

/** Inspection against the 48-hour promise (TG-196). */
export interface InspectionSla {
  windowHours: number
  targetPct: number
  doneThisMonth: number
  withinThisMonth: number
  /** Null when nothing finished this month. */
  withinPct: number | null
  onBench: number
  pastWindow: number
  oldestHours: number | null
  avgHoursLast7: number | null
  avgHoursPrev7: number | null
  passedLast7: number
  failedLast7: number
}

/** The Control room's charts. */
export interface StaffInsights {
  months: SalesPoint[]
  weeks: SalesPoint[]
  inspection: InspectionSla
  /** Each unit on the bench and when it arrived at the hub (null when there is no record). */
  bench?: { itemId: string; receivedAt: string | null }[]
}

/** Why a seller may not send in an item now, what to do, and where on the website (TG-411). */
export interface SellBlock {
  /** pan_reupload_needed | identity_needed | identity_in_review | identity_redo | identity_failed | identity_expired | selling_in_review | selling_not_approved | too_many_waiting */
  code: string
  title: string
  message: string
  reason: string | null
  action: string | null
  link: string | null
}

/** A seller's day: where their gear is, what they are owed, what is waiting on them. */
export interface SellerHome {
  status: { canSell: boolean; kycStatus: string; sellingState: string; hasPayoutAccount: boolean; /** none | submitted | verified | rejected */ panStatus?: string }
  pipeline: { key: string; label: string; count: number; tone: string }[]
  money: { paidOutMinor: number; owedMinor: number; expectedMinor: number; soldCount: number; itemCount: number }
  actions: { key: string; title: string; hint: string; count: number; href: string; tone: 'urgent' | 'normal' | 'quiet' }[]
  recent: { itemId: string; sku: string; title: string; toState: string; at: string | null; grade: string | null; priceMinor: number | null; modelSlug?: string | null; /** with_us | on_sale | sold | closed | back */ stage?: string | null; /** Its last move was the seller calling it off (TG-419). */ withdrawn?: boolean }[]
  /** Open Wanted asks read against this seller's unsold gear. */
  wantedMatches: WantedMatch[]
}

export interface WantedMatch {
  requestId: string
  itemId: string
  sku: string
  title: string
  /** match: the model, grade and price all work for the buyer. close: same model, but not quite. */
  kind: 'match' | 'close'
  reason: string
}

// --- the signed-in buyer's corner of the home page ---------------------------

export type BuyerStage =
  | 'paying' | 'preparing' | 'on_the_way' | 'delivered' | 'returning'
  | 'yours' | 'kept_after_return' | 'refunded' | 'cancelled'

export interface BuyerOrder {
  lineId: string
  orderId: string
  orderNumber: string
  listingId: string
  title: string
  gradeCode: string
  priceMinor: number
  placedAt: string | null
  stage: BuyerStage
  /** Only while delivered and the return clock is running. */
  windowEndsAt: string | null
  returnState: string | null
  courierCode: string | null
  trackingNumber: string | null
  modelSlug: string | null
  categorySlug: string | null
  cover: MediaView | null
}

export interface BuyerAskMatch {
  listingId: string
  title: string
  gradeCode: string
  priceMinor: number
  /** For the model's picture and a shop-style card (TG-155). */
  modelSlug?: string | null
  brandName?: string | null
  categorySlug?: string | null
}

export interface BuyerAsk {
  id: string
  wanted: string
  modelSlug?: string | null
  state: 'submitted' | 'published'
  minGradeCode: string | null
  maxPriceMinor: number | null
  expiresAt: string | null
  /** Up to three, cheapest first. */
  matches: BuyerAskMatch[]
  matchCount: number
  /** Same model in stock, but over budget or below the grade asked for. */
  nearCount: number
}

export interface BuyerAction {
  key: string
  title: string
  hint: string
  count: number
  href: string
  tone: 'urgent' | 'good' | 'normal'
}

export interface BuyerHome {
  actions: BuyerAction[]
  orders: BuyerOrder[]
  asks: BuyerAsk[]
  stats: { inProgress: number; onTheWay: number; bought: number; spentMinor: number; openAsks: number }
  returnWindowHours: number
}

// --- model pictures ------------------------------------------------------------

/** One model's current picture, as the shop reads it. */
export interface ModelImageEntry {
  modelId: string
  slug: string
  /** One of the old bundled drawings rather than a photograph. */
  placeholder: boolean
  image: MediaView
}

export interface AdminModelRow {
  id: string
  slug: string
  name: string
  brand: string
  /** cameras | lenses */
  category: string
  categoryName: string
  placeholder: boolean
  updatedAt: string | null
  updatedBy: string | null
  previousCount: number
  liveListings: number
  countryOfOrigin?: string | null
  image: MediaView | null
}

export interface AdminModelList {
  counts: { total: number; photo: number; placeholder: number; missing: number; noOrigin?: number }
  brands: string[]
  models: AdminModelRow[]
}

export interface ModelImageHistory {
  id: string
  placeholder: boolean
  uploadedAt: string | null
  uploadedBy: string | null
  retiredAt: string | null
  retiredBy: string | null
  retiredReason: 'replaced' | 'removed' | 'restored_other' | null
  image: MediaView | null
}

// --- admin settings: fees and the company on invoices -------------------------

/** fromMinor inclusive, toMinor exclusive (null = no upper limit), in paise. */
export interface CommissionBand { fromMinor: number; toMinor: number | null; percent: number }

export interface FeesView {
  commissionBands: CommissionBand[]
  history: { validFrom: string | null; validTo: string | null; setBy: string | null; bands: CommissionBand[] }[]
  settings: PlatformSetting[]
}

export interface CompanyProfile {
  legalName: string
  tradeName: string | null
  gstin: string | null
  pan: string | null
  addressLine1: string
  addressLine2: string | null
  city: string
  state: string
  pincode: string
  email: string | null
  phone: string | null
  website: string | null
  invoiceFooter: string | null
  /** Named on Contact, Terms and Privacy (TG-269). */
  grievanceOfficerName?: string | null
  grievanceOfficerTitle?: string | null
}

export interface CompanyProfileView {
  profile: CompanyProfile
  /** settings once saved here; server while still the COMPANY_* configuration. */
  source: 'settings' | 'server'
  updatedAt: string | null
  updatedBy: string | null
}

// -- Gear Vault --------------------------------------------------------------

export interface VaultValuation {
  lowMinor: number
  midMinor: number
  highMinor: number
  sampleCount: number
  /** sold | reference. Older rows may say asking or msrp; those are not shown (TG-253). */
  basis: string
  /** When the newest evidence behind the value was recorded. */
  evidenceAt?: string | null
}

export interface VaultPolicy {
  id: string
  policyNo: string
  planCode: string
  insurerName: string | null
  sumInsuredMinor: number
  totalMinor: number
  status: 'active' | 'lapsed' | 'cancelled'
  startsOn: string
  expiresOn: string
  /** false while a stub stands in for a real insurer. */
  live: boolean
  /** The policy document the owner uploaded, if any. */
  documentId?: string | null
}

export type InsuranceStatus = 'requested' | 'with_agent' | 'quote_shared' | 'policy_uploaded' | 'insured' | 'closed'
export type CallTime = 'morning' | 'afternoon' | 'evening'

/** The invoice sent with a quote request: the owner's upload, or our own tax invoice. */
export interface AttachedInvoice {
  kind: 'upload' | 'trueglaz'
  documentId: string | null
  invoiceId: string | null
  label: string
  contentType: string | null
}

/** The policy the owner typed in, waiting for staff to check it. */
export interface SubmittedPolicy {
  documentId: string | null
  insurerName: string | null
  policyNo: string | null
  startsOn: string | null
  endsOn: string | null
  sumInsuredMinor: number | null
  uploadedAt: string | null
}

/**
 * An insurance request on one vault item. TrueGlaz refers it to a licensed
 * agent; the owner buys from the agent and uploads the policy for us to check.
 */
export interface InsuranceRequest {
  id: string
  itemId: string
  status: InsuranceStatus
  /** quote = asked us for a quote; own = brought a policy bought elsewhere. */
  source: 'quote' | 'own'
  coverMinor: number
  callTime: CallTime | null
  /** When the agent's call is due: 3 working days from the request. */
  replyBy: string | null
  createdAt: string | null
  agentSentAt: string | null
  quoteSharedAt: string | null
  reuploadReason: string | null
  closedReason: string | null
  invoice: AttachedInvoice | null
  submittedPolicy: SubmittedPolicy | null
  policy: VaultPolicy | null
}

export interface InsuranceTermsPoint { kind: 'covered' | 'excluded' | 'rule'; text: string }

/** The terms the owner reads before asking for a quote; the version is stored with the request. */
export interface InsuranceTerms {
  version: string
  title: string
  insurer: string
  wordingUrl: string
  howItWorks: string[]
  points: InsuranceTermsPoint[]
  acceptance: string
  consent: string
  claimSteps: string[]
}

/** Everything the quote form needs before the owner fills it in. */
export interface InsuranceStart {
  itemId: string
  modelLabel: string
  hasSerial: boolean
  serialLast4: string | null
  coverSuggestionMinor: number | null
  coverBasis: 'new_price' | 'paid' | 'estimate' | 'none'
  trueglazInvoice: { id: string; number: string } | null
  phoneHint: string | null
  replyBy: string
  terms: InsuranceTerms
  openRequest: InsuranceRequest | null
  activePolicy: VaultPolicy | null
}

export interface InsuranceDocument {
  id: string
  kind: 'invoice' | 'policy'
  fileName: string | null
  contentType: string
  bytes: number
  createdAt: string | null
}

export interface QuoteRequestInput {
  invoiceDocumentId?: string | null
  coverMinor: number
  callTime: CallTime
  termsVersion: string
  acceptedTerms: boolean
  consentToShare: boolean
}

export interface AddPolicyInput {
  policyDocumentId: string
  insurerName: string
  policyNo: string
  startsOn: string
  endsOn: string
  sumInsuredMinor: number
}

/** One row of the staff insurance desk. */
export interface InsuranceQueueRow {
  id: string
  userId: string
  ownerName: string | null
  modelLabel: string
  coverMinor: number
  status: InsuranceStatus
  source: 'quote' | 'own'
  callTime: CallTime | null
  invoiceKind: 'pdf' | 'jpg' | 'png' | 'trueglaz' | null
  agentName: string | null
  requestedAt: string | null
  replyBy: string | null
  /** Waiting on us past the 3 working days. */
  overdue: boolean
  nextFollowUpOn: string | null
  followUpDue: boolean
  updatedAt: string | null
}

export interface InsuranceNote {
  id: string
  kind: 'event' | 'note'
  outcome: string | null
  body: string
  authorName: string | null
  createdAt: string | null
}

/** A comparison before marking insured. ok = null means "look at the document". */
export interface PolicyCheck { label: string; ok: boolean | null; detail: string }

export interface InsuranceDeskDetail {
  row: InsuranceQueueRow
  phone: string | null
  email: string | null
  serialLast4: string | null
  serialReadable: boolean
  purchaseDate: string | null
  paidMinor: number | null
  newPriceMinor: number | null
  termsVersion: string | null
  termsAcceptedAt: string | null
  consentAt: string | null
  invoice: AttachedInvoice | null
  submittedPolicy: SubmittedPolicy | null
  reuploadReason: string | null
  closedReason: string | null
  policy: VaultPolicy | null
  checks: PolicyCheck[]
  notes: InsuranceNote[]
}

export interface VaultItem {
  id: string
  modelLabel: string
  productModelId: string | null
  /** Sealed at rest by the server; returned in the clear to the owner only. */
  serial: string | null
  costMinor: number | null
  notes: string | null
  purchaseDate: string | null
  warrantyExpiry: string | null
  warrantySource: 'derived' | 'manual' | 'none'
  warrantyStatus: 'unknown' | 'active' | 'expiring' | 'expired'
  valuation: VaultValuation | null
  policy: VaultPolicy | null
  /** An open insurance request (quote or policy being checked), if any. */
  insuranceRequest?: InsuranceRequest | null
  /** Bought on TrueGlaz: our invoice is attached, no upload needed. */
  fromTrueglaz?: boolean
  /** How it was bought (TG-309). */
  acquired?: 'new' | 'used' | null
  boughtFrom?: 'authorised_dealer' | 'trueglaz' | 'other' | null
  boughtFromName?: string | null
  /** Camera bodies: shots taken. */
  shutterCount?: number | null
  /** typed (the owner's own figure) | photo (read from a photo the camera took, TG-334). */
  shutterCountSource?: 'typed' | 'photo' | null
  /** For a count from a photo: when that photo was taken. */
  shutterCountReadAt?: string | null
  /** shutter (mechanical) | total (every exposure, electronic included, as Canon counts). */
  shutterCountKind?: 'shutter' | 'total' | null
  /** True for a camera body, false for a lens or accessory, null when unknown (typed by hand). */
  cameraBody?: boolean | null
  /** The purchase bill on file (the item's invoice document), if any. */
  bill?: InsuranceDocument | null
}

export interface AddGearInput {
  productModelId?: string | null
  modelFreeText?: string | null
  /** Plaintext over TLS; the server seals it. */
  serial?: string | null
  costMinor?: number | null
  notes?: string | null
  purchaseDate?: string | null
  warrantyExpiry?: string | null
  acquired?: 'new' | 'used' | null
  boughtFrom?: 'authorised_dealer' | 'trueglaz' | 'other' | null
  /** The shop's name; '' clears it. */
  boughtFromName?: string | null
  shutterCount?: number | null
}

/** TG-334: whether we can read this camera's shutter count from a photo, before anything is uploaded. */
export interface ShutterSupport {
  /** confirmed | try | not_recorded (the camera never writes it) | not_yet (we cannot read it yet) | unknown */
  support: 'confirmed' | 'try' | 'not_recorded' | 'not_yet' | 'unknown'
  brand: string | null
  modelLabel: string
  kind: 'shutter' | 'total'
  maxAgeDays: number
  maxBytes: number
  extensions: string[]
}

/** TG-334: what one photo gave. Nothing is saved to the vault until the owner confirms it. */
export interface ShutterCheck {
  id: string
  status: 'found' | 'not_found' | 'unreadable' | 'too_old' | 'no_date' | 'different_camera' | 'used_before'
  shutterCount: number | null
  kind: 'shutter' | 'total' | null
  cameraMake: string | null
  cameraModel: string | null
  serialLast4: string | null
  /** null when either the vault or the photo has no serial. */
  serialMatches: boolean | null
  /** false when the photo's model reads differently from the vault's: ask the owner. */
  modelMatches: boolean
  capturedAt: string | null
  previousCount: number | null
  message: string
}

/** "Total shots" for Canon, which counts electronic-shutter frames too; "Shutter count" otherwise. */
export function shutterCountLabel(kind: 'shutter' | 'total' | null | undefined): string {
  return kind === 'total' ? 'Total shots' : 'Shutter count'
}

/** One choice in a filter group: the value to send back, its label, and how many it would show. */
export interface FacetOption {
  value: string
  label: string
  count: number
}

/**
 * The filter groups the shop offers right now. Each is counted against the
 * other selections, and only holds options with stock (plus any already picked),
 * so an empty group is one to hide.
 */
export interface SearchFacets {
  category: FacetOption[]
  brand: FacetOption[]
  mount: FacetOption[]
  lensType: FacetOption[]
  lensRange: FacetOption[]
  sensorFormat: FacetOption[]
  grade: FacetOption[]
}

/** A listing in search results, with the model facts its card needs. */
export interface SearchHit {
  listing: Listing
  productModelId: string | null
  modelSlug: string | null
  categoryId: string | null
  brandId: string | null
  /** True when the signed-in viewer consigned this unit; they can manage it, not buy it. */
  mine?: boolean
}

export interface ListingSearchResult {
  hits: SearchHit[]
  total: number
  page: number
  size: number
  facets: SearchFacets
  /** The price span of what the other filters leave; null when nothing does. */
  price: { minMinor: number; maxMinor: number } | null
}

/** A person's notification choices: which channels exist, and what they get on each. */
export interface NotificationSettings {
  /** Channels an admin has switched on, beyond in-app (always on). */
  channels: { code: 'push' | 'email' | 'whatsapp'; label: string }[]
  categories: { code: string; label: string; hint: string; locked: boolean }[]
  /** category → channel → on */
  enabled: Record<string, Record<string, boolean>>
  /** TG-232: the kinds of message that are sent on WhatsApp at all. */
  whatsappCategories?: string[]
}

/** TG-232: where WhatsApp updates stand for this person. */
export interface WhatsAppStatus {
  /** The channel is switched on and has a sender. When false, hide WhatsApp. */
  available: boolean
  status: 'off' | 'on' | 'stopped'
  phoneMasked: string | null
  confirmedAt: string | null
  /** Their profile mobile (10 digits), to fill the first box. */
  suggestedPhone: string | null
}
export interface WhatsAppStart { sentTo: string; expiresInSeconds: number; devCode: string | null }
/** What the person agrees to. Kept word for word with the API's CONSENT_TEXT, which records it. */
export const WHATSAPP_CONSENT_TEXT =
  'I agree that TrueGlaz sends me order, payout and selling updates on WhatsApp. I can turn this off in Notification settings at any time, or reply STOP. Messages are sent through WhatsApp (Meta).'

/** TG-225: a photo or PDF of the PAN card. */
export interface PanPhoto { id: string; fileName: string | null; contentType: string; bytes: number }

/** The seller's PAN as they see it: masked, never the full number. */
export interface PanView {
  status: 'none' | 'submitted' | 'verified' | 'rejected'
  masked: string | null
  nameOnPan: string | null
  photo: PanPhoto | null
  /** The PAN they sent as their identity document counts here too. */
  fromIdentityCheck: boolean
  submittedAt: string | null
  rejectedReason: string | null
}

export interface StaffPanView {
  status: 'submitted' | 'verified' | 'rejected'
  /** The name the identity check confirmed, to compare with the card. */
  identityName: string | null
  masked: string | null
  nameOnPan: string | null
  photoUrl: string | null
  /** A MIME type, or "identity_document" when the photo is the identity check's own. */
  photoContentType: string | null
  submittedAt: string | null
  reviewedBy: string | null
  reviewedAt: string | null
  rejectedReason: string | null
}

/** "ABCDE1234F" from whatever was typed: letters and digits only, upper case. */
export function normalisePan(raw: string): string {
  return raw.replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 10)
}
export function isValidPan(pan: string): boolean {
  return /^[A-Z]{5}[0-9]{4}[A-Z]$/.test(pan)
}

/** Why staff ask for a new PAN upload (TG-226), in their words. */
export const PAN_REUPLOAD_REASONS: { code: string; label: string }[] = [
  { code: 'blurred', label: 'Photo blurred' },
  { code: 'corners', label: 'Corners cut off' },
  { code: 'glare', label: 'Glare on the card' },
  { code: 'name_mismatch', label: 'Name does not match' },
  { code: 'number_mismatch', label: 'Number does not match' },
  { code: 'other', label: 'Other' },
]

/** How a PAN status reads to the seller. */
export function panStatusLabel(status: PanView['status']): { text: string; tone: 'good' | 'warn' | 'neutral' } {
  switch (status) {
    case 'verified': return { text: 'Verified', tone: 'good' }
    case 'submitted': return { text: 'Waiting for our check', tone: 'neutral' }
    case 'rejected': return { text: 'New upload needed', tone: 'warn' }
    default: return { text: 'Not added', tone: 'warn' }
  }
}

/**
 * How an identity check reads to the seller (TG-331). A check that staff sent
 * back is "Redo requested", which is not the same as one that failed.
 */
export function kycStatusLabel(status: string | null | undefined, redo = false): { text: string; tone: 'good' | 'warn' | 'bad' | 'neutral' } {
  if (redo) return { text: 'Redo requested', tone: 'warn' }
  switch (status) {
    case 'verified': return { text: 'Verified', tone: 'good' }
    case 'in_review': return { text: 'Under review', tone: 'neutral' }
    case 'expired': return { text: 'Expired', tone: 'warn' }
    case 'rejected': return { text: 'Not accepted', tone: 'bad' }
    default: return { text: 'Not started', tone: 'neutral' }
  }
}

/** Why a payout is waiting, in the seller's words. */
export function payoutHoldText(code: string | null | undefined): string | null {
  switch (code) {
    case 'pan_missing': return 'Waiting for your PAN'
    case 'pan_unverified': return 'Waiting for our PAN check'
    case 'kyc_redo': return 'Waiting for your identity check'
    case 'payout_account_update': return 'Waiting for new bank details'
    case 'payout_account_unverified': return 'Waiting for your bank details'
    case 'kyc_lapsed': return 'Waiting for your identity check'
    case 'open_return': return 'Return in progress'
    case 'open_dispute': return 'Dispute in progress'
    default: return code ? code.replace(/_/g, ' ') : null
  }
}

export interface PriceCutOption { percent: number | null; amountMinor: number; netMinor: number; belowFloor: boolean }

/** TG-227: what the seller sees on "Lower the price". */
export interface PriceCutView {
  listingId: string
  currentMinor: number
  currentNetMinor: number
  floorMinor: number | null
  listedSince: string | null
  /** Set while the last cut is under 24 hours old. */
  nextCutAt: string | null
  buyersAsking: number
  options: PriceCutOption[]
  quote: PriceCutOption | null
  /** TG-375: the price before the seller first lowered it; null when they never have. */
  beforeCutsMinor?: number | null
  lastCutAt?: string | null
}

/** TG-228: suggestions while a shopper types. */
export interface ModelSuggestion {
  modelId: string; slug: string; name: string; brandName: string | null; categorySlug: string | null
  inStock: number; fromMinor: number | null; bestGrade: string | null; worstGrade: string | null
}
export interface SearchSuggestions { q: string; models: ModelSuggestion[]; total: number }
/** A home browse tile and the Shop link parameters that show the same units. */
export interface BrowseTile { key: string; label: string; count: number; params: Record<string, string> }
export interface HomeBrowse {
  inStock: number; types: BrowseTile[]; brands: BrowseTile[]; grades: BrowseTile[]; budgets: BrowseTile[]; popular: string[]
}

/** TG-230: staff asking a seller to redo a step. */
export type SellerRequestKind = 'pan' | 'kyc' | 'payout_account'
export interface SellerRequestView {
  id: string; kind: SellerRequestKind; reasonCode: string; message: string; note: string | null
  status: 'open' | 'done' | 'cancelled'; requestedBy: string | null; requestedAt: string; remindedAt: string | null
  closedBy: string | null; closedAt: string | null
}
export const KYC_REDO_REASONS: { code: string; label: string; text: string }[] = [
  { code: 'doc_expired', label: 'Document expired', text: 'Your identity document has expired.' },
  { code: 'name_mismatch', label: 'Name does not match the PAN or bank', text: 'The name on your document does not match your PAN or bank account.' },
  { code: 'photo_unclear', label: 'Photo unclear', text: 'The photo of your document is not clear enough to read.' },
  { code: 'details_changed', label: 'Details changed', text: 'Your details have changed since your last check.' },
  { code: 'other', label: 'Other', text: '' },
]
export const PAYOUT_UPDATE_REASONS: { code: string; label: string; text: string }[] = [
  { code: 'name_mismatch', label: 'Name differs from bank', text: 'The name on this account does not match the name on your identity check.' },
  { code: 'bounced', label: 'Payment bounced', text: 'A payment to this account bounced.' },
  { code: 'closed', label: 'Account closed', text: 'This account looks closed.' },
  { code: 'upi_failed', label: 'UPI not working', text: 'Payments to this UPI ID are not going through.' },
  { code: 'other', label: 'Other', text: '' },
]

// --- the staff price guide (TG-254) ----------------------------------------

export interface ReferenceCell {
  grade: string
  amountMinor: number | null
  setAt: string | null
  setBy: string | null
  stale: boolean
  salesCount: number
  salesMedianMinor: number | null
}
export interface ReferenceRow { modelId: string; brand: string; name: string; cells: ReferenceCell[] }
export interface ReferencePage { total: number; modelCount: number; staleCount: number; missingCount: number; rows: ReferenceRow[] }

/** One unit a buyer saved to their wishlist (TG-333). */
export interface WishlistEntry {
  listingId: string
  itemId: string | null
  productModelId: string | null
  title: string
  gradeCode: string | null
  gradeLabel: string | null
  /** What it costs now. */
  priceMinor: number
  /** What it cost when it was saved. */
  savedPriceMinor: number | null
  status: 'on_sale' | 'sold' | 'unavailable'
  priceDropped: boolean
  savedAt: string
}
