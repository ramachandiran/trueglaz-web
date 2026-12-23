import { buyerReturnLine, isBuyerReturn, sellerStateLabel } from './sellerWords'
import { money } from './format'
import type { ItemSale } from './types'

/**
 * "Sold" and "paid" are two different moments for a seller (TG-319). Sold is the
 * buyer's side: paid for, packed, on its way, delivered, accepted. Paid is the
 * seller's money: checked, approved, sent, and sometimes held until they fix
 * something. One place words both, so the app and the website say the same thing.
 */
export type SaleStepState = 'done' | 'current' | 'upcoming'
export type SaleAction = 'add-pan' | 'payout-account' | 'identity'

export interface SaleStep {
  state: SaleStepState
  desc: string
  /** An ISO day for the date chip, when there is one. */
  at?: string | null
  /** The step is stuck on something the seller can see; shown red. */
  hold?: boolean
  /** The button under a held step: what the seller can do about it. */
  action?: { kind: SaleAction; label: string }
}

const dayMonth = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })

/** Why money is held, in the seller's words, and what they can do. Unknown codes fall back to a plain line. */
function holdLine(code: string | null | undefined, amount: string): Pick<SaleStep, 'desc' | 'action'> {
  switch (code) {
    case 'pan_missing':
      return { desc: `${amount} is ready, but we can't send it until you add your PAN card.`, action: { kind: 'add-pan', label: 'Add your PAN card' } }
    case 'pan_unverified':
      return { desc: `${amount} is ready, but we can't send it until your PAN card is checked. We are on it.` }
    case 'payout_account_unverified':
      return { desc: `${amount} is ready, but we have no verified bank account or UPI to send it to.`, action: { kind: 'payout-account', label: 'Add your payout account' } }
    case 'payout_account_update':
      return { desc: `${amount} is ready, but we asked you to update your payout account first.`, action: { kind: 'payout-account', label: 'Update your payout account' } }
    case 'kyc_redo':
      return { desc: `${amount} is ready, but we asked you to redo your ID check first.`, action: { kind: 'identity', label: 'Redo your ID check' } }
    default:
      return { desc: `${amount} is ready, but we are holding it for now. Contact us and we will sort it out.` }
  }
}

/**
 * The Sold and Paid steps for one item. `currentState` is the item's own state; `sale` is
 * what the API joined on (null when the item never sold). Only the last two steps of the
 * seller's journey use this; the others come from the item's history.
 */
export function saleSteps(currentState: string, sale: ItemSale | null | undefined): { sold: SaleStep; paid: SaleStep } {
  const accepted = currentState === 'ACCEPTED' || sale?.lineState === 'accepted'
  const net = sale?.payout ? money(sale.payout.netMinor) : null

  // A return in progress: neither sold for good nor over, and the money waits (TG-416).
  if (isBuyerReturn(currentState)) {
    return {
      sold: { state: 'current', desc: buyerReturnLine(currentState, sale) },
      paid: { state: 'upcoming', desc: 'Your payout waits until the return is settled. We will tell you what we decide.' },
    }
  }

  // The buyer asked to return it and we said no: the sale stands, but "accepted it" is not what happened.
  const stands = sale?.returnState === 'declined' || sale?.returnState === 'sale_stands'
  let sold: SaleStep
  if (accepted) {
    sold = { state: 'done', desc: stands ? 'We did not accept the buyer\u2019s return, so the sale is final.' : 'The buyer accepted it.', at: sale?.acceptedAt }
  } else if (currentState === 'DELIVERED' && stands) {
    sold = { state: 'current', desc: 'We did not accept the buyer\u2019s return. The sale is closing.' }
  } else if (currentState === 'DELIVERED') {
    sold = {
      state: 'current',
      desc: sale?.windowEndsAt
        ? `Delivered. The buyer has until ${dayMonth(sale.windowEndsAt)} to accept or return it.`
        : 'Delivered. The buyer can accept or return it.',
    }
  } else if (currentState === 'DISPATCHED') {
    sold = { state: 'current', desc: 'On its way to the buyer.' }
  } else {
    sold = { state: 'current', desc: 'The buyer has paid. We are packing it.' }
  }

  const upcoming: SaleStep = { state: 'upcoming', desc: 'We pay you after the buyer accepts it.' }
  if (!accepted) return { sold, paid: upcoming }

  const p = sale?.payout
  if (!p || !net) return { sold, paid: { state: 'current', desc: 'We are preparing your payout.' } }
  switch (p.state) {
    case 'paid':
      return { sold, paid: { state: 'done', desc: `${net} sent to your bank account.`, at: p.paidAt } }
    case 'on_hold':
      return { sold, paid: { state: 'current', hold: true, ...holdLine(p.holdReasonCode, net) } }
    case 'approved':
      return { sold, paid: { state: 'current', desc: `Your payout of ${net} is approved and going to your bank account.` } }
    case 'processing':
      return { sold, paid: { state: 'current', desc: `${net} is on its way to your bank account.` } }
    case 'failed':
      return { sold, paid: { state: 'current', hold: true, desc: `The transfer of ${net} did not go through. We are looking into it.` } }
    default: // pending, adjusted
      return { sold, paid: { state: 'current', desc: `We are checking your payout of ${net}.` } }
  }
}

/** The chip on the My items list for a sold item. */
export function saleChip(currentState: string, sale: ItemSale | null | undefined): { label: string; tone: 'good' | 'warn' | 'bad' | 'plain' } {
  const p = sale?.payout
  if (isBuyerReturn(currentState)) {
    return { label: sale?.recalled && currentState === 'RETURN_IN_TRANSIT' ? (sale.cancelledByUs ? 'Order cancelled, coming back to us' : 'Buyer cancelled, coming back to us') : sellerStateLabel(currentState), tone: 'warn' }
  }
  if (currentState === 'ACCEPTED' || sale?.lineState === 'accepted') {
    if (p?.state === 'paid') return { label: 'Paid', tone: 'good' }
    if (p?.state === 'on_hold' || p?.state === 'failed') return { label: 'Payout on hold', tone: 'warn' }
    return { label: 'Paid out soon', tone: 'good' }
  }
  return { label: 'Sold', tone: 'good' }
}
