import { useEffect, useMemo, useRef, useState } from 'react'
import { FormScroll } from '../components/FormScroll'
import { confirm, notify } from '../components/Confirm'
import { ActivityIndicator, Pressable, ScrollView, View } from 'react-native'
import { useNavigation, useRoute } from '@react-navigation/native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import Ionicons from '@expo/vector-icons/Ionicons'
import { api, ApiError, dateOnly, gradeOf, money, useGrades, useApi, type BuyerAsk, type MyRequest, type ProductModel, type Theme, type WishlistEntry } from '@trueglaz/core'
import { Txt } from '../components/Txt'
import { useTheme } from '../theme/ThemeContext'
import { Field } from '../components/form'
import { LoadError, SkeletonList } from '../components/States'
import { FadeIn } from '../components/motion'
import { Chip, GearArt, GradeBadge, PageTitle, Pill, ProductCard, lift } from '../components/kit'
import { BottomSheet } from '../components/BottomSheet'
import { ModelThumb, sizedUri, useModelImages } from '../components/ModelImage'

const LIVE = ['submitted', 'published']

/**
 * The buyer's wishlist (TG-117): gear they want that is not in the shop yet.
 * Each wish is a card with the model's picture and where it stands; a match
 * turns the card's foot green and takes them straight to it. Two at a time,
 * shown as two slots so the limit explains itself.
 */
