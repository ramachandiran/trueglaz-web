import { useEffect, useRef } from 'react'
import { Animated, Easing, View } from 'react-native'
import Ionicons from '@expo/vector-icons/Ionicons'
import { dateTime } from '@trueglaz/core'
import { Txt } from './Txt'
import { Muted } from './ui'
import { Button } from './form'
import { useTheme } from '../theme/ThemeContext'
import { EASE_OUT, FadeIn, MOTION, NATIVE, Pop, PulseRing, useReducedMotion } from './motion'

/**
 * The screens around ICICI Bank's page (TG-301): getting it ready, confirming what the bank said, and
 * every way it can end. Each one says what happened to the money in its first two lines. Motion is
 * there to show that something is still happening (a turning step) or that something has just
 * happened (a tick, a shake); with Reduce Motion on, every animation stops at its final frame.
 */

type Tone = 'good' | 'bad' | 'warn' | 'neutral' | 'accent'

function tones(t: ReturnType<typeof useTheme>) {
  return {
    good: { bg: t.colors.goodSoft, fg: t.colors.good },
    bad: { bg: t.colors.badSoft, fg: t.colors.bad },
    warn: { bg: t.colors.warnSoft, fg: t.colors.warn },
    neutral: { bg: t.colors.border, fg: t.colors.textMuted },
    accent: { bg: t.colors.accentSoft, fg: t.colors.accent },
  }
}

// -- pieces ---------------------------------------------------------------

/** What the bank's page sits under: who is taking the money, for what, and how much. */
export function SecureStrip({ amount, orderNumber }: { amount: string; orderNumber: string }) {
  const t = useTheme()
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: t.space.x3, paddingHorizontal: t.space.x4, paddingVertical: t.space.x3, backgroundColor: t.colors.bgRaised, borderBottomWidth: 1, borderBottomColor: t.colors.border }}>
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

function SafeLine() {
  const t = useTheme()
  return (
    <View style={{ flexDirection: 'row', gap: t.space.x2, alignItems: 'flex-start', borderTopWidth: 1, borderTopColor: t.colors.border, paddingTop: t.space.x3 }}>
      <Ionicons name="lock-closed" size={14} color={t.colors.textMuted} style={{ marginTop: 2 }} />
      <Muted size={t.size.xs} style={{ flex: 1 }}>Card, UPI and bank details go straight to ICICI Bank. TrueGlaz never sees them.</Muted>
    </View>
  )
}

/** A ring that turns: the step that is happening now. Still, half-drawn, with Reduce Motion. */
function Spinner({ size = 28, color, track }: { size?: number; color: string; track: string }) {
  const reduced = useReducedMotion()
  const v = useRef(new Animated.Value(0)).current
  useEffect(() => {
    if (reduced) return
    const a = Animated.loop(Animated.timing(v, { toValue: 1, duration: 900, easing: Easing.linear, useNativeDriver: NATIVE }))
    a.start()
    return () => a.stop()
  }, [reduced]) // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <Animated.View style={{
      width: size, height: size, borderRadius: size / 2, borderWidth: 3, borderColor: track, borderTopColor: color, borderRightColor: color,
      transform: [{ rotate: v.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] }) }],
    }} />
  )
}

type StepState = 'done' | 'current' | 'todo'

