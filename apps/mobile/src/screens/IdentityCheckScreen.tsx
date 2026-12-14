import { View } from 'react-native'
import { api, dateOnly, kycStatusLabel, useApi, type KycStatus } from '@trueglaz/core'
import { FormScroll } from '../components/FormScroll'
import { Txt } from '../components/Txt'
import { Badge, Card, Muted } from '../components/ui'
import { LoadError, SkeletonForm } from '../components/States'
import { Button } from '../components/form'
import { useTheme } from '../theme/ThemeContext'

/**
 * The seller's identity check (TG-331): where it stands, what our team asked
 * for, and the way to start or redo it. Opened from Profile and from the
 * "please redo your identity check" notification and its reminder.
 *
 * The check itself is the same flow as when someone first starts selling, so
 * the button goes there rather than keeping a second copy of it.
 */
export function IdentityCheckScreen({ navigation }: { navigation: any }) {
  const t = useTheme()
  const kyc = useApi(() => api.myKyc(), [])
  const requests = useApi(() => api.mySellerRequests().catch(() => []), [])
  const k = kyc.data

  if (kyc.error && !k) return <View style={{ flex: 1, backgroundColor: t.colors.bg }}><LoadError error={kyc.error} what="your identity check" onRetry={kyc.reload} /></View>
  if (!k) return <View style={{ flex: 1, backgroundColor: t.colors.bg }}><SkeletonForm fields={3} /></View>

  const ask = (requests.data ?? []).find((r) => r.kind === 'kyc' && r.status === 'open') ?? null
  const redo = !!ask || k.rejectedReasonCode === 'kyc_redo_requested'
  const label = kycStatusLabel(k.status, redo)
  const doc = k.idType ? `${k.idType === 'aadhaar' ? 'Aadhaar' : k.idType.toUpperCase()} ending ${k.idLast4 ?? '····'}` : null
  const needsAction = redo || k.status === 'not_started' || k.status === 'rejected' || k.status === 'expired'
  const action = redo ? 'Redo identity check' : k.status === 'not_started' ? 'Start identity check' : 'Try again'
  const line = what(k, redo)

  return (
    <FormScroll style={{ flex: 1, backgroundColor: t.colors.bg }} contentContainerStyle={{ padding: t.space.x4, gap: t.space.x4, paddingBottom: t.space.x7 }}>
      <Card style={{ gap: t.space.x3, borderColor: redo ? t.colors.warn : t.colors.border }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: t.space.x2 }}>
          <Txt style={{ color: t.colors.text, fontSize: t.size.lg, fontWeight: t.weight.bold as never }}>Identity check</Txt>
          <Badge label={label.text} tone={label.tone} />
        </View>

        {redo && (
          <View style={{ backgroundColor: t.colors.warnSoft, borderRadius: t.radius.md, padding: t.space.x3, gap: 4 }}>
            <Txt style={{ color: t.colors.text, fontWeight: t.weight.bold as never }}>Our team asked you to redo it</Txt>
            <Txt style={{ color: t.colors.text, fontSize: t.size.sm }}>{ask?.message || 'Please complete your identity check again.'}</Txt>
          </View>
        )}

        <Muted>{line}</Muted>

        {k.legalName && <Fact label="Name" value={k.legalName} />}
        {doc && <Fact label="ID" value={doc} />}
        {k.verifiedAt && <Fact label={k.status === 'verified' && !redo ? 'Verified' : 'Last verified'} value={dateOnly(k.verifiedAt)} />}
        {k.expiresAt && k.status === 'verified' && <Fact label="Valid until" value={dateOnly(k.expiresAt)} />}

        {needsAction && <Button label={action} onPress={() => navigation.navigate('StartSelling')} />}
        {k.status === 'verified' && !redo && (
          <Muted size={t.size.xs}>Your check stays valid until the date above. We will ask you to do it again before then if anything changes.</Muted>
        )}
      </Card>
    </FormScroll>
  )
}

/** One plain sentence on what the status means for selling. */
function what(k: KycStatus, redo: boolean): string {
  if (redo) return 'Until you redo it you cannot send in new items. Items already with us carry on, and payouts wait for the new check.'
  switch (k.status) {
    case 'verified': return k.canSell ? 'You are verified and can sell.' : 'You are verified. Our team is finishing the last review before selling switches on.'
    case 'in_review': return 'Our team is reviewing it. We will tell you as soon as it clears.'
    case 'expired': return 'Your check has expired. Do it again to keep selling.'
    case 'rejected': return 'Your check did not pass. Submit it again with clearer details.'
    default: return 'Verify your identity once to start selling. It takes a few minutes.'
  }
}

function Fact({ label, value }: { label: string; value: string }) {
  const t = useTheme()
  return (
    <View style={{ gap: 2 }}>
      <Muted size={t.size.xs}>{label}</Muted>
      <Txt style={{ color: t.colors.text, fontWeight: t.weight.medium as never }}>{value}</Txt>
    </View>
  )
}