export function WishlistScreen() {
  const t = useTheme()
  const insets = useSafeAreaInsets()
  const navigation = useNavigation<any>()
  const mine = useApi(() => api.myRequests(), [])
  const home = useApi(() => api.buyerHome(), [])
  const images = useApi(() => api.modelImages(), [])
  const [adding, setAdding] = useState(false)
  // Opened from a search with no results: go straight to the wish form, with what they searched for.
  const route = useRoute<any>()
  const prefill: string | undefined = route.params?.wanted
  useEffect(() => { if (route.params?.add) setAdding(true) }, [route.params?.add])
  const [busy, setBusy] = useState<string | null>(null)
  // TG-333: saved gear (with price-drop and sold alerts) next to the wishes. Opened from a wish form
  // or a search with nothing found, it goes straight to the wishes.
  const saved = useApi(() => api.wishlist(), [])
  const modelImages = useModelImages()
  const [tab, setTab] = useState<'saved' | 'asked'>(route.params?.tab ?? (route.params?.add || route.params?.wanted ? 'asked' : 'saved'))
  useEffect(() => { if (route.params?.tab) setTab(route.params.tab) }, [route.params?.tab])
  const [gone, setGone] = useState<string[]>([])
  const savedRows = (saved.data ?? []).filter((e) => !gone.includes(e.listingId))
  const removeSaved = async (e: WishlistEntry) => {
    try { await api.removeFromWishlist(e.listingId); setGone((g) => [...g, e.listingId]) }
    catch (err) { notify('Could not remove it', (err as Error).message) }
  }

  const asks = useMemo(() => new Map<string, BuyerAsk>((home.data?.asks ?? []).map((a) => [a.id, a])), [home.data])
  const img = useMemo(() => new Map((images.data?.models ?? []).map((m) => [m.slug, sizedUri(m.image, 300)])), [images.data])
  const data = mine.data
  // A wish past its date is over even if the nightly sweep has not marked it yet.
  const lapsed = (r: MyRequest) => !!r.expiresAt && new Date(r.expiresAt).getTime() < Date.now()
  const live = (data?.requests ?? []).filter((r) => LIVE.includes(r.state) && !lapsed(r))

  const reload = () => { mine.reload(); home.reload() }
  const remove = async (r: MyRequest) => {
    if (!(await confirm({ title: 'Remove this wish?', message: r.wanted, confirmLabel: 'Remove', cancelLabel: 'Keep it', destructive: true }))) return
    setBusy(r.id)
    try { await api.withdrawRequest(r.id); reload() }
    catch (e) { notify('Could not remove it', (e as Error).message) }
    finally { setBusy(null) }
  }

  return (
    <View style={{ flex: 1, backgroundColor: t.colors.bg, paddingTop: insets.top }}>
      <FormScroll contentContainerStyle={{ paddingBottom: t.space.x7, gap: t.space.x4 }}>
        <PageTitle title="Wishlist" sub="Gear you're waiting for. We tell you the moment it's in."
          back={navigation.canGoBack() ? () => navigation.goBack() : undefined} />

        <View style={{ paddingHorizontal: t.space.x4 }}>
          <View accessibilityRole="tablist" style={{ flexDirection: 'row', backgroundColor: t.colors.bgSunken, borderRadius: 999, padding: 4, gap: 4 }}>
            {([['saved', `Saved gear${savedRows.length ? ` · ${savedRows.length}` : ''}`], ['asked', `Asked for${live.length ? ` · ${live.length}` : ''}`]] as const).map(([k, label]) => (
              <Pressable key={k} onPress={() => setTab(k)} accessibilityRole="tab" accessibilityState={{ selected: tab === k }}
                style={{ flex: 1, minHeight: 40, borderRadius: 999, alignItems: 'center', justifyContent: 'center', backgroundColor: tab === k ? t.colors.brand : 'transparent' }}>
                <Txt style={{ color: tab === k ? t.colors.onBrand ?? '#fff' : t.colors.textMuted, fontWeight: t.weight.bold as never, fontSize: t.size.sm }}>{label}</Txt>
              </Pressable>
            ))}
          </View>
        </View>

        {tab === 'saved' && (
          <View style={{ paddingHorizontal: t.space.x4, gap: 12 }}>
            {saved.error && <LoadError error={saved.error} what="your saved gear" onRetry={saved.reload} style={{ padding: 0, paddingTop: t.space.x5 }} />}
            {saved.loading && !saved.data && !saved.error && <SkeletonList count={2} style={{ padding: 0 }} />}
            {saved.data && savedRows.length === 0 && (
              <View style={{ backgroundColor: t.colors.bgRaised, borderRadius: 16, padding: 18, gap: 6, ...lift(t) }}>
                <Txt style={{ color: t.colors.text, fontWeight: t.weight.bold as never, fontSize: t.size.md }}>Nothing saved yet</Txt>
                <Txt style={{ color: t.colors.textMuted, fontSize: t.size.sm }}>Tap the heart on any listing. We tell you if its price drops or someone else buys it.</Txt>
              </View>
            )}
            {savedRows.map((e) => (
              <SavedCard key={e.listingId} t={t} e={e} image={modelImages.byId(e.productModelId)}
                onOpen={() => navigation.navigate('Listing', { id: e.listingId })} onRemove={() => removeSaved(e)}
                onAsk={() => { setTab('asked'); setAdding(true) }} />
            ))}
          </View>
        )}

        {tab === 'asked' && <View style={{ paddingHorizontal: t.space.x4, gap: 14 }}>
          {/* TG-327: the other half of this list: what everyone else is asking for. */}
          <Pressable onPress={() => navigation.navigate('Wanted')} accessibilityRole="link" hitSlop={8}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', minHeight: 32 }}>
            <Ionicons name="people-outline" size={16} color={t.colors.accentText} />
            <Txt style={{ color: t.colors.accentText, fontSize: t.size.sm, fontWeight: t.weight.bold as never }}>See what others are asking for</Txt>
            <Ionicons name="arrow-forward" size={15} color={t.colors.accentText} />
          </Pressable>
          {mine.error && <LoadError error={mine.error} what="your wishlist" onRetry={mine.reload} style={{ padding: 0, paddingTop: t.space.x5 }} />}
          {mine.loading && !data && !mine.error && <SkeletonList count={2} style={{ padding: 0 }} />}

          {data && live.length === 0 && <EmptyHero t={t} onAdd={() => setAdding(true)} />}

          {live.map((r) => {
            const a = asks.get(r.id)
            const slug = a?.modelSlug ?? guessSlug(r.wanted, img)
            return (
              <WishCard key={r.id} t={t} r={r} ask={a} uri={slug ? img.get(slug) ?? null : null} img={img} busy={busy === r.id}
                onRemove={() => remove(r)}
                onShop={(q) => navigation.navigate('Shop', { q, at: Date.now() })}
                onOpen={(id) => navigation.navigate('Listing', { id })} />
            )
          })}

          {data && live.length > 0 && (data.slotsLeft > 0
            ? <AddSlot t={t} left={data.slotsLeft} limit={data.limit} days={data.expiryDays} onPress={() => setAdding(true)} />
            : (
              <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center', paddingVertical: 4 }}>
                <Ionicons name="information-circle-outline" size={16} color={t.colors.textMuted} />
                <Txt style={{ color: t.colors.textMuted, fontSize: t.size.xs }}>Both wishes in use. Remove one to add another.</Txt>
              </View>
            ))}

        </View>}
      </FormScroll>

      {adding && data && (
        <AddSheet t={t} days={data.expiryDays} initial={prefill} onClose={() => setAdding(false)} onDone={() => { setAdding(false); reload() }} />
      )}
    </View>
  )
}

