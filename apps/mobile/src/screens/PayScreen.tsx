import { useCallback, useEffect, useRef, useState } from 'react'
import { Alert, Platform, View } from 'react-native'
import { WebView, type WebViewMessageEvent } from 'react-native-webview'
import { usePreventRemove } from '@react-navigation/native'
import { api, ApiError, money, type OrderDetail, type PaymentSessionView, type RazorpayCheckout } from '@trueglaz/core'
import { useTheme } from '../theme/ThemeContext'
import { Button } from '../components/form'
import { Muted } from '../components/ui'
import {
  BankWait, CancelledView, ConfirmingView, DeclinedView, HoldEndedView, ReceivedView, RefundView, SecureStrip, SlowView,
  TroubleView, UnreachableView,
} from '../components/PayStates'

/**
 * Paying for an order with the real gateway.
 *
 * The API opens a payment session; this screen hosts the gateway's own checkout
 * and only ever passes back what the gateway returned. Whether money moved is
 * decided by the API (it checks the gateway's signature and fetches the payment
 * before booking anything), never by this screen.
 *
 * - Razorpay: its Standard Checkout runs inside a WebView, the same script the
 *   website uses. Success posts Razorpay's three fields back here, and they go
 *   to `payment-confirm`.
 * - A gateway with a hosted page (`session.url`): the page opens in the WebView
 *   and this screen polls `payment-status` until the gateway has reported.
 * - The stub (demo) gateway approves at once, as checkout always has.
 *
 * Every way it can end has its own screen (TG-301, see PayStates): received, declined,
 * cancelled at the bank, still confirming, bank unreachable, paid too late (refund),
 * hold ended, and anything else.
 */
type Outcome =
  | { kind: 'received' }
  | { kind: 'declined'; reason: string | null }
  | { kind: 'cancelled' }
  | { kind: 'slow' }
  | { kind: 'unreachable' }
  | { kind: 'refund' }
  | { kind: 'holdEnded' }
  | { kind: 'trouble'; message: string }

/** ICICI's reason for a failure: a cancel on its page reads differently from a refusal. */
const failed = (reason: string | null | undefined): Outcome =>
  reason && /cancel/i.test(reason) ? { kind: 'cancelled' } : { kind: 'declined', reason: reason ?? null }

const PAID_STATES = ['paid', 'dispatched', 'delivered', 'completed']