/** One line of the journey: a tick, a turning ring, or an empty circle, joined by a line that fills in. */
function Step({ title, note, state, last, delay = 0 }: { title: string; note?: string; state: StepState; last?: boolean; delay?: number }) {
  const t = useTheme()
  const reduced = useReducedMotion()
  const fill = useRef(new Animated.Value(state === 'done' ? 0 : 0)).current
  useEffect(() => {
    if (state !== 'done') { fill.setValue(0); return }
    if (reduced) { fill.setValue(1); return }
    const a = Animated.timing(fill, { toValue: 1, duration: MOTION.slow, delay: delay + 120, easing: EASE_OUT, useNativeDriver: false })
    a.start()
    return () => a.stop()
  }, [state, reduced]) // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <View style={{ flexDirection: 'row', gap: t.space.x3 }}>
      <View style={{ width: 28, alignItems: 'center' }}>
        <View style={{ width: 28, height: 28, alignItems: 'center', justifyContent: 'center' }}>
          {state === 'done' ? (
            <Pop delay={delay}>
              <View style={{ width: 28, height: 28, borderRadius: 14, backgroundColor: t.colors.good, alignItems: 'center', justifyContent: 'center' }}>
                <Ionicons name="checkmark" size={17} color="#fff" />
              </View>
            </Pop>
          ) : state === 'current' ? (
            <>
              <PulseRing size={28} color={t.colors.accentSoft} />
              <Spinner color={t.colors.accent} track={t.colors.accentSoft} />
            </>
          ) : (
            <View style={{ width: 28, height: 28, borderRadius: 14, borderWidth: 2, borderColor: t.colors.border, backgroundColor: t.colors.bg }} />
          )}
        </View>
        {!last && (
          <View style={{ width: 2, flex: 1, minHeight: 16, backgroundColor: t.colors.border, marginVertical: 2, overflow: 'hidden' }}>
            <Animated.View style={{ width: 2, backgroundColor: t.colors.good, height: fill.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] }) }} />
          </View>
        )}
      </View>
      <View style={{ flex: 1, paddingBottom: last ? 0 : t.space.x3, paddingTop: 3 }}>
        <Txt style={{ color: state === 'todo' ? t.colors.textMuted : t.colors.text, fontSize: t.size.sm, fontWeight: (state === 'todo' ? t.weight.medium : t.weight.bold) as never }}>{title}</Txt>
        {note ? <Muted size={t.size.xs}>{note}</Muted> : null}
      </View>
    </View>
  )
}

function Steps({ children }: { children: React.ReactNode }) {
  const t = useTheme()
  return <View style={{ borderWidth: 1, borderColor: t.colors.border, borderRadius: t.radius.lg, padding: t.space.x4, backgroundColor: t.colors.bgRaised }}>{children}</View>
}

/** A coloured note: the bank's reason, a warning, good news. */
export function NoteBox({ tone, icon, children }: { tone: Tone; icon?: keyof typeof Ionicons.glyphMap; children: React.ReactNode }) {
  const t = useTheme()
  const c = tones(t)[tone]
  return (
    <View style={{ backgroundColor: c.bg, borderRadius: t.radius.md, padding: t.space.x3, flexDirection: 'row', gap: t.space.x2, alignItems: 'flex-start' }}>
      {icon && <Ionicons name={icon} size={17} color={c.fg} style={{ marginTop: 1 }} />}
      <View style={{ flex: 1 }}>{children}</View>
    </View>
  )
}

function NoteText({ strong, children }: { strong?: string; children?: React.ReactNode }) {
  const t = useTheme()
  return (
    <Txt style={{ color: t.colors.text, fontSize: t.size.sm, lineHeight: t.size.sm * 1.45 }}>
      {strong ? <Txt style={{ fontWeight: t.weight.bold as never, color: t.colors.text }}>{strong} </Txt> : null}{children}
    </Txt>
  )
}

/** How long the item is still theirs, where we know it. */
export function HoldNote({ endsAt }: { endsAt?: string | null }) {
  if (!endsAt) return null
  const at = new Date(endsAt)
  // Today it is just a time; a hold never runs past tomorrow, but say the day if it does.
  const time = at.toDateString() === new Date().toDateString()
    ? `${at.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })} today`
    : dateTime(endsAt)
  return (
    <NoteBox tone="warn" icon="time-outline">
      <NoteText strong={`Your item is held until ${time}.`}>After that it goes back on sale.</NoteText>
    </NoteBox>
  )
}

/**
 * The icon in its circle, with a small motion that says what kind of moment it is: a shake for a
 * refusal, a slow turn for waiting, a pulse for "trying to reach", a spin-in for money coming back.
 */