/**
 * A typed wish ("Panasonic Lumix S5 II body") has no catalogue link, so find
 * the model whose slug words all appear in it, longest first, for its picture.
 */
function guessSlug(wanted: string, img: Map<string, unknown>): string | null {
  const words = new Set(wanted.toLowerCase().replace(/[^a-z0-9.]+/g, ' ').split(' ').filter(Boolean))
  let best: string | null = null
  for (const slug of img.keys()) {
    const parts = slug.split('-')
    if (parts.length >= 2 && parts.every((w) => words.has(w)) && (!best || slug.length > best.length)) best = slug
  }
  return best
}

/**
 * One wish (TG-155), laid out like the shop: the model's picture, what and at
 * what price, the details that were asked for, and, once something fits, the
 * matching listings as the same cards as the shop, so one tap opens one.
 */
function WishCard({ t, r, ask, uri, img, busy, onRemove, onShop, onOpen }: {
  t: Theme; r: MyRequest; ask?: BuyerAsk; uri: string | null; img: Map<string, string | null>; busy: boolean
  onRemove: () => void; onShop: (q: string) => void; onOpen: (listingId: string) => void
}) {
  const checking = r.state === 'submitted'
  const found = (ask?.matchCount ?? 0) > 0
  const near = (ask?.nearCount ?? 0) > 0
  const lens = /\d+mm\b|f\/\d/i.test(r.wanted)
  const daysLeft = r.expiresAt ? Math.max(0, Math.ceil((new Date(r.expiresAt).getTime() - Date.now()) / 86_400_000)) : null
  const status = checking
    ? { dot: t.colors.warn, text: 'Being checked · usually within a day' }
    : found
      ? { dot: t.colors.good, text: `${ask!.matchCount} in stock now` }
      : { dot: t.colors.good, text: daysLeft != null ? `Watching · ${daysLeft} ${daysLeft === 1 ? 'day' : 'days'} left` : 'Watching' }

  return (
    <View style={[{ backgroundColor: t.colors.bgRaised, borderRadius: 20, overflow: 'hidden' }, lift(t)]}>
      <View style={{ flexDirection: 'row', gap: 14, padding: 14, paddingBottom: 10 }}>
        <View>
          <GearArt uri={uri} width={104} height={104} radius={14} icon={34} lens={lens} />
          {r.minGradeCode && (
            <View style={{ position: 'absolute', top: 6, left: 6, backgroundColor: t.colors.text, borderRadius: t.radius.pill, paddingHorizontal: 7, paddingVertical: 2 }}>
              <Txt style={{ color: t.colors.bg, fontSize: 10, fontWeight: t.weight.bold as never }}>{gradeOf(r.minGradeCode)?.letter ?? r.minGradeCode} or better</Txt>
            </View>
          )}
        </View>
        <View style={{ flex: 1, minWidth: 0, gap: 6 }}>
          <Txt numberOfLines={3} style={{ color: t.colors.text, fontSize: t.size.md + 1, fontWeight: t.weight.bold as never, lineHeight: 22 }}>{r.wanted}</Txt>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: status.dot }} />
            <Txt style={{ color: t.colors.textMuted, fontSize: t.size.xs, flexShrink: 1 }}>{status.text}</Txt>
          </View>
          <Txt style={{ color: t.colors.text, fontSize: t.size.lg, fontWeight: t.weight.bold as never }}>
            {r.maxPriceMinor ? `Up to ${money(r.maxPriceMinor)}` : 'Any price'}
          </Txt>
        </View>
      </View>

      {/* What was asked for, at a glance. */}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: 14, borderTopWidth: 1, borderTopColor: t.colors.border, paddingTop: 10, rowGap: 10 }}>
        <Detail t={t} icon="ribbon-outline" label="Condition" value={r.minGradeLabel ? `${r.minGradeLabel} or better` : 'Any condition'} />
        <Detail t={t} icon="pricetag-outline" label="Your top price" value={r.maxPriceMinor ? money(r.maxPriceMinor) : 'Any price'} />
        <Detail t={t} icon="calendar-outline" label="Added" value={r.createdAt ? dateOnly(r.createdAt) : '—'} />
        <Detail t={t} icon="time-outline" label="Watching until" value={r.expiresAt ? dateOnly(r.expiresAt) : '—'} />
      </View>
      {!!r.note && (
        <View style={{ flexDirection: 'row', gap: 8, marginHorizontal: 14, marginTop: 10, backgroundColor: t.colors.bgSunken, borderRadius: 12, padding: 10 }}>
          <Ionicons name="chatbox-ellipses-outline" size={16} color={t.colors.textMuted} />
          <Txt style={{ flex: 1, color: t.colors.text, fontSize: t.size.sm, fontStyle: 'italic' }}>{r.note}</Txt>
        </View>
      )}

      {found ? (
        <View style={{ marginTop: 14, gap: 10 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14 }}>
            <Ionicons name="sparkles" size={16} color={t.colors.good} />
            <Txt style={{ flex: 1, color: t.colors.good, fontWeight: t.weight.bold as never }}>
              {ask!.matchCount === 1 ? 'One fits your wish' : `${ask!.matchCount} fit your wish`}
            </Txt>
            {ask!.matchCount > ask!.matches.length && (
              <Pressable onPress={() => onShop(r.wanted)} accessibilityRole="link" hitSlop={12}>
                <Txt style={{ color: t.colors.accentText, fontSize: t.size.sm, fontWeight: t.weight.bold as never, textDecorationLine: 'underline', textDecorationColor: t.colors.accent }}>See all</Txt>
              </Pressable>
            )}
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 14, gap: 12, paddingBottom: 18 }}>
            {ask!.matches.map((m) => (
              <ProductCard key={m.listingId} width={148} height={120}
                g={{ title: m.title, gradeCode: m.gradeCode, priceMinor: m.priceMinor, brandName: m.brandName ?? null, categorySlug: m.categorySlug ?? null }}
                img={m.modelSlug ? img.get(m.modelSlug) ?? null : uri}
                onPress={() => onOpen(m.listingId)} />
            ))}
          </ScrollView>
        </View>
      ) : near ? (
        <Pressable onPress={() => onShop(r.wanted)} accessibilityRole="button"
          style={{ flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: t.colors.bgSunken, marginTop: 12, paddingVertical: 11, paddingHorizontal: 14 }}>
          <Ionicons name="eye-outline" size={17} color={t.colors.text} />
          <Txt style={{ flex: 1, color: t.colors.text, fontSize: t.size.sm }}>{ask!.nearCount} in stock above your price or below your condition</Txt>
          <Ionicons name="chevron-forward" size={16} color={t.colors.textMuted} />
        </Pressable>
      ) : !checking ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: t.colors.bgSunken, marginTop: 12, paddingVertical: 11, paddingHorizontal: 14 }}>
          <Ionicons name="notifications-outline" size={17} color={t.colors.textMuted} />
          <Txt style={{ flex: 1, color: t.colors.textMuted, fontSize: t.size.sm }}>Not in stock yet. We'll tell you the moment it is.</Txt>
        </View>
      ) : <View style={{ height: 12 }} />}

      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', borderTopWidth: 1, borderTopColor: t.colors.border, paddingHorizontal: 14, paddingVertical: 10 }}>
        <Pressable onPress={onRemove} disabled={busy} accessibilityRole="button" accessibilityLabel={`Remove ${r.wanted}`} hitSlop={12}
          style={{ flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 32 }}>
          {busy ? <ActivityIndicator size="small" color={t.colors.bad} /> : <Ionicons name="trash-outline" size={16} color={t.colors.bad} />}
          <Txt style={{ color: t.colors.bad, fontSize: t.size.sm, fontWeight: t.weight.bold as never }}>Remove</Txt>
        </Pressable>
        <Pressable onPress={() => onShop(r.wanted)} accessibilityRole="button" hitSlop={12}
          style={{ flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 32 }}>
          <Txt style={{ color: t.colors.accentText, fontSize: t.size.sm, fontWeight: t.weight.bold as never }}>Search the shop</Txt>
          <Ionicons name="arrow-forward" size={15} color={t.colors.accentText} />
        </Pressable>
      </View>
    </View>
  )
}

