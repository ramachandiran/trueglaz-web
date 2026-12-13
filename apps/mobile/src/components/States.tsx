import { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { Animated, Easing, Linking, Pressable, ScrollView, View, type DimensionValue, type StyleProp, type ViewStyle } from 'react-native'
import Ionicons from '@expo/vector-icons/Ionicons'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import * as WebBrowser from 'expo-web-browser'
import { api, ApiError, useApi } from '@trueglaz/core'
import { Txt } from './Txt'
import { Muted } from './ui'
import { Button } from './form'
import { DetailHeader } from './DetailParts'
import { ProductCard, RoundIcon } from './kit'
import { mediaUri, sizedUri } from './ModelImage'
import { API_ORIGIN } from '../config'
import { useTheme } from '../theme/ThemeContext'
import { EASE_OUT, FadeIn, NATIVE, Pop, useReducedMotion } from './motion'

/**
 * Loading, error and empty states (TG-304), one set for every screen.
 *
 * - Loading is the shape of what is coming, with a slow shimmer, never a lone spinner; the way back
 *   is there from the first frame. After 8 seconds a quiet line says the connection may be slow.
 * - An error says whose fault it is and what to do, and keeps the screen's header and way back.
 *   When only part of a page fails, only that part says so.
 * - An empty screen says what will appear there and gives the next step.
 *
 * Motion follows the app's kit (MOTION): one small gesture per screen, played once. Only the shimmer
 * loops, and only while loading. With Reduce Motion on, the placeholders are still and everything
 * appears in its final place.
 */

type IconName = keyof typeof Ionicons.glyphMap
type Tone = 'good' | 'bad' | 'warn' | 'neutral' | 'accent'

function useTones() {
  const t = useTheme()
  return {
    good: { bg: t.colors.goodSoft, fg: t.colors.good },
    bad: { bg: t.colors.badSoft, fg: t.colors.bad },
    warn: { bg: t.colors.warnSoft, fg: t.colors.warn },
    neutral: { bg: t.colors.bgSunken, fg: t.colors.textMuted },
    accent: { bg: t.colors.accentSoft, fg: t.colors.accentText },
  } as Record<Tone, { bg: string; fg: string }>
}

/** A page of the website (Contact us), in the in-app browser. */
export function openSitePage(path: string) {
  const url = `${API_ORIGIN.replace(/\/$/, '')}${path}`
  WebBrowser.openBrowserAsync(url, { dismissButtonStyle: 'done', showTitle: true }).catch(() => Linking.openURL(url))
}

// -- loading -------------------------------------------------------------------

const ShimmerCtx = createContext<Animated.Value | null>(null)

/** One clock for every placeholder on the screen, so they sweep together. Announced once as "Loading". */
export function Shimmer({ children, style, slow = true }: { children: React.ReactNode; style?: StyleProp<ViewStyle>; slow?: boolean }) {
  const reduced = useReducedMotion()
  const v = useRef(new Animated.Value(0)).current
  useEffect(() => {
    if (reduced) return
    const a = Animated.loop(Animated.timing(v, { toValue: 1, duration: 1400, easing: Easing.linear, useNativeDriver: NATIVE }))
    a.start()
    return () => { a.stop(); v.setValue(0) }
  }, [reduced]) // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <ShimmerCtx.Provider value={reduced ? null : v}>
      <View style={style} accessible accessibilityLabel="Loading" accessibilityState={{ busy: true }}>
        {children}
        {slow && <SlowNote />}
      </View>
    </ShimmerCtx.Provider>
  )
}

/** One grey shape standing in for text, a photo or a button. */
export function Bone({ w = '100%', h = 12, r = 7, style }: { w?: DimensionValue; h?: number; r?: number; style?: StyleProp<ViewStyle> }) {
  const t = useTheme()
  const v = useContext(ShimmerCtx)
  const [width, setWidth] = useState(0)
  const band = Math.max(48, width * 0.55)
  const light = t.name === 'dark' ? 'rgba(255,255,255,0.06)' : 'rgba(255,255,255,0.6)'
  return (
    <View onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      style={[{ width: w, height: h, borderRadius: r, backgroundColor: t.colors.bgSunken, overflow: 'hidden' }, style]}>
      {v && width > 0 && (
        <Animated.View style={{ position: 'absolute', top: 0, bottom: 0, width: band, flexDirection: 'row',
          transform: [{ translateX: v.interpolate({ inputRange: [0, 1], outputRange: [-band, width + band] }) }] }}>
          {/* No gradient library in the app: five soft strips make the band's edges fade. */}
          {[0.25, 0.6, 1, 0.6, 0.25].map((o, i) => <View key={i} style={{ flex: 1, backgroundColor: light, opacity: o }} />)}
        </Animated.View>
      )}
    </View>
  )
}

