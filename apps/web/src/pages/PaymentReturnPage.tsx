import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { api, ApiError, money, type PaymentStatusView } from '@trueglaz/core'
import './PaymentReturnPage.css'

type View =
  | { kind: 'checking' }
  | { kind: 'paid'; orderNumber: string; amountMinor: number; method: string | null }
  | { kind: 'failed'; reason: string; listingId: string | null }
  | { kind: 'waiting' }
  | { kind: 'error'; message: string }

const POLL_MS = 2000
const POLL_FOR_MS = 60_000
const METHOD: Record<string, string> = { upi: 'UPI', card: 'Card', netbanking: 'Net banking' }

/**
 * Where the buyer lands after the bank's payment page (ICICI): the API has already checked the
 * bank's post and asked the bank what happened; this page shows the answer and does the waiting.
 *
 * Nothing here decides whether money moved. It only reads the order's payment status, which the
 * API keeps current by asking the bank, so a refreshed page, a second tab or a post that never
 * arrived all end in the same, true state.
 */
export function PaymentReturnPage() {
  const [params] = useSearchParams()
  const orderId = params.get('order')
  const [view, setView] = useState<View>({ kind: 'checking' })
  const [round, setRound] = useState(0)
  const stop = useRef(false)

  const finish = useCallback(async (st: PaymentStatusView): Promise<View | null> => {
    if (st.state === 'captured') {
      const d = await api.order(st.orderId)
      return { kind: 'paid', orderNumber: d.order.orderNumber, amountMinor: d.order.totalMinor, method: st.method }
    }
    if (st.state === 'failed') {
      const d = await api.order(st.orderId).catch(() => null)
      return {
        kind: 'failed', reason: st.reason ?? 'The bank did not approve the payment',
        listingId: d?.lines?.[0]?.listingId ?? null,
      }
    }
    return null
  }, [])

  useEffect(() => {
    if (!orderId) return
    stop.current = false
    setView({ kind: 'checking' })
    const until = Date.now() + POLL_FOR_MS
    async function tick() {
      try {
        const st = await api.paymentStatus(orderId!)
        if (stop.current) return
        const done = await finish(st)
        if (stop.current) return
        if (done) { setView(done); return }
        if (Date.now() > until) { setView({ kind: 'waiting' }); return }
        setTimeout(tick, POLL_MS)
      } catch (e) {
        if (!stop.current) setView({ kind: 'error', message: e instanceof ApiError ? e.message : 'We could not read the payment just now.' })
      }
    }
    void tick()
    return () => { stop.current = true }
  }, [orderId, round, finish])

  if (!orderId) {
    return <Shell tone="neutral" title="Nothing to show"><p>Open your orders to see where a payment stands.</p><Link className="tg-button tg-button--primary" to="/orders">My orders</Link></Shell>
  }

  switch (view.kind) {
    case 'checking':
      return (
        <Shell tone="neutral" title="Confirming your payment">
          <div className="payret__spin" role="status" aria-label="Confirming your payment" />
          <p>We're checking with the bank. This takes a few seconds.</p>
          <p className="tg-muted">Please don't pay again.</p>
        </Shell>
      )
    case 'paid':
      return (
        <Shell tone="ok" title="Payment received">
          <p>Thank you. Your order is confirmed and the seller is being told to ship.</p>
          <dl className="payret__kv">
            <div><dt>Order</dt><dd>{view.orderNumber}</dd></div>
            <div><dt>Amount</dt><dd>{money(view.amountMinor)}</dd></div>
            {view.method && <div><dt>Paid with</dt><dd>{METHOD[view.method] ?? view.method} · ICICI Bank</dd></div>}
          </dl>
          <div className="payret__actions"><Link className="tg-button tg-button--primary" to="/orders">View my order</Link></div>
        </Shell>
      )
    case 'failed':
      return (
        <Shell tone="bad" title="The payment did not go through">
          <p role="alert">{view.reason}. <strong>No money was taken.</strong></p>
          <div className="payret__actions">
            {view.listingId && <Link className="tg-button tg-button--primary" to={`/checkout/${view.listingId}?step=review`}>Try again</Link>}
            <Link className="tg-button" to="/orders">View my order</Link>
          </div>
        </Shell>
      )
    case 'waiting':
      return (
        <Shell tone="warn" title="We're still waiting for your bank">
          <p>If money has left your account, you don't need to do anything. We'll confirm it automatically and update your order.</p>
          <p><strong>Please don't pay again</strong> until your order says otherwise.</p>
          <div className="payret__actions">
            <Link className="tg-button tg-button--primary" to="/orders">View my order</Link>
            <button className="tg-button" onClick={() => setRound((n) => n + 1)}>Check again</button>
          </div>
        </Shell>
      )
    case 'error':
      return (
        <Shell tone="warn" title="We could not read the payment just now">
          <p role="alert">{view.message}</p>
          <p>If money left your account, your order updates by itself. You can check it under Orders.</p>
          <div className="payret__actions">
            <Link className="tg-button tg-button--primary" to="/orders">View my orders</Link>
            <button className="tg-button" onClick={() => setRound((n) => n + 1)}>Try again</button>
          </div>
        </Shell>
      )
  }
}

function Shell({ title, tone, children }: { title: string; tone: 'ok' | 'bad' | 'warn' | 'neutral'; children: React.ReactNode }) {
  const icon = tone === 'ok' ? '✓' : tone === 'bad' ? '!' : tone === 'warn' ? '…' : null
  return (
    <main className="payret">
      <section className={`tg-card payret__card payret__card--${tone}`}>
        {icon && <div className="payret__icon" aria-hidden="true">{icon}</div>}
        <h1 className="payret__title">{title}</h1>
        {children}
      </section>
    </main>
  )
}