function Detail({ t, icon, label, value }: { t: Theme; icon: React.ComponentProps<typeof Ionicons>['name']; label: string; value: string }) {
  return (
    <View style={{ width: '50%', flexDirection: 'row', gap: 8, paddingRight: 8 }}>
      <Ionicons name={icon} size={16} color={t.colors.textMuted} style={{ marginTop: 2 }} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Txt style={{ color: t.colors.textMuted, fontSize: 11 }}>{label}</Txt>
        <Txt style={{ color: t.colors.text, fontSize: t.size.sm, fontWeight: t.weight.medium as never }}>{value}</Txt>
      </View>
    </View>
  )
}

/** The free slot, drawn as an empty card so the two-at-a-time limit is visible, not explained. */
function AddSlot({ t, left, limit, days, onPress }: { t: Theme; left: number; limit: number; days: number; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel="Add a wish"
      style={{ borderRadius: 20, borderWidth: 1.5, borderStyle: 'dashed', borderColor: t.colors.borderStrong, paddingVertical: 18, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', gap: 14 }}>
      <View style={{ width: 48, height: 48, borderRadius: 24, backgroundColor: t.colors.cta, alignItems: 'center', justifyContent: 'center' }}>
        <Ionicons name="add" size={26} color={t.colors.onCta} />
      </View>
      <View style={{ flex: 1 }}>
        <Txt style={{ color: t.colors.text, fontSize: t.size.md, fontWeight: t.weight.bold as never }}>Add a wish</Txt>
        <Txt style={{ color: t.colors.textMuted, fontSize: t.size.xs }}>{left} of {limit} free · each lasts {days} days</Txt>
      </View>
    </Pressable>
  )
}

function EmptyHero({ t, onAdd }: { t: Theme; onAdd: () => void }) {
  const steps: [React.ComponentProps<typeof Ionicons>['name'], string][] = [
    ['create-outline', 'Tell us the model and your price'],
    ['people-outline', 'Sellers see what buyers want'],
    ['notifications-outline', 'We alert you the moment it lands'],
  ]
  return (
    <View style={{ gap: t.space.x4 }}>
      <FadeIn>
      <View style={[{ backgroundColor: t.colors.brand, borderRadius: 22, padding: 22, overflow: 'hidden', gap: 10 }, lift(t)]}>
        <View style={{ position: 'absolute', right: -30, top: -30, width: 150, height: 150, borderRadius: 75, backgroundColor: t.colors.brandAlt, opacity: 0.6 }} />
        <View style={{ width: 52, height: 52, borderRadius: 26, backgroundColor: t.colors.cta, alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name="heart" size={26} color={t.colors.onCta} />
        </View>
        <Txt style={{ color: t.colors.onBrand, fontSize: t.size.xl, fontWeight: t.weight.bold as never }}>Can't find it in the shop?</Txt>
        <Txt style={{ color: t.colors.onBrandMuted, fontSize: t.size.sm }}>Wish for it. You'll hear first when one comes in at your price.</Txt>
        <View style={{ marginTop: 6 }}><Pill label="Add your first wish" icon="add" onPress={onAdd} /></View>
      </View>
      </FadeIn>
      <View style={{ gap: 12 }}>
        {steps.map(([icon, text], i) => (
          <FadeIn key={text} index={i} delay={240}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <View style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: t.colors.bgRaised, alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name={icon} size={18} color={t.colors.cta} />
            </View>
            <Txt style={{ color: t.colors.text, flex: 1 }}><Txt style={{ color: t.colors.textMuted }}>{i + 1}. </Txt>{text}</Txt>
          </View>
          </FadeIn>
        ))}
      </View>
    </View>
  )
}

function AddSheet({ t, days, initial, onDone, onClose }: { t: Theme; days: number; initial?: string; onDone: () => void; onClose: () => void }) {
  const grades = useGrades()
  const brands = useApi(() => api.brands(), [])
  const pictures = useModelImages()
  const [wanted, setWanted] = useState(initial ?? '')
  const [model, setModel] = useState<ProductModel | null>(null)
  const [results, setResults] = useState<ProductModel[]>([])
  const [searching, setSearching] = useState(false)
  const [price, setPrice] = useState('')
  const [grade, setGrade] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const seq = useRef(0)

  const brandOf = (m: ProductModel) => brands.data?.find((b) => b.id === m.brandId)?.name ?? null
  const label = (m: ProductModel) => [brandOf(m), m.name].filter(Boolean).join(' ')

  // TG-122: suggest catalogue models as they type, a moment after they pause.
  // Picking one ties the wish to the model, so matches and its picture are exact;
  // anything not in the catalogue can still be typed and sent as words.
  useEffect(() => {
    const q = wanted.trim()
    if (model || q.length < 2) { setResults([]); setSearching(false); return }
    const mine = ++seq.current
    setSearching(true)
    const timer = setTimeout(async () => {
      try {
        const page = await api.searchModels(q, 6)
        if (mine === seq.current) setResults(page.content)
      } catch { if (mine === seq.current) setResults([]) }
      finally { if (mine === seq.current) setSearching(false) }
    }, 220)
    return () => clearTimeout(timer)
  }, [wanted, model])

  const pick = (m: ProductModel) => { setModel(m); setWanted(label(m)); setResults([]) }
  const type = (text: string) => { setWanted(text); if (model) setModel(null) }

  const save = async () => {
    setBusy(true); setError(null)
    try {
      await api.askFor({
        productModelId: model?.id ?? null,
        modelFreeText: model ? null : wanted.trim(),
        minGradeCode: grade || null,
        maxPriceMinor: price ? Math.round(Number(price.replace(/[^\d.]/g, '')) * 100) : null,
        note: note.trim() || null,
      })
      onDone()
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not add that')
    } finally { setBusy(false) }
  }

  return (
    <BottomSheet onClose={onClose} scroll
      header={<Txt style={{ color: t.colors.text, fontSize: t.size.xl, fontWeight: t.weight.bold as never, marginBottom: 8 }}>Add a wish</Txt>}
      footer={<Pill block label={busy ? 'Adding…' : 'Add to wishlist'} disabled={busy || wanted.trim().length < 3} onPress={save} />}>
      <View style={{ gap: 6 }}>
        <Field label="What are you looking for?" value={wanted} onChangeText={type} autoFocus autoCorrect={false}
          placeholder="e.g. Sony 70-200 GM II" />
        {model ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: t.colors.goodSoft, borderRadius: 12, padding: 8 }}>
            <ModelThumb image={pictures.byId(model.id)} size={40} />
            <View style={{ flex: 1 }}>
              <Txt numberOfLines={1} style={{ color: t.colors.text, fontWeight: t.weight.bold as never }}>{label(model)}</Txt>
              <Txt style={{ color: t.colors.good, fontSize: t.size.xs }}>From our catalogue · we match it exactly</Txt>
            </View>
            <Pressable onPress={() => { setModel(null); setWanted('') }} hitSlop={10} accessibilityRole="button" accessibilityLabel="Clear">
              <Ionicons name="close-circle" size={20} color={t.colors.textMuted} />
            </Pressable>
          </View>
        ) : results.length > 0 ? (
          <View accessibilityRole="list" style={{ borderWidth: 1, borderColor: t.colors.border, borderRadius: 12, overflow: 'hidden', backgroundColor: t.colors.bgRaised }}>
            {results.map((m, i) => (
              <Pressable key={m.id} onPress={() => pick(m)} accessibilityRole="button" accessibilityLabel={label(m)}
                style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8, paddingHorizontal: 10,
                  backgroundColor: pressed ? t.colors.bgSunken : 'transparent', borderTopWidth: i ? 1 : 0, borderTopColor: t.colors.border })}>
                <ModelThumb image={pictures.byId(m.id)} size={36} />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Txt numberOfLines={1} style={{ color: t.colors.text, fontSize: t.size.sm, fontWeight: t.weight.medium as never }}>{m.name}</Txt>
                  {!!brandOf(m) && <Txt style={{ color: t.colors.textMuted, fontSize: t.size.xs }}>{brandOf(m)}</Txt>}
                </View>
                <Ionicons name="arrow-up-outline" size={16} color={t.colors.textMuted} style={{ transform: [{ rotate: '-45deg' }] }} />
              </Pressable>
            ))}
          </View>
        ) : (
          <Txt style={{ color: t.colors.textMuted, fontSize: t.size.xs }}>
            {searching ? 'Looking in the catalogue…'
              : wanted.trim().length >= 2 ? 'Not in our catalogue. That is fine: we will look for it as you typed it.'
              : `Make and model is enough. It stays for ${days} days.`}
          </Txt>
        )}
      </View>
      <Field label="Your top price (optional)" value={price} onChangeText={setPrice} keyboardType="number-pad" placeholder="₹" />
      <View style={{ gap: 8 }}>
        <Txt style={{ color: t.colors.textMuted, fontSize: t.size.xs }}>Lowest condition you'd take</Txt>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          <Chip label="Any" on={!grade} onPress={() => setGrade('')} />
          {grades.map((g) => (
            <Chip key={g.code} label={`${g.letter} ${g.label}`} on={grade === g.code} onPress={() => setGrade(g.code)} />
          ))}
        </View>
      </View>
      <Field label="Anything else (optional)" value={note} onChangeText={setNote} placeholder="e.g. must have the original box" />
      {error && <Txt style={{ color: t.colors.bad, fontSize: t.size.sm }}>{error}</Txt>}
    </BottomSheet>
  )
}


