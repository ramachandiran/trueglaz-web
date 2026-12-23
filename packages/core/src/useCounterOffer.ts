import { useEffect, useState } from 'react'
import { api } from './client'
import { money } from './format'
import type { SellerApprovalView } from './types'

/**
 * The seller's one counter-offer, for the website and the app (TG-379).
 *
 * It goes on sale as soon as it is sent, so it has to be between their lowest and their asking price, and
 * they see what they would receive before they send it. The API holds the same limits.
 */
export function useCounterOffer(a: SellerApprovalView) {
  const [text, setText] = useState('')
  const [quote, setQuote] = useState<{ amount: number; net: number } | null>(null)

  const min = a.counterMinMinor ?? a.floorAmountMinor ?? 1
  const max = a.counterMaxMinor ?? a.askingAmountMinor
  const amount = text ? Number(text) * 100 : null
  const allowed = amount !== null && amount >= min && amount <= max
  const range = min === max ? `Your counter-offer has to be ${money(max)}.` : `Choose a price from ${money(min)} to ${money(max)}.`

  // The figure comes from the API, so it is the one the payout will use.
  useEffect(() => {
    if (amount === null || !allowed) return
    let live = true
    const t = setTimeout(() => {
      api.feeQuote(amount).then((q) => { if (live) setQuote({ amount, net: q.expectedNetMinor }) }).catch(() => undefined)
    }, 300)
    return () => { live = false; clearTimeout(t) }
  }, [amount, allowed])

  return {
    text,
    /** Whole rupees only: anything that is not a digit is dropped. */
    setText: (v: string) => setText(v.replace(/[^\d]/g, '').slice(0, 9)),
    amount,
    allowed,
    range,
    /** What the seller would receive; null until the API has answered for this very amount. */
    quote: allowed && quote?.amount === amount ? quote : null,
  }
}
