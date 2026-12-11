import { useCallback, useEffect, useRef, useState } from 'react'
import { ActivityIndicator, Alert, Platform, View } from 'react-native'
import { WebView, type WebViewMessageEvent } from 'react-native-webview'
import { usePreventRemove } from '@react-navigation/native'
import Ionicons from '@expo/vector-icons/Ionicons'
import { api, money, type PaymentSessionView, type RazorpayCheckout } from '@trueglaz/core'
import { Txt } from '../components/Txt'
import { useTheme } from '../theme/ThemeContext'
import { Button } from '../components/form'
import { ErrorNote, Muted } from '../components/ui'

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
 */
export function PayScreen({ route, navigation }: { route: any; navigation: any }) {
  const t = useTheme()
  const orderId: string = route.params.orderId
  const [session, setSession] = useState<PaymentSessionView | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [note, setNote] = useState<string | null>(null)
  const [confirming, setConfirming] = useState(false)
  // The bank's page has sent the buyer back to us: the API is checking with the bank.
  const [returned, setReturned] = useState(false)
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

  const finish = useCallback(() => {
    if (done.current) return
    done.current = true
    // A moment of "it worked" first; the order (and its invoice) is one tap from there.
    setExit({ name: 'OrderPlaced', params: { orderId } })
  }, [orderId])

  useEffect(() => { if (exit) navigation.replace(exit.name, exit.params) }, [exit, navigation])

  const open = useCallback(async () => {
    setError(null); setNote(null); setSession(null)
    try {
      // Idempotent: asking again returns the open session rather than a second payment.
      const opened = await api.paymentSession(orderId)
      if (opened.provider === 'stub') {
        await api.stubPay(orderId, 'approve')
        finish()
        return
      }
      setSession(opened)
    } catch (e) { setError((e as Error).message) }
  }, [orderId, finish])

  useEffect(() => { open() }, [open])

  // A hosted page reports to the API, not to us: watch for the outcome.
  useEffect(() => {
    if (!session?.url || session.checkout) return
    const id = setInterval(async () => {
      try {
        const s = await api.paymentStatus(orderId)
        if (s.state === 'captured') finish()
        else if (s.state === 'failed') {
          setReturned(false)
          setNote(`${(s.reason ?? 'The payment did not go through').replace(/\.$/, '')}. No money was taken. You can try again.`)
        }
      } catch { /* the next tick tries again */ }
    }, returned ? 2000 : 3000)
    // Back from the bank but still nothing after a minute: say so, and promise nothing we cannot see.
    const give = returned ? setTimeout(() => {
      setReturned(false)
      setNote('The bank has not confirmed the payment yet. If money left your account, your order will update by itself. Please do not pay again.')
    }, 60_000) : null
    return () => { clearInterval(id); if (give) clearTimeout(give) }
  }, [session, orderId, finish, returned])

  // While the bank's page is open, the header's back arrow, Android's back button and the iOS swipe all ask
  // first, then go to the order (not back to the listing): there is no separate Close button.
  const onBankPage = !!session?.url && !session.checkout && !note && !error && !returned && !confirming && !exit
  usePreventRemove(onBankPage, () => Alert.alert(
    'Leave payment?',
    'If you have not paid, nothing is charged. You can pay later from this order.',
    [
      { text: 'Stay', style: 'cancel' },
      { text: 'Leave', style: 'destructive', onPress: () => setExit({ name: 'OrderDetail', params: { id: orderId, awaitingPayment: true } }) },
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
        else if (r.status === 'pending') setNote('Your bank is still confirming the payment. We will update this order as soon as it does.')
        else setNote('The payment did not go through. You can try again.')
      } catch (err) { setError((err as Error).message) } finally { setConfirming(false) }
    } else if (msg.type === 'dismiss') {
      setNote(msg.reason ? `${msg.reason}. You can try again.` : 'Payment was not completed. You can try again, or pay later from Orders.')
      setSession(null)
    } else if (msg.type === 'error') {
      setError(msg.reason ?? 'The payment window did not load.')
    }
  }

  if (error || note || (!session && !confirming)) {
    if (!error && !note) return <BankWait title="Preparing your payment" />
    return (
      <Centered>
        {error ? <ErrorNote error={new Error(error)} /> : <Txt style={{ color: t.colors.text, textAlign: 'center' }}>{note}</Txt>}
        <Button label="Try again" onPress={open} />
        <Button label="Pay later" variant="ghost" onPress={() => navigation.replace('OrderDetail', { id: orderId, awaitingPayment: true })} />
      </Centered>
    )
  }

  if (confirming || !session || returned) {
    return <BankWait title="Confirming your payment" body="We are checking with the bank. Please do not pay again." />
  }

  // The gateway's checkout needs a native WebView; the web build of the app has
  // none (the stub gateway above needs no window and works everywhere).
  if (Platform.OS === 'web') {
    return (
      <Centered>
        <Muted>Payment opens in the TrueGlaz app on your phone, or on the website.</Muted>
        <Button label="Back to the order" variant="ghost" onPress={() => navigation.replace('OrderDetail', { id: orderId, awaitingPayment: true })} />
      </Centered>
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
    // result page: that address is taken here, not loaded, and the app shows its own screens.
    return (
      <View style={{ flex: 1, backgroundColor: t.colors.bg }}>
        <SecureStrip amount={money(session.amountMinor, session.currency)} orderNumber={session.orderNumber} />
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
            onError={() => setNote("The bank's page could not be loaded. Nothing was charged. You can try again.")}
            onShouldStartLoadWithRequest={(req) => {
              if (req.url.includes('/pay/return')) { setReturned(true); return false }
              return true
            }}
          />
          {!bankReady && (
            <View style={{ position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, backgroundColor: t.colors.bg }}>
              <BankWait title={bankSeen ? 'Loading the next step' : 'Opening ICICI Bank'}
                amount={money(session.amountMinor, session.currency)} orderNumber={session.orderNumber} />
            </View>
          )}
        </View>
      </View>
    )
  }

  return (
    <Centered>
      <ErrorNote error={new Error('This payment method is not available in the app yet.')} />
      <Button label="Back to the order" variant="ghost" onPress={() => navigation.replace('OrderDetail', { id: orderId, awaitingPayment: true })} />
    </Centered>
  )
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

/** What the bank's page sits under: who is taking the money, for what, and how much. */
function SecureStrip({ amount, orderNumber }: { amount: string; orderNumber: string }) {
  const t = useTheme()
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: t.space.x3, paddingHorizontal: t.space.x4, paddingVertical: t.space.x3, backgroundColor: t.colors.bgRaised }}>
      <View style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: t.colors.goodSoft, alignItems: 'center', justifyContent: 'center' }}>
        <Ionicons name="lock-closed" size={17} color={t.colors.good} />
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Txt numberOfLines={1} style={{ color: t.colors.text, fontSize: t.size.sm, fontWeight: t.weight.bold as never }}>Secure payment · ICICI Bank</Txt>
        <Muted size={t.size.xs}>Order {orderNumber}</Muted>
      </View>
      <Txt accessibilityLabel={`Amount ${amount}`} style={{ color: t.colors.text, fontSize: t.size.md, fontWeight: t.weight.bold as never }}>{amount}</Txt>
    </View>
  )
}

