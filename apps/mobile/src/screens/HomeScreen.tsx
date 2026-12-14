import { useEffect, useMemo, useState } from 'react'
import { Pressable, ScrollView, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import Ionicons from '@expo/vector-icons/Ionicons'
import { api, gradeText, isSeller, money, useApi, useSession, type BuyerHome, type HomeListing, type HomeSale, type Theme, type VaultItem } from '@trueglaz/core'
import { Txt } from '../components/Txt'
import { useTheme } from '../theme/ThemeContext'
import { ModelThumb, mediaUri, sizedUri, useModelImages } from '../components/ModelImage'
import { OrderTracker } from '../components/OrderTracker'
import { Bone, InlineError, Shimmer } from '../components/States'
import { GearArt, GradeBadge, Pill, PhotoBadge, ProductCard, RoundIcon, SectionHead, lift } from '../components/kit'

function greeting(): string {
  const h = new Date().getHours()
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'
}

/**
 * Home, in the 2026 layout: a greeting, one full-width hero with the thing
 * most worth acting on, a count of orders on the way (never their details,
 * those are in Orders), then rails of gear and a "For you" grid built from the
 * person's own vault. Signed out, the hero is the invitation to sell.
 *
 * The greeting bar stays fixed at the top while the rest scrolls under it
 * (TG-135), so the bell and the way to Profile are always one tap away. It
 * gets its divider and a soft shadow only once something has scrolled under
 * it: on a page at rest a line there would cut the greeting off from nothing.
 */
export function HomeScreen({ navigation }: { navigation: any }) {
  const t = useTheme()
  const insets = useSafeAreaInsets()
  const { session } = useSession()
  const home = useApi(() => api.home(), [])
  const images = useApi(() => api.modelImages(), [])
  const notif = useApi(() => api.notifications(), [])
  const mine = useApi(() => (session ? api.buyerHome() : Promise.resolve(null)), [session?.userId])
  const vault = useApi(() => (session ? api.vault() : Promise.resolve(null)), [session?.userId])
  const orders = useApi(() => (session ? api.myOrders() : Promise.resolve(null)), [session?.userId])
  // TG-327: what buyers are looking for; the row is left out when the board is empty or cannot load.
  const wanted = useApi(() => api.wantedBoard(), [])
  const faces = useModelImages()
  // Back on Home after paying, cancelling or reading an order: show where things stand now.
  useEffect(() => navigation.addListener('focus', () => { orders.reload(); notif.reload() }), [navigation]) // eslint-disable-line react-hooks/exhaustive-deps
  const [scrolled, setScrolled] = useState(false)
  const firstName = session?.displayName?.split(' ')[0] ?? null
  const unread = notif.data?.unread ?? 0

  // Admin model pictures keyed by slug, to stand in where a unit has no photo.
  const stockBySlug = useMemo(
    () => new Map((images.data?.models ?? []).map((m) => [m.slug, sizedUri(m.image, 400)])),
    [images.data],
  )
  const pic = (cover: { url: string } | null, modelSlug?: string | null) =>
    cover ? mediaUri(cover.url) : (modelSlug ? stockBySlug.get(modelSlug) ?? null : null)

  const d = home.data
  const b = mine.data ?? null
  const rail = (title: string, sub: string, list: HomeListing[]) => list.length > 0 && (
    <View>
      <SectionHead title={title} sub={sub} onAll={() => navigation.navigate('Shop')} />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: t.space.x4, gap: 14, paddingBottom: 6 }}>
        {list.map((l) => (
          <ProductCard key={l.id} g={l} width={152} img={pic(l.cover, l.modelSlug)} onPress={() => navigation.navigate('Listing', { id: l.id })} />
        ))}
      </ScrollView>
    </View>
  )

  return (
    <View style={{ flex: 1, backgroundColor: t.colors.bg }}>
      {/* greeting: fixed above the scroll */}
      <View accessibilityRole="header"
        style={[{ paddingTop: insets.top + t.space.x2, paddingBottom: t.space.x3, paddingHorizontal: t.space.x4, flexDirection: 'row', alignItems: 'center', gap: t.space.x3,
          backgroundColor: t.colors.bg, borderBottomWidth: 1, borderBottomColor: scrolled ? t.colors.border : 'transparent', zIndex: 2 },
          scrolled ? { shadowColor: '#000', shadowOpacity: 0.08, shadowRadius: 8, shadowOffset: { width: 0, height: 2 }, elevation: 3 } : null]}>
        <Pressable onPress={() => navigation.navigate('Profile')} accessibilityRole="button" accessibilityLabel="Profile"
          style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: t.colors.brand, alignItems: 'center', justifyContent: 'center' }}>
          <Txt style={{ color: t.colors.onBrand, fontWeight: t.weight.bold as never }}>{(firstName ?? 'T').slice(0, 1).toUpperCase()}</Txt>
        </Pressable>
        <View style={{ flex: 1 }}>
          <Txt style={{ color: t.colors.textMuted, fontSize: t.size.xs }}>{greeting()}</Txt>
          <Txt style={{ color: t.colors.text, fontSize: t.size.lg, fontWeight: t.weight.bold as never }}>{firstName ?? 'Welcome'}</Txt>
        </View>
        <View>
          <RoundIcon icon="notifications-outline" label={unread ? `Notifications, ${unread} unread` : 'Notifications'} onPress={() => navigation.navigate('Notifications')} />
          {unread > 0 && <View style={{ position: 'absolute', top: 9, right: 10, width: 9, height: 9, borderRadius: 5, backgroundColor: t.colors.cta, borderWidth: 2, borderColor: t.colors.bgRaised }} />}
        </View>
      </View>

    <ScrollView
      style={{ flex: 1 }}
      contentContainerStyle={{ paddingTop: t.space.x2, paddingBottom: t.space.x7, gap: t.space.x5 }}
      showsVerticalScrollIndicator={false}
      scrollEventThrottle={32}
      onScroll={(e) => { const y = e.nativeEvent.contentOffset.y > 2; if (y !== scrolled) setScrolled(y) }}
    >

      <Hero t={t} b={b} signedIn={!!session} seller={isSeller(session)} navigation={navigation} />

      {/* Orders in progress (TG-110), where the one-line "N on the way" used to be. */}
      <OrderTracker t={t} orders={orders.data ?? null} imageBySlug={stockBySlug}
        onOpen={(id) => navigation.navigate('OrderDetail', { id })} onAll={() => navigation.navigate('Orders')} />

      {/* The hero already says "just in"; the first rail is the savings instead (TG-114). */}
      {rail('Biggest savings', 'Against the new price', d?.bestSavings ?? [])}
      {/* Before the shop's rails arrive, their shape; if they cannot load, say so here, not a blank gap. */}
      {home.loading && !d && (
        <Shimmer style={{ paddingHorizontal: t.space.x4, gap: t.space.x3 }}>
          <Bone w="46%" h={18} />
          <View style={{ flexDirection: 'row', gap: 14 }}>{[0, 1].map((i) => <View key={i} style={{ width: 152, gap: 8 }}><Bone h={176} r={16} /><Bone w="80%" h={12} /><Bone w="50%" h={14} /></View>)}</View>
        </Shimmer>
      )}
      {home.error && !d && <View style={{ paddingHorizontal: t.space.x4 }}><InlineError what="the shop's latest gear" onRetry={home.reload} /></View>}

      {session && <ForYou t={t} vault={vault.data ?? null} seller={isSeller(session)} navigation={navigation} />}

      {(d?.recentlySold ?? []).length > 0 && (
        <View>
          <SectionHead title="Recently sold" sub="What buyers actually paid here" />
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: t.space.x4, gap: 12 }}>
            {d!.recentlySold.map((s) => <SoldCard key={s.id} s={s} t={t} img={pic(s.cover, s.modelSlug)} />)}
          </ScrollView>
        </View>
      )}

      {(wanted.data ?? []).length > 0 && (
        <View>
          <SectionHead title="Wanted" sub="What buyers are looking for. Got one? List it." onAll={() => navigation.navigate('Wanted')} />
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: t.space.x4, gap: 12 }}>
            {[...wanted.data!].sort((a, b) => (b.publishedAt ?? '').localeCompare(a.publishedAt ?? '')).slice(0, 6).map((r) => (
              <Pressable key={r.id} onPress={() => navigation.navigate('Wanted')} accessibilityRole="button"
                accessibilityLabel={`${r.wanted}, ${r.maxPriceMinor != null ? `up to ${money(r.maxPriceMinor)}` : 'no budget given'}. Open the Wanted board.`}
                style={[{ width: 236, backgroundColor: t.colors.bgRaised, borderRadius: 16, padding: 12, gap: 8 }, lift(t)]}>
                <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
                  <ModelThumb image={faces.byId(r.productModelId)} size={44} />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Txt numberOfLines={2} style={{ color: t.colors.text, fontWeight: t.weight.bold as never }}>{r.wanted}</Txt>
                    <Txt style={{ color: t.colors.textMuted, fontSize: t.size.xs }}>{r.maxPriceMinor != null ? `up to ${money(r.maxPriceMinor)}` : 'No budget given'}</Txt>
                  </View>
                </View>
                {r.minGradeCode ? <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}><GradeBadge code={r.minGradeCode} size="sm" /><Txt style={{ color: t.colors.textMuted, fontSize: t.size.xs }}>or better</Txt></View> : null}
              </Pressable>
            ))}
          </ScrollView>
        </View>
      )}
    </ScrollView>
    </View>
  )
}

