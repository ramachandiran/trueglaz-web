import { useEffect, useMemo, useState } from 'react'
import { api, ApiError, dateTime, money, useApi, type PriceCutView } from '@trueglaz/core'
import { useEscape } from './useEscape'
import './PriceCutDialog.css'

/**
 * "Lower the price" for a seller's listed item (TG-227). Quick cuts of 5, 10
 * and 15%, or any price down to their lowest. Shows what they would receive
 * before they confirm. The price goes live at once; one cut in 24 hours.
 */
export function PriceCutDialog({ itemId, title, onClose, onDone }: {
  itemId: string; title: string; onClose: () => void; onDone: (v: PriceCutView) => void
}) {
  const info = useApi(() => api.priceCut(itemId), [itemId])
  const [amount, setAmount] = useState<number | null>(null)
  const [typed, setTyped] = useState('')
  const [quoteNet, setQuoteNet] = useState<number | null>(null)
  const [tell, setTell] = useState(true)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  useEscape(onClose)

  const d = info.data
  // Start on the 10% cut, or the deepest one the floor allows.
  useEffect(() => {
    if (!d || amount !== null) return
    const pick = d.options.find((o) => o.percent === 10 && !o.belowFloor) ?? d.options.find((o) => !o.belowFloor)
    if (pick) { setAmount(pick.amountMinor); setTyped(String(pick.amountMinor / 100)); setQuoteNet(pick.netMinor) }
  }, [d]) // eslint-disable-line react-hooks/exhaustive-deps

  // A typed price is quoted by the API so the payout figure is the real one.
  useEffect(() => {
    if (!d || amount === null) return
    const known = d.options.find((o) => o.amountMinor === amount)
    if (known) { setQuoteNet(known.netMinor); return }
    const t = setTimeout(() => {
      api.priceCut(itemId, amount).then((v) => setQuoteNet(v.quote?.netMinor ?? null)).catch(() => setQuoteNet(null))
    }, 300)
    return () => clearTimeout(t)
  }, [amount, d, itemId])

  const problem = useMemo(() => {
    if (!d || amount === null) return null
    if (amount >= d.currentMinor) return `Choose a price below ${money(d.currentMinor)}.`
    if (d.floorMinor != null && amount < d.floorMinor) return `That is below your lowest price of ${money(d.floorMinor)}.`
    return null
  }, [amount, d])

  async function save() {
    if (!d || amount === null || problem) return
    setBusy(true); setErr(null)
    try { onDone(await api.lowerPrice(itemId, amount, tell)) }
    catch (e) { setErr(e instanceof ApiError ? e.message : 'We could not lower the price. Please try again.') }
    finally { setBusy(false) }
  }

  const days = d?.listedSince ? Math.max(1, Math.round((Date.now() - new Date(d.listedSince).getTime()) / 86400000)) : null

  return (
    <div className="pcut__scrim" role="presentation" onClick={onClose}>
      <div className="pcut" role="dialog" aria-modal="true" aria-labelledby="pcut-title" onClick={(e) => e.stopPropagation()}>
        <h2 id="pcut-title">Lower the price</h2>
        <p className="pcut__sub tg-muted">{title}</p>
        {info.error && <p className="pan__error" role="alert">{info.error.message}</p>}
        {!d && !info.error && <p className="tg-muted">Loading…</p>}
        {d && (
          <>
            <p className="tg-muted pcut__ctx">
              Listed{days ? ` for ${days} day${days === 1 ? '' : 's'}` : ''} at {money(d.currentMinor)}.
              {d.buyersAsking > 0 && <> {d.buyersAsking} buyer{d.buyersAsking === 1 ? ' has' : 's have'} asked for this model.</>}
            </p>
            {d.nextCutAt ? (
              <p className="pcut__wait" role="status">You lowered this price recently. You can lower it again after {dateTime(d.nextCutAt)}.</p>
            ) : (
              <>
                <div className="pcut__chips" role="radiogroup" aria-label="Quick cuts">
                  {d.options.map((o) => (
                    <button key={o.percent} type="button" role="radio" aria-checked={amount === o.amountMinor} disabled={o.belowFloor}
                      className={`pcut__chip${amount === o.amountMinor ? ' is-on' : ''}`}
                      onClick={() => { setAmount(o.amountMinor); setTyped(String(o.amountMinor / 100)) }}>
                      −{o.percent}%<small>{o.belowFloor ? 'below your lowest' : money(o.amountMinor)}</small>
                    </button>
                  ))}
                </div>
                <label className="pcut__field">
                  <span>Or type a price</span>
                  <span className="pcut__input"><span aria-hidden="true">₹</span>
                    <input inputMode="numeric" value={typed} aria-describedby="pcut-floor"
                      onChange={(e) => { const v = e.target.value.replace(/[^\d]/g, ''); setTyped(v); setAmount(v ? Number(v) * 100 : null) }} />
                  </span>
                </label>
                <dl className="pcut__sum">
                  <div><dt>New price</dt><dd>{amount ? money(amount) : '—'}</dd></div>
                  <div><dt>Our fee and GST</dt><dd>{amount && quoteNet != null ? `− ${money(amount - quoteNet)}` : '—'}</dd></div>
                  <div className="pcut__big"><dt>You would receive</dt><dd>{quoteNet != null && !problem ? money(quoteNet) : '—'}</dd></div>
                  <div className="pcut__was"><dt>At today's price</dt><dd>{money(d.currentNetMinor)}</dd></div>
                </dl>
                <p id="pcut-floor" className="tg-muted pcut__floor">
                  {d.floorMinor != null ? <>Your lowest price is {money(d.floorMinor)}. You can lower the price once a day.</> : 'You can lower the price once a day.'}
                </p>
                {d.buyersAsking > 0 && (
                  <label className="pcut__tell"><input type="checkbox" checked={tell} onChange={(e) => setTell(e.target.checked)} />
                    Tell buyers who asked for this model, if the new price suits them</label>
                )}
                {problem && <p className="pan__error" role="alert">{problem}</p>}
                {err && <p className="pan__error" role="alert">{err}</p>}
              </>
            )}
            <div className="pcut__act">
              <button className="tg-button" onClick={onClose}>Cancel</button>
              {!d.nextCutAt && (
                <button className="tg-button tg-button--primary" disabled={busy || !amount || !!problem} onClick={() => void save()}>
                  {busy ? 'Saving…' : amount ? `Lower to ${money(amount)}` : 'Lower the price'}
                </button>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  )
}
