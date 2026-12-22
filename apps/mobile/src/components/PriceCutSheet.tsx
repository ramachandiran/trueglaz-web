import { useEffect, useMemo, useState } from 'react'
import { Pressable, View } from 'react-native'
import { api, ApiError, dateTime, money, useApi, type PriceCutView } from '@trueglaz/core'
import { BottomSheet } from './BottomSheet'
import { Txt } from './Txt'
import { Button, Field } from './form'
import { Muted } from './ui'
import { Check } from './VaultCover'
import { useTheme } from '../theme/ThemeContext'

/**
 * "Lower the price" for a listed item, in the app (TG-227). Quick cuts of 5,
 * 10 and 15%, or a typed price down to the seller's lowest, with what they
 * would receive before they confirm. Live at once; one cut in 24 hours.
 */
export function PriceCutSheet({ itemId, title, visible, onClose, onDone }: {
  itemId: string; title: string; visible: boolean; onClose: () => void; onDone: (v: PriceCutView) => void
}) {
  const t = useTheme()
  const info = useApi(() => (visible ? api.priceCut(itemId) : Promise.resolve(null)), [itemId, visible])
  const [amount, setAmount] = useState<number | null>(null)
  const [typed, setTyped] = useState('')
  const [net, setNet] = useState<number | null>(null)
  const [tell, setTell] = useState(true)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const d = info.data

  // Start on the 10% cut, or the deepest one the floor allows.
  useEffect(() => {
    if (!d) { setAmount(null); setTyped(''); setNet(null); setErr(null); return }
    const pick = d.options.find((o) => o.percent === 10 && !o.belowFloor) ?? d.options.find((o) => !o.belowFloor)
    if (pick) { setAmount(pick.amountMinor); setTyped(String(pick.amountMinor / 100)); setNet(pick.netMinor) }
  }, [d])

  // A typed price is quoted by the API so the payout figure is the real one.
  useEffect(() => {
    if (!d || amount === null) return
    const known = d.options.find((o) => o.amountMinor === amount)
    if (known) { setNet(known.netMinor); return }
    const h = setTimeout(() => {
      api.priceCut(itemId, amount).then((v) => setNet(v.quote?.netMinor ?? null)).catch(() => setNet(null))
    }, 300)
    return () => clearTimeout(h)
  }, [amount, d, itemId])

  const problem = useMemo(() => {
    if (!d || amount === null) return null
    if (amount >= d.currentMinor) return `Choose a price below ${money(d.currentMinor)}.`
    if (d.floorMinor != null && amount < d.floorMinor) return `That is below your lowest price of ${money(d.floorMinor)}.`
    return null
  }, [amount, d])

  async function save() {
    if (!d || amount === null || problem) return
    setBusy(true); setErr(null)
    try { onDone(await api.lowerPrice(itemId, amount, tell)) }
    catch (e) { setErr(e instanceof ApiError ? e.message : 'We could not lower the price. Please try again.') }
    finally { setBusy(false) }
  }

  const days = d?.listedSince ? Math.max(1, Math.round((Date.now() - new Date(d.listedSince).getTime()) / 86400000)) : null
  const row = (label: string, value: string, strong = false, muted = false) => (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: t.space.x3 }}>
      <Txt style={{ color: muted ? t.colors.textMuted : t.colors.text, fontSize: strong ? t.size.md : t.size.sm, fontWeight: (strong ? t.weight.bold : t.weight.normal) as never }}>{label}</Txt>
      <Txt style={{ color: muted ? t.colors.textMuted : t.colors.text, fontSize: strong ? t.size.md : t.size.sm, fontWeight: (strong ? t.weight.bold : t.weight.medium) as never }}>{value}</Txt>
    </View>
  )

  return (
    <BottomSheet visible={visible} onClose={onClose} scroll gap={t.space.x3}
      header={(
        <View style={{ gap: 2 }}>
          <Txt accessibilityRole="header" style={{ color: t.colors.text, fontSize: t.size.lg, fontWeight: t.weight.bold as never }}>Lower the price</Txt>
          <Muted size={t.size.xs}>{title}</Muted>
        </View>
      )}
      footer={d && !d.nextCutAt ? (
        <View style={{ flexDirection: 'row', gap: t.space.x2 }}>
          <Button label="Cancel" variant="ghost" onPress={onClose} style={{ flex: 1 }} />
          <Button label={amount ? `Lower to ${money(amount)}` : 'Lower the price'} onPress={() => void save()} loading={busy}
            disabled={busy || !amount || !!problem} style={{ flex: 1.4 }} />
        </View>
      ) : (
        <Button label="Close" variant="ghost" onPress={onClose} />
      )}>
      {info.error && <Txt style={{ color: t.colors.bad, fontSize: t.size.sm }}>{info.error.message}</Txt>}
      {!d && !info.error && <Muted>Loading…</Muted>}
      {d && (
        <>
          <Muted size={t.size.sm}>
            Listed{days ? ` for ${days} day${days === 1 ? '' : 's'}` : ''} at {money(d.currentMinor)}.
            {d.buyersAsking > 0 ? ` ${d.buyersAsking} buyer${d.buyersAsking === 1 ? ' has' : 's have'} asked for this model.` : ''}
          </Muted>
          {d.nextCutAt ? (
            <View style={{ backgroundColor: t.colors.warnSoft, borderRadius: t.radius.md, padding: t.space.x3 }}>
              <Txt style={{ color: t.colors.warn, fontWeight: t.weight.bold as never, fontSize: t.size.sm }}>
                You lowered this price recently. You can lower it again after {dateTime(d.nextCutAt)}.
              </Txt>
            </View>
          ) : (
            <>
              <View style={{ flexDirection: 'row', gap: t.space.x2 }} accessibilityRole="radiogroup" accessibilityLabel="Quick cuts">
                {d.options.map((o) => {
                  const on = amount === o.amountMinor
                  return (
                    <Pressable key={o.percent} accessibilityRole="radio" accessibilityState={{ checked: on, disabled: o.belowFloor }} disabled={o.belowFloor}
                      onPress={() => { setAmount(o.amountMinor); setTyped(String(o.amountMinor / 100)) }}
                      style={{ flex: 1, minHeight: 60, borderRadius: 12, alignItems: 'center', justifyContent: 'center', gap: 2, padding: 6,
                        borderWidth: on ? 2 : 1.5, borderColor: on ? t.colors.text : t.colors.border, backgroundColor: t.colors.bgRaised, opacity: o.belowFloor ? 0.5 : 1 }}>
                      <Txt style={{ color: t.colors.text, fontWeight: t.weight.bold as never, fontSize: t.size.md }}>−{o.percent}%</Txt>
                      <Txt style={{ color: t.colors.textMuted, fontSize: t.size.xs, textAlign: 'center' }}>{o.belowFloor ? 'below your lowest' : money(o.amountMinor)}</Txt>
                    </Pressable>
                  )
                })}
              </View>
              <Field label="Or type a price (₹)" value={typed} keyboardType="number-pad" inputMode="numeric"
                onChangeText={(v) => { const c = v.replace(/[^\d]/g, ''); setTyped(c); setAmount(c ? Number(c) * 100 : null) }}
                hint={d.floorMinor != null ? `Your lowest price is ${money(d.floorMinor)}. You can lower the price once a day.` : 'You can lower the price once a day.'} />
              <View style={{ backgroundColor: t.colors.bgSunken, borderRadius: 12, padding: t.space.x3, gap: 6 }}>
                {row('New price', amount ? money(amount) : '—')}
                {row('Our fee and GST', amount && net != null ? `− ${money(amount - net)}` : '—')}
                {row('You would receive', net != null && !problem ? money(net) : '—', true)}
                {row("At today's price", money(d.currentNetMinor), false, true)}
              </View>
              {d.buyersAsking > 0 && (
                <Check on={tell} onToggle={() => setTell(!tell)} label="Tell buyers who asked for this model, if the new price suits them" />
              )}
              {problem && <Txt style={{ color: t.colors.bad, fontSize: t.size.sm }}>{problem}</Txt>}
              {err && <Txt style={{ color: t.colors.bad, fontSize: t.size.sm }}>{err}</Txt>}
            </>
          )}
        </>
      )}
    </BottomSheet>
  )
}
