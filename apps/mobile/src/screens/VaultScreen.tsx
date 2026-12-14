import { useEffect, useMemo, useState } from 'react'
import { confirm, notify } from '../components/Confirm'
import { Animated, FlatList, Pressable, RefreshControl, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useNavigation, useRoute } from '@react-navigation/native'
import Ionicons from '@expo/vector-icons/Ionicons'
import {
  api, money, dateOnly, useApi, ApiError,
  type VaultItem, type ProductModel,
} from '@trueglaz/core'
import { Txt } from '../components/Txt'
import { PageTitle, Pill, RoundIcon, Surface } from '../components/kit'
import { useTheme } from '../theme/ThemeContext'
import { Button, Field } from '../components/form'
import { DateField } from '../components/DateField'
import { todayIso } from '../components/dateField.shared'
import { Muted } from '../components/ui'
import { LoadError, SkeletonList } from '../components/States'
import { ClaimSheet, CoverRow, FilePick, PolicySheet, QuoteSheet, Sheet } from '../components/VaultCover'
import { Chip } from '../components/kit'
import { ModelThumb, useModelImages } from '../components/ModelImage'
import { FadeIn, Pop, statusKey, useFill, useStatusChange } from '../components/motion'
import { ShutterCheckSheet, shutterLine } from '../components/ShutterCheck'

const WARRANTY_LABEL: Record<VaultItem['warrantyStatus'], string> = {
  active: 'Under warranty', expiring: 'Warranty ending soon', expired: 'Warranty expired', unknown: 'Warranty unknown',
}