/** While we, or the bank, are getting the next page ready: never a blank white screen. */
function BankWait({ title, body, amount, orderNumber }: { title: string; body?: string; amount?: string; orderNumber?: string }) {
  const t = useTheme()
  return (
    <View style={{ flex: 1, backgroundColor: t.colors.bg, padding: t.space.x5, justifyContent: 'center' }}>
      <View style={{ backgroundColor: t.colors.bgRaised, borderColor: t.colors.border, borderWidth: 1, borderRadius: t.radius.lg, padding: t.space.x5, gap: t.space.x3, alignItems: 'center' }}>
        <View style={{ width: 64, height: 64, borderRadius: 32, backgroundColor: t.colors.accentSoft, alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name="shield-checkmark" size={30} color={t.colors.accent} />
        </View>
        <Txt accessibilityRole="header" style={{ color: t.colors.text, fontSize: t.size.lg, fontWeight: t.weight.bold as never, textAlign: 'center' }}>{title}</Txt>
        {amount && orderNumber ? (
          <Muted style={{ textAlign: 'center' }}>{amount} for order {orderNumber}</Muted>
        ) : null}
        {body ? <Muted style={{ textAlign: 'center' }}>{body}</Muted> : null}
        <ActivityIndicator color={t.colors.accent} style={{ marginVertical: t.space.x2 }} />
        <View style={{ flexDirection: 'row', gap: t.space.x2, alignItems: 'flex-start', borderTopWidth: 1, borderTopColor: t.colors.border, paddingTop: t.space.x3 }}>
          <Ionicons name="lock-closed" size={14} color={t.colors.textMuted} style={{ marginTop: 2 }} />
          <Muted size={t.size.xs} style={{ flex: 1 }}>Card, UPI and bank details go straight to ICICI Bank. TrueGlaz never sees them.</Muted>
        </View>
      </View>
    </View>
  )
}

function Centered({ children }: { children: React.ReactNode }) {
  const t = useTheme()
  return (
    <View style={{ flex: 1, backgroundColor: t.colors.bg, padding: t.space.x5, gap: t.space.x3, justifyContent: 'center' }}>
      {children}
    </View>
  )
}

/**
 * A page that opens Razorpay Standard Checkout straight away and reports back.
 * Only public values go in (key id, Razorpay order, prefill); the options are
 * JSON-encoded and `<` is escaped so nothing in them can close the script tag.
 */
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
