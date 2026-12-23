import { STATE_LABELS } from './lifecycle'
import type { ItemSale, NextState } from './types'

/**
 * A buyer's return, from the item's side (TG-416). The item is coming back to
 * TrueGlaz, not to its seller, and the seller's payout waits. RELISTED is not
 * here: by then the item is going back on sale.
 */
export const BUYER_RETURN_STATES = ['RETURN_REQUESTED', 'RETURN_IN_TRANSIT', 'RETURN_RECEIVED', 'RE_INSPECTION', 'RETURN_REJECTED']
export const isBuyerReturn = (state: string) => BUYER_RETURN_STATES.includes(state)

/** Sold, whatever has happened since: these are the states where a sale and its payout are worth showing. */
export const isSaleState = (state: string) => ['SOLD', 'DISPATCHED', 'DELIVERED', 'ACCEPTED'].includes(state) || isBuyerReturn(state)

/** What a buyer's return is doing now, said to the seller. */
export function buyerReturnLine(state: string, sale?: ItemSale | null): string {
  if (sale?.recalled) {
    const who = sale.cancelledByUs ? 'We cancelled the order' : 'The buyer cancelled'
    if (state === 'RETURN_IN_TRANSIT') return `${who} while it was on its way, so the courier is bringing it back to us.`
    if (state === 'RETURN_RECEIVED') return `${who} while it was on its way. It is back with us and we are checking it.`
    if (state === 'RE_INSPECTION') return `${who} while it was on its way. We have checked it and are deciding what happens next.`
    if (state === 'RETURN_REJECTED') return `${who} while it was on its way, and it did not pass our check. We are deciding what happens next.`
  }
  switch (state) {
    case 'RETURN_REQUESTED': return 'The buyer asked to return it. We are looking into it.'
    case 'RETURN_IN_TRANSIT': return 'We approved the buyer\u2019s return, and it is coming back to us. We check it when it arrives.'
    case 'RETURN_RECEIVED': return 'The buyer returned it. It is with us and we are checking it.'
    case 'RE_INSPECTION': return 'The buyer returned it. We have checked it and are deciding what happens next.'
    case 'RETURN_REJECTED': return 'The buyer returned it and it did not pass our check. We are deciding what happens next.'
    default: return 'The buyer is returning it.'
  }
}

/** TG-425: back at the start of the bench because we cancelled its order. */
export const HELD_LINE = 'The order for it was cancelled before we sent it. We are checking it again before it goes back on sale.'
export const isHeldAgain = (state: string, lastReason: string | null | undefined) => state === 'RECEIVED' && lastReason === 'staff_cancel'

const SELLER_LABELS: Record<string, string> = {
  REJECTED_PRE_INTAKE: 'Not approved',
  AWAITING_SELLER_APPROVAL: 'Waiting for your answer',
  SELLER_DECLINED: 'You declined the price',
  RETURN_REQUESTED: 'Buyer asked to return it',
  RETURN_IN_TRANSIT: 'Coming back to us from the buyer',
  RETURN_RECEIVED: 'Buyer\u2019s return: checking it',
  RE_INSPECTION: 'Buyer\u2019s return: deciding',
  RETURN_REJECTED: 'Buyer\u2019s return: under review',
  RETURN_TO_SELLER: 'Coming back to you',
  RETURNED: 'Back with you',
  RELISTED: 'Going back on sale',
}

/**
 * An item's state in the seller's words. A withdrawal is stored as "rejected
 * before intake", "label expired" or "returning to seller", so whether the
 * seller did it decides how it reads (TG-191, TG-419).
 */
export function sellerStateLabel(state: string, withdrawnBySeller = false): string {
  if (withdrawnBySeller) {
    if (state === 'REJECTED_PRE_INTAKE' || state === 'EXPIRED') return 'Withdrawn by you'
    if (state === 'RETURN_TO_SELLER') return 'Taken off sale by you'
  }
  return SELLER_LABELS[state] ?? STATE_LABELS[state] ?? state
}

/**
 * Moves that belong to a buyer's return: a case with a buyer, a parcel and money
 * attached. The API refuses them one at a time by hand (409), so no screen offers
 * them as a button; they are made on the return itself (TG-420).
 */
export const isReturnMove = (from: string, n: Pick<NextState, 'toState'>) =>
  isBuyerReturn(from) || from === 'RELISTED' || isBuyerReturn(n.toState) || n.toState === 'RELISTED'