export function VaultScreen() {
  const t = useTheme()
  const pictures = useModelImages()
  const insets = useSafeAreaInsets()
  const { data, error, loading, reload } = useApi(() => api.vault(), [])
  const [adding, setAdding] = useState(false)
  const [scrolled, setScrolled] = useState(false)
  const [insuring, setInsuring] = useState<{ item: VaultItem; what: 'quote' | 'policy' | 'claim' } | null>(null)
  const [warrantyFor, setWarrantyFor] = useState<VaultItem | null>(null)
  // TG-334: reading the shutter count from a photo the camera took.
  const [shutterFor, setShutterFor] = useState<VaultItem | null>(null)
  // Opened with a quote to start (a link from elsewhere): straight into that item's quote.
  const route = useRoute<any>()
  const nav = useNavigation<any>()
  const quoteFor: string | undefined = route.params?.quoteFor
  useEffect(() => {
    if (!quoteFor || !data) return
    const it = data.find((i) => i.id === quoteFor)
    if (it) setInsuring({ item: it, what: 'quote' })
    nav.setParams({ quoteFor: undefined })
  }, [quoteFor, data]) // eslint-disable-line react-hooks/exhaustive-deps

  const items = data ?? []
  const insured = items.filter((i) => i.policy).length
  // Asked for a quote or sent a policy: say so, not "0 insured".
  const issuing = items.filter((i) => !i.policy && i.insuranceRequest).length
  // TG-121: the insured share fills, rather than appearing.
  const coverFill = useFill(350, 600, [insured, items.length])

  async function remove(item: VaultItem) {
    if (!(await confirm({ title: 'Remove from your vault?', message: `${item.modelLabel} and its details will be removed.`, confirmLabel: 'Remove', destructive: true }))) return
    try { await api.removeGear(item.id); reload() }
    catch (e) { notify('Could not remove it', e instanceof ApiError ? e.message : 'Please try again') }
  }

  const warrantyTone = (s: VaultItem['warrantyStatus']) =>
    s === 'active' ? { fg: t.colors.good, bg: t.colors.goodSoft }
      : s === 'expiring' ? { fg: t.colors.warn, bg: t.colors.warnSoft }
      : { fg: t.colors.textMuted, bg: t.colors.bgSunken }

  return (
    <View style={{ flex: 1, backgroundColor: t.colors.bg, paddingTop: insets.top }}>
      {/* Adding is the Vault's one action, so it sits top right (TG-181); quotes are per item (TG-180). */}
      <PageTitle title="Gear Vault" sub="What you own, with its warranty and insurance." scrolled={scrolled}
        actions={data && items.length > 0 ? <RoundIcon icon="add" label="Add gear" tone="cta" onPress={() => setAdding(true)} /> : undefined} />
      <View style={{ height: t.space.x3 }} />


      {error && !data && <LoadError error={error} what="your vault" onRetry={reload} />}
      {loading && !data && !error && <SkeletonList count={2} />}

      {data && (
        <FlatList
          data={items}
          keyExtractor={(i) => i.id}
          onScroll={(e) => setScrolled(e.nativeEvent.contentOffset.y > 4)} scrollEventThrottle={32}
          refreshControl={<RefreshControl refreshing={loading} onRefresh={reload} tintColor={t.colors.accent} />}
          contentContainerStyle={{ padding: t.space.x4, gap: t.space.x3, paddingBottom: insets.bottom + t.space.x6 }}
          ListHeaderComponent={items.length > 0 ? (
            <View style={{ gap: t.space.x3, marginBottom: t.space.x3 }}>
            <FadeIn>
            <View style={{ backgroundColor: t.colors.brand, borderRadius: 14, padding: t.space.x5, overflow: 'hidden' }}>
              <View style={{ position: 'absolute', right: -28, top: -40, width: 160, height: 160, borderRadius: 80, backgroundColor: '#ffffff10' }} />
              <View style={{ position: 'absolute', right: t.space.x4, top: t.space.x4 }}>
                <Ionicons name="shield-checkmark-outline" size={30} color="#ffffff33" />
              </View>
              <Txt style={{ color: t.colors.onBrandMuted, fontSize: t.size.sm, fontWeight: t.weight.medium as never }}>Your vault</Txt>
              <Txt style={{ color: t.colors.onBrand, fontSize: 30, fontWeight: t.weight.bold as never, letterSpacing: -0.8, marginTop: 2 }}>
                {items.length} item{items.length === 1 ? '' : 's'}
              </Txt>
              <View style={{ height: 6, borderRadius: 3, backgroundColor: 'rgba(255,255,255,0.18)', marginTop: 10, overflow: 'hidden' }}>
                <Animated.View style={{ height: 6, borderRadius: 3, backgroundColor: t.colors.good,
                  width: coverFill.interpolate({ inputRange: [0, 1], outputRange: ['0%', `${Math.round((insured / items.length) * 100)}%`] }) }} />
              </View>
              <Txt style={{ color: t.colors.onBrandMuted, fontSize: t.size.xs, marginTop: 7 }}>
                {coverNote(insured, issuing)}
              </Txt>
            </View>
            </FadeIn>
            </View>
          ) : undefined}
          ListEmptyComponent={<VaultEmpty onAdd={() => setAdding(true)} />}
          renderItem={({ item, index }) => {
            const cost = item.costMinor
            const serial = item.serial
            const wt = warrantyTone(item.warrantyStatus)
            return (
              <FadeIn index={index} delay={200}>
              <Surface style={{ padding: t.space.x4 }}>
                <CoverChange id={item.id} item={item} />
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: t.space.x3 }}>
                  <ModelThumb image={pictures.byId(item.productModelId)} size={72} />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Txt numberOfLines={1} style={{ color: t.colors.text, fontSize: t.size.md, fontWeight: t.weight.bold as never, letterSpacing: -0.2 }}>{item.modelLabel}</Txt>
                    {cost != null || serial || item.bill ? (
                      <Muted size={t.size.xs} style={{ marginTop: 2 }}>
                        {[cost != null ? `Bought ${item.acquired ? `${item.acquired} ` : ''}${money(cost)}` : null, item.purchaseDate ? dateOnly(item.purchaseDate) : null, serial ? `ser ••${serial.slice(-4)}` : null, item.bill ? 'bill on file' : null].filter(Boolean).join(' · ')}
                      </Muted>
                    ) : null}
                    {/* The owner's own warranty date wins over our estimate; tap to add or correct it (TG-308). */}
                    <Pressable onPress={() => setWarrantyFor(item)} accessibilityRole="button" hitSlop={6}
                      accessibilityLabel={`${WARRANTY_LABEL[item.warrantyStatus]}${item.warrantyExpiry ? `, to ${dateOnly(item.warrantyExpiry)}` : ''}${item.warrantySource === 'derived' ? ', estimated' : ''}. Change the warranty date`}
                      style={{ alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 7, backgroundColor: wt.bg, borderRadius: t.radius.pill, paddingVertical: 3, paddingHorizontal: 9 }}>
                      <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: wt.fg }} />
                      <Txt style={{ color: wt.fg, fontSize: t.size.xs, fontWeight: t.weight.bold as never }}>
                        {item.warrantySource === 'none' ? 'Add warranty date' : WARRANTY_LABEL[item.warrantyStatus]}
                        {item.warrantyExpiry && item.warrantyStatus !== 'expired' ? ` · to ${dateOnly(item.warrantyExpiry)}` : ''}
                        {item.warrantySource === 'derived' ? ' · estimated' : ''}
                      </Txt>
                      <Ionicons name="pencil" size={11} color={wt.fg} />
                    </Pressable>
                    {shutterLine(item) && (
                      <Pressable onPress={item.cameraBody === false ? undefined : () => setShutterFor(item)} accessibilityRole="button" hitSlop={6}
                        accessibilityLabel={`${shutterLine(item)}. Check again with a new photo`}
                        style={{ alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 6 }}>
                        <Ionicons name="aperture-outline" size={13} color={t.colors.textMuted} />
                        <Muted size={t.size.xs}>{shutterLine(item)}</Muted>
                      </Pressable>
                    )}
                  </View>
                </View>
                <CoverRow item={item} onChanged={reload}
                  onQuote={() => setInsuring({ item, what: 'quote' })}
                  onAddPolicy={() => setInsuring({ item, what: 'policy' })}
                  onClaimHelp={() => setInsuring({ item, what: 'claim' })} />
                <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: t.space.x2, marginTop: t.space.x3 }}>
                  <RoundIcon icon="create-outline" label={`Edit details of ${item.modelLabel}`} onPress={() => setWarrantyFor(item)} size={34} />
                  <RoundIcon icon="trash-outline" label={`Remove ${item.modelLabel}`} onPress={() => remove(item)} size={34} />
                </View>
              </Surface>
              </FadeIn>
            )
          }}
        />
      )}

      {adding && (
        <AddModal
          onClose={() => setAdding(false)}
          onAdded={() => { setAdding(false); reload() }}
          onShutter={(it) => { setAdding(false); reload(); setShutterFor(it) }}
        />
      )}
      {insuring?.what === 'quote' && <QuoteSheet item={insuring.item} onClose={() => setInsuring(null)} onDone={() => { setInsuring(null); reload() }} />}
      {insuring?.what === 'policy' && <PolicySheet item={insuring.item} onClose={() => setInsuring(null)} onDone={() => { setInsuring(null); reload() }} />}
      {insuring?.what === 'claim' && <ClaimSheet onClose={() => setInsuring(null)} />}
      {warrantyFor && <DetailsSheet item={warrantyFor} onClose={() => setWarrantyFor(null)} onSaved={() => { setWarrantyFor(null); reload() }}
        onFindFromPhoto={() => { const it = warrantyFor; setWarrantyFor(null); setShutterFor(it) }} />}
      {shutterFor && <ShutterCheckSheet item={shutterFor} onClose={() => { setShutterFor(null); reload() }}
        onSaved={() => { setShutterFor(null); reload() }}
        onTypeIt={() => { const it = shutterFor; setShutterFor(null); setWarrantyFor(it) }}
        onEditSerial={() => { const it = shutterFor; setShutterFor(null); setWarrantyFor(it) }} />}
    </View>
  )
}