/** After 8 seconds of loading: say so, quietly, so a slow network does not look like a broken app. */
export function SlowNote({ after = 8000 }: { after?: number }) {
  const t = useTheme()
  const [show, setShow] = useState(false)
  useEffect(() => { const id = setTimeout(() => setShow(true), after); return () => clearTimeout(id) }, [after])
  if (!show) return null
  return (
    <FadeIn style={{ alignItems: 'center', paddingVertical: t.space.x4 }}>
      <View accessibilityLiveRegion="polite" style={{ flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: t.colors.bgRaised, borderColor: t.colors.border, borderWidth: 1, borderRadius: t.radius.pill, paddingVertical: 7, paddingHorizontal: 14 }}>
        <Ionicons name="hourglass-outline" size={14} color={t.colors.textMuted} />
        <Muted size={t.size.xs}>Still loading. Your connection may be slow.</Muted>
      </View>
    </FadeIn>
  )
}

/** A card in a list (an order, an item, a wish): picture, two lines, a status and a date. */
export function SkeletonCard() {
  const t = useTheme()
  return (
    <View style={{ backgroundColor: t.colors.bgRaised, borderRadius: 16, borderWidth: 1, borderColor: t.colors.border, padding: t.space.x4, gap: 12 }}>
      <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
        <Bone w={64} h={64} r={12} />
        <View style={{ flex: 1, gap: 9 }}><Bone w="72%" h={14} /><Bone w="46%" h={11} /></View>
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}><Bone w={96} h={24} r={12} /><Bone w={84} h={11} style={{ alignSelf: 'center' }} /></View>
    </View>
  )
}

/** A list screen's body while it loads: three cards, or `rows` for a plain list (notifications, addresses). */
export function SkeletonList({ count = 3, rows, style }: { count?: number; rows?: boolean; style?: StyleProp<ViewStyle> }) {
  const t = useTheme()
  return (
    <Shimmer style={[{ padding: t.space.x4, gap: t.space.x3 }, style]}>
      {Array.from({ length: count }, (_, i) => rows ? (
        <View key={i} style={{ flexDirection: 'row', gap: 12, alignItems: 'center', paddingVertical: 6 }}>
          <Bone w={40} h={40} r={20} />
          <View style={{ flex: 1, gap: 8 }}><Bone w={`${70 - (i % 3) * 12}%`} h={13} /><Bone w="38%" h={10} /></View>
        </View>
      ) : <SkeletonCard key={i} />)}
    </Shimmer>
  )
}

/** The shop's two-column grid while it loads. */
export function SkeletonGrid({ count = 4 }: { count?: number }) {
  const t = useTheme()
  return (
    <Shimmer style={{ padding: t.space.x4, flexDirection: 'row', flexWrap: 'wrap', gap: 14 }}>
      {Array.from({ length: count }, (_, i) => (
        <View key={i} style={{ width: '47%', flexGrow: 1, gap: 8 }}>
          <Bone h={176} r={16} /><Bone w="80%" h={13} /><Bone w="45%" h={15} />
        </View>
      ))}
    </Shimmer>
  )
}

/** A form or settings page while it loads: labels and fields. */
export function SkeletonForm({ fields = 4 }: { fields?: number }) {
  const t = useTheme()
  return (
    <Shimmer style={{ padding: t.space.x4, gap: t.space.x4 }}>
      {Array.from({ length: fields }, (_, i) => (
        <View key={i} style={{ gap: 8 }}><Bone w={`${30 + (i % 2) * 14}%`} h={11} /><Bone h={46} r={12} /></View>
      ))}
    </Shimmer>
  )
}

/** A listing while it loads: the photo, title, price and facts, with Back from the first frame. */
export function SkeletonListing({ onBack }: { onBack: () => void }) {
  const t = useTheme()
  const insets = useSafeAreaInsets()
  return (
    <View style={{ flex: 1, backgroundColor: t.colors.bg }}>
      <Shimmer style={{ flex: 1 }}>
        <Bone h={360 + insets.top} r={0} />
        <View style={{ padding: t.space.x4, gap: 12 }}>
          <Bone w={64} h={24} r={12} /><Bone w="86%" h={22} /><Bone w="44%" h={28} />
          <View style={{ flexDirection: 'row', gap: 10, marginTop: 4 }}>{[0, 1, 2].map((i) => <Bone key={i} h={72} r={14} style={{ flex: 1 }} w="auto" />)}</View>
          <Bone h={90} r={14} />
        </View>
      </Shimmer>
      <View style={{ position: 'absolute', top: insets.top + 8, left: 16 }}>
        <RoundIcon icon="chevron-back" label="Back" onPress={onBack} />
      </View>
    </View>
  )
}