/** The one full-width banner: the request that came true, new arrivals, or (signed out) selling. */
function Hero({ t, b, signedIn, seller, navigation }: { t: Theme; b: BuyerHome | null; signedIn: boolean; seller: boolean; navigation: any }) {
  const ask = b?.asks.find((a) => (a.matchCount ?? 0) > 0) ?? null
  const from = ask && ask.matches.length ? Math.min(...ask.matches.map((m) => m.priceMinor)) : 0
  const content = ask
    ? { kicker: 'Matches your request', title: `Your ${ask.matches[0]?.title ?? ask.wanted} is in.`, sub: `${ask.matchCount} in stock at your price${from ? ` · from ${money(from)}` : ''}`, cta: 'See matches', go: () => navigation.navigate('Shop', { q: ask.matches[0]?.title ?? ask.wanted, at: Date.now() }) }
    : signedIn
      ? { kicker: 'Just in', title: 'Fresh off the bench.', sub: 'Graded in our workshop, every defect written down', cta: 'Shop new arrivals', go: () => navigation.navigate('Shop') }
      : { kicker: 'Sell with TrueGlaz', title: 'Sell your gear, get paid.', sub: 'We inspect, price and sell it for you', cta: seller ? 'Open my selling' : 'Start selling', go: () => navigation.navigate('Sell') }
  return (
    <View style={{ backgroundColor: t.colors.brand, minHeight: 232, paddingHorizontal: 20, paddingVertical: 22, overflow: 'hidden', justifyContent: 'center' }}>
      <View style={{ position: 'absolute', right: -36, top: 24 }}>
        <Ionicons name="camera" size={176} color={t.colors.brandAlt} />
        <View style={{ position: 'absolute', left: 74, top: 72, width: 38, height: 38, borderRadius: 19, backgroundColor: t.colors.cta }} />
      </View>
      {/* Small orange words on navy are 3.95:1 (TG-149): the words are cream and the
          orange is the mark beside them. */}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <View style={{ width: 18, height: 3, borderRadius: 2, backgroundColor: t.colors.brandAccent }} />
        <Txt style={{ color: t.colors.onBrand, fontSize: 11, fontWeight: t.weight.bold as never, letterSpacing: 1.4, textTransform: 'uppercase' }}>{content.kicker}</Txt>
      </View>
      <Txt accessibilityRole="header" style={{ color: t.colors.onBrand, fontSize: 34, fontWeight: t.weight.bold as never, letterSpacing: -0.8, lineHeight: 36, marginTop: 10, maxWidth: 240 }}>{content.title}</Txt>
      <Txt style={{ color: t.colors.onBrandMuted, fontSize: t.size.sm, marginTop: 8, maxWidth: 250 }}>{content.sub}</Txt>
      <View style={{ marginTop: 16 }}><Pill label={content.cta} small onPress={content.go} /></View>
    </View>
  )
}

