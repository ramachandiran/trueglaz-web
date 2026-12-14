import { useState } from 'react'
import { Link } from 'react-router-dom'
import { api, ApiError, dateOnly, money, useApi, type WishlistEntry } from '@trueglaz/core'
import { Empty, ErrorNote, GradeBadge, Loading } from '../components/ui'
import { ModelPhoto } from '../components/ModelPhoto'
import { usePageTitle } from '../state/usePageTitle'
import './WishlistPage.css'

/**
 * The gear a buyer saved (TG-333). We tell them if the price drops or it sells;
 * this is where they see how each one stands. A unit that has sold stays here,
 * greyed, so the alert has something to point at.
 */
export function WishlistPage() {
  usePageTitle('Your wishlist')
  const list = useApi(() => api.wishlist(), [])
  const [gone, setGone] = useState<string[]>([])
  const [error, setError] = useState<string | null>(null)

  async function remove(e: WishlistEntry) {
    setError(null)
    try { await api.removeFromWishlist(e.listingId); setGone((g) => [...g, e.listingId]) }
    catch (err) { setError(err instanceof ApiError ? err.message : 'That did not work. Try again') }
  }

  if (list.loading && !list.data) return <Loading label="Loading your wishlist" />
  if (list.error && !list.data) return <ErrorNote error={list.error} onRetry={list.reload} />
  const rows = (list.data ?? []).filter((e) => !gone.includes(e.listingId))

  return (
    <div className="wlp">
      <h1 className="wlp__title">Your wishlist</h1>
      <p className="tg-muted wlp__lead">
        Gear you saved. We tell you if the price drops or someone else buys it. Looking for something that is not in the shop?{' '}
        <Link to="/wanted">Ask for it on the Wanted board</Link>.
      </p>
      {error && <p className="wlp__error" role="alert">{error}</p>}

      {rows.length === 0 ? (
        <Empty title="Nothing saved yet" hint="Open any listing and choose Add to wishlist." />
      ) : (
        <ul className="wlp__list">
          {rows.map((e) => {
            const sold = e.status !== 'on_sale'
            return (
              <li key={e.listingId} className={`wlp__card${sold ? ' wlp__card--sold' : ''}`}>
                <div className="wlp__photo">
                  <ModelPhoto modelId={e.productModelId} kind="gear" size="thumb" alt="" badge={false} />
                </div>
                <div className="wlp__main">
                  {sold
                    ? <h2 className="wlp__name">{e.title}</h2>
                    : <h2 className="wlp__name"><Link to={`/listings/${e.listingId}`}>{e.title}</Link></h2>}
                  <p className="tg-muted wlp__meta">
                    {e.gradeCode && <GradeBadge code={e.gradeCode} />} <span>Saved {dateOnly(e.savedAt)}</span>
                  </p>
                  {e.priceDropped && <span className="wlp__chip wlp__chip--drop">Price dropped</span>}
                  {sold && <span className="wlp__chip wlp__chip--gone">{e.status === 'sold' ? 'Sold — someone else bought it' : 'No longer available'}</span>}
                </div>
                <div className="wlp__side">
                  <p className="wlp__price">
                    {money(e.priceMinor)}
                    {e.priceDropped && e.savedPriceMinor != null && <s className="wlp__was">{money(e.savedPriceMinor)}</s>}
                  </p>
                  {!sold && e.savedPriceMinor != null && <p className="tg-muted wlp__saved">Saved at {money(e.savedPriceMinor)}</p>}
                  <p className="wlp__actions">
                    <button type="button" className="wlp__link" onClick={() => remove(e)}>Remove</button>
                    {sold && <> · <Link className="wlp__link" to="/wanted?ask=1">Ask for another</Link></>}
                  </p>
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
