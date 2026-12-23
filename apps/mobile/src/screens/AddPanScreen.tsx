import { useState } from 'react'
import { View } from 'react-native'
import { api, dateOnly, panStatusLabel, useApi } from '@trueglaz/core'
import { FormScroll } from '../components/FormScroll'
import { PanCard } from '../components/PanCard'
import { Txt } from '../components/Txt'
import { Badge, Card, Muted } from '../components/ui'
import { LoadError, SkeletonForm } from '../components/States'
import { Button } from '../components/form'
import { useTheme } from '../theme/ThemeContext'

/**
 * The seller's PAN (TG-225/226): where it stands, what our team asked for, and
 * a way to update it. Payouts are released only once staff approve the card,
 * so this says which step it is waiting on. Opened from Profile, Selling and
 * the "upload again" notification.
 */
export function AddPanScreen({ navigation }: { navigation: any }) {
  const t = useTheme()
  const pan = useApi(() => api.pan(), [])
  const kyc = useApi(() => api.myKyc(), [])
  const [editing, setEditing] = useState(false)
  const [saved, setSaved] = useState(false)
  const p = pan.data
  const form = p && (p.status === 'none' || editing)

  // Before: a failed load spun for ever. Now it says so, with Try again.
  if (pan.error && !p) return <View style={{ flex: 1, backgroundColor: t.colors.bg }}><LoadError error={pan.error} what="your PAN details" onRetry={pan.reload} /></View>
  if (!p) return <View style={{ flex: 1, backgroundColor: t.colors.bg }}><SkeletonForm fields={3} /></View>
  const label = panStatusLabel(p.status)
  const payouts = p.status === 'verified' ? 'Released as normal'
    : p.status === 'submitted' ? 'Waiting for our check, usually within a working day'
    : 'Waiting until you upload it again'

  return (
    <FormScroll style={{ flex: 1, backgroundColor: t.colors.bg }} contentContainerStyle={{ padding: t.space.x4, gap: t.space.x4, paddingBottom: t.space.x7 }}>
      {p.status !== 'none' && !editing && (
        <Card style={{ gap: t.space.x3, borderColor: p.status === 'rejected' ? t.colors.warn : t.colors.border }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: t.space.x2 }}>
            <Txt style={{ color: t.colors.text, fontSize: t.size.lg, fontWeight: t.weight.bold as never }}>PAN card</Txt>
            <Badge label={label.text} tone={label.tone} />
          </View>
          {saved && p.status === 'submitted' && (
            <Muted>Thank you. Our team checks the card, usually within a working day. We will let you know.</Muted>
          )}
          {p.status === 'rejected' && (
            <View style={{ backgroundColor: t.colors.warnSoft, borderRadius: t.radius.md, padding: t.space.x3, gap: 4 }}>
              <Txt style={{ color: t.colors.text, fontWeight: t.weight.bold as never }}>Our team asked for a new upload</Txt>
              <Txt style={{ color: t.colors.text, fontSize: t.size.sm }}>{p.rejectedReason ?? 'Please upload a clear photo of the front of the card.'}</Txt>
              <Txt style={{ color: t.colors.text, fontSize: t.size.sm }}>Until then you cannot send in items or accept a price, and payouts wait.</Txt>
            </View>
          )}
          <Fact label="PAN" value={p.masked ?? '—'} mono />
          <Fact label="Name on the card" value={p.nameOnPan ?? '—'} />
          {p.submittedAt && <Fact label="Added" value={dateOnly(p.submittedAt)} />}
          <Fact label="Payouts" value={payouts} />
          <Button label={p.status === 'rejected' ? 'Upload again' : 'Update PAN'} variant={p.status === 'rejected' ? 'primary' : 'ghost'}
            onPress={() => { setEditing(true); setSaved(false) }} />
          {p.status === 'verified' && <Muted size={t.size.xs}>If you update it, our team checks the new card before the next payout.</Muted>}
        </Card>
      )}
      {form && (
        <>
          <PanCard current={p} defaultName={kyc.data?.legalName ?? null}
            onSaved={() => { setEditing(false); setSaved(true); pan.reload() }} />
          {editing && <Button label="Cancel" variant="ghost" onPress={() => setEditing(false)} />}
        </>
      )}
    </FormScroll>
  )
}

function Fact({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  const t = useTheme()
  return (
    <View style={{ gap: 2 }}>
      <Muted size={t.size.xs}>{label}</Muted>
      <Txt style={{ color: t.colors.text, fontWeight: t.weight.medium as never, fontFamily: mono ? t.font.mono : undefined, letterSpacing: mono ? 1 : 0 }}>{value}</Txt>
    </View>
  )
}
