import { useState } from 'react'
import { Pressable, View } from 'react-native'
import type * as ImagePicker from 'expo-image-picker'
import {
  api, courierName, dateOnly, dateTime, money, openReturnProblem, RETURN_PROBLEM_PHOTOS, RETURN_PROBLEMS, returnLeg, returnProblem,
  type Address, type ShipmentLeg,
} from '@trueglaz/core'
import { BottomSheet } from './BottomSheet'
import { Notice } from './Notice'
import { PhotoTile, type UploadStatus } from './PhotoUpload'
import { Txt } from './Txt'
import { Button, Field } from './form'
import { Muted } from './ui'
import { openSettings, pickPhotos, type PhotoSource } from '../media/pickPhotos'
import { uploadPhoto } from '../media/uploadPhoto'
import { useTheme } from '../theme/ThemeContext'

const sentence = (x: string) => { const s = x.trim(); return /[.!?…”"]$/.test(s) ? s : `${s}.` }

/**
 * An item going back to its seller, from packing until they say they have it (TG-376, TG-413).
 * Once it has shipped they can confirm it or report a problem; after the delivery is recorded
 * they have until answerBy, then the return closes by itself.
 */
export function GoingHome({ itemId, title, legs, address, onDone }: {
  itemId: string; title: string; legs: ShipmentLeg[]; address?: Address; onDone: () => void
}) {
  const t = useTheme()
  const [open, setOpen] = useState<'received' | 'problem' | null>(null)
  const leg = returnLeg(legs)
  const problem = openReturnProblem(leg)

  if (!leg) {
    return (
      <Notice tone="warn" icon="arrow-undo-outline" title="Coming back to you. We are packing it now."
        body={`${address ? `It goes to ${address.recipientName}, ${[address.line1, address.city].filter(Boolean).join(', ')} ${address.pincode}. ` : 'Add an address under Profile so we know where to send it. '}We will send you the courier and tracking number as soon as it leaves us.`} />
    )
  }

  const has = <Button label="I have received it" variant={problem ? 'ghost' : undefined} onPress={() => setOpen('received')} style={{ flex: 1 }} />
  const actions = (
    <View style={{ gap: t.space.x2 }}>
      <View style={{ flexDirection: 'row' }}>{has}</View>
      {!problem && <View style={{ flexDirection: 'row' }}><Button label="Report a problem" variant="ghost" onPress={() => setOpen('problem')} style={{ flex: 1 }} /></View>}
    </View>
  )
  return (
    <>
      {problem ? (
        <Notice tone="warn" icon="alert-circle-outline" title={returnProblem(problem.reason)?.told ?? 'You told us about a problem.'} actions={actions}
          body={`“${problem.note}”\nOur team is looking into it and will contact you. The return stays open until this is settled.`} />
      ) : leg.state === 'delivered' ? (
        <Notice tone="warn" icon="cube-outline" title={`${courierName(leg.courierCode)} says it was delivered on ${dateOnly(leg.deliveredAt)}. Do you have it?`} actions={actions}
          body={`Check the item, then confirm. If something is wrong, tell us${leg.answerBy ? ` before ${dateTime(leg.answerBy)}. After that we close the return.` : '.'}`} />
      ) : (
        <Notice tone="warn" icon="arrow-undo-outline" title="On its way back to you" actions={actions}
          body={`${courierName(leg.courierCode)} · tracking ${leg.trackingNumber ?? '—'}${leg.dispatchedAt ? ` · sent ${dateOnly(leg.dispatchedAt)}` : ''}.${leg.problem?.settleNote ? ` Our team replied: “${leg.problem.settleNote}”` : ''}${address ? ` To ${address.recipientName}, ${address.city} ${address.pincode}.` : ''}${leg.insuredValueMinor != null ? ` Insured at ${money(leg.insuredValueMinor)} until it is delivered.` : ''}${leg.notes ? ` ${sentence(leg.notes)}` : ''} Tell us when it reaches you.`} />
      )}
      <ReceivedSheet visible={open === 'received'} itemId={itemId} title={title} leg={leg} onClose={() => setOpen(null)} onDone={onDone} />
      {open === 'problem' && <ProblemSheet itemId={itemId} title={title} onClose={() => setOpen(null)} onDone={onDone} />}
    </>
  )
}

/** The return has closed: how, and when. */
export function BackHome({ legs }: { legs: ShipmentLeg[] }) {
  const leg = returnLeg(legs)
  if (!leg) return null
  const how = leg.confirmedAt ? `You confirmed you received it on ${dateOnly(leg.confirmedAt)}.`
    : [
      `Delivered${leg.deliveredAt ? ` ${dateOnly(leg.deliveredAt)}` : ''} by ${courierName(leg.courierCode)}.`,
      leg.problem?.settleNote ? `Our team replied: “${leg.problem.settleNote}”`
        : !leg.problem && leg.answerBy && new Date(leg.answerBy) <= new Date() ? `We did not hear from you by ${dateTime(leg.answerBy)}, so we closed the return.` : '',
    ].filter(Boolean).join(' ')
  return <Notice tone="good" icon="checkmark-circle" title="Back with you" body={how} />
}

function Head({ title, sub }: { title: string; sub?: string }) {
  const t = useTheme()
  return (
    <View style={{ gap: 2, paddingBottom: t.space.x3 }}>
      <Txt accessibilityRole="header" style={{ color: t.colors.text, fontSize: t.size.lg, fontWeight: t.weight.bold as never }}>{title}</Txt>
      {sub ? <Muted size={t.size.xs}>{sub}</Muted> : null}
    </View>
  )
}

function ReceivedSheet({ visible, itemId, title, leg, onClose, onDone }: { visible: boolean; itemId: string; title: string; leg: ShipmentLeg; onClose: () => void; onDone: () => void }) {
  const t = useTheme()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const send = async () => {
    setBusy(true); setError(null)
    try { await api.confirmReturn(itemId); onClose(); onDone() } catch (e) { setError((e as Error).message) } finally { setBusy(false) }
  }
  const row = (label: string, value: string) => (
    <View style={{ flexDirection: 'row', gap: t.space.x3 }}>
      <Txt style={{ color: t.colors.textMuted, fontSize: t.size.sm, width: 64 }}>{label}</Txt>
      <Txt style={{ color: t.colors.text, fontSize: t.size.sm, flex: 1 }}>{value}</Txt>
    </View>
  )
  return (
    <BottomSheet visible={visible} onClose={() => { if (!busy) onClose() }} header={<Head title="Have you received your item?" />}
      footer={(
        <View style={{ flexDirection: 'row', gap: t.space.x2 }}>
          <Button label="Cancel" variant="ghost" onPress={onClose} disabled={busy} style={{ flex: 1 }} />
          <Button label="Yes, I have it" onPress={() => void send()} loading={busy} disabled={busy} style={{ flex: 1.4 }} />
        </View>
      )}>
      <View style={{ gap: t.space.x3 }}>
        <View style={{ backgroundColor: t.colors.bgSunken, borderRadius: 12, padding: t.space.x3, gap: 6 }}>
          {row('Item', title)}
          {row('Courier', `${courierName(leg.courierCode)} · ${leg.trackingNumber ?? '—'}`)}
        </View>
        <Muted size={t.size.sm}>Open the parcel and check the item first. Confirming closes the return.</Muted>
        {error && <Txt style={{ color: t.colors.bad, fontSize: t.size.sm }}>{error}</Txt>}
      </View>
    </BottomSheet>
  )
}

interface Shot { asset: ImagePicker.ImagePickerAsset; status?: UploadStatus }

function ProblemSheet({ itemId, title, onClose, onDone }: { itemId: string; title: string; onClose: () => void; onDone: () => void }) {
  const t = useTheme()
  const [reason, setReason] = useState<string | null>(null)
  const [note, setNote] = useState('')
  const [shots, setShots] = useState<Shot[]>([])
  // The report goes first; a photo that fails can then be tried again without sending it twice.
  const [sent, setSent] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<{ text: string; settings?: boolean } | null>(null)
  const close = () => { if (busy) return; onClose(); if (sent) onDone() }
  const room = RETURN_PROBLEM_PHOTOS - shots.length

  const add = async (source: PhotoSource) => {
    const got = await pickPhotos(source, { multiple: true, limit: room })
    if (got.error) { setError({ text: got.error, settings: got.needsSettings }); return }
    setError(null)
    setShots((x) => [...x, ...got.assets.map((asset) => ({ asset }))].slice(0, RETURN_PROBLEM_PHOTOS))
  }
  const mark = (i: number, status: UploadStatus) => setShots((x) => x.map((s, n) => (n === i ? { ...s, status } : s)))

  const send = async () => {
    if (!reason) return
    setBusy(true); setError(null)
    let reported = sent
    let failed = 0
    let why = ''
    try {
      if (!reported) { await api.reportReturnProblem(itemId, reason, note.trim()); reported = true; setSent(true) }
      for (let i = 0; i < shots.length; i++) {
        if (shots[i].status?.phase === 'done') continue
        mark(i, { phase: 'uploading', progress: 0 })
        try {
          await uploadPhoto(shots[i].asset, { ownerType: 'item', ownerId: itemId, role: 'return_problem' }, (f) => mark(i, { phase: 'uploading', progress: f }))
          mark(i, { phase: 'done', progress: 1 })
        } catch (e) { failed++; why = (e as Error).message; mark(i, { phase: 'failed', progress: 0 }) }
      }
      if (failed) setError({ text: `We have your report, but ${failed === 1 ? 'a photo' : `${failed} photos`} did not upload. ${why}` })
      else { onClose(); onDone() }
    } catch (e) { setError({ text: (e as Error).message }) } finally { setBusy(false) }
  }

  return (
    <BottomSheet onClose={close} scroll gap={t.space.x3} header={<Head title="What is wrong?" sub={title} />}
      footer={(
        <View style={{ flexDirection: 'row', gap: t.space.x2 }}>
          <Button label={sent ? 'Close' : 'Cancel'} variant="ghost" onPress={close} disabled={busy} style={{ flex: 1 }} />
          <Button label={sent ? 'Send the photos' : 'Send to TrueGlaz'} onPress={() => void send()} loading={busy}
            disabled={busy || !reason || note.trim().length < 5} style={{ flex: 1.4 }} />
        </View>
      )}>
      {!sent && (
        <>
          <View accessibilityRole="radiogroup" accessibilityLabel="What is wrong" style={{ gap: t.space.x2 }}>
            {RETURN_PROBLEMS.map((p) => {
              const on = reason === p.code
              return (
                <Pressable key={p.code} accessibilityRole="radio" accessibilityState={{ checked: on }} onPress={() => setReason(p.code)}
                  style={{ minHeight: 46, justifyContent: 'center', paddingHorizontal: t.space.x3, borderRadius: 12, borderWidth: on ? 2 : 1.5,
                    borderColor: on ? t.colors.text : t.colors.border, backgroundColor: t.colors.bgRaised }}>
                  <Txt style={{ color: t.colors.text, fontSize: t.size.sm, fontWeight: (on ? t.weight.bold : t.weight.medium) as never }}>{p.label}</Txt>
                </Pressable>
              )
            })}
          </View>
          <Field label="Tell us what happened *" value={note} onChangeText={setNote} multiline maxLength={1000} hint="At least 5 characters." />
        </>
      )}
      <View style={{ gap: t.space.x2 }}>
        <Txt style={{ color: t.colors.textMuted, fontSize: t.size.xs, fontWeight: t.weight.medium as never }}>Photos of the item and the parcel (up to {RETURN_PROBLEM_PHOTOS})</Txt>
        {shots.length > 0 && (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: t.space.x2 }}>
            {shots.map((s, i) => (
              <PhotoTile key={`${s.asset.uri}-${i}`} uri={s.asset.uri} width={72} height={72} compact status={s.status}
                removeLabel={`Remove photo ${i + 1}`}
                onRemove={busy || s.status?.phase === 'done' ? undefined : () => setShots((x) => x.filter((_, n) => n !== i))} />
            ))}
          </View>
        )}
        {room > 0 && !busy && (
          <View style={{ flexDirection: 'row', gap: t.space.x2 }}>
            <Button label="Take photo" variant="ghost" onPress={() => void add('camera')} style={{ flex: 1 }} />
            <Button label="From library" variant="ghost" onPress={() => void add('library')} style={{ flex: 1 }} />
          </View>
        )}
      </View>
      {error && (
        <View style={{ gap: t.space.x2 }}>
          <Txt style={{ color: t.colors.bad, fontSize: t.size.sm }}>{error.text}</Txt>
          {error.settings && <Button label="Open Settings" variant="ghost" onPress={openSettings} />}
        </View>
      )}
    </BottomSheet>
  )
}
