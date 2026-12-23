import { useState } from 'react'
import { Pressable, View } from 'react-native'
import { BottomSheet } from './BottomSheet'
import { api, dateOnly, money, useApi } from '@trueglaz/core'
import { Txt } from './Txt'
import { Button, Field } from './form'
import { Muted } from './ui'
import { StickyFooter } from './DetailParts'
import { useTheme } from '../theme/ThemeContext'

const CANCELLABLE = ['open', 'packing', 'dispatched']

/**
 * Calling off a paid order before it arrives, from the phone (TG-93).
 * The buyer asks with a reason; our team decides. The status stays on the
 * order after the decision, with the refund reference when there is one.
 */
export function LineCancel({ lineId, state, totalMinor, onChanged, part }: {
  lineId: string; state: string; totalMinor: number; onChanged: () => void
  /**
   * TG-139: the order screen shows where a cancellation stands in its body and
   * keeps the Cancel order button pinned at the bottom. Without `part`, both.
   */
  part?: 'status' | 'action'
}) {
  const t = useTheme()
  const relevant = CANCELLABLE.includes(state) || ['cancelled', 'return_requested', 'returned'].includes(state)
  const cr = useApi(() => (relevant ? api.cancelRequestFor(lineId) : Promise.resolve(null)), [lineId, state])
  const reasons = useApi(() => (relevant ? api.cancelReasons() : Promise.resolve([])), [relevant])
  const [open, setOpen] = useState(false)
  const [reason, setReason] = useState<string | null>(null)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  if (!relevant) return null
  const r = cr.data

  async function run(fn: () => Promise<unknown>) {
    setBusy(true); setError(null)
    try { await fn(); setOpen(false); setNote(''); setReason(null); cr.reload(); onChanged() }
    catch (e) { setError((e as Error).message) } finally { setBusy(false) }
  }

  const box = (children: React.ReactNode, bad = false) => (
    <View style={{ backgroundColor: bad ? t.colors.badSoft : t.colors.accentSoft, borderRadius: 10, padding: t.space.x3, gap: 6 }}>{children}</View>
  )

  const showStatus = part !== 'action'
  const showAction = part !== 'status'

  if (r?.state === 'approved' && r.initiatedBy === 'staff') {
    // TG-425: we called it off, and the buyer reads what we wrote to them.
    if (!showStatus) return null
    return box(
      <>
        <Txt style={{ color: t.colors.text, fontSize: t.size.sm }}>
          <Txt style={{ fontWeight: t.weight.bold as never }}>We cancelled this order</Txt> on {dateOnly(r.decidedAt)}.{' '}
          {r.refundRef ? `Your refund of ${money(totalMinor)} has been sent to how you paid (ref ${r.refundRef}). It can take 5–7 working days to show.`
            : r.outcome === 'recall' && state === 'return_requested' ? `It was already with the courier, so it is coming back to us. We refund your ${money(totalMinor)} once it is back and checked.`
              : `Your payment of ${money(totalMinor)} is being refunded to how you paid.`}
        </Txt>
        {!!r.note && <Txt style={{ color: t.colors.text, fontSize: t.size.sm }}>“{r.note}”</Txt>}
      </>,
    )
  }
  if (r?.state === 'approved' && r.outcome === 'pre_dispatch') {
    if (!showStatus) return null
    return box(
      <Txt style={{ color: t.colors.text, fontSize: t.size.sm }}>
        <Txt style={{ fontWeight: t.weight.bold as never }}>Cancelled at your request</Txt> on {dateOnly(r.decidedAt)}.{' '}
        {r.refundRef ? `Your refund of ${money(totalMinor)} has been sent to how you paid (ref ${r.refundRef}). It can take 5–7 working days to show.`
          : `Your refund of ${money(totalMinor)} is being processed to how you paid.`}
      </Txt>,
    )
  }
  if (!CANCELLABLE.includes(state)) return null

  if (r?.state === 'requested') {
    if (!showStatus) return null
    return box(
      <>
        <Txt style={{ color: t.colors.text, fontSize: t.size.sm }}>
          <Txt style={{ fontWeight: t.weight.bold as never }}>Cancellation requested. </Txt>
          {state === 'dispatched' ? 'It is already with the courier, so if we approve, it comes back to us first.' : 'We hold dispatch while we review it.'}
        </Txt>
        {error && <Txt style={{ color: t.colors.bad, fontSize: t.size.xs }}>{error}</Txt>}
        <Pressable accessibilityRole="button" accessibilityState={{ disabled: !!busy }} onPress={() => run(() => api.withdrawCancel(lineId))} disabled={busy} hitSlop={12}>
          <Txt style={{ color: t.colors.accentText, fontSize: t.size.sm, fontWeight: t.weight.bold as never }}>{busy ? 'Withdrawing…' : 'Withdraw the request'}</Txt>
        </Pressable>
      </>,
    )
  }

  return (
    <View style={{ gap: t.space.x2 }}>
      {showStatus && r?.state === 'declined' && box(
        <Txt style={{ color: t.colors.text, fontSize: t.size.sm }}>
          <Txt style={{ fontWeight: t.weight.bold as never }}>We couldn’t cancel this: </Txt>{r.decisionNote}
        </Txt>, true,
      )}
      {showAction && (() => {
        const button = <Button label={state === 'dispatched' ? 'Cancel — it’s on its way' : 'Cancel order'} variant="danger"
          onPress={() => { setOpen(true); setError(null) }} style={part === 'action' ? { flex: 1 } : undefined} />
        return part === 'action' ? <StickyFooter>{button}</StickyFooter> : button
      })()}
      <BottomSheet visible={open} onClose={() => setOpen(false)}>
          <View style={{ gap: t.space.x3 }}>
            <Txt style={{ color: t.colors.text, fontSize: t.size.lg, fontWeight: t.weight.bold as never }}>Cancel this order?</Txt>
            <Muted size={t.size.xs}>
              {state === 'dispatched'
                ? 'It is already with the courier. If we approve, it comes back to us and we refund you once it is back and checked.'
                : 'We hold dispatch while we review it, usually within a working day. If we approve, you are refunded in full.'}
            </Muted>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: t.space.x2 }}>
              {(reasons.data ?? []).map((x) => {
                const on = reason === x.code
                return (
                  <Pressable accessibilityRole="radio" accessibilityState={{ checked: !!on }} key={x.code} onPress={() => setReason(x.code)}
                    style={{ paddingHorizontal: t.space.x3, paddingVertical: t.space.x2, borderRadius: t.radius.pill, borderWidth: 1, backgroundColor: on ? t.colors.accentSoft : t.colors.bg, borderColor: on ? t.colors.accent : t.colors.border }}>
                    <Txt style={{ color: on ? t.colors.accentText : t.colors.text, fontSize: t.size.sm, fontWeight: (on ? t.weight.bold : t.weight.normal) as never }}>{x.label}</Txt>
                  </Pressable>
                )
              })}
            </View>
            <Field label={reason === 'other' ? 'Tell us briefly why' : 'Anything else? (optional)'} value={note} onChangeText={setNote}
              multiline submitBehavior="blurAndSubmit" returnKeyType="done" maxLength={500} />
            {error && <Txt style={{ color: t.colors.bad, fontSize: t.size.sm }}>{error}</Txt>}
            <View style={{ gap: t.space.x2 }}>
              <Button label="Request cancellation" variant="cta" loading={busy}
                disabled={!reason || (reason === 'other' && note.trim().length < 5)}
                onPress={() => reason && run(() => api.requestCancel(lineId, reason, note))} />
              <Button label="Keep the order" variant="ghost" onPress={() => setOpen(false)} />
            </View>
          </View>
      </BottomSheet>
    </View>
  )
}