/**
 * The empty Vault explains itself and is where gear gets added (TG-304). It replaces the one-time
 * "See what your gear is worth" sheet, which opened over whatever screen the buyer was on.
 */
function VaultEmpty({ onAdd }: { onAdd: () => void }) {
  const t = useTheme()
  const perks: [React.ComponentProps<typeof Ionicons>['name'], string, string][] = [
    ['trending-up-outline', 'See what it is worth', 'From real TrueGlaz sales, updated as prices move.'],
    ['document-lock-outline', 'Never lose a serial or receipt', 'Kept private, only for you.'],
    ['umbrella-outline', 'Insure it in a few taps', 'An agent calls you with a quote.'],
  ]
  return (
    <View style={{ gap: t.space.x4 }}>
      <FadeIn>
        <View style={{ backgroundColor: t.colors.brand, borderRadius: 18, padding: t.space.x5, gap: t.space.x3, overflow: 'hidden' }}>
          <View style={{ position: 'absolute', right: -30, top: -40, width: 160, height: 160, borderRadius: 80, backgroundColor: '#ffffff10' }} />
          <Pop delay={180}>
            <View style={{ width: 52, height: 52, borderRadius: 26, backgroundColor: 'rgba(255,255,255,0.12)', alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name="shield-checkmark-outline" size={27} color={t.colors.cta} />
            </View>
          </Pop>
          <Txt accessibilityRole="header" style={{ color: t.colors.onBrand, fontSize: t.size.xl, fontWeight: t.weight.bold as never }}>Your gear, in one safe place</Txt>
          <Txt style={{ color: t.colors.onBrandMuted, fontSize: t.size.sm, lineHeight: t.size.sm * 1.5 }}>
            Serials, receipts and warranty dates together, with what each piece is worth today.
          </Txt>
          <Button label="Add your first item" variant="cta" onPress={onAdd} />
        </View>
      </FadeIn>
      {perks.map(([icon, title, body], i) => (
        <FadeIn key={title} index={i} delay={300}>
          <View style={{ flexDirection: 'row', gap: t.space.x3, alignItems: 'flex-start' }}>
            <View style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: t.colors.goodSoft, alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name={icon} size={18} color={t.colors.good} />
            </View>
            <View style={{ flex: 1 }}>
              <Txt style={{ color: t.colors.text, fontWeight: t.weight.bold as never }}>{title}</Txt>
              <Muted>{body}</Muted>
            </View>
          </View>
        </FadeIn>
      ))}
    </View>
  )
}

// -- how it was bought -------------------------------------------------------------

type Acquired = 'new' | 'used'
type From = 'authorised_dealer' | 'trueglaz' | 'other'
const FROM_LABEL: Record<From, string> = { authorised_dealer: 'Authorised dealer', trueglaz: 'TrueGlaz', other: 'Somewhere else' }

/**
 * How it was bought (TG-309): new or used, where from and the shop, the shutter count of a body and
 * notes. Shared by Add gear and Edit details. In India a maker's warranty usually needs an
 * authorised dealer's bill, which is why "where from" sits next to the warranty date.
 */
function PurchaseFields({ acquired, setAcquired, from, setFrom, shop, setShop, shutter, setShutter, notes, setNotes, body, onFindFromPhoto, fromPhoto }: {
  acquired: Acquired | null; setAcquired: (v: Acquired | null) => void
  from: From | null; setFrom: (v: From | null) => void
  shop: string; setShop: (v: string) => void
  shutter: string; setShutter: (v: string) => void
  notes: string; setNotes: (v: string) => void
  /** False when the model is known to be a lens: no shutter count to ask for. */
  body: boolean
  /** TG-334: read the count from a photo the camera took. */
  onFindFromPhoto?: () => void
  /** The count on file was read from a photo on this day. */
  fromPhoto?: string | null
}) {
  const t = useTheme()
  const label = (s: string) => <Txt style={{ color: t.colors.textMuted, fontSize: t.size.xs, fontWeight: t.weight.medium as never }}>{s}</Txt>
  return (
    <>
      <View style={{ gap: t.space.x1 }}>
        {label('Bought')}
        <View style={{ flexDirection: 'row', gap: t.space.x2, flexWrap: 'wrap' }}>
          {(['new', 'used'] as const).map((v) => <Chip key={v} label={v === 'new' ? 'New' : 'Used'} on={acquired === v} onPress={() => setAcquired(acquired === v ? null : v)} />)}
        </View>
      </View>
      <View style={{ gap: t.space.x1 }}>
        {label('Bought from')}
        <View style={{ flexDirection: 'row', gap: t.space.x2, flexWrap: 'wrap' }}>
          {(Object.keys(FROM_LABEL) as From[]).map((v) => <Chip key={v} label={FROM_LABEL[v]} on={from === v} onPress={() => setFrom(from === v ? null : v)} />)}
        </View>
      </View>
      {from && from !== 'trueglaz' && <Field label="Shop or seller (optional)" value={shop} onChangeText={setShop} />}
      {body && onFindFromPhoto && (
        <View style={{ gap: t.space.x1 }}>
          {label('Shutter count (camera bodies, optional)')}
          <Pressable onPress={onFindFromPhoto} accessibilityRole="button" accessibilityLabel="Find the shutter count from a photo"
            style={{ flexDirection: 'row', alignItems: 'center', gap: t.space.x2, borderWidth: 1, borderColor: t.colors.accent, borderRadius: t.radius.md, paddingVertical: t.space.x3, paddingHorizontal: t.space.x3, backgroundColor: t.colors.accentSoft }}>
            <Ionicons name="camera-outline" size={18} color={t.colors.accentText} />
            <Txt style={{ color: t.colors.accentText, fontWeight: t.weight.bold as never, flex: 1 }}>Find it from a photo</Txt>
            <Ionicons name="chevron-forward" size={16} color={t.colors.accentText} />
          </Pressable>
        </View>
      )}
      {body && <Field label={onFindFromPhoto ? 'Or type it in' : 'Shutter count (camera bodies, optional)'} keyboardType="number-pad" value={shutter}
        onChangeText={(v) => setShutter(v.replace(/[^0-9]/g, ''))}
        hint={fromPhoto ? `Read from a photo on ${fromPhoto}. Typing a different number replaces it.` : "In the camera's menu or from a shutter-count app. It helps us value a body."} />}
      <Field label="Notes (optional)" value={notes} onChangeText={setNotes} oneParagraph hint="Kept private & sealed, like the serial." />
    </>
  )
}

/** Edit an item already in the vault: warranty date, how it was bought, the bill (TG-308, TG-309). */
function DetailsSheet({ item, onClose, onSaved, onFindFromPhoto }: { item: VaultItem; onClose: () => void; onSaved: () => void; onFindFromPhoto: () => void }) {
  const t = useTheme()
  const [serial, setSerial] = useState(item.serial ?? '')
  const [warranty, setWarranty] = useState(item.warrantySource === 'manual' ? item.warrantyExpiry ?? '' : '')
  const [acquired, setAcquired] = useState<Acquired | null>(item.acquired ?? null)
  const [from, setFrom] = useState<From | null>(item.boughtFrom ?? null)
  const [shop, setShop] = useState(item.boughtFromName ?? '')
  const [shutter, setShutter] = useState(item.shutterCount != null ? String(item.shutterCount) : '')
  const [notes, setNotes] = useState(item.notes ?? '')
  const [bill, setBill] = useState(item.bill ?? null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  async function save() {
    setBusy(true); setErr(null)
    try {
      await api.updateGear(item.id, {
        ...(warranty ? { warrantyExpiry: warranty } : {}),
        ...(acquired ? { acquired } : {}),
        ...(from ? { boughtFrom: from, boughtFromName: from === 'trueglaz' ? '' : shop } : {}),
        ...(shutter ? { shutterCount: Number(shutter) } : {}),
        ...(serial.trim() && serial.trim() !== (item.serial ?? '') ? { serial: serial.trim() } : {}),
        notes,
      })
      onSaved()
    } catch (e) { setErr(e instanceof ApiError ? e.message : 'Could not save that') } finally { setBusy(false) }
  }
  return (
    <Sheet title="Edit details" onClose={onClose}>
      <Muted>{item.modelLabel}</Muted>
      <DateField label="Warranty ends" value={warranty} onChange={setWarranty} minimumDate={item.purchaseDate ?? undefined}
        hint={item.warrantySource === 'derived' && item.warrantyExpiry
          ? `We estimated ${dateOnly(item.warrantyExpiry)} from the purchase date. Add the date on your bill or warranty card to replace it.`
          : 'From your bill or warranty card.'} />
      <Field label="Serial number" placeholder="Kept private & sealed" value={serial} onChangeText={setSerial} />
      <PurchaseFields acquired={acquired} setAcquired={setAcquired} from={from} setFrom={setFrom} shop={shop} setShop={setShop}
        shutter={shutter} setShutter={setShutter} notes={notes} setNotes={setNotes} body={item.cameraBody !== false}
        onFindFromPhoto={item.cameraBody !== false ? onFindFromPhoto : undefined}
        fromPhoto={item.shutterCountSource === 'photo' && item.shutterCountReadAt ? dateOnly(item.shutterCountReadAt) : null} />
      <View style={{ gap: t.space.x1 }}>
        <Txt style={{ color: t.colors.textMuted, fontSize: t.size.xs, fontWeight: t.weight.medium as never }}>Bill</Txt>
        <FilePick itemId={item.id} kind="invoice" doc={bill} onDoc={setBill} />
        <Muted size={t.size.xs}>Private to you. Proof of purchase for a warranty claim, and used for an insurance quote.</Muted>
      </View>
      {err && <Txt style={{ color: t.colors.bad, fontSize: t.size.sm }}>{err}</Txt>}
      <View style={{ flexDirection: 'row', gap: t.space.x2, marginTop: t.space.x2 }}>
        <Button label="Cancel" variant="ghost" onPress={bill?.id !== item.bill?.id ? onSaved : onClose} style={{ flex: 1 }} />
        <Button label="Save" onPress={save} disabled={busy} loading={busy} style={{ flex: 1 }} />
      </View>
    </Sheet>
  )
}

// -- add gear ------------------------------------------------------------------

function AddModal({ onClose, onAdded, onShutter }: { onClose: () => void; onAdded: () => void; onShutter: (item: VaultItem) => void }) {
  const t = useTheme()
  const [q, setQ] = useState('')
  const [results, setResults] = useState<ProductModel[]>([])
  const [model, setModel] = useState<ProductModel | null>(null)
  const [serial, setSerial] = useState('')
  const [cost, setCost] = useState('')
  const [date, setDate] = useState('')
  const [warranty, setWarranty] = useState('')
  const [acquired, setAcquired] = useState<Acquired | null>(null)
  const [from, setFrom] = useState<From | null>(null)
  const [shop, setShop] = useState('')
  const [shutter, setShutter] = useState('')
  const [notes, setNotes] = useState('')
  // After saving: the bill, which needs the item to exist first.
  const [added, setAdded] = useState<VaultItem | null>(null)
  const [bill, setBill] = useState<VaultItem['bill']>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  async function search(text: string) {
    setQ(text); setModel(null)
    if (text.trim().length < 2) { setResults([]); return }
    try { setResults((await api.searchModels(text.trim(), 8)).content) } catch { setResults([]) }
  }

  const costMinor = cost ? Math.round(parseFloat(cost) * 100) : null

  /** With `thenShutter`, the item is saved first (a check needs it to exist), then the photo check opens. */
  async function submit(thenShutter = false) {
    setBusy(true); setErr(null)
    try {
      const it = await api.addGear({
        productModelId: model?.id ?? null,
        modelFreeText: model ? null : q.trim() || null,
        purchaseDate: date.trim() || null,
        // The owner's date, from the bill or warranty card; left empty, we estimate it from the purchase date.
        warrantyExpiry: warranty.trim() || null,
        serial: serial.trim() || null,
        costMinor,
        acquired,
        boughtFrom: from,
        boughtFromName: from && from !== 'trueglaz' ? shop.trim() || null : null,
        shutterCount: shutter ? Number(shutter) : null,
        notes: notes.trim() || null,
      })
      if (thenShutter) onShutter(it)
      else setAdded(it)
    } catch (e) { setErr(e instanceof ApiError ? e.message : 'Could not add that') } finally { setBusy(false) }
  }

  const canSave = (model != null || q.trim().length > 1) && !busy

  // A lens has no shutter count; anything else (a body, or a model we do not know) may.
  const body = !model || (model.lensTypeCode == null && model.focalLengthMinMm == null)

  if (added) return (
    <Sheet title="Added to your vault" onClose={onAdded}>
      <Muted>{added.modelLabel}</Muted>
      <Txt style={{ color: t.colors.text, fontWeight: t.weight.bold as never }}>Add the bill?</Txt>
      <Muted size={t.size.xs}>Private to you. Proof of purchase for a warranty claim, and used for an insurance quote. You can add it later from Edit details.</Muted>
      <FilePick itemId={added.id} kind="invoice" doc={bill ?? null} onDoc={setBill} />
      <Button label={bill ? 'Done' : 'Skip for now'} variant={bill ? 'cta' : 'ghost'} onPress={onAdded} style={{ marginTop: t.space.x2 }} />
    </Sheet>
  )

  return (
    <Sheet title="Add gear" onClose={onClose}>
      <Field label="Model" placeholder="Search the catalogue, or type what it is"
        value={model ? model.name : q} onChangeText={search} autoFocus />
      {!model && results.length > 0 && (
        <View style={{ borderWidth: 1, borderColor: t.colors.border, borderRadius: t.radius.md, overflow: 'hidden' }}>
          {results.map((m) => (
            <Pressable accessibilityRole="button" key={m.id} onPress={() => { setModel(m); setResults([]) }}
              style={{ paddingVertical: t.space.x3, paddingHorizontal: t.space.x3, borderBottomWidth: 1, borderBottomColor: t.colors.border }}>
              <Txt style={{ color: t.colors.text, fontSize: t.size.sm }}>{m.name}</Txt>
            </Pressable>
          ))}
        </View>
      )}
      <Field label="Serial number" placeholder="Kept private & sealed" value={serial} onChangeText={setSerial} />
      <Field label="What you paid (₹)" placeholder="e.g. 130000" keyboardType="numeric" value={cost} onChangeText={setCost} />
      <DateField label="Purchase date" value={date} onChange={setDate} maximumDate={todayIso()} optional />
      <DateField label="Warranty ends" value={warranty} onChange={setWarranty} minimumDate={date || undefined} optional
        hint="From your bill or warranty card. Leave it empty and we’ll estimate it from the purchase date." />
      <PurchaseFields acquired={acquired} setAcquired={setAcquired} from={from} setFrom={setFrom} shop={shop} setShop={setShop}
        shutter={shutter} setShutter={setShutter} notes={notes} setNotes={setNotes} body={body}
        onFindFromPhoto={canSave && !shutter ? () => submit(true) : undefined} />
      <Muted size={t.size.xs}>We’ll estimate its value from our market.</Muted>
      {err && <Txt style={{ color: t.colors.bad, fontSize: t.size.sm }}>{err}</Txt>}
      <View style={{ flexDirection: 'row', gap: t.space.x2, marginTop: t.space.x2 }}>
        <Button label="Cancel" variant="ghost" onPress={onClose} style={{ flex: 1 }} />
        <Button label={busy ? 'Adding…' : 'Add to vault'} onPress={() => submit()} disabled={!canSave} loading={busy} style={{ flex: 1 }} />
      </View>
    </Sheet>
  )
}

// -- bits ----------------------------------------------------------------------

/** "2 insured", "1 insured · 1 in progress", or "1 insurance request in progress". */
function coverNote(insured: number, open: number): string {
  if (open === 0) return `${insured} insured`
  if (insured > 0) return `${insured} insured · ${open} in progress`
  return `${open} insurance ${open === 1 ? 'request' : 'requests'} in progress`
}

/**
 * When an item's insurance moved on since this phone last showed it (quote in,
 * policy checked, insured), a small "Updated" chip pops in on the card, once.
 */
function CoverChange({ id, item }: { id: string; item: VaultItem }) {
  const t = useTheme()
  const now = item.policy ? 'insured' : item.insuranceRequest?.status ?? 'none'
  const moved = useStatusChange(`vault:${id}`, statusKey(now), 'commit')
  if (!moved.changed) return null
  const label = now === 'insured' ? 'Now insured' : now === 'quote_shared' ? 'Quote is in' : 'Insurance updated'
  return (
    <Pop delay={500} style={{ alignSelf: 'flex-start', marginBottom: 10 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: now === 'insured' ? t.colors.goodSoft : t.colors.accentSoft, borderRadius: t.radius.pill, paddingVertical: 3, paddingHorizontal: 9 }}>
        <Ionicons name="sparkles" size={11} color={now === 'insured' ? t.colors.good : t.colors.accent} />
        <Txt style={{ color: now === 'insured' ? t.colors.good : t.colors.accentText, fontSize: 11, fontWeight: t.weight.bold as never }}>{label}</Txt>
      </View>
    </Pop>
  )
}