/** An order or an item while it loads: its header, reference card and journey take their places. */
export function SkeletonDetail({ title, onBack }: { title: string; onBack: () => void }) {
  const t = useTheme()
  return (
    <View style={{ flex: 1, backgroundColor: t.colors.bg }}>
      <DetailHeader title={title} onBack={onBack} />
      <Shimmer style={{ padding: t.space.x4, gap: 14 }}>
        <View style={{ backgroundColor: t.colors.bgRaised, borderRadius: 16, borderWidth: 1, borderColor: t.colors.border, padding: t.space.x4, gap: 10 }}>
          <Bone w="24%" h={10} /><Bone w="62%" h={24} /><Bone w="40%" h={11} />
        </View>
        <Bone w="32%" h={11} style={{ marginTop: 6 }} />
        {[64, 52, 70, 46].map((w, i) => (
          <View key={i} style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}><Bone w={28} h={28} r={14} /><Bone w={`${w}%`} h={13} /></View>
        ))}
        <Bone h={110} r={14} style={{ marginTop: 6 }} />
      </Shimmer>
    </View>
  )
}

// -- errors --------------------------------------------------------------------

/** The icon in its circle, with the screen's one gesture. */
export function StateIcon({ icon, tone = 'accent', gesture = 'pop', size = 76, badge }: {
  icon: IconName; tone?: Tone; gesture?: 'pop' | 'drop' | 'shake' | 'none'; size?: number
  /** A small tick that pops onto the icon a moment later ("all caught up"). */
  badge?: boolean
}) {
  const t = useTheme()
  const c = useTones()[tone]
  const reduced = useReducedMotion()
  const v = useRef(new Animated.Value(gesture === 'drop' ? 0 : 1)).current
  useEffect(() => {
    if (reduced) { v.setValue(1); return }
    let a: Animated.CompositeAnimation | null = null
    if (gesture === 'shake') {
      v.setValue(0)
      a = Animated.sequence([Animated.delay(250), ...[1, -1, 0.7, -0.7, 0.35, 0].map((x) => Animated.timing(v, { toValue: x, duration: 70, useNativeDriver: NATIVE }))])
    } else if (gesture === 'drop') {
      a = Animated.spring(v, { toValue: 1, friction: 5, tension: 120, delay: 120, useNativeDriver: NATIVE })
    }
    a?.start()
    return () => a?.stop()
  }, [reduced, gesture]) // eslint-disable-line react-hooks/exhaustive-deps
  const transform = gesture === 'shake' ? [{ translateX: v.interpolate({ inputRange: [-1, 1], outputRange: [-9, 9] }) }]
    : gesture === 'drop' ? [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [-26, 0] }) }] : []
  const glyph = (
    <Animated.View style={{ transform, opacity: gesture === 'drop' ? v.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0, 1, 1] }) : 1 }}>
      <Ionicons name={icon} size={Math.round(size * 0.44)} color={c.fg} />
    </Animated.View>
  )
  const disc = (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: c.bg, alignItems: 'center', justifyContent: 'center' }}>
      {glyph}
      {badge && (
        <Pop delay={reduced ? 0 : 420} style={{ position: 'absolute', right: 2, bottom: 2 }}>
          <View style={{ width: 26, height: 26, borderRadius: 13, backgroundColor: c.fg, borderWidth: 3, borderColor: t.colors.bg, alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name="checkmark" size={14} color={t.colors.bg} />
          </View>
        </Pop>
      )}
    </View>
  )
  return gesture === 'pop' ? <Pop>{disc}</Pop> : disc
}

/** What kind of failure this is, in the buyer's words. */
function describe(error: Error, what: string): { icon: IconName; tone: Tone; title: string; body: string } {
  const e = error instanceof ApiError ? error : null
  if (e?.code === 'offline') {
    return { icon: 'cloud-offline-outline', tone: 'warn', title: "You're offline", body: `We'll load ${what} as soon as you're connected again.` }
  }
  if (e?.status === 403) {
    return { icon: 'lock-closed-outline', tone: 'neutral', title: "This isn't open to your account", body: e.message }
  }
  if (!e || e.status === 0 || e.status >= 500) {
    return { icon: 'cloud-outline', tone: 'bad', title: `We couldn't load ${what}`, body: 'This is on our side, not your connection. Nothing is lost. Please try again in a moment.' }
  }
  return { icon: 'alert-circle-outline', tone: 'bad', title: `We couldn't load ${what}`, body: e.message }
}

