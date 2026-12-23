import { uploadPhoto } from '../media/uploadPhoto'
import { FormScroll } from '../components/FormScroll'
import { useEffect, useMemo, useState } from 'react'
import { Image, Pressable, ScrollView, View } from 'react-native'
import type * as ImagePicker from 'expo-image-picker'
import { pickPhotos, type PhotoSource } from '../media/pickPhotos'
import { PhotoTile, type UploadStatus } from '../components/PhotoUpload'
import {
  api, courierName, dateOnly, dateTime, gradeText, HAPPY_PATH, money, istDay, OFF_PATH_TERMINALS, parcelWeightProblem, saleChip, saleSteps, STATE_LABELS, useApi, useCounterOffer,
  type Address, type ItemSale, type ItemStateTransition, type PriceCutView, type SaleAction, type SellerApprovalView, type ShipmentLeg,
} from '@trueglaz/core'
import { Txt } from '../components/Txt'
import { useTheme } from '../theme/ThemeContext'
import { type TrackState, type TrackStep } from '../components/StatusTracker'
import { ProgressSection } from '../components/StatusViews'
import { Button, Field } from '../components/form'
import { DateField } from '../components/DateField'
import { todayIso } from '../components/dateField.shared'
import { Badge, Card, Muted, SectionTitle } from '../components/ui'
import { LoadError, SkeletonDetail } from '../components/States'
import { sizedUri, useModelImages } from '../components/ModelImage'
import { DetailHeader, RefCard, StickyFooter, SummaryCard } from '../components/DetailParts'
import { OrderHistory, type HistoryEntry } from '../components/LineHistoryList'
import { GearArt } from '../components/kit'
import { SellBlockCard } from '../components/SellBlockCard'
import Ionicons from '@expo/vector-icons/Ionicons'
import { confirm } from '../components/Confirm'
import { PriceCutSheet } from '../components/PriceCutSheet'

/** Where a seller can still call it off (TG-139), and how. */
const WITHDRAW_BOX = ['SUBMITTED', 'PRE_APPROVED']
const WITHDRAW_LISTED = ['LISTED', 'UNSOLD_REVIEW']

