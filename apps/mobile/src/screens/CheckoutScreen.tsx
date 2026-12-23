import { useEffect, useState } from 'react'
import { FormScroll } from '../components/FormScroll'
import { Pressable, View } from 'react-native'
import { addressProblem, api, gstinProblem, INDIAN_STATES, money, useApi, type Address, type Reservation, useOnline } from '@trueglaz/core'
import Ionicons from '@expo/vector-icons/Ionicons'
import { Txt } from '../components/Txt'
import { useTheme } from '../theme/ThemeContext'
import { Button, Field } from '../components/form'
import { SelectField } from '../components/SelectField'
import { Card, Muted, SectionTitle } from '../components/ui'
import { EmptyState, SkeletonList } from '../components/States'
import { ModelThumb, useModelImages } from '../components/ModelImage'


export function CheckoutScreen({ route, navigation }: { route: any; navigation: any }) {
  const t = useTheme()
  const { listingId, title, priceMinor, currency } = route.params as {
    listingId: string; title: string; priceMinor: number; currency: string
  }

  const meta = useApi(() => api.meta(), [])
  // Only for the model picture; the price and title travel in the route params.
  const listing = useApi(() => api.listing(listingId), [listingId])
  const pictures = useModelImages()
  const addresses = useApi(() => api.myAddresses(), [])

  const [reservation, setReservation] = useState<Reservation | null>(null)
  const [reserveError, setReserveError] = useState<string | null>(null)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)
  // No saved address: the form is the only way forward, so it starts open (TG-15).
  useEffect(() => { if (addresses.data && addresses.data.length === 0) setAdding(true) }, [addresses.data])
  const [placing, setPlacing] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const [recipientName, setRecipientName] = useState('')
  const [line1, setLine1] = useState('')
  const [line2, setLine2] = useState('')
  const [city, setCity] = useState('')
  const [stateName, setStateName] = useState('')
  const [pincode, setPincode] = useState('')
  const [phone, setPhone] = useState('')

  useEffect(() => {
    let released = false
    let held: Reservation | null = null
    api.reserve(listingId)
      .then((r) => { held = r; if (!released) setReservation(r) })
      .catch((e) => setReserveError((e as Error).message))
    return () => {
      released = true
      if (held && !held.orderId) { api.releaseReservation(held.id).catch(() => {}) }
    }
  }, [listingId])

  useEffect(() => {
    if (selectedId || !addresses.data?.length) return
    setSelectedId((addresses.data.find((a) => a.isDefault) ?? addresses.data[0]).id)
  }, [addresses.data, selectedId])

  const buildAddress = (): Record<string, unknown> | null => {
    if (!adding && selectedId) {
      const a = addresses.data?.find((x) => x.id === selectedId)
      if (!a) return null
      return {
        recipientName: a.recipientName, line1: a.line1, line2: a.line2 ?? undefined,
        city: a.city, state: a.state, pincode: a.pincode, phone: a.phoneE164 ?? undefined,
      }
    }
    const problem = addressProblem({ recipientName, line1, line2, city, state: stateName, pincode, phone })
    if (problem) { setError(problem); return null }
    return {
      recipientName: recipientName.trim(), line1: line1.trim(), line2: line2.trim() || undefined,
      city: city.trim(), state: stateName.trim() || undefined, pincode: pincode.trim(), phone: phone.trim() || undefined,
    }
  }

  // Buying for a business (TG-119): optional; the invoice is made out to it.
  const [forBusiness, setForBusiness] = useState(false)
  const [bizName, setBizName] = useState('')
  const [gstin, setGstin] = useState('')
  const gstinErr = forBusiness && gstin.length >= 15 ? gstinProblem(gstin) : null

  const online = useOnline()
  const placeOrder = async () => {
    if (!reservation) return
    const address = buildAddress()
    if (!address) return
    if (forBusiness) {
      if (!bizName.trim()) { setError('Enter the business name as it is registered for GST.'); return }
      const problem = gstinProblem(gstin)
      if (problem) { setError(problem); return }
    }
    setError(null); setPlacing(true)
    try {
      if (adding) {
        await api.addAddress({
          recipientName: recipientName.trim(), line1: line1.trim(), line2: line2.trim() || null,
          city: city.trim(), state: stateName.trim() || undefined, pincode: pincode.trim(),
          phone: phone.trim() || null, isDefault: !addresses.data?.length,
        }).catch(() => {})
      }
      const order = await api.checkout(reservation.id, address, forBusiness ? { name: bizName.trim(), gstin: gstin.toUpperCase().replace(/[^0-9A-Z]/g, '') } : null)
      // Always through the Pay screen: it opens the payment session first, which
      // every gateway needs — the demo one included. Paying straight from here
      // skipped that and was refused with "Open a payment session" (TG-107).
      navigation.replace('Pay', { orderId: order.id })
    } catch (e) { setError((e as Error).message) } finally { setPlacing(false) }
  }

  if (reserveError) {
    return (
      // The item could not be held for them: most often someone else got there first.
      <View style={{ flex: 1, backgroundColor: t.colors.bg, padding: t.space.x4, justifyContent: 'center' }}>
        {/already been sold/i.test(reserveError)
          ? <EmptyState icon="pricetag-outline" title="This one has just sold" body="Prices like this move fast. We can tell you when another one lands."
              action={{ label: 'Get told when one lands', onPress: () => navigation.navigate('Wishlist', { add: true }) }}
              secondary={{ label: 'Back to the shop', onPress: () => navigation.navigate('Tabs', { screen: 'Shop' }) }} />
          : /checking this item out/i.test(reserveError)
            ? <EmptyState icon="hourglass-outline" tone="warn" title="Someone else is checking this out" body={/comes back/i.test(reserveError) ? reserveError.replace(/^Someone else is checking this item out\.\s*/i, '') : "If they don't pay, it comes back on sale soon."}
                action={{ label: 'Back to the shop', onPress: () => navigation.navigate('Tabs', { screen: 'Shop' }) }}
                secondary={{ label: 'Back to the item', onPress: () => navigation.goBack() }} />
            : <EmptyState icon="alert-circle-outline" tone="bad" title="We couldn't start checkout" body={reserveError}
                action={{ label: 'Back to the item', onPress: () => navigation.goBack() }} />}
      </View>
    )
  }
  if (!reservation || meta.loading || addresses.loading) {
    return <View style={{ flex: 1, backgroundColor: t.colors.bg }}><SkeletonList count={2} /></View>
  }

  return (
    <View style={{ flex: 1, backgroundColor: t.colors.bg }}>
      <FormScroll contentContainerStyle={{ padding: t.space.x4, gap: t.space.x4, paddingBottom: t.space.x7 }}>
        <Card style={{ gap: t.space.x2 }}>
          <SectionTitle>Your item</SectionTitle>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: t.space.x3 }}>
            <ModelThumb image={pictures.bySlug(listing.data?.modelSlug)} size={64} want={400} />
            <Txt style={{ flex: 1, color: t.colors.text, fontWeight: t.weight.medium as never }}>{title}</Txt>
          </View>
          <Txt style={{ color: t.colors.text, fontSize: t.size.lg, fontWeight: t.weight.bold as never }}>{money(priceMinor, currency)}</Txt>
          {meta.data && meta.data.shippingMinor > 0 && <Muted size={t.size.xs}>+ {money(meta.data.shippingMinor)} delivery</Muted>}
          <Muted size={t.size.xs}>Held for you while you check out.</Muted>
        </Card>

        <Card style={{ gap: t.space.x3 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <SectionTitle>Deliver to</SectionTitle>
            {(addresses.data?.length ?? 0) > 0 && (
              <Pressable accessibilityRole="button" hitSlop={12} onPress={() => setAdding((v) => !v)}>
                <Txt style={{ color: t.colors.accentText }}>{adding ? 'Pick saved' : '+ New address'}</Txt>
              </Pressable>
            )}
          </View>

          {!adding && (addresses.data ?? []).map((a) => (
            <AddressRow key={a.id} a={a} selected={selectedId === a.id} onPress={() => setSelectedId(a.id)} />
          ))}
          {!adding && !addresses.data?.length && <Muted>No saved addresses — add one.</Muted>}

          {adding && (
            <View style={{ gap: t.space.x3 }}>
              <Field label="Recipient name" value={recipientName} onChangeText={setRecipientName} />
              <Field label="Street address" value={line1} onChangeText={setLine1} />
              <Field label="Apartment, suite (optional)" value={line2} onChangeText={setLine2} />
              <View style={{ flexDirection: 'row', gap: t.space.x2 }}>
                <View style={{ flex: 1 }}><Field label="City" value={city} onChangeText={setCity} /></View>
                <View style={{ flex: 1 }}><SelectField label="State" value={stateName || null} options={INDIAN_STATES.map((s) => ({ value: s, label: s }))} onChange={setStateName} /></View>
              </View>
              <View style={{ flexDirection: 'row', gap: t.space.x2 }}>
                <View style={{ flex: 1 }}><Field label="Pincode" value={pincode} onChangeText={setPincode} keyboardType="number-pad" /></View>
                <View style={{ flex: 1 }}><Field label="Phone" value={phone} onChangeText={setPhone} keyboardType="phone-pad" /></View>
              </View>
            </View>
          )}
        </Card>

        <Card style={{ gap: t.space.x3 }}>
          <Pressable onPress={() => setForBusiness((v) => !v)} accessibilityRole="checkbox" accessibilityState={{ checked: forBusiness }}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <View style={{ width: 22, height: 22, borderRadius: 6, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center',
              borderColor: forBusiness ? t.colors.cta : t.colors.textMuted, backgroundColor: forBusiness ? t.colors.cta : 'transparent' }}>
              {forBusiness && <Ionicons name="checkmark" size={15} color={t.colors.onCta} />}
            </View>
            <View style={{ flex: 1 }}>
              <Txt style={{ color: t.colors.text, fontWeight: t.weight.bold as never }}>Buying for a business?</Txt>
              <Muted size={t.size.xs}>Add your GST details and the invoice is made out to the business.</Muted>
            </View>
          </Pressable>
          {forBusiness && (
            <View style={{ gap: t.space.x3 }}>
              <Field label="Business name (as on the GST certificate)" value={bizName} onChangeText={setBizName} autoCapitalize="words" />
              <Field label="GSTIN" value={gstin} onChangeText={(v: string) => setGstin(v.toUpperCase().replace(/[^0-9A-Z]/g, '').slice(0, 15))}
                autoCapitalize="characters" autoCorrect={false} maxLength={15} placeholder="22AAAAA0000A1Z5" />
              {gstinErr && <Txt style={{ color: t.colors.bad, fontSize: t.size.xs }}>{gstinErr}</Txt>}
            </View>
          )}
        </Card>

        {error && <Txt style={{ color: t.colors.bad, fontSize: t.size.sm }}>{error}</Txt>}
        {meta.data?.paymentsAreReal === false && (
          <Muted size={t.size.xs}>Demo gateway — no real money moves. Payment is approved instantly.</Muted>
        )}
      </FormScroll>

      <View style={{ padding: t.space.x4, borderTopWidth: 1, borderTopColor: t.colors.border, backgroundColor: t.colors.bgRaised }}>
        {!online && <Muted size={t.size.xs} style={{ textAlign: 'center', marginBottom: 8 }}>You're offline. Connect to the internet to pay.</Muted>}
        <Button
          label={placing ? 'Placing…' : `Pay ${money(priceMinor + (meta.data?.shippingMinor ?? 0), currency)}`}
          variant="cta" loading={placing} onPress={placeOrder} disabled={!online}
        />
      </View>
    </View>
  )
}

function AddressRow({ a, selected, onPress }: { a: Address; selected: boolean; onPress: () => void }) {
  const t = useTheme()
  return (
    <Pressable accessibilityRole="radio" accessibilityState={{ checked: !!selected }} onPress={onPress}
      style={{ borderWidth: 1, borderRadius: t.radius.md, padding: t.space.x3, gap: 2, borderColor: selected ? t.colors.accent : t.colors.border, backgroundColor: selected ? t.colors.accentSoft : t.colors.bg }}>
      <Txt style={{ color: t.colors.text, fontWeight: t.weight.medium as never }}>{a.recipientName}{a.isDefault ? '  · default' : ''}</Txt>
      <Muted size={t.size.xs}>{[a.line1, a.line2, a.city, a.state, a.pincode].filter(Boolean).join(', ')}</Muted>
    </Pressable>
  )
}