type Gesture = 'pop' | 'shake' | 'tick' | 'pulse' | 'spin' | 'none'

function HeroIcon({ icon, tone, gesture }: { icon: keyof typeof Ionicons.glyphMap; tone: Tone; gesture: Gesture }) {
  const t = useTheme()
  const c = tones(t)[tone]
  const reduced = useReducedMotion()
  const v = useRef(new Animated.Value(0)).current
  useEffect(() => {
    if (reduced || gesture === 'none' || gesture === 'pop') return
    let a: Animated.CompositeAnimation
    if (gesture === 'shake') {
      a = Animated.sequence([Animated.delay(250), ...[1, -1, 0.7, -0.7, 0.35, 0].map((x) => Animated.timing(v, { toValue: x, duration: 70, useNativeDriver: NATIVE }))])
    } else if (gesture === 'spin') {
      a = Animated.timing(v, { toValue: 1, duration: 700, delay: 150, easing: EASE_OUT, useNativeDriver: NATIVE })
    } else {
      // tick (a clock that keeps turning) and pulse (breathing) both loop.
      a = Animated.loop(gesture === 'tick'
        ? Animated.timing(v, { toValue: 1, duration: 4000, easing: Easing.linear, useNativeDriver: NATIVE })
        : Animated.sequence([
          Animated.timing(v, { toValue: 1, duration: 900, easing: Easing.inOut(Easing.quad), useNativeDriver: NATIVE }),
          Animated.timing(v, { toValue: 0, duration: 900, easing: Easing.inOut(Easing.quad), useNativeDriver: NATIVE }),
        ]))
    }
    a.start()
    return () => a.stop()
  }, [reduced, gesture]) // eslint-disable-line react-hooks/exhaustive-deps
  const transform = gesture === 'shake' ? [{ translateX: v.interpolate({ inputRange: [-1, 1], outputRange: [-9, 9] }) }]
    : gesture === 'tick' ? [{ rotate: v.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] }) }]
      : gesture === 'spin' ? [{ rotate: v.interpolate({ inputRange: [0, 1], outputRange: ['-200deg', '0deg'] }) }]
        : gesture === 'pulse' ? [{ scale: v.interpolate({ inputRange: [0, 1], outputRange: [1, 1.08] }) }] : []
  return (
    <Pop>
      <View style={{ width: 76, height: 76, alignItems: 'center', justifyContent: 'center' }}>
        {gesture === 'pulse' && <PulseRing size={76} color={c.bg} spread={1.5} />}
        <View style={{ width: 76, height: 76, borderRadius: 38, backgroundColor: c.bg, alignItems: 'center', justifyContent: 'center' }}>
          <Animated.View style={{ transform }}>
            <Ionicons name={icon} size={34} color={c.fg} />
          </Animated.View>
        </View>
      </View>
    </Pop>
  )
}

function Page({ children, footer }: { children: React.ReactNode; footer?: React.ReactNode }) {
  const t = useTheme()
  return (
    <View style={{ flex: 1, backgroundColor: t.colors.bg, padding: t.space.x4, paddingTop: t.space.x5, gap: t.space.x3 }}>
      {children}
      {footer ? <View style={{ marginTop: 'auto', gap: t.space.x2 }}>{footer}</View> : null}
    </View>
  )
}

function Hero({ title, body, icon }: { title: string; body?: string; icon?: React.ReactNode }) {
  const t = useTheme()
  return (
    <FadeIn style={{ alignItems: 'center', gap: t.space.x2, paddingBottom: t.space.x1 }}>
      {icon}
      <Txt accessibilityRole="header" style={{ color: t.colors.text, fontSize: t.size.xl, fontWeight: t.weight.bold as never, textAlign: 'center' }}>{title}</Txt>
      {body ? <Muted style={{ textAlign: 'center', lineHeight: t.size.sm * 1.5 }}>{body}</Muted> : null}
    </FadeIn>
  )
}