export function SellerItemScreen({ route, navigation }: { route: any; navigation: any }) {
  const t = useTheme()
  const pictures = useModelImages()
  const id: string = route.params.id
  const item = useApi(() => api.item(id), [id])
  const approvals = useApi(() => api.myApprovals(), [])
  const models = useApi(() => api.models(), [])
  const brands = useApi(() => api.brands(), [])
  const categories = useApi(() => api.categories(), [])
  const photos = useApi(() => api.itemMedia(id), [id])
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [cutOpen, setCutOpen] = useState(false)
  // TG-375: the price buyers see and when it can be lowered next; the answer to a cut just made.
  const st = item.data?.item.currentState
  const cutInfo = useApi(() => (st === 'LISTED' ? api.priceCut(id) : Promise.resolve(null)), [id, st])
  const [cutDone, setCutDone] = useState<PriceCutView | null>(null)
  // TG-376: on its way home, the courier leg and where it is going.
  const legs = useApi(() => (st === 'RETURN_TO_SELLER' || st === 'RETURNED' ? api.itemShipments(id) : Promise.resolve([] as ShipmentLeg[])), [id, st])
  const addresses = useApi(() => (st === 'RETURN_TO_SELLER' ? api.myAddresses() : Promise.resolve([] as Address[])), [st])
  
  // TG-411: an unsent draft says why it cannot be sent before they press the button.
  const check = useApi(() => (st === 'DRAFT' ? api.startCheck() : Promise.resolve({ block: null })), [st])
  const block = check.data?.block

  // Back from Edit: read the draft again.
  useEffect(() => navigation.addListener('focus', () => { item.reload(); photos.reload(); check.reload() }), [navigation]) // eslint-disable-line react-hooks/exhaustive-deps

  const track = useMemo(
    () => (item.data ? sellerTrack(item.data.history, item.data.item.currentState, item.data.sale, (kind) => {
      // Where a held payout gets fixed: the same screens the Sell tab sends people to.
      navigation.navigate(kind === 'add-pan' ? 'AddPan' : kind === 'payout-account' ? 'PayoutAccount' : 'StartSelling')
    }) : []),
    [item.data, navigation],
  )
  const model = useMemo(
    () => (item.data?.item.productModelId ? models.data?.content.find((m) => m.id === item.data!.item.productModelId) ?? null : null),
    [item.data, models.data],
  )

  const pending = useMemo<SellerApprovalView | null>(
    () => (approvals.data ?? []).find((a) => a.approval.consignmentItemId === id && a.approval.decision === 'pending') ?? null,
    [approvals.data, id],
  )

  if (item.error) return <LoadError error={item.error} what="this item" onRetry={item.reload} onBack={() => navigation.goBack()} backTitle="My item" />
  if (item.loading && !item.data) return <SkeletonDetail title="My item" onBack={() => navigation.goBack()} />
  if (!item.data) return null

  const { item: it, defects, inspections, listings } = item.data
  const reloadAll = () => { item.reload(); approvals.reload() }
  const state = it.currentState
  const isDraft = state === 'DRAFT'
  const title = model?.name ?? it.modelFreeText ?? 'Consigned item'
  const brandName = brands.data?.find((b) => b.id === it.brandId)?.name
  const categoryName = categories.data?.find((c) => c.id === it.categoryId)?.name
  const pic = pictures.byId(it.productModelId)
  const live = listings.find((l) => l.state === 'published')
  const onSaleMinor = cutInfo.data?.currentMinor ?? live?.priceMinor
  const beforeCuts = cutInfo.data?.beforeCutsMinor ?? null
  const nextCut = cutInfo.data?.nextCutAt && new Date(cutInfo.data.nextCutAt) > new Date() ? cutInfo.data.nextCutAt : null
  const homeLeg = [...(legs.data ?? [])].reverse().find((l) => l.direction === 'trueglaz_to_seller')
  const homeAddress = (addresses.data ?? []).find((a) => a.isDefault) ?? addresses.data?.[0]
  const sale = item.data.sale
  const included = [it.hasBill && 'Bill', it.hasBox && 'Box', it.hasAccessories && 'Accessories'].filter(Boolean).join(' · ') || 'None'
  const canWithdraw = WITHDRAW_BOX.includes(state) || WITHDRAW_LISTED.includes(state)
  // TG-191: a withdrawal is stored as "rejected before intake" (or "returning"),
  // so the reason on the last move decides how it reads to the seller.
  const withdrawn = isWithdrawal(item.data.history[item.data.history.length - 1])
  const statusLabel = withdrawn ? 'Withdrawn by you' : state === 'ACCEPTED' || sale?.lineState === 'accepted' ? saleChip(state, sale).label : STATE_LABELS[state] ?? state

  async function run(key: string, fn: () => Promise<unknown>, after?: () => void) {
    setBusy(key); setError(null)
    try { await fn(); after ? after() : reloadAll() }
    catch (e) { setError((e as Error).message) } finally { setBusy(null) }
  }

  const submit = () => run('submit', () => api.submitSubmission(it.submissionId))
  const edit = () => navigation.navigate('NewItem', { editItemId: it.id, submissionId: it.submissionId })
  async function deleteDraft() {
    if (!(await confirm({ title: 'Delete this draft?', message: 'It has not been sent to us. Its details and photos will be removed.', confirmLabel: 'Delete draft', destructive: true }))) return
    run('delete', () => api.withdrawSubmission(it.submissionId), () => navigation.goBack())
  }
  async function withdraw() {
    const listed = WITHDRAW_LISTED.includes(state)
    const ok = await confirm(listed
      ? { title: 'Take it off sale?', message: 'We will stop selling it and send it back to you. This cannot be undone.', confirmLabel: 'Take it off sale', cancelLabel: 'Keep it listed', destructive: true }
      : { title: 'Withdraw this item?', message: state === 'PRE_APPROVED' ? 'We will cancel the shipping label. Do not post it.' : 'We will stop reviewing it. You can send it again later.', confirmLabel: 'Withdraw', cancelLabel: 'Keep it', destructive: true })
    if (!ok) return
    run('withdraw', () => (listed ? api.withdrawItem(it.id) : api.withdrawSubmission(it.submissionId)))
  }

  const summary = (
    <SummaryCard
      label="Item summary"
      things={[{
        key: it.id,
        image: pic ? sizedUri(pic, 200) : null,
        title,
        chips: [
          ...(it.assignedGradeCode ? [{ label: `Graded ${gradeText(it.assignedGradeCode)}`, tone: 'good' as const }] : []),
          { label: `You said ${gradeText(it.declaredGradeCode)}`, tone: 'neutral' as const },
          { label: statusLabel, tone: withdrawn ? 'neutral' as const : 'accent' as const },
        ],
        sub: [brandName, categoryName].filter(Boolean).join(' · ') || undefined,
        // TG-375: on sale, the price buyers see leads; the asking price is the seller's own record.
        price: money(live && onSaleMinor != null ? onSaleMinor : it.askingAmountMinor),
      }]}
      rows={[
        ...(live && onSaleMinor != null ? [{ label: 'On sale at', value: money(onSaleMinor), tone: 'good' as const }] : []),
        ...(live && beforeCuts != null ? [{ label: 'Lowered from', value: money(beforeCuts) }] : []),
        { label: live ? 'Your asking price' : 'Asking price', value: money(it.askingAmountMinor) },
        { label: 'Lowest you’d take', value: it.floorAmountMinor != null ? money(it.floorAmountMinor) : '—' },
        ...(pending ? [{ label: 'You’d receive', value: money(pending.expectedNetMinor), tone: 'good' as const }] : []),
        ...(sale?.payout ? [{ label: sale.payout.state === 'paid' ? 'Paid to you' : 'Your payout', value: money(sale.payout.netMinor), tone: 'good' as const }] : []),
        ...(sale?.payout?.state === 'paid' && sale.payout.transferRef ? [{ label: 'Transfer reference', value: sale.payout.transferRef }] : []),
        { label: 'Serial number', value: it.serialNumber ? `••${it.serialNumber.slice(-4)}` : '—' },
        { label: 'Under warranty', value: it.underWarranty ? 'Yes' : 'No' },
        { label: 'Included', value: included },
      ]}
    />
  )

  const photoStrip = (photos.data?.length ?? 0) > 0 && (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: t.space.x2 }}>
      {photos.data!.map((m) => (
        <Image key={m.id} source={{ uri: sizedUri(m, 200) }} style={{ width: 84, height: 84, borderRadius: 12, backgroundColor: t.colors.bgSunken }} resizeMode="cover" />
      ))}
    </ScrollView>
  )

  // On an unsent item each photo can still be taken off (TG-395).
  const removePhoto = async (mediaId: string) => {
    if (!(await confirm({ title: 'Remove this photo?', message: 'It comes off this item. The rest of the item stays as it is.', confirmLabel: 'Remove', destructive: true }))) return
    setBusy('photo'); setError(null)
    try { await api.removeSubmissionPhoto(id, mediaId); photos.reload() }
    catch (e) { setError((e as Error).message) } finally { setBusy(null) }
  }
  const draftPhotos = (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: t.space.x2 }}>
      {(photos.data ?? []).map((m, i) => (
        <PhotoTile key={m.id} uri={sizedUri(m, 200)} removeLabel={`Remove photo ${i + 1}`} onRemove={busy ? undefined : () => removePhoto(m.id)} />
      ))}
    </View>
  )

  if (isDraft) {
    const photoCount = photos.data?.length ?? 0
    return (
      <View style={{ flex: 1, backgroundColor: t.colors.bg }}>
        <DetailHeader title="Review & submit" onBack={() => navigation.goBack()} />
        <FormScroll contentContainerStyle={{ padding: t.space.x4, paddingTop: t.space.x2, gap: t.space.x4, paddingBottom: t.space.x6 }}>
          {/* TG-190: a review page a seller can trust before they send it. */}
          <View style={{ backgroundColor: t.colors.bgRaised, borderWidth: 1, borderColor: t.colors.border, borderRadius: 16, padding: t.space.x4, gap: t.space.x3 }}>
            <Txt style={{ color: t.colors.textMuted, fontSize: t.size.xs, fontWeight: t.weight.bold as never, letterSpacing: 0.6 }}>STEP 2 OF 2 · CHECK AND SUBMIT</Txt>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: t.space.x3 }}>
              <GearArt uri={pic ? sizedUri(pic, 200) : (photos.data?.[0] ? sizedUri(photos.data[0], 200) : null)} width={72} height={72} radius={14} icon={30}
                lens={/\d+mm\b|f\/\d/i.test(title)} />
              <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
                <Txt numberOfLines={2} style={{ color: t.colors.text, fontSize: t.size.lg, fontWeight: t.weight.bold as never }}>{title}</Txt>
                <Muted size={t.size.sm}>{[brandName, categoryName].filter(Boolean).join(' · ')}</Muted>
                <View style={{ alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: t.colors.warnSoft, borderRadius: t.radius.pill, paddingVertical: 3, paddingHorizontal: 10 }}>
                  <Ionicons name="create-outline" size={12} color={t.colors.warn} />
                  <Txt style={{ color: t.colors.warn, fontSize: t.size.xs, fontWeight: t.weight.bold as never }}>Draft · not sent yet</Txt>
                </View>
              </View>
            </View>
          </View>

          {block && <SellBlockCard block={block} navigation={navigation} />}

          {photoCount === 0 && (
            <View style={{ flexDirection: 'row', gap: t.space.x3, alignItems: 'flex-start', backgroundColor: t.colors.warnSoft, borderRadius: 14, padding: t.space.x3 }}>
              <Ionicons name="camera-outline" size={20} color={t.colors.warn} />
              <View style={{ flex: 1, gap: 4 }}>
                <Txt style={{ color: t.colors.text, fontWeight: t.weight.bold as never }}>No photos yet</Txt>
                <Txt style={{ color: t.colors.text, fontSize: t.size.sm }}>Items with clear photos are reviewed faster. Add a few before you submit.</Txt>
                <Pressable onPress={edit} accessibilityRole="button" hitSlop={8}>
                  <Txt style={{ color: t.colors.accentText, fontSize: t.size.sm, fontWeight: t.weight.bold as never, textDecorationLine: 'underline' }}>Add photos</Txt>
                </Pressable>
              </View>
            </View>
          )}

          <ReviewSection title="Item details" onEdit={edit}>
            <ReviewRow label="Type" value={categoryName ?? '—'} />
            <ReviewRow label="Brand" value={brandName ?? '—'} />
            <ReviewRow label="Model" value={title} />
            <ReviewRow label="Serial number" value={it.serialNumber ?? '—'} mono />
            <ReviewRow label="Condition you think it is" value={gradeText(it.declaredGradeCode)} last />
          </ReviewSection>

          <ReviewSection title="Description" onEdit={edit}>
            <Txt style={{ color: t.colors.text, fontSize: t.size.sm, lineHeight: 20 }}>{it.description || '—'}</Txt>
            <View style={{ height: 1, backgroundColor: t.colors.border, marginVertical: t.space.x2 }} />
            <Txt style={{ color: t.colors.textMuted, fontSize: t.size.xs, fontWeight: t.weight.bold as never, letterSpacing: 0.4 }}>WHY YOU’RE SELLING</Txt>
            <Txt style={{ color: t.colors.text, fontSize: t.size.sm, lineHeight: 20 }}>{it.reasonToSell || '—'}</Txt>
          </ReviewSection>

          <ReviewSection title={`Photos · ${photoCount}`} onEdit={edit}>
            {photoCount > 0 ? draftPhotos : <Muted size={t.size.sm}>None added.</Muted>}
          </ReviewSection>

          <ReviewSection title="Price" onEdit={edit}>
            <ReviewRow label="Asking price" value={money(it.askingAmountMinor)} strong />
            <ReviewRow label="Lowest you’d take" value={it.floorAmountMinor != null ? money(it.floorAmountMinor) : '—'} last />
            <Muted size={t.size.xs}>We confirm the final price after inspection. You approve it before anything is listed.</Muted>
          </ReviewSection>

          <ReviewSection title="What’s included" onEdit={edit}>
            {([['Under warranty', !!it.underWarranty], ['Original bill', it.hasBill], ['Original box', it.hasBox], ['Accessories', it.hasAccessories]] as [string, boolean][]).map(([k, on], i, all) => (
              <View key={k} style={{ flexDirection: 'row', alignItems: 'center', gap: t.space.x2, paddingVertical: 8, borderBottomWidth: i === all.length - 1 ? 0 : 1, borderBottomColor: t.colors.border }}>
                <Ionicons name={on ? 'checkmark-circle' : 'remove-circle-outline'} size={18} color={on ? t.colors.good : t.colors.textMuted} />
                <Txt style={{ flex: 1, color: on ? t.colors.text : t.colors.textMuted }}>{k}</Txt>
                <Txt style={{ color: on ? t.colors.good : t.colors.textMuted, fontSize: t.size.xs, fontWeight: t.weight.bold as never }}>{on ? 'Included' : 'Not included'}</Txt>
              </View>
            ))}
          </ReviewSection>

          <View style={{ backgroundColor: t.colors.bgSunken, borderRadius: 16, padding: t.space.x4, gap: t.space.x3 }}>
            <Txt style={{ color: t.colors.textMuted, fontSize: t.size.xs, fontWeight: t.weight.bold as never, letterSpacing: 0.6 }}>WHAT HAPPENS NEXT</Txt>
            {[
              ['We review it', 'Usually within a working day. We tell you as soon as it is approved.'],
              ['You send it to us', 'Hand it to a courier and record it here, or use the TrueGlaz courier.'],
              ['We inspect, grade and list it', 'You approve the price first. You are paid once the buyer keeps it.'],
            ].map(([h, d], i) => (
              <View key={h} style={{ flexDirection: 'row', gap: t.space.x3 }}>
                <View style={{ width: 26, height: 26, borderRadius: 13, backgroundColor: t.colors.brand, alignItems: 'center', justifyContent: 'center' }}>
                  <Txt style={{ color: t.colors.onBrand, fontSize: t.size.xs, fontWeight: t.weight.bold as never }}>{i + 1}</Txt>
                </View>
                <View style={{ flex: 1 }}>
                  <Txt style={{ color: t.colors.text, fontWeight: t.weight.bold as never }}>{h}</Txt>
                  <Muted size={t.size.xs}>{d}</Muted>
                </View>
              </View>
            ))}
          </View>

          <Muted size={t.size.xs} style={{ textAlign: 'center' }}>Item ID {it.internalSku} · started {dateOnly(it.createdAt)}</Muted>
          {error && <Txt style={{ color: t.colors.bad, fontSize: t.size.sm }}>{error}</Txt>}
        </FormScroll>

        {/* Delete is the secondary button, not red text (TG-190); it still asks first. */}
        <StickyFooter>
          <Button label={busy === 'delete' ? 'Deleting…' : 'Delete draft'} variant="ghost" onPress={deleteDraft} disabled={!!busy} style={{ flex: 1 }} />
          <Button label="Submit for review" variant="cta" onPress={submit} loading={busy === 'submit'} disabled={!!busy || !!block} style={{ flex: 2 }} />
        </StickyFooter>
      </View>
    )
  }

  const history = itemHistory(item.data.history)
  return (
    <View style={{ flex: 1, backgroundColor: t.colors.bg }}>
      <DetailHeader title="My item" onBack={() => navigation.goBack()} />
      <FormScroll contentContainerStyle={{ padding: t.space.x4, paddingTop: t.space.x2, gap: t.space.x4, paddingBottom: t.space.x6 }}>
        {/* Laid out like Order details (TG-184): the ID and last change first; no
            "Where your item is" card, the Item status tracker below says it. */}
        <RefCard label="Item ID" code={it.internalSku} updatedAt={history[0]?.at ?? it.createdAt} since={{ label: 'Added', at: it.createdAt }} />

        {state === 'PRE_APPROVED' && <ShipToUs submissionId={it.submissionId} itemId={it.id} onDone={reloadAll} />}
        {pending && <PriceDecision navigation={navigation} a={pending} onDone={reloadAll} />}
        {cutDone && (
          <Notice tone="good" icon="checkmark-circle" title={`Price lowered to ${money(cutDone.currentMinor)}`}
            body={`Buyers see the new price now, and anyone who saved this item has been told. You would receive ${money(cutDone.currentNetMinor)} if it sells at this price.${cutDone.nextCutAt ? ` You can lower it again after ${dateTime(cutDone.nextCutAt)}.` : ''}`} />
        )}
        {!cutDone && nextCut && state === 'LISTED' && (
          <Notice tone="good" icon="pricetag-outline" title={onSaleMinor != null ? `On sale at ${money(onSaleMinor)}` : "Price lowered"} body={`You can lower the price again after ${dateTime(nextCut)}.`} />
        )}
        {state === 'RETURN_TO_SELLER' && (homeLeg && homeLeg.state !== 'delivered' ? (
          <Notice tone="warn" icon="arrow-undo-outline" title="On its way back to you"
            body={`${courierName(homeLeg.courierCode)} · tracking ${homeLeg.trackingNumber ?? '—'}${homeLeg.dispatchedAt ? ` · sent ${dateOnly(homeLeg.dispatchedAt)}` : ''}.${homeAddress ? ` To ${homeAddress.recipientName}, ${homeAddress.city} ${homeAddress.pincode}.` : ''}${homeLeg.insuredValueMinor != null ? ` Insured at ${money(homeLeg.insuredValueMinor)} until it is delivered.` : ''}${homeLeg.notes ? ` ${homeLeg.notes.trim()}${/[.!?…”"]$/.test(homeLeg.notes.trim()) ? '' : '.'}` : ''}`} />
        ) : (
          <Notice tone="warn" icon="arrow-undo-outline" title="Coming back to you. We are packing it now."
            body={`${homeAddress ? `It goes to ${homeAddress.recipientName}, ${[homeAddress.line1, homeAddress.city].filter(Boolean).join(', ')} ${homeAddress.pincode}. ` : 'Add an address under Profile so we know where to send it. '}We will send you the courier and tracking number as soon as it leaves us.`} />
        ))}
        {state === 'RETURNED' && homeLeg?.state === 'delivered' && (
          <Notice tone="good" icon="checkmark-circle" title="Back with you"
            body={`Delivered${homeLeg.deliveredAt ? ` ${dateOnly(homeLeg.deliveredAt)}` : ''} by ${courierName(homeLeg.courierCode)}.`} />
        )}

        <ProgressSection steps={track} label="ITEM STATUS" />

        {summary}
        {photoStrip && (
          <View style={{ gap: t.space.x2 }}>
            <Txt style={{ color: t.colors.textMuted, fontSize: t.size.xs, fontWeight: t.weight.bold as never, letterSpacing: 0.6 }}>YOUR PHOTOS · {photos.data!.length}</Txt>
            {photoStrip}
          </View>
        )}

        {inspections.length > 0 && (
          <Card style={{ gap: t.space.x3 }}>
            <SectionTitle>Inspection</SectionTitle>
            {inspections.map((r) => (
              <View key={r.id} style={{ gap: t.space.x2 }}>
                <View style={{ flexDirection: 'row', gap: t.space.x2, flexWrap: 'wrap' }}>
                  <Badge label={r.purpose} />
                  <Badge label={`QC ${r.qcState}`} tone={r.qcState === 'confirmed' ? 'good' : r.qcState === 'overridden' ? 'warn' : 'neutral'} />
                  {r.finalGradeCode && <Badge label={`Grade ${gradeText(r.finalGradeCode)}`} tone="accent" />}
                </View>
                <Muted size={t.size.xs}>Submitted {dateTime(r.submittedAt)}{r.qcAt ? ` · QC ${dateTime(r.qcAt)}` : ''}</Muted>
              </View>
            ))}
          </Card>
        )}

        {defects.length > 0 && (
          <Card style={{ gap: t.space.x3 }}>
            <SectionTitle>What we disclosed</SectionTitle>
            {defects.map((d) => (
              <View key={d.id} style={{ backgroundColor: t.colors.bgSunken, borderRadius: t.radius.md, padding: t.space.x3, gap: 4 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                  <Txt style={{ color: t.colors.text, fontWeight: t.weight.bold as never }}>{d.title}</Txt>
                  <Badge label={d.severity} tone={d.severity === 'optical' ? 'bad' : d.severity === 'functional' ? 'warn' : 'neutral'} />
                </View>
                <Muted size={t.size.xs}>{d.descriptionPublic}</Muted>
              </View>
            ))}
          </Card>
        )}

        <OrderHistory entries={history} />
        {error && <Txt style={{ color: t.colors.bad, fontSize: t.size.sm }}>{error}</Txt>}
      </FormScroll>

      {canWithdraw ? (
        <StickyFooter>
          {state === 'LISTED' && live && (
            <Button label="Lower the price" onPress={() => setCutOpen(true)} disabled={!!busy || !!nextCut} style={{ flex: 1 }} />
          )}
          <Button label={WITHDRAW_LISTED.includes(state) ? 'Take it off sale' : 'Withdraw item'} variant={state === 'LISTED' && live ? 'ghost' : 'danger'}
            onPress={withdraw} loading={busy === 'withdraw'} disabled={!!busy} style={{ flex: 1 }} />
        </StickyFooter>
      ) : null}
      {state === 'LISTED' && live && (
        <PriceCutSheet itemId={id} title={title} visible={cutOpen} onClose={() => setCutOpen(false)}
          onDone={(v) => { setCutOpen(false); setCutDone(v); cutInfo.reload(); item.reload() }} />
      )}
    </View>
  )
}

/** TG-375/376: an outcome or what happens next, at the top of the item. */
function Notice({ tone, icon, title, body }: { tone: 'good' | 'warn'; icon: React.ComponentProps<typeof Ionicons>['name']; title: string; body: string }) {
  const t = useTheme()
  const fg = tone === 'good' ? t.colors.good : t.colors.warn
  return (
    <View accessibilityRole="summary" style={{ flexDirection: 'row', gap: t.space.x3, alignItems: 'flex-start', backgroundColor: tone === 'good' ? t.colors.goodSoft : t.colors.warnSoft, borderRadius: 14, padding: t.space.x3 }}>
      <Ionicons name={icon} size={20} color={fg} />
      <View style={{ flex: 1, gap: 4 }}>
        <Txt style={{ color: t.colors.text, fontWeight: t.weight.bold as never }}>{title}</Txt>
        <Txt style={{ color: t.colors.text, fontSize: t.size.sm, lineHeight: 20 }}>{body}</Txt>
      </View>
    </View>
  )
}

/** One part of the review page, with its own way back into the form. */
function ReviewSection({ title, onEdit, children }: { title: string; onEdit: () => void; children: React.ReactNode }) {
  const t = useTheme()
  return (
    <View style={{ backgroundColor: t.colors.bgRaised, borderWidth: 1, borderColor: t.colors.border, borderRadius: 16, padding: t.space.x4, gap: t.space.x2 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 2 }}>
        <Txt accessibilityRole="header" style={{ color: t.colors.text, fontSize: t.size.md, fontWeight: t.weight.bold as never }}>{title}</Txt>
        <Pressable onPress={onEdit} accessibilityRole="button" accessibilityLabel={`Edit ${title.split(' · ')[0].toLowerCase()}`} hitSlop={10}
          style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
          <Ionicons name="create-outline" size={15} color={t.colors.accentText} />
          <Txt style={{ color: t.colors.accentText, fontSize: t.size.sm, fontWeight: t.weight.bold as never }}>Edit</Txt>
        </Pressable>
      </View>
      {children}
    </View>
  )
}

function ReviewRow({ label, value, mono, strong, last }: { label: string; value: string; mono?: boolean; strong?: boolean; last?: boolean }) {
  const t = useTheme()
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: t.space.x3, paddingVertical: 8, borderBottomWidth: last ? 0 : 1, borderBottomColor: t.colors.border }}>
      <Txt style={{ color: t.colors.textMuted, fontSize: t.size.sm, flexShrink: 1 }}>{label}</Txt>
      <Txt style={{ color: t.colors.text, fontSize: strong ? t.size.md : t.size.sm, fontWeight: (strong ? t.weight.bold : t.weight.medium) as never,
        fontFamily: mono ? t.font.mono : undefined, textAlign: 'right', flexShrink: 1 }}>{value}</Txt>
    </View>
  )
}

/** Was the item's last move the seller calling it off (TG-191)? */
export const isWithdrawal = (h: ItemStateTransition | undefined) => h?.reasonCode === 'seller_withdrawal'

type IconName = React.ComponentProps<typeof Ionicons>['name']
const STATE_ICON: Record<string, IconName> = {
  DRAFT: 'create-outline', SUBMITTED: 'paper-plane-outline', PRE_APPROVED: 'checkmark-circle-outline', IN_TRANSIT_INBOUND: 'car-outline',
  RECEIVED: 'archive-outline', AWAITING_INSPECTION: 'hourglass-outline', IN_INSPECTION: 'search-outline', GRADED: 'ribbon-outline',
  PRICE_PROPOSED: 'pricetag-outline', AWAITING_SELLER_APPROVAL: 'hand-left-outline', LISTED: 'storefront-outline', RESERVED: 'time-outline',
  SOLD: 'cash-outline', DISPATCHED: 'car-outline', DELIVERED: 'cube-outline', ACCEPTED: 'checkmark-done-outline',
  REJECTED_PRE_INTAKE: 'close-circle-outline', INSPECTION_FAILED: 'close-circle-outline', QUARANTINED: 'alert-circle-outline',
  SELLER_DECLINED: 'thumbs-down-outline', RETURN_REQUESTED: 'return-down-back-outline', RETURN_TO_SELLER: 'return-down-back-outline',
  RETURN_IN_TRANSIT: 'car-outline', RETURN_RECEIVED: 'archive-outline', RETURNED: 'home-outline', UNSOLD_REVIEW: 'help-circle-outline', ARCHIVED: 'archive-outline',
}
const GOOD = new Set(['PRE_APPROVED', 'GRADED', 'LISTED', 'SOLD', 'DELIVERED', 'ACCEPTED'])
const BAD = new Set(['REJECTED_PRE_INTAKE', 'INSPECTION_FAILED', 'QUARANTINED'])

/** The item's moves as history entries, newest first, in the seller's words (TG-184, TG-191). */
function itemHistory(history: ItemStateTransition[]): HistoryEntry[] {
  return [...history]
    .sort((a, b) => new Date(b.occurredAt).getTime() - new Date(a.occurredAt).getTime())
    .map((h) => {
      const withdrawal = isWithdrawal(h)
      const title = withdrawal
        ? (h.toState === 'RETURN_TO_SELLER' ? 'You took it off sale' : 'You withdrew it')
        : h.toState === 'DRAFT' ? 'Draft started' : STATE_LABELS[h.toState] ?? h.toState
      return {
        at: h.occurredAt, title, note: h.note, kind: h.toState,
        icon: withdrawal ? 'arrow-undo-outline' : STATE_ICON[h.toState],
        tone: withdrawal ? 'plain' : BAD.has(h.toState) ? 'bad' : GOOD.has(h.toState) ? 'good' : 'plain',
      }
    })
}

type Arranged = 'third_party' | 'trueglaz'

function ShipToUs({ submissionId, itemId, onDone }: { submissionId: string; itemId: string; onDone: () => void }) {
  const t = useTheme()
  // Today in India, not in UTC: before 5:30 am the UTC date is still yesterday.
  const today = todayIso()
  // Nor before the day we approved it, when the label was issued (TG-392).
  const box = useApi(() => api.submission(submissionId), [submissionId])
  const approvedOn = box.data?.submission.preApprovedAt ? istDay(box.data.submission.preApprovedAt) : undefined
  const [arrangedBy, setArrangedBy] = useState<Arranged>('third_party')
  const [courierName, setCourierName] = useState('')
  const [consignmentId, setConsignmentId] = useState('')
  const [shippedDate, setShippedDate] = useState(today)
  const [weightKg, setWeightKg] = useState('')
  const [photo, setPhoto] = useState<ImagePicker.ImagePickerAsset | null>(null)
  const [photoStatus, setPhotoStatus] = useState<UploadStatus | undefined>(undefined)
  const [boxW, setBoxW] = useState(0)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Camera or library (TG-187): a parcel is usually photographed there and then.
  const pickPhoto = async (source: PhotoSource) => {
    const got = await pickPhotos(source)
    if (got.error) { setError(got.error); return }
    if (got.assets[0]) { setPhoto(got.assets[0]); setPhotoStatus(undefined) }
  }

  const submit = async () => {
    if (arrangedBy === 'third_party') {
      if (!courierName.trim()) { setError('Which courier did you use?'); return }
      if (!consignmentId.trim()) { setError('Enter the consignment / tracking id.'); return }
    }
    const heavy = parcelWeightProblem(weightKg)
    if (heavy) { setError(heavy); return }
    if (!photo) { setError('A photo of the handed-over parcel is required.'); return }
    setError(null); setBusy(true)
    try {
      // Attach the optional package photo to the item before marking shipped,
      // so a failed upload does not leave the parcel "shipped" without it.
      if (photo && photoStatus?.phase !== 'done') {
        setPhotoStatus({ phase: 'uploading', progress: 0 })
        try {
          await uploadPhoto(photo, { ownerType: 'item', ownerId: itemId, role: 'seller_submission' }, (f) => setPhotoStatus({ phase: 'uploading', progress: f }))
          setPhotoStatus({ phase: 'done', progress: 1 })
        } catch (e) { setPhotoStatus({ phase: 'failed', progress: 0 }); throw e }
      }
      await api.shipSubmission(submissionId, {
        arrangedBy,
        courierName: arrangedBy === 'third_party' ? courierName.trim() : null,
        consignmentId: arrangedBy === 'third_party' ? consignmentId.trim() : null,
        shippedDate: shippedDate || null,
        weightGrams: weightKg ? Math.round(Number(weightKg) * 1000) : null,
      })
      onDone()
    } catch (e) { setError((e as Error).message) } finally { setBusy(false) }
  }

  return (
    <Card style={{ borderColor: t.colors.accent, gap: t.space.x3 }}>
      <SectionTitle>Ship it to us</SectionTitle>
      <Muted>You're pre-approved. Hand the parcel to a courier, then record it here so we know it's on the way.</Muted>

      <View style={{ flexDirection: 'row', gap: t.space.x2 }}>
        {([['third_party', 'Courier by third party'], ['trueglaz', 'Courier by TrueGlaz']] as [Arranged, string][]).map(([v, label]) => {
          const on = arrangedBy === v
          return (
            <Pressable accessibilityRole="radio" accessibilityState={{ checked: !!on }} key={v} onPress={() => { setArrangedBy(v); setError(null) }}
              style={{ flex: 1, alignItems: 'center', paddingVertical: t.space.x2, borderRadius: t.radius.pill, borderWidth: 1, backgroundColor: on ? t.colors.accentSoft : t.colors.bg, borderColor: on ? t.colors.accent : t.colors.border }}>
              <Txt style={{ color: on ? t.colors.accentText : t.colors.text, fontSize: t.size.sm, fontWeight: (on ? t.weight.bold : t.weight.normal) as never, textAlign: 'center' }}>{label}</Txt>
            </Pressable>
          )
        })}
      </View>

      {arrangedBy === 'third_party' ? (
        <>
          <Field label="Courier vendor" value={courierName} maxLength={80} onChangeText={setCourierName} placeholder="e.g. Blue Dart, DTDC" />
          <Field label="Consignment id" value={consignmentId} maxLength={80} onChangeText={setConsignmentId} placeholder="Tracking number from the courier" autoCapitalize="characters" />
          <DateField label="Date of shipment" value={shippedDate} onChange={setShippedDate} minimumDate={approvedOn} maximumDate={today} optional />
        </>
      ) : (
        <Muted size={t.size.xs}>TrueGlaz's courier collects using the label we sent you. We'll mark it on its way.</Muted>
      )}

      <Field label="Package weight in kg (optional)" value={weightKg} onChangeText={setWeightKg} keyboardType="decimal-pad" />

      <View style={{ gap: t.space.x2 }}>
        <Txt style={{ color: t.colors.textMuted, fontSize: t.size.xs, fontWeight: t.weight.medium as never }}>Package photo (required)</Txt>
        <View onLayout={(e) => setBoxW(e.nativeEvent.layout.width)}>
          {photo && boxW > 0 && <PhotoTile uri={photo.uri} width={boxW} height={170} status={photoStatus} />}
        </View>
        <View style={{ flexDirection: 'row', gap: t.space.x2 }}>
          <Button label={photo ? 'Retake' : 'Take photo'} variant="ghost" onPress={() => pickPhoto('camera')} style={{ flex: 1 }} />
          <Button label="From library" variant="ghost" onPress={() => pickPhoto('library')} style={{ flex: 1 }} />
        </View>
      </View>

      {error && <Txt style={{ color: t.colors.bad, fontSize: t.size.sm }}>{error}</Txt>}
      <Button label="Mark as shipped" variant="cta" loading={busy} onPress={submit} />
    </Card>
  )
}

function PriceDecision({ a, onDone, navigation }: { a: SellerApprovalView; onDone: () => void; navigation: any }) {
  const t = useTheme()
  // Staff turned the PAN down: only declining is open until it is uploaded again (TG-410).
  const pan = useApi(() => api.pan(), [])
  useEffect(() => navigation.addListener('focus', () => pan.reload()), [navigation]) // eslint-disable-line react-hooks/exhaustive-deps
  const panBlocked = pan.data?.status === 'rejected'
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const counter = useCounterOffer(a)
  const canCounter = a.approval.counterRound < 1

  const decide = async (decision: string, amount?: number) => {
    setBusy(true); setError(null)
    try { await api.decideApproval(a.approval.id, decision, amount ?? null); onDone() }
    catch (e) { setError((e as Error).message) } finally { setBusy(false) }
  }

  return (
    <Card style={{ borderColor: t.colors.accent, gap: t.space.x3 }}>
      <SectionTitle>Your decision on the price</SectionTitle>
      <Muted size={t.size.xs}>{a.requiredBecause}</Muted>
      <View style={{ gap: 4 }}>
        <Row label="We'd list it at" value={money(a.proposedAmountMinor)} strong />
        <Row label="Our commission" value={money(a.commissionMinor)} />
        <Row label="You'd receive" value={money(a.expectedNetMinor)} strong />
      </View>
      <Muted size={t.size.xs}>You declared {gradeText(a.declaredGradeCode)}; we graded {a.assignedGradeCode ? gradeText(a.assignedGradeCode) : '—'}. These figures are locked in.</Muted>
      {error && <Txt style={{ color: t.colors.bad, fontSize: t.size.sm }}>{error}</Txt>}
      {panBlocked && (
        <View style={{ backgroundColor: t.colors.warnSoft, borderRadius: t.radius.md, padding: t.space.x3, gap: t.space.x2 }}>
          <Txt style={{ color: t.colors.text, fontWeight: t.weight.bold as never }}>Upload your PAN card again to accept or counter.</Txt>
          {pan.data?.rejectedReason && <Txt style={{ color: t.colors.text, fontSize: t.size.sm }}>{pan.data.rejectedReason}</Txt>}
          <Button label="Upload PAN card" variant="ghost" onPress={() => navigation.navigate('AddPan')} />
        </View>
      )}
      <Button label="Accept and list" variant="cta" disabled={panBlocked} loading={busy} onPress={() => decide('accepted')} />
      {canCounter && (
        <View style={{ flexDirection: 'row', gap: t.space.x2, alignItems: 'flex-end' }}>
          <View style={{ flex: 1 }}>
            <Field label="Counter price (₹)" value={counter.text} onChangeText={counter.setText} keyboardType="number-pad" />
          </View>
          <Button label="Counter" variant="ghost" disabled={busy || panBlocked || !counter.allowed} onPress={() => { if (counter.amount) void decide('countered', counter.amount) }} />
        </View>
      )}
      {canCounter && (counter.quote
        ? <Txt style={{ color: t.colors.text, fontSize: t.size.sm }}>If it sells at {money(counter.quote.amount)}, you would receive {money(counter.quote.net)}.</Txt>
        : <Txt style={{ color: counter.amount !== null && !counter.allowed ? t.colors.bad : t.colors.textMuted, fontSize: t.size.xs }}>{counter.range}</Txt>)}
      <Button label="Decline & take it back" variant="danger" loading={busy} onPress={async () => {
        // Return shipping and handling are charged, so confirm before committing.
        if (await confirm({ title: 'Decline this price?', message: 'We will send it back to you. Return shipping and handling fees apply.', confirmLabel: 'Yes, decline', cancelLabel: 'Keep deciding', destructive: true })) decide('declined')
      }} />
      {canCounter && <Muted size={t.size.xs}>You get one counter, and it goes on sale at that price straight away. Declining returns the item to you.</Muted>}
    </Card>
  )
}

/**
 * The seller's journey, condensed from the 14 internal lifecycle states into
 * seven milestones the seller actually cares about, rendered with the same
 * StatusTracker as the Verification screen. `from`/`through` are indices into
 * HAPPY_PATH: the milestone is current while the item sits anywhere in that
 * span, and done once it has moved past `through`.
 */
// `from`/`through` (the HAPPY_PATH index span a milestone covers) are derived
// from `states` at runtime, so inserting a state into HAPPY_PATH can never
// silently shift these out of alignment.
const SELLER_MILESTONES: { title: string; desc: string; states: string[] }[] = [
  { title: 'Submitted', desc: 'Sent to TrueGlaz for review.', states: ['SUBMITTED'] },
  { title: 'Pre-approved', desc: 'Inbound label issued; ship it to us.', states: ['PRE_APPROVED', 'IN_TRANSIT_INBOUND'] },
  { title: 'Received at TrueGlaz', desc: 'In our custody and assigned a bin.', states: ['RECEIVED'] },
  { title: 'Inspection & grading', desc: 'Queued for a technician, then checked and graded.', states: ['AWAITING_INSPECTION', 'IN_INSPECTION', 'GRADED'] },
  { title: 'Price proposed', desc: 'We propose a price; you approve it.', states: ['PRICE_PROPOSED', 'AWAITING_SELLER_APPROVAL'] },
  { title: 'Listed', desc: 'Live in the catalogue and buyable.', states: ['LISTED', 'RESERVED'] },
  // Sold and paid are two moments (TG-319): the buyer's side, then the seller's money. Their words
  // once the item has sold come from saleSteps(); these are what the steps say before then.
  { title: 'Sold', desc: 'A buyer buys it and we send it to them.', states: ['SOLD', 'DISPATCHED', 'DELIVERED', 'ACCEPTED'] },
  { title: 'Paid', desc: 'We pay you after the buyer accepts it.', states: [] },
]
const SOLD_AT = 6
const PAID_AT = 7

// A terminal that ends the journey early marks the milestone it stalled at as
// cancelled (a red ✕), with a seller-facing explanation. `at` is an index into
// SELLER_MILESTONES.
const SELLER_TERMINALS: Record<string, { at: number; title: string; desc: string }> = {
  REJECTED_PRE_INTAKE: { at: 1, title: 'Not pre-approved', desc: "TrueGlaz couldn't approve this submission." },
  INSPECTION_FAILED: { at: 3, title: 'Inspection failed', desc: 'It did not pass inspection.' },
  QUARANTINED: { at: 3, title: 'Quarantined', desc: 'Held back after inspection.' },
  SELLER_DECLINED: { at: 4, title: 'You declined the price', desc: 'The item is being returned to you.' },
  RETURN_REQUESTED: { at: 4, title: 'Return requested', desc: 'The item is being returned to you.' },
  RETURN_TO_SELLER: { at: 4, title: 'Returning to you', desc: 'On its way back to you.' },
  RETURN_IN_TRANSIT: { at: 4, title: 'Returning to you', desc: 'On its way back to you.' },
  RETURN_RECEIVED: { at: 4, title: 'Return received', desc: 'Back with TrueGlaz.' },
  RETURNED: { at: 4, title: 'Returned', desc: 'Back in your hands.' },
  UNSOLD_REVIEW: { at: 5, title: 'Unsold — under review', desc: "Didn't sell; we're reviewing next steps." },
  ARCHIVED: { at: 1, title: 'Archived', desc: 'This item was archived.' },
  EXPIRED: { at: 1, title: 'Label expired', desc: "It wasn't posted in time, so we cancelled the label. You can send it again." },
}

const dayMonth = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })

function sellerTrack(
  history: ItemStateTransition[], currentState: string, sale: ItemSale | null | undefined,
  onAction: (kind: SaleAction) => void,
): TrackStep[] {
  // When each state was last entered, for the date chips.
  const when = new Map<string, string>()
  for (const h of history) when.set(h.toState, h.occurredAt)

  // How far the item got along the happy path — from history, not just the
  // current state, so a declined/returned item still shows the stages it passed.
  const idxOf = (s: string) => HAPPY_PATH.indexOf(s as (typeof HAPPY_PATH)[number])
  let reached = idxOf(currentState)
  for (const h of history) reached = Math.max(reached, idxOf(h.toState))

  const last = [...history].sort((a, b) => new Date(a.occurredAt).getTime() - new Date(b.occurredAt).getTime()).pop()
  const withdrawn = isWithdrawal(last)
  const terminal = withdrawn
    // The seller called it off: say so, at the stage it stopped (TG-191).
    ? currentState === 'RETURN_TO_SELLER'
      ? { at: 5, title: 'You took it off sale', desc: 'It is on its way back to you.' }
      : { at: when.has('PRE_APPROVED') ? 1 : 0, title: 'You withdrew it', desc: 'You called it off. Nothing more to do.' }
    : OFF_PATH_TERMINALS.has(currentState) ? SELLER_TERMINALS[currentState] : undefined

  const steps: TrackStep[] = SELLER_MILESTONES.map((m, mi) => {
    const date = m.states.map((s) => when.get(s)).filter(Boolean).pop()

    if (terminal && mi === terminal.at) {
      return { title: terminal.title, desc: terminal.desc, state: 'cancelled', meta: date ? dayMonth(date) : undefined, tone: 'bad' }
    }

    // Once it has sold, the last two steps say where the sale and the money stand.
    if ((mi === SOLD_AT || mi === PAID_AT) && !terminal && reached >= idxOf('SOLD')) {
      const { sold, paid } = saleSteps(currentState, sale)
      const x = mi === SOLD_AT ? sold : paid
      const at = x.at ?? (mi === SOLD_AT && x.state === 'done' ? when.get('ACCEPTED') : undefined)
      return {
        title: m.title, desc: x.desc, state: x.state as TrackState, hold: x.hold,
        meta: x.state === 'done' ? (at ? dayMonth(at) : 'Done') : x.state === 'current' ? (x.hold ? 'On hold' : 'In progress') : undefined,
        tone: x.hold ? 'bad' : x.state === 'done' ? 'ok' : 'now',
        action: x.action ? { label: x.action.label, onPress: () => onAction(x.action!.kind) } : undefined,
      }
    }

    // The happy-path span this milestone covers, derived from its states so a
    // newly inserted state cannot push the hardcoded numbers out of step.
    const idxs = m.states.map(idxOf).filter((i) => i >= 0)
    // Paid has no state of its own: it is anything beyond the happy path's end, so never reached by an item that has not sold.
    const from = idxs.length ? Math.min(...idxs) : Infinity
    const through = idxs.length ? Math.max(...idxs) : Infinity
    const done = reached > through
    const current = !terminal && reached >= from && reached <= through
    const state: TrackState = done ? 'done' : current ? 'current' : 'upcoming'
    if (state === 'done') return { ...base(m), state, meta: date ? dayMonth(date) : 'Done', tone: 'ok' }
    if (state === 'current') return { ...base(m), state, meta: 'In progress', tone: 'now' }
    return { ...base(m), state }
  })

  // Flag the next step to come. At an end (withdrawn, declined, returned) nothing is ahead, so the
  // steps after it are not shown as if they might still happen (TG-307).
  if (terminal) return steps.slice(0, terminal.at + 1)
  const next = steps.findIndex((s) => s.state === 'upcoming')
  if (next >= 0) { steps[next].meta = 'Next'; steps[next].tone = 'next' }
  return steps
}

const base = (m: { title: string; desc: string }) => ({ title: m.title, desc: m.desc })

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  const t = useTheme()
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
      <Muted>{label}</Muted>
      <Txt style={{ color: t.colors.text, fontWeight: (strong ? t.weight.bold : t.weight.normal) as never }}>{value}</Txt>
    </View>
  )
}