export function PayScreen({ route, navigation }: { route: any; navigation: any }) {
  const t = useTheme()
  const orderId: string = route.params.orderId
  const [session, setSession] = useState<PaymentSessionView | null>(null)
  const [outcome, setOutcome] = useState<Outcome | null>(null)
  const [confirming, setConfirming] = useState(false)
  // The bank's page has sent the buyer back to us: the API is checking with the bank.
  const [returned, setReturned] = useState(false)
  const [lastCheck, setLastCheck] = useState<number | null>(null)
  const [checking, setChecking] = useState(false)
  const [, tick] = useState(0)
  // The order itself: its number and total before a session exists, how long it is held, what it was.
  const [order, setOrder] = useState<OrderDetail | null>(null)
  const done = useRef(false)
  // Where to go once the screen is allowed to leave (see the guard below).
  const [exit, setExit] = useState<{ name: string; params: object } | null>(null)
  // Between pages of the bank's site: a thin line along the top instead of a white screen.
  const [progress, setProgress] = useState(0)
  // The bank's page has drawn something. Until then our own card covers the WebView: the WebView's
  // built-in loading view stops at its first page event, long before ICICI's page paints (TG-300).
  const [bankReady, setBankReady] = useState(false)
  const [bankSeen, setBankSeen] = useState(false)
  const readyTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const bankShown = useCallback(() => {
    if (readyTimer.current) clearTimeout(readyTimer.current)
    readyTimer.current = null
    setBankReady(true); setBankSeen(true)
  }, [])
  // Never trap the buyer behind the card: whatever the page reports, it lifts after a while.
  const liftLater = useCallback((ms: number) => {
    if (readyTimer.current) clearTimeout(readyTimer.current)
    readyTimer.current = setTimeout(bankShown, ms)
  }, [bankShown])
  useEffect(() => () => { if (readyTimer.current) clearTimeout(readyTimer.current) }, [])

  const loadOrder = useCallback(() => { api.order(orderId).then(setOrder).catch(() => {}) }, [orderId])
  useEffect(() => { loadOrder() }, [loadOrder])

  // Paid: a moment of "done" on the Payment received screen, then the Order placed screen.
  const finish = useCallback(() => {
    if (done.current) return
    done.current = true
    setOutcome({ kind: 'received' })
  }, [])
  useEffect(() => {
    if (outcome?.kind !== 'received') return
    const id = setTimeout(() => setExit({ name: 'OrderPlaced', params: { orderId } }), 1800)
    return () => clearTimeout(id)
  }, [outcome, orderId])

  useEffect(() => { if (exit) navigation.replace(exit.name, exit.params) }, [exit, navigation])

  const reset = () => {
    setOutcome(null); setReturned(false); setSession(null); setLastCheck(null)
    setBankReady(false); setBankSeen(false); setProgress(0)
  }

  const open = useCallback(async () => {
    try {
      // Idempotent: asking again returns the open session rather than a second payment.
      const opened = await api.paymentSession(orderId)
      if (opened.provider === 'stub') {
        await api.stubPay(orderId, 'approve')
        finish()
        return
      }
      setSession(opened)
    } catch (e) {
      // Why the bank page could not open decides which screen says so. The order's own state first:
      // a lapsed hold and an order that is already paid are not errors to the buyer.
      const now = await api.order(orderId).catch(() => null)
      if (now) setOrder(now)
      const state = now?.order.state
      const status = e instanceof ApiError ? e.status : 0
      if (state === 'cancelled') setOutcome({ kind: 'holdEnded' })
      else if (state && PAID_STATES.includes(state)) finish()
      else if (status === 0 || status === 502 || status === 503) setOutcome({ kind: 'unreachable' })
      else setOutcome({ kind: 'trouble', message: (e as Error).message })
    }
  }, [orderId, finish])

  useEffect(() => { open() }, [open])

  const retry = () => { reset(); open() }
  const later = () => setExit({ name: 'OrderDetail', params: { id: orderId, awaitingPayment: true } })

  /** Where the hosted-page payment stands, from the API (which asked the bank). */
  const check = useCallback(async () => {
    try {
      const s = await api.paymentStatus(orderId)
      setLastCheck(Date.now())
      if (s.state === 'captured' && s.orderState === 'cancelled') { done.current = true; setOutcome({ kind: 'refund' }) }
      else if (s.state === 'captured' || PAID_STATES.includes(s.orderState)) finish()
      else if (s.state === 'failed') { setReturned(false); loadOrder(); setOutcome(failed(s.reason)) }
    } catch { /* the next tick tries again */ }
  }, [orderId, finish, loadOrder])

  // A hosted page reports to the API, not to us: watch for the outcome, also while the bank is slow.
  const watching = !!session?.url && !session.checkout && (!outcome || outcome.kind === 'slow')
  useEffect(() => {
    if (!watching) return
    const id = setInterval(check, outcome?.kind === 'slow' ? 5000 : returned ? 2000 : 3000)
    return () => clearInterval(id)
  }, [watching, returned, outcome, check])
  // Back from the bank but still no answer after a minute: the slow screen, which keeps checking.
  useEffect(() => {
    if (!returned || outcome) return
    const id = setTimeout(() => setOutcome({ kind: 'slow' }), 60_000)
    return () => clearTimeout(id)
  }, [returned, outcome])
  // "Checked 20 seconds ago" stays true.
  useEffect(() => {
    if (outcome?.kind !== 'slow') return
    const id = setInterval(() => tick((n) => n + 1), 5000)
    return () => clearInterval(id)
  }, [outcome])

  const checkNow = async () => { setChecking(true); await check(); setChecking(false) }

  // While the bank's page is open, the header's back arrow, Android's back button and the iOS swipe all ask
  // first, then go to the order (not back to the listing): there is no separate Close button.
  const onBankPage = !!session?.url && !session.checkout && !outcome && !returned && !confirming && !exit
  usePreventRemove(onBankPage, () => Alert.alert(
    'Leave payment?',
    'If you have not paid, nothing is charged. You can pay later from this order.',
    [
      { text: 'Stay', style: 'cancel' },
      { text: 'Leave', style: 'destructive', onPress: later },
    ],
  ))

  const onMessage = async (e: WebViewMessageEvent) => {
    let msg: { type: string; fields?: Record<string, string>; reason?: string | null }
    try { msg = JSON.parse(e.nativeEvent.data) } catch { return }
    if (msg.type === 'success' && msg.fields) {
      setConfirming(true)
      try {
        const r = await api.paymentConfirm(orderId, msg.fields)
        if (r.status === 'captured' || r.status === 'duplicate') finish()
        else if (r.status === 'pending') setOutcome({ kind: 'slow' })
        else { loadOrder(); setOutcome({ kind: 'declined', reason: null }) }
      } catch (err) { setOutcome({ kind: 'trouble', message: (err as Error).message }) } finally { setConfirming(false) }
    } else if (msg.type === 'dismiss') {
      loadOrder()
      setOutcome(msg.reason ? { kind: 'declined', reason: msg.reason } : { kind: 'cancelled' })
    } else if (msg.type === 'error') {
      setOutcome({ kind: 'unreachable' })
    }
  }

  const amount = session ? money(session.amountMinor, session.currency) : order ? money(order.order.totalMinor, 'INR') : ''
  const orderNumber = session?.orderNumber ?? order?.order.orderNumber ?? ''
  const holdEndsAt = order?.holdEndsAt ?? null
  const listingId = order?.lines?.[0]?.listingId ?? undefined
  const strip = amount && orderNumber ? <SecureStrip amount={amount} orderNumber={orderNumber} /> : null
  const withStrip = (body: React.ReactNode) => <View style={{ flex: 1, backgroundColor: t.colors.bg }}>{strip}{body}</View>
  const toShop = () => setExit({ name: 'Tabs', params: { screen: 'Shop' } })

  if (outcome) {
    switch (outcome.kind) {
      case 'received': return withStrip(<ReceivedView amount={amount} orderNumber={orderNumber} />)
      case 'declined': return withStrip(<DeclinedView reason={outcome.reason} holdEndsAt={holdEndsAt} onRetry={retry} onLater={later} />)
      case 'cancelled': return withStrip(<CancelledView holdEndsAt={holdEndsAt} onRetry={retry} onLater={later} />)
      case 'slow': {
        const ago = lastCheck ? Math.max(0, Math.round((Date.now() - lastCheck) / 1000)) : null
        return withStrip(<SlowView amount={amount} checking={checking} onCheck={checkNow}
          onOrder={() => setExit({ name: 'OrderDetail', params: { id: orderId } })}
          checkedAgo={ago == null ? 'Checking with the bank' : ago < 5 ? 'Checked just now' : `Checked ${ago} seconds ago`} />)
      }
      case 'unreachable': return withStrip(<UnreachableView holdEndsAt={holdEndsAt} onRetry={retry} onLater={later} />)
      case 'refund': return withStrip(<RefundView amount={amount} orderNumber={orderNumber} onBrowse={toShop} onOrders={() => setExit({ name: 'Orders', params: {} })} />)
      case 'holdEnded': return (
        <HoldEndedView orderNumber={orderNumber || undefined} onBrowse={toShop}
          onListing={listingId ? () => setExit({ name: 'Listing', params: { id: listingId } }) : undefined} />
      )
      case 'trouble': return withStrip(<TroubleView message={outcome.message} onRetry={retry} onLater={later} />)
    }
  }

  if (confirming || returned) return withStrip(<ConfirmingView amount={amount} />)
  if (!session) return <BankWait title="Preparing your payment" amount={amount || undefined} orderNumber={orderNumber || undefined} />

  // The gateway's checkout needs a native WebView; the web build of the app has
  // none (the stub gateway above needs no window and works everywhere).
  if (Platform.OS === 'web') {
    return (
      <View style={{ flex: 1, backgroundColor: t.colors.bg, padding: t.space.x5, gap: t.space.x3, justifyContent: 'center' }}>
        <Muted>Payment opens in the TrueGlaz app on your phone, or on the website.</Muted>
        <Button label="Back to the order" variant="ghost" onPress={later} />
      </View>
    )
  }

  const checkout = session.checkout
  if (checkout?.kind === 'razorpay') {
    return (
      <View style={{ flex: 1, backgroundColor: t.colors.bg }}>
        <Muted size={t.size.xs} style={{ textAlign: 'center', padding: t.space.x2 }}>
          Paying {money(session.amountMinor, session.currency)} for order {session.orderNumber}
        </Muted>
        <WebView
          originWhitelist={['*']}
          source={{ html: razorpayPage(checkout), baseUrl: 'https://checkout.razorpay.com' }}
          onMessage={onMessage}
          javaScriptEnabled
          setSupportMultipleWindows={false}
          style={{ flex: 1 }}
        />
      </View>
    )
  }

  if (session.url) {
    // The bank's own page. It posts the result to our API, which redirects the browser to our
    // result page with the outcome in `r`: that address is taken here, not loaded.
    return (
      <View style={{ flex: 1, backgroundColor: t.colors.bg }}>
        {strip}
        <View style={{ height: 2, backgroundColor: t.colors.border }}>
          {progress > 0 && progress < 1 && <View style={{ height: 2, width: `${Math.round(progress * 100)}%`, backgroundColor: t.colors.accent }} />}
        </View>
        <View style={{ flex: 1 }}>
          <WebView
            source={{ uri: session.url }}
            style={{ flex: 1, backgroundColor: t.colors.bg }}
            javaScriptEnabled
            setSupportMultipleWindows={false}
            // Tells us when the page has visible text, not just when it has loaded: ICICI's page paints after.
            injectedJavaScript={BANK_READY_JS}
            onMessage={(e) => { if (e.nativeEvent.data === BANK_READY) bankShown() }}
            onLoadStart={() => { setBankReady(false); liftLater(15_000) }}
            onLoadEnd={() => liftLater(6_000)}
            onLoadProgress={(e) => setProgress(e.nativeEvent.progress)}
            onError={() => setOutcome({ kind: 'unreachable' })}
            onShouldStartLoadWithRequest={(req) => {
              if (!req.url.includes('/pay/return')) return true
              const r = /[?&]r=([a-z_]+)/.exec(req.url)?.[1]
              if (r === 'captured' || r === 'duplicate') finish()
              else if (r === 'refund_due') { done.current = true; setOutcome({ kind: 'refund' }) }
              else { setReturned(true); check() } // failed, pending, unverified: the API's word decides
              return false
            }}
          />
          {!bankReady && (
            <View style={{ position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, backgroundColor: t.colors.bg }}>
              <BankWait title={bankSeen ? 'Loading the next step' : 'Opening ICICI Bank'} amount={amount} orderNumber={orderNumber} />
            </View>
          )}
        </View>
      </View>
    )
  }

  return withStrip(<TroubleView message="This payment method is not available in the app yet." onRetry={retry} onLater={later} />)
}