/**
 * A whole page that could not load. It says whose fault it is, keeps the way back (pass `onBack` on
 * screens without a navigation header) and offers Try again, which turns while it tries.
 */
export function LoadError({ error, what, onRetry, onBack, backTitle, style }: {
  error: Error; what: string; onRetry?: () => void; onBack?: () => void; backTitle?: string; style?: StyleProp<ViewStyle>
}) {
  const t = useTheme()
  const d = describe(error, what)
  const [trying, setTrying] = useState(false)
  const retry = () => {
    if (!onRetry) return
    setTrying(true)
    // A short turn, so the tap is seen to do something even when the answer comes back at once.
    setTimeout(() => { setTrying(false); onRetry() }, 700)
  }
  const body = (
    // Centred, a little above the middle, where the eye lands first.
    <View style={[{ padding: t.space.x5, paddingBottom: t.space.x7 * 2, gap: t.space.x4, justifyContent: 'center', flexGrow: 1 }, style]}>
      <FadeIn style={{ alignItems: 'center', gap: t.space.x2 }}>
        <StateIcon key={error.message} icon={d.icon} tone={d.tone} gesture={d.tone === 'bad' ? 'shake' : 'pop'} />
        <Txt accessibilityRole="header" style={{ color: t.colors.text, fontSize: t.size.xl, fontWeight: t.weight.bold as never, textAlign: 'center', marginTop: t.space.x2 }}>{d.title}</Txt>
        <Muted style={{ textAlign: 'center', lineHeight: t.size.sm * 1.5 }}>{d.body}</Muted>
      </FadeIn>
      <FadeIn delay={120} style={{ gap: t.space.x2 }}>
        {onRetry && <Button label={trying ? 'Trying again' : 'Try again'} variant="cta" loading={trying} onPress={retry} />}
        <Button label="Contact support" variant="ghost" onPress={() => openSitePage('/contact')} />
      </FadeIn>
    </View>
  )
  if (!onBack) return body
  return (
    <View style={{ flex: 1, backgroundColor: t.colors.bg }}>
      <DetailHeader title={backTitle ?? ''} onBack={onBack} />
      {body}
    </View>
  )
}

/** One section of a page that failed while the rest loaded: says so in place, with Retry. */
export function InlineError({ what, onRetry }: { what: string; onRetry?: () => void }) {
  const t = useTheme()
  const reduced = useReducedMotion()
  const spin = useRef(new Animated.Value(0)).current
  const [trying, setTrying] = useState(false)
  const retry = () => {
    if (!onRetry || trying) return
    setTrying(true)
    if (!reduced) Animated.timing(spin, { toValue: 1, duration: 700, easing: EASE_OUT, useNativeDriver: NATIVE }).start()
    setTimeout(() => { setTrying(false); spin.setValue(0); onRetry() }, 700)
  }
  return (
    <FadeIn>
      {/* Message on top, Retry on its own line under it: side by side, the Retry ran into the text
          on a narrow phone or with large text (TG-310). */}
      <View style={{ gap: 8, borderWidth: 1, borderStyle: 'dashed', borderColor: t.colors.bad, backgroundColor: t.colors.badSoft, borderRadius: 12, paddingVertical: 10, paddingHorizontal: 12 }}>
        <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 10 }}>
          <Ionicons name="cloud-outline" size={18} color={t.colors.bad} style={{ marginTop: 1 }} />
          <Txt style={{ flex: 1, minWidth: 0, color: t.colors.text, fontSize: t.size.sm }}>
            <Txt style={{ color: t.colors.bad, fontWeight: t.weight.bold as never }}>Couldn't load {what}. </Txt>
            The rest is up to date.
          </Txt>
        </View>
        {onRetry && (
          <Pressable onPress={retry} accessibilityRole="button" accessibilityLabel={`Retry loading ${what}`} accessibilityState={{ busy: trying }} hitSlop={10}
            style={{ alignSelf: 'flex-start', marginLeft: 28, flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 32 }}>
            <Animated.View style={{ transform: [{ rotate: spin.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] }) }] }}>
              <Ionicons name="refresh" size={15} color={t.colors.text} />
            </Animated.View>
            <Txt style={{ color: t.colors.text, fontWeight: t.weight.bold as never, textDecorationLine: 'underline' }}>Retry</Txt>
          </Pressable>
        )}
      </View>
    </FadeIn>
  )
}

// -- empty ---------------------------------------------------------------------

type Action = { label: string; onPress: () => void; icon?: IconName }