/**
 * Three tiles from the person's own things: what their kit is worth (tall,
 * navy), what their most valuable item could fetch, and selling.
 */
function ForYou({ t, vault, seller, navigation }: { t: Theme; vault: VaultItem[] | null; seller: boolean; navigation: any }) {
  const items = vault ?? []
  const insured = items.filter((i) => i.policy).length
    const small = (kicker: string, title: string, go: () => void) => (
    <Pressable onPress={go} accessibilityRole="button" style={[{ flex: 1, backgroundColor: t.colors.bgRaised, borderRadius: 14, padding: 14, minHeight: 150 }, lift(t)]}>
      <Txt style={{ color: t.colors.accentText, fontSize: 11, fontWeight: t.weight.bold as never, letterSpacing: 1.2, textTransform: 'uppercase' }}>{kicker}</Txt>
      <Txt style={{ color: t.colors.text, fontSize: t.size.md + 1, fontWeight: t.weight.bold as never, marginTop: 8, marginRight: 8 }}>{title}</Txt>
      {/* The arrow only shows that the tile opens; the tile itself is the button, so
          the arrow is hidden from screen readers and lets taps through to it. */}
      <View style={{ position: 'absolute', right: 10, bottom: 10 }} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <RoundIcon icon="arrow-forward" label={title} size={34} />
      </View>
    </Pressable>
  )
  return (
    <View>
      <SectionHead title="For you" sub="From your vault" />
      <View style={{ paddingHorizontal: t.space.x4, flexDirection: 'row', gap: 12 }}>
        <Pressable onPress={() => navigation.navigate('Vault')} accessibilityRole="button"
          style={{ flex: 1, backgroundColor: t.colors.brand, borderRadius: 14, padding: 16, overflow: 'hidden', justifyContent: 'space-between', minHeight: 312 }}>
          <View style={{ position: 'absolute', right: -26, bottom: 46, opacity: 0.22 }}><Ionicons name="shield-checkmark" size={140} color={t.colors.onBrand} /></View>
          <View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <View style={{ width: 18, height: 3, borderRadius: 2, backgroundColor: t.colors.brandAccent }} />
              <Txt style={{ color: t.colors.onBrand, fontSize: 11, fontWeight: t.weight.bold as never, letterSpacing: 1.2, textTransform: 'uppercase' }}>{items.length ? 'Your Gear Vault' : 'Gear Vault · free'}</Txt>
            </View>
            {items.length ? (
              <>
                <Txt style={{ color: t.colors.onBrand, fontSize: 24, fontWeight: t.weight.bold as never, letterSpacing: -0.6, marginTop: 12 }}>{items.length} {items.length === 1 ? 'item' : 'items'}</Txt>
                <Txt style={{ color: t.colors.onBrandMuted, fontSize: t.size.xs, marginTop: 4 }}>{insured ? `${insured} insured` : 'none insured yet'}</Txt>
              </>
            ) : (
              <Txt style={{ color: t.colors.onBrand, fontSize: t.size.xl, fontWeight: t.weight.bold as never, marginTop: 12 }}>Keep your kit in one place</Txt>
            )}
          </View>
          <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            <Pill label={items.length ? 'Open vault' : 'Add your gear'} small />
          </View>
        </Pressable>
        <View style={{ flex: 1, gap: 12 }}>
          {small('Sell with us', 'We inspect, price and sell it for you', () => navigation.navigate('Sell'))}
          {small(seller ? 'Your selling' : 'Selling', seller ? 'Track your items and payouts' : 'Paid to your bank once the buyer keeps it', () => navigation.navigate('Sell'))}
        </View>
      </View>
    </View>
  )
}

function SoldCard({ s, t, img }: { s: HomeSale; t: Theme; img: string | null }) {
  return (
    <View style={{ width: 132, opacity: 0.92 }}>
      <View>
        <GearArt uri={img} brand={null} width={132} height={110} lens={/\d+mm\b|f\/\d/i.test(s.title)} icon={34} />
        <PhotoBadge label="Sold" />
      </View>
      <Txt numberOfLines={1} style={{ color: t.colors.text, fontSize: t.size.sm, fontWeight: t.weight.bold as never, marginTop: 8 }}>{s.title.split('·')[0].trim()}</Txt>
      <Txt style={{ color: t.colors.textMuted, fontSize: t.size.xs }}>{gradeText(s.gradeCode)} · {money(s.priceMinor)}</Txt>
    </View>
  )
}