// -- the screens -------------------------------------------------------------

/** While we, or the bank, are getting the next page ready: never a blank white screen. */
export function BankWait({ title, body, amount, orderNumber }: { title: string; body?: string; amount?: string; orderNumber?: string }) {
  const t = useTheme()
  return (
    <View style={{ flex: 1, backgroundColor: t.colors.bg, padding: t.space.x5, justifyContent: 'center' }}>
      <FadeIn>
        <View style={{ backgroundColor: t.colors.bgRaised, borderColor: t.colors.border, borderWidth: 1, borderRadius: t.radius.lg, padding: t.space.x5, gap: t.space.x3, alignItems: 'center' }}>
          <View style={{ width: 64, height: 64, alignItems: 'center', justifyContent: 'center' }}>
            <PulseRing size={64} color={t.colors.accentSoft} spread={1.6} />
            <View style={{ width: 64, height: 64, borderRadius: 32, backgroundColor: t.colors.accentSoft, alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name="shield-checkmark" size={30} color={t.colors.accent} />
            </View>
          </View>
          <Txt accessibilityRole="header" style={{ color: t.colors.text, fontSize: t.size.lg, fontWeight: t.weight.bold as never, textAlign: 'center' }}>{title}</Txt>
          {amount && orderNumber ? <Muted style={{ textAlign: 'center' }}>{amount} for order {orderNumber}</Muted> : null}
          {body ? <Muted style={{ textAlign: 'center' }}>{body}</Muted> : null}
          <View style={{ marginVertical: t.space.x2 }}><Spinner color={t.colors.accent} track={t.colors.accentSoft} /></View>
          <SafeLine />
        </View>
      </FadeIn>
    </View>
  )
}

/** 1. Back from the bank; checking with it. */
export function ConfirmingView({ amount }: { amount: string }) {
  const t = useTheme()
  return (
    <Page footer={<SafeLine />}>
      <Hero title="Confirming your payment" body="You're back from ICICI Bank. We're checking the payment with the bank before confirming your order." />
      <FadeIn delay={80}>
        <Steps>
          <Step state="done" title="Back from ICICI Bank" note={`${amount} · just now`} />
          <Step state="current" title="Confirming with the bank" note="Usually a few seconds" />
          <Step state="todo" title="Order confirmed" note="We hold the money until you accept the item" last />
        </Steps>
      </FadeIn>
      <FadeIn delay={160}>
        <NoteBox tone="warn" icon="hand-left-outline"><NoteText>Please keep the app open and don't pay again.</NoteText></NoteBox>
      </FadeIn>
      <View style={{ height: t.space.x1 }} />
    </Page>
  )
}

/** 2. The bank confirmed: a moment of "done", then the Order placed screen. */
export function ReceivedView({ amount, orderNumber }: { amount: string; orderNumber: string }) {
  const t = useTheme()
  return (
    <Page>
      <View style={{ height: t.space.x6 }} />
      <View style={{ alignItems: 'center' }}>
        <View style={{ width: 88, height: 88, alignItems: 'center', justifyContent: 'center' }}>
          <PulseRing size={88} color={t.colors.goodSoft} spread={1.7} delay={200} />
          <Pop>
            <View style={{ width: 88, height: 88, borderRadius: 44, backgroundColor: t.colors.good, alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name="checkmark" size={46} color="#fff" />
            </View>
          </Pop>
        </View>
      </View>
      <Hero title="Payment received" body={`${amount} for order ${orderNumber}`} />
      <FadeIn delay={120}>
        <Steps>
          <Step state="done" delay={150} title="Paid at ICICI Bank" />
          <Step state="done" delay={400} title="Confirmed with the bank" />
          <Step state="done" delay={650} title="Order confirmed" note="Taking you to your order…" last />
        </Steps>
      </FadeIn>
    </Page>
  )
}

type Act = { label: string; onPress: () => void }
function Actions({ primary, secondary }: { primary: Act; secondary?: Act }) {
  return (
    <FadeIn delay={200} style={{ gap: 10 }}>
      <Button label={primary.label} variant="cta" onPress={primary.onPress} />
      {secondary && <Button label={secondary.label} variant="ghost" onPress={secondary.onPress} />}
    </FadeIn>
  )
}

/** 3. The bank said no. */
export function DeclinedView({ reason, holdEndsAt, onRetry, onLater }: { reason?: string | null; holdEndsAt?: string | null; onRetry: () => void; onLater: () => void }) {
  return (
    <Page footer={<Actions primary={{ label: 'Try again', onPress: onRetry }} secondary={{ label: 'Pay later', onPress: onLater }} />}>
      <Hero icon={<HeroIcon icon="alert" tone="bad" gesture="shake" />} title="Payment didn't go through" body="No money was taken from your account." />
      {reason ? <FadeIn delay={80}><NoteBox tone="bad" icon="business-outline"><NoteText strong="The bank said:">{reason.replace(/\.$/, '')}</NoteText></NoteBox></FadeIn> : null}
      <FadeIn delay={140}><HoldNote endsAt={holdEndsAt} /></FadeIn>
      <FadeIn delay={180}><Muted>You can try again with another card, UPI app or bank.</Muted></FadeIn>
    </Page>
  )
}

/** 4. They cancelled on the bank's page: nothing went wrong. */
export function CancelledView({ holdEndsAt, onRetry, onLater }: { holdEndsAt?: string | null; onRetry: () => void; onLater: () => void }) {
  return (
    <Page footer={<Actions primary={{ label: 'Pay now', onPress: onRetry }} secondary={{ label: 'Pay later', onPress: onLater }} />}>
      <Hero icon={<HeroIcon icon="close" tone="neutral" gesture="pop" />} title="Payment cancelled" body="You left ICICI Bank's page before paying. No money was taken." />
      <FadeIn delay={120}><HoldNote endsAt={holdEndsAt} /></FadeIn>
    </Page>
  )
}

/** 5. A minute on and the bank has not answered (UPI can take minutes). */
export function SlowView({ amount, checkedAgo, checking, onOrder, onCheck }: { amount: string; checkedAgo: string; checking: boolean; onOrder: () => void; onCheck: () => void }) {
  const t = useTheme()
  return (
    <Page footer={<Actions primary={{ label: 'Go to my order', onPress: onOrder }} secondary={{ label: checking ? 'Checking…' : 'Check again', onPress: onCheck }} />}>
      <Hero icon={<HeroIcon icon="time-outline" tone="warn" gesture="tick" />} title="The bank is still confirming"
        body="This can take a few minutes with UPI. If money left your account, your order will update by itself." />
      <FadeIn delay={80}>
        <Steps>
          <Step state="done" title="Sent to ICICI Bank" note={amount} />
          <Step state="current" title="Waiting for the bank's answer" note={checkedAgo} last />
        </Steps>
      </FadeIn>
      <FadeIn delay={140}>
        <NoteBox tone="warn" icon="hand-left-outline"><NoteText strong="Please don't pay again.">If it fails, nothing is charged and you can pay then.</NoteText></NoteBox>
      </FadeIn>
      <FadeIn delay={180} style={{ flexDirection: 'row', gap: t.space.x2, alignItems: 'center' }}>
        <Ionicons name="notifications-outline" size={16} color={t.colors.textMuted} />
        <Muted size={t.size.xs} style={{ flex: 1 }}>We'll send you a notification when the bank confirms.</Muted>
      </FadeIn>
    </Page>
  )
}

/** 6. The bank's page did not open, or the connection dropped first. */
export function UnreachableView({ holdEndsAt, onRetry, onLater }: { holdEndsAt?: string | null; onRetry: () => void; onLater: () => void }) {
  return (
    <Page footer={<Actions primary={{ label: 'Try again', onPress: onRetry }} secondary={{ label: 'Pay later', onPress: onLater }} />}>
      <Hero icon={<HeroIcon icon="cloud-offline-outline" tone="neutral" gesture="pulse" />} title="Couldn't reach ICICI Bank"
        body="Nothing was charged. Check your connection and try again in a moment." />
      <FadeIn delay={120}><HoldNote endsAt={holdEndsAt} /></FadeIn>
    </Page>
  )
}

/** 7. Paid after the hold ended and the item had gone: an admin sends the money back. */
export function RefundView({ amount, orderNumber, onBrowse, onOrders }: { amount: string; orderNumber: string; onBrowse: () => void; onOrders: () => void }) {
  const t = useTheme()
  const row = (k: string, v: string) => (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 3 }}>
      <Muted>{k}</Muted><Txt style={{ color: t.colors.text, fontWeight: t.weight.bold as never }}>{v}</Txt>
    </View>
  )
  return (
    <Page footer={<Actions primary={{ label: 'Find a similar item', onPress: onBrowse }} secondary={{ label: 'My orders', onPress: onOrders }} />}>
      <Hero icon={<HeroIcon icon="refresh" tone="accent" gesture="spin" />} title="Your payment will be refunded"
        body="The bank confirmed your payment after your hold had ended, and this item was no longer available." />
      <FadeIn delay={80}>
        <View style={{ borderWidth: 1, borderColor: t.colors.border, borderRadius: t.radius.lg, padding: t.space.x4, backgroundColor: t.colors.bgRaised }}>
          {row('Paid', amount)}{row('Order', orderNumber)}{row('Refund to', 'How you paid')}
        </View>
      </FadeIn>
      <FadeIn delay={140}>
        <NoteBox tone="good" icon="mail-outline"><NoteText>Our team sends the refund and emails you the reference. Banks usually show it in 5–7 working days.</NoteText></NoteBox>
      </FadeIn>
    </Page>
  )
}

/** 8. Pay tapped after the hold ran out. */
export function HoldEndedView({ orderNumber, holdMinutes, onListing, onBrowse }: { orderNumber?: string; holdMinutes?: number; onListing?: () => void; onBrowse: () => void }) {
  const t = useTheme()
  return (
    <Page footer={<Actions primary={onListing ? { label: "See if it's still available", onPress: onListing } : { label: 'Browse similar', onPress: onBrowse }}
      secondary={onListing ? { label: 'Browse similar', onPress: onBrowse } : undefined} />}>
      <View style={{ height: t.space.x5 }} />
      <Hero icon={<HeroIcon icon="hourglass-outline" tone="warn" gesture="pop" />} title="Your hold on this item ended"
        body={`We hold an item for ${holdMinutes ?? 15} minutes so others can buy it too. No money was taken.`} />
      {orderNumber ? (
        <FadeIn delay={80}>
          <View style={{ borderWidth: 1, borderColor: t.colors.border, borderRadius: t.radius.lg, padding: t.space.x4, backgroundColor: t.colors.bgRaised, gap: 4 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}><Muted>Order</Muted><Txt style={{ color: t.colors.text, fontWeight: t.weight.bold as never }}>{orderNumber}</Txt></View>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}><Muted>Status</Muted><Txt style={{ color: t.colors.text, fontWeight: t.weight.bold as never }}>Cancelled, not paid</Txt></View>
          </View>
        </FadeIn>
      ) : null}
    </Page>
  )
}

/** Anything we did not foresee: the API's own words, and the two ways forward. */
export function TroubleView({ message, onRetry, onLater }: { message: string; onRetry: () => void; onLater: () => void }) {
  return (
    <Page footer={<Actions primary={{ label: 'Try again', onPress: onRetry }} secondary={{ label: 'Pay later', onPress: onLater }} />}>
      <Hero icon={<HeroIcon icon="alert-circle-outline" tone="bad" gesture="pop" />} title="Something stopped the payment" body={message} />
    </Page>
  )
}
