import { useState } from 'react'
import { View } from 'react-native'
import { api, ApiError, WHATSAPP_CONSENT_TEXT, type WhatsAppStatus } from '@trueglaz/core'
import { BottomSheet } from './BottomSheet'
import { Txt } from './Txt'
import { Button, Field } from './form'
import { Muted } from './ui'
import { Check } from './VaultCover'
import { useTheme } from '../theme/ThemeContext'

/**
 * Turning WhatsApp updates on (TG-232), in two steps: the number and the
 * agreement, then the code sent on WhatsApp itself, which proves the number is
 * theirs. Nothing is sent to anyone who has not done both.
 */
export function WhatsAppSheet({ status, visible, onClose, onDone }: {
  status: WhatsAppStatus; visible: boolean; onClose: () => void; onDone: (s: WhatsAppStatus) => void
}) {
  const t = useTheme()
  const [step, setStep] = useState<1 | 2>(1)
  const [phone, setPhone] = useState(status.suggestedPhone ?? '')
  const [agree, setAgree] = useState(false)
  const [code, setCode] = useState('')
  const [sent, setSent] = useState<{ to: string; dev: string | null } | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  const digits = phone.replace(/\D/g, '').replace(/^91(?=\d{10}$)/, '').replace(/^0(?=\d{10}$)/, '')
  const phoneOk = /^[6-9]\d{9}$/.test(digits)

  async function send() {
    setBusy(true); setErr(null)
    try {
      const r = await api.whatsappStart(digits, agree, 'app')
      setSent({ to: r.sentTo, dev: r.devCode }); setCode(''); setStep(2)
    } catch (e) { setErr(e instanceof ApiError ? e.message : 'We could not send the code. Please try again.') } finally { setBusy(false) }
  }
  async function confirm() {
    setBusy(true); setErr(null)
    try { onDone(await api.whatsappConfirm(code)); setStep(1); setAgree(false); setCode('') }
    catch (e) { setErr(e instanceof ApiError ? e.message : 'That did not work. Please try again.') } finally { setBusy(false) }
  }

  return (
    <BottomSheet visible={visible} onClose={onClose} scroll gap={t.space.x3}
      header={(
        <View style={{ gap: 2 }}>
          <Txt accessibilityRole="header" style={{ color: t.colors.text, fontSize: t.size.lg, fontWeight: t.weight.bold as never }}>
            {step === 1 ? 'Turn on WhatsApp updates' : 'Enter the code'}
          </Txt>
          <Muted size={t.size.xs}>{step === 1 ? 'Step 1 of 2 · we confirm the number is yours' : `Step 2 of 2 · sent on WhatsApp to ${sent?.to ?? ''}`}</Muted>
        </View>
      )}
      footer={step === 1 ? (
        <View style={{ flexDirection: 'row', gap: t.space.x2 }}>
          <Button label="Cancel" variant="ghost" onPress={onClose} style={{ flex: 1 }} />
          <Button label="Send me a code" onPress={() => void send()} loading={busy} disabled={busy || !phoneOk || !agree} style={{ flex: 1.4 }} />
        </View>
      ) : (
        <View style={{ flexDirection: 'row', gap: t.space.x2 }}>
          <Button label="Back" variant="ghost" onPress={() => setStep(1)} disabled={busy} style={{ flex: 1 }} />
          <Button label="Confirm and turn on" onPress={() => void confirm()} loading={busy} disabled={busy || code.length !== 6} style={{ flex: 1.4 }} />
        </View>
      )}>
      {step === 1 ? (
        <>
          <Field label="WhatsApp number (+91)" value={phone} onChangeText={setPhone} keyboardType="phone-pad" inputMode="numeric" autoComplete="tel-national"
            hint={status.suggestedPhone ? 'Filled in from your profile. Change it if you use a different number for WhatsApp.' : '10 digits, the number you use on WhatsApp.'} />
          <Check on={agree} onToggle={() => setAgree(!agree)} label={WHATSAPP_CONSENT_TEXT} />
        </>
      ) : (
        <>
          <Field label="6-digit code" value={code} onChangeText={(v) => setCode(v.replace(/\D/g, '').slice(0, 6))} keyboardType="number-pad" inputMode="numeric"
            autoComplete="one-time-code" hint="Valid for 10 minutes." />
          <Button label="Send it again" variant="ghost" onPress={() => void send()} disabled={busy} />
          {sent?.dev && <Muted size={t.size.xs}>Development build — your code is {sent.dev}</Muted>}
          <Muted size={t.size.xs}>You get a short welcome message so you know it works. We record when and how you agreed.</Muted>
        </>
      )}
      {err && <Txt style={{ color: t.colors.bad, fontSize: t.size.sm }}>{err}</Txt>}
    </BottomSheet>
  )
}
