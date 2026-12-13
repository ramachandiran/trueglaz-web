import { useState } from 'react'
import { ScrollView, Switch, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import Ionicons from '@expo/vector-icons/Ionicons'
import { api, ApiError, dateOnly, useApi, type NotificationSettings, type WhatsAppStatus } from '@trueglaz/core'
import { WhatsAppSheet } from '../components/WhatsAppSheet'
import { Txt } from '../components/Txt'
import { Pill, Surface } from '../components/kit'
import { Muted } from '../components/ui'
import { LoadError, SkeletonList } from '../components/States'
import { useTheme } from '../theme/ThemeContext'
import { disablePush, enablePush, openSystemSettings, usePushState } from '../push'

/**
 * What a person hears about, and where: this phone's push on/off, then each
 * kind of message per channel. In-app is always kept; security is always on.
 */
export function NotificationSettingsScreen() {
  const t = useTheme()
  const insets = useSafeAreaInsets()
  const settings = useApi(() => api.notificationSettings(), [])
  const [view, setView] = useState<NotificationSettings | null>(null)
  const [push, refreshPush] = usePushState()
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const s = view ?? settings.data
  // TG-232: WhatsApp is its own card, off until the person agrees and confirms the number.
  const wa = useApi(() => api.whatsappStatus(), [])
  const [waNow, setWaNow] = useState<WhatsAppStatus | null>(null)
  const [waOpen, setWaOpen] = useState(false)
  const [waBusy, setWaBusy] = useState(false)
  const waStatus = waNow ?? wa.data
  const waOn = waStatus?.available === true && waStatus.status === 'on'
  const waKinds = s?.whatsappCategories ?? []
  const changed = (n: WhatsAppStatus) => { setWaNow(n); void api.notificationSettings().then(setView).catch(() => {}) }

  async function toggle(category: string, channel: string, enabled: boolean) {
    setErr(null)
    try { setView(await api.updateNotificationSettings([{ category, channel, enabled }])) }
    catch (e) { setErr(e instanceof ApiError ? e.message : 'Could not save that') }
  }

  const pushChannelOn = !!s?.channels.some((c) => c.code === 'push')

  return (
    <ScrollView style={{ flex: 1, backgroundColor: t.colors.bg }} contentContainerStyle={{ padding: t.space.x4, gap: t.space.x4, paddingBottom: insets.bottom + t.space.x6 }}>
      {pushChannelOn && (
        <Surface style={{ padding: t.space.x4, gap: 10 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <Ionicons name="phone-portrait-outline" size={22} color={t.colors.accent} />
            <Txt style={{ color: t.colors.text, fontSize: t.size.md, fontWeight: t.weight.bold as never, flex: 1 }}>Push on this phone</Txt>
            {push === 'granted' && <Txt style={{ color: t.colors.good, fontSize: t.size.sm, fontWeight: t.weight.bold as never }}>On</Txt>}
          </View>
          {push === 'unsupported' && <Muted size={t.size.sm}>This build of the app cannot receive pushes yet.</Muted>}
          {push === 'undetermined' && (
            <>
              <Muted size={t.size.sm}>Order updates, payouts and quotes as they happen. Nothing between 10 pm and 8 am unless it's a security alert.</Muted>
              <Pill label={busy ? 'Turning on…' : 'Turn on'} block disabled={busy} onPress={async () => { setBusy(true); await enablePush(true); setBusy(false); refreshPush() }} />
            </>
          )}
          {push === 'denied' && (
            <>
              <Muted size={t.size.sm}>Notifications are blocked for TrueGlaz on this phone. Allow them in the phone's settings.</Muted>
              <Pill label="Open phone settings" block variant="ghost" onPress={openSystemSettings} />
            </>
          )}
          {push === 'granted' && (
            <Pill label="Stop pushes on this phone" small variant="ghost" onPress={async () => { await disablePush(true); refreshPush() }} />
          )}
        </Surface>
      )}

      {waStatus?.available && (
        <Surface style={{ padding: t.space.x4, gap: 10, borderWidth: waOn ? 1.5 : 0, borderColor: '#25D366' }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <Ionicons name="logo-whatsapp" size={22} color={waOn ? '#25D366' : t.colors.textMuted} />
            <Txt style={{ color: t.colors.text, fontSize: t.size.md, fontWeight: t.weight.bold as never, flex: 1 }}>WhatsApp updates</Txt>
            <Txt style={{ color: waOn ? t.colors.good : t.colors.textMuted, fontSize: t.size.sm, fontWeight: t.weight.bold as never }}>{waOn ? 'On' : 'Off'}</Txt>
          </View>
          <Muted size={t.size.sm}>
            {waOn ? `Sent to ${waStatus.phoneMasked}${waStatus.confirmedAt ? ` · confirmed with a code on ${dateOnly(waStatus.confirmedAt)}` : ''}`
              : waStatus.status === 'stopped' ? 'You replied STOP, so these are off. You can turn them back on.'
              : 'Get order, payout and selling updates on WhatsApp too. Off until you turn it on.'}
          </Muted>
          {waOn ? (
            <View style={{ flexDirection: 'row', gap: t.space.x2 }}>
              <Pill label="Change number" small variant="ghost" onPress={() => setWaOpen(true)} />
              <Pill label={waBusy ? 'Turning off…' : 'Turn off'} small variant="ghost" disabled={waBusy}
                onPress={async () => { setWaBusy(true); try { changed(await api.whatsappOff()) } finally { setWaBusy(false) } }} />
            </View>
          ) : (
            <Pill label="Turn on WhatsApp" block onPress={() => setWaOpen(true)} />
          )}
          <WhatsAppSheet status={waStatus} visible={waOpen} onClose={() => setWaOpen(false)} onDone={(n) => { setWaOpen(false); changed(n) }} />
        </Surface>
      )}

      {settings.error && !s && <LoadError error={settings.error} what="your notification settings" onRetry={settings.reload} style={{ padding: 0, paddingTop: t.space.x5 }} />}
      {settings.loading && !s && !settings.error && <SkeletonList rows count={4} style={{ padding: 0 }} />}
      {s && s.channels.length === 0 && (
        <Muted size={t.size.sm}>You get every update in the app's Notifications. Email, WhatsApp and push aren't switched on yet.</Muted>
      )}
      {s && s.channels.length > 0 && (
        <View style={{ gap: t.space.x3 }}>
          <Txt style={{ color: t.colors.text, fontSize: t.size.md, fontWeight: t.weight.bold as never }}>What you hear about</Txt>
          <Muted size={t.size.xs}>Everything always shows in the app's Notifications too.</Muted>
          {s.categories.map((c) => (
            <Surface key={c.code} style={{ padding: t.space.x4, gap: 8 }}>
              <Txt style={{ color: t.colors.text, fontSize: t.size.sm, fontWeight: t.weight.bold as never }}>{c.label}</Txt>
              <Muted size={t.size.xs}>{c.hint}</Muted>
              {s.channels.filter((ch) => ch.code !== 'whatsapp' || (waOn && waKinds.includes(c.code))).map((ch) => (
                <View key={ch.code} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 40 }}>
                  <Txt style={{ color: t.colors.text, fontSize: t.size.sm }}>{ch.label}</Txt>
                  <Switch
                    value={s.enabled[c.code]?.[ch.code] !== false}
                    disabled={c.locked}
                    onValueChange={(v) => toggle(c.code, ch.code, v)}
                    trackColor={{ true: t.colors.cta, false: t.colors.bgSunken }}
                    thumbColor="#ffffff"
                    accessibilityLabel={`${c.label} by ${ch.label}`}
                  />
                </View>
              ))}
            </Surface>
          ))}
          {err && <Txt style={{ color: t.colors.bad, fontSize: t.size.sm }}>{err}</Txt>}
        </View>
      )}
    </ScrollView>
  )
}