/** Posted by the bank's page once it shows text; polled because ICICI's page paints after it has loaded. */
const BANK_READY = 'tg:bank-ready'
const BANK_READY_JS = `(function () {
  var tries = 0
  function check() {
    var b = document.body
    if ((b && (b.innerText || '').trim().length > 10) || tries > 60) { window.ReactNativeWebView.postMessage('${BANK_READY}') }
    else { tries++; setTimeout(check, 150) }
  }
  check()
})(); true;`

function razorpayPage(options: RazorpayCheckout): string {
  const { kind: _kind, ...rest } = options
  const json = JSON.stringify(rest).replace(/</g, '\\u003c')
  return `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1">
<script src="https://checkout.razorpay.com/v1/checkout.js"></script></head><body>
<script>
  function post(m) { window.ReactNativeWebView.postMessage(JSON.stringify(m)) }
  var lastFailure = null
  try {
    var o = ${json}
    o.retry = { enabled: true }
    o.handler = function (r) { post({ type: 'success', fields: {
      razorpay_payment_id: r.razorpay_payment_id, razorpay_order_id: r.razorpay_order_id, razorpay_signature: r.razorpay_signature } }) }
    o.modal = { confirm_close: true, ondismiss: function () { post({ type: 'dismiss', reason: lastFailure }) } }
    var rzp = new Razorpay(o)
    rzp.on('payment.failed', function (r) { lastFailure = (r.error && r.error.description) || 'The payment did not go through' })
    rzp.open()
  } catch (e) { post({ type: 'error', reason: 'The payment window did not load' }) }
</script></body></html>`
}
