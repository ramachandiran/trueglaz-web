import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { api, ApiError, useSession } from '@trueglaz/core'
import './WishlistButton.css'

/**
 * Add a listing to the wishlist, or take it off (TG-333).
 *
 * Saving is how a buyer says "tell me if this changes": we alert them when its
 * price drops or it sells. Signed out, it asks them to sign in first and brings
 * them back to this page.
 */
export function WishlistButton({ listingId, saved: initial }: { listingId: string; saved: boolean }) {
  const { session } = useSession()
  const nav = useNavigate()
  const [saved, setSaved] = useState(initial)
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState<string | null>(null)

  async function toggle() {
    if (!session) { nav('/sign-in', { state: { from: `/listings/${listingId}` } }); return }
    setBusy(true); setNote(null)
    try {
      if (saved) { await api.removeFromWishlist(listingId); setSaved(false) }
      else { await api.saveToWishlist(listingId); setSaved(true) }
    } catch (e) {
      setNote(e instanceof ApiError ? e.message : 'That did not work. Try again')
    } finally { setBusy(false) }
  }

  return (
    <div className="wl">
      <button type="button" className={`tg-button wl__btn${saved ? ' wl__btn--on' : ''}`} onClick={toggle} disabled={busy} aria-pressed={saved}>
        <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill={saved ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2">
          <path d="M12 21s-7-4.6-9.3-9.1C1 8.5 3 5 6.4 5c2 0 3.5 1.1 4.3 2.4.4.6 1.2.6 1.6 0C13.1 6.1 14.6 5 16.6 5 20 5 22 8.5 20.3 11.9 18 16.4 12 21 12 21z" />
        </svg>
        {saved ? 'On your wishlist · Remove' : 'Add to wishlist'}
      </button>
      <p className="wl__hint tg-muted">
        {saved ? 'We will tell you if the price drops or it sells.' : session ? 'We tell you if the price drops or someone else buys it.' : 'Sign in to keep a wishlist. We then tell you about price drops and sales.'}
      </p>
      {note && <p className="wl__error" role="alert">{note}</p>}
    </div>
  )
}