/**
 * An empty screen or tab: what will appear here, and the next step. `compact` is the quiet version
 * for a tab inside a list ("Nothing cancelled or returned"); `children` sit below (a rail of gear).
 */
export function EmptyState({ icon, tone = 'accent', gesture = 'pop', badge, title, body, action, secondary, compact, children, style }: {
  icon: IconName; tone?: Tone; gesture?: 'pop' | 'drop' | 'none'; badge?: boolean; title: string; body?: string
  action?: Action; secondary?: Action; compact?: boolean; children?: React.ReactNode; style?: StyleProp<ViewStyle>
}) {
  const t = useTheme()
  return (
    <View style={[{ paddingVertical: compact ? t.space.x6 : t.space.x5, gap: t.space.x4 }, style]}>
      <View style={{ alignItems: 'center', gap: t.space.x2, paddingHorizontal: t.space.x2 }}>
        <StateIcon icon={icon} tone={tone} gesture={gesture} size={compact ? 60 : 76} badge={badge} />
        <FadeIn delay={140} style={{ alignItems: 'center', gap: 6, marginTop: t.space.x2 }}>
          <Txt accessibilityRole="header" style={{ color: t.colors.text, fontSize: compact ? t.size.md : t.size.xl, fontWeight: t.weight.bold as never, textAlign: 'center' }}>{title}</Txt>
          {body ? <Muted style={{ textAlign: 'center', lineHeight: t.size.sm * 1.5 }}>{body}</Muted> : null}
        </FadeIn>
      </View>
      {(action || secondary) && (
        <FadeIn delay={240} style={{ gap: t.space.x2, paddingHorizontal: compact ? t.space.x6 : t.space.x4 }}>
          {action && <Button label={action.label} variant="cta" onPress={action.onPress} />}
          {secondary && <Button label={secondary.label} variant="ghost" onPress={secondary.onPress} />}
        </FadeIn>
      )}
      {children ? <FadeIn delay={340}>{children}</FadeIn> : null}
    </View>
  )
}

/** A row of gear in the shop now, for empty and "gone" screens. Hidden while it loads or if it fails. */
export function GearRail({ title, exclude, onOpen }: { title: string; exclude?: string; onOpen: (id: string) => void }) {
  const t = useTheme()
  const home = useApi(() => api.home(), [])
  const images = useApi(() => api.modelImages(), [])
  const stock = useMemo(() => new Map((images.data?.models ?? []).map((m) => [m.slug, sizedUri(m.image, 400)])), [images.data])
  const list = (home.data?.justIn ?? []).filter((l) => l.id !== exclude).slice(0, 8)
  if (list.length === 0) return null
  return (
    <View style={{ gap: t.space.x2 }}>
      <Txt style={{ color: t.colors.text, fontSize: t.size.lg, fontWeight: t.weight.bold as never, paddingHorizontal: t.space.x4 }}>{title}</Txt>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: t.space.x4, gap: 14, paddingBottom: 6 }}>
        {list.map((l, i) => (
          <FadeIn key={l.id} index={i}>
            <ProductCard g={l} width={140} height={150}
              img={l.cover ? mediaUri(l.cover.url) : (l.modelSlug ? stock.get(l.modelSlug) ?? null : null)}
              onPress={() => onOpen(l.id)} />
          </FadeIn>
        ))}
      </ScrollView>
    </View>
  )
}

/** A listing that no longer exists: not an error to the buyer. Say what happened and offer gear like it. */
export function GoneView({ onBack, onShop, onWish, onOpen, exclude }: {
  onBack: () => void; onShop: () => void; onWish: () => void; onOpen: (id: string) => void; exclude?: string
}) {
  const t = useTheme()
  const insets = useSafeAreaInsets()
  return (
    <View style={{ flex: 1, backgroundColor: t.colors.bg, paddingTop: insets.top }}>
      <View style={{ paddingHorizontal: 16, paddingTop: 8 }}><RoundIcon icon="chevron-back" label="Back" onPress={onBack} /></View>
      <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + t.space.x5, flexGrow: 1 }}>
        <EmptyState icon="pricetag-outline" title="This one has gone" body="It sold or was taken off sale. Prices like this move fast." style={{ paddingHorizontal: t.space.x4 }} />
        <GearRail title="Available now" exclude={exclude} onOpen={onOpen} />
        <FadeIn delay={420} style={{ gap: t.space.x2, padding: t.space.x4, marginTop: 'auto' }}>
          <Button label="Get told when one lands" variant="cta" onPress={onWish} />
          <Button label="Back to the shop" variant="ghost" onPress={onShop} />
        </FadeIn>
      </ScrollView>
    </View>
  )
}