/** One saved unit (TG-333): its picture, price now (and what it was), and how it stands. A sold one is greyed. */
function SavedCard({ t, e, image, onOpen, onRemove, onAsk }: {
  t: Theme; e: WishlistEntry; image: ReturnType<ReturnType<typeof useModelImages>['byId']>
  onOpen: () => void; onRemove: () => void; onAsk: () => void
}) {
  const gone = e.status !== 'on_sale'
  return (
    <Pressable onPress={gone ? undefined : onOpen} accessibilityRole={gone ? undefined : 'button'} accessibilityLabel={gone ? undefined : `${e.title}, open`}
      style={[{ flexDirection: 'row', gap: 12, backgroundColor: t.colors.bgRaised, borderRadius: 16, padding: 12, alignItems: 'center', opacity: gone ? 0.7 : 1 }, lift(t)]}>
      <ModelThumb image={image} size={72} />
      <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
        <Txt numberOfLines={2} style={{ color: t.colors.text, fontSize: t.size.md, fontWeight: t.weight.bold as never }}>{e.title}</Txt>
        <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8, flexWrap: 'wrap' }}>
          <Txt style={{ color: t.colors.text, fontWeight: t.weight.bold as never }}>{money(e.priceMinor)}</Txt>
          {e.priceDropped && e.savedPriceMinor != null && <Txt style={{ color: t.colors.textMuted, fontSize: t.size.xs, textDecorationLine: 'line-through' }}>{money(e.savedPriceMinor)}</Txt>}
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          {e.gradeCode && <GradeBadge code={e.gradeCode} />}
          {e.priceDropped && <Chip label="Price dropped" icon="arrow-down" />}
          {gone && <Chip label={e.status === 'sold' ? 'Sold' : 'No longer available'} />}
        </View>
        <View style={{ flexDirection: 'row', gap: 14, marginTop: 2 }}>
          <Pressable onPress={onRemove} accessibilityRole="button" hitSlop={8}><Txt style={{ color: t.colors.textMuted, fontSize: t.size.xs, textDecorationLine: 'underline' }}>Remove</Txt></Pressable>
          {gone && <Pressable onPress={onAsk} accessibilityRole="button" hitSlop={8}><Txt style={{ color: t.colors.accentText, fontSize: t.size.xs, textDecorationLine: 'underline' }}>Ask for another</Txt></Pressable>}
        </View>
      </View>
    </Pressable>
  )
}
