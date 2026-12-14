import { useRef, useState } from 'react'
import { ActivityIndicator, Platform, View } from 'react-native'
import Ionicons from '@expo/vector-icons/Ionicons'
import * as DocumentPicker from 'expo-document-picker'
import {
  api, dateOnly, useApi, ApiError, shutterCountLabel,
  type ShutterCheck, type ShutterSupport, type VaultItem,
} from '@trueglaz/core'
import { Txt } from './Txt'
import { Button } from './form'
import { Muted } from './ui'
import { Sheet } from './VaultCover'
import { useTheme } from '../theme/ThemeContext'

type Step =
  | { kind: 'intro' }
  | { kind: 'uploading'; name: string; bytes: number; progress: number }
  | { kind: 'reading'; name: string }
  | { kind: 'result'; check: ShutterCheck }
  | { kind: 'error'; message: string }

const mb = (b: number) => `${(b / 1024 / 1024).toFixed(1)} MB`
const n = (v: number) => v.toLocaleString('en-IN')

/** "today", "yesterday", "3 days ago", or the date. */
function ago(iso: string): string {
  const days = Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000)
  if (days <= 0) return 'today'
  if (days === 1) return 'yesterday'
  if (days < 30) return `${days} days ago`
  return dateOnly(iso)
}

/**
 * Read a Vault camera's shutter count from a photo it took recently (TG-334).
 *
 * The owner picks the original file (RAW or the camera's JPEG); it goes straight
 * to the private store, the API reads the count and deletes the file. Nothing is
 * written to the Vault until the owner taps "Use".
 */
export function ShutterCheckSheet({ item, onClose, onSaved, onTypeIt, onEditSerial }: {
  item: VaultItem
  onClose: () => void
  onSaved: (item: VaultItem) => void
  /** Close this and open the shutter-count field to type it in. */
  onTypeIt: () => void
  onEditSerial: () => void
}) {
  const t = useTheme()
  const support = useApi(() => api.shutterSupport(item.id), [item.id])
  const [step, setStep] = useState<Step>({ kind: 'intro' })
  const [tryAnyway, setTryAnyway] = useState(false)
  const [saving, setSaving] = useState(false)
  const abort = useRef<AbortController | null>(null)
  const s = support.data

  async function choose() {
    const r = await DocumentPicker.getDocumentAsync({ type: '*/*', copyToCacheDirectory: true, multiple: false })
    if (r.canceled || !r.assets?.[0]) return
    const a = r.assets[0]
    const ext = a.name.split('.').pop()?.toLowerCase() ?? ''
    if (s && !s.extensions.includes(ext)) {
      setStep({ kind: 'error', message: 'Choose the original photo from the camera: a RAW file (such as CR3, NEF or ARW) or the camera’s own JPEG.' })
      return
    }
    if (s && a.size && a.size > s.maxBytes) {
      setStep({ kind: 'error', message: `That file is ${mb(a.size)}. The limit is ${mb(s.maxBytes)} — try the camera’s JPEG.` })
      return
    }
    const ctl = new AbortController()
    abort.current = ctl
    try {
      setStep({ kind: 'uploading', name: a.name, bytes: a.size ?? 0, progress: 0 })
      // On the web the picker hands back the File itself; on a phone, read it from the cache copy.
      const file: Blob = (Platform.OS === 'web' && (a as { file?: File }).file) || await (await fetch(a.uri)).blob()
      const check = await api.readShutterCount(item.id, file, a.name, {
        signal: ctl.signal,
        onProgress: (f) => setStep({ kind: 'uploading', name: a.name, bytes: file.size, progress: f }),
        onReading: () => setStep({ kind: 'reading', name: a.name }),
      })
      setStep({ kind: 'result', check })
    } catch (e) {
      if (ctl.signal.aborted) { setStep({ kind: 'intro' }); return }
      setStep({ kind: 'error', message: e instanceof ApiError ? e.message : 'The upload did not go through. Please try again.' })
    } finally { abort.current = null }
  }

  async function use(check: ShutterCheck) {
    setSaving(true)
    try { onSaved(await api.applyShutterCount(item.id, check.id)) }
    catch (e) { setStep({ kind: 'error', message: e instanceof ApiError ? e.message : 'Could not save that. Please try again.' }) }
    finally { setSaving(false) }
  }

  const close = () => { abort.current?.abort(); onClose() }

  return (
    <Sheet title="Find the shutter count" onClose={close}>
      <Muted>{item.modelLabel}{item.serial ? ` · serial ends ${item.serial.slice(-4)}` : ''}</Muted>

      {step.kind === 'intro' && (support.loading && !s
        ? <ActivityIndicator color={t.colors.accent} style={{ marginVertical: t.space.x5 }} />
        : s && (s.support === 'not_recorded' || s.support === 'not_yet') && !tryAnyway
          ? <Refusal icon="camera-outline" title="We can’t read the count from this camera."
              body={s.support === 'not_recorded'
                ? `${s.modelLabel} does not record its shutter count in photos. Enter it by hand — an authorised service centre can read it for you.`
                : `We cannot read the count from ${s.modelLabel} photos yet. Enter it by hand for now.`}>
              <Button label="Enter it by hand" onPress={onTypeIt} />
              <Button label="Try a photo anyway" variant="ghost" onPress={() => setTryAnyway(true)} />
            </Refusal>
          : <Intro support={s} onChoose={choose} />)}

      {step.kind === 'uploading' && (
        <View style={{ gap: t.space.x3, paddingVertical: t.space.x3 }}>
          <Txt style={{ color: t.colors.text, fontWeight: t.weight.bold as never }} numberOfLines={1}>Uploading {step.name}</Txt>
          <View style={{ height: 8, borderRadius: 4, backgroundColor: t.colors.bgSunken, overflow: 'hidden' }}
            accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: Math.round(step.progress * 100) }}>
            <View style={{ height: 8, borderRadius: 4, width: `${Math.round(step.progress * 100)}%`, backgroundColor: t.colors.accent }} />
          </View>
          <Muted size={t.size.xs}>{step.bytes ? `${mb(step.bytes)} · ` : ''}{Math.round(step.progress * 100)}%</Muted>
          <Muted>Then we read the count. This takes a few seconds.</Muted>
          <Button label="Cancel" variant="ghost" onPress={() => abort.current?.abort()} />
        </View>
      )}

      {step.kind === 'reading' && (
        <View style={{ alignItems: 'center', gap: t.space.x3, paddingVertical: t.space.x5 }}>
          <ActivityIndicator color={t.colors.accent} />
          <Txt style={{ color: t.colors.text, fontWeight: t.weight.bold as never }}>Reading the count…</Txt>
          <Muted>The file is deleted as soon as it is read.</Muted>
        </View>
      )}

      {step.kind === 'result' && (step.check.status === 'found'
        ? <Found check={step.check} item={item} saving={saving} onUse={() => use(step.check)} onAnother={choose} />
        : <Refusal icon={step.check.status === 'different_camera' ? 'swap-horizontal-outline' : step.check.status === 'too_old' ? 'time-outline' : 'alert-circle-outline'}
            title={TITLES[step.check.status]} body={step.check.message}>
            <Button label={step.check.status === 'too_old' ? 'Choose a newer photo' : 'Choose another file'} onPress={choose} />
            {step.check.status === 'different_camera' && step.check.serialMatches === false && <Button label="Edit the serial number" variant="ghost" onPress={onEditSerial} />}
            {step.check.status === 'not_found' && <Button label="Enter it by hand" variant="ghost" onPress={onTypeIt} />}
          </Refusal>)}

      {step.kind === 'error' && (
        <Refusal icon="alert-circle-outline" title="That did not work." body={step.message}>
          <Button label="Choose a file" onPress={choose} />
        </Refusal>
      )}
    </Sheet>
  )
}

const TITLES: Record<ShutterCheck['status'], string> = {
  found: 'We found it.',
  not_found: 'No shutter count in this photo.',
  unreadable: 'We could not read this file.',
  too_old: 'This photo is too old.',
  no_date: 'This photo has no date.',
  different_camera: 'This photo is from a different camera.',
  used_before: 'This photo was used before.',
}

function Intro({ support, onChoose }: { support: ShutterSupport | null; onChoose: () => void }) {
  const t = useTheme()
  const days = support?.maxAgeDays ?? 7
  const steps: [string, string][] = [
    ['Take a photo with this camera.', 'Any subject, any settings.'],
    ['Pick the original file from the camera: RAW, or the camera’s own JPEG.', 'Not one sent through WhatsApp or edited: those lose the count.'],
    [`Upload it within ${days} days of taking it.`, 'So the count is today’s.'],
  ]
  return (
    <View style={{ gap: t.space.x3 }}>
      <Txt style={{ color: t.colors.text, fontWeight: t.weight.bold as never, fontSize: t.size.md }}>Read it from a photo you just took</Txt>
      {steps.map(([title, sub], i) => (
        <View key={title} style={{ flexDirection: 'row', gap: t.space.x3, alignItems: 'flex-start' }}>
          <View style={{ width: 26, height: 26, borderRadius: 13, backgroundColor: t.colors.accentSoft, alignItems: 'center', justifyContent: 'center' }}>
            <Txt style={{ color: t.colors.accentText, fontWeight: t.weight.bold as never, fontSize: t.size.sm }}>{i + 1}</Txt>
          </View>
          <View style={{ flex: 1 }}>
            <Txt style={{ color: t.colors.text }}>{title}</Txt>
            <Muted size={t.size.xs}>{sub}</Muted>
          </View>
        </View>
      ))}
      <Button label="Choose a photo file" variant="cta" onPress={onChoose} />
      <View style={{ flexDirection: 'row', gap: t.space.x2, alignItems: 'flex-start' }}>
        <Ionicons name="lock-closed-outline" size={14} color={t.colors.textMuted} style={{ marginTop: 2 }} />
        <Muted size={t.size.xs} style={{ flex: 1 }}>We read the count, the camera model and when it was taken, then delete the file. We never keep your photo or where it was taken.</Muted>
      </View>
      {support?.kind === 'total' && (
        <Muted size={t.size.xs}>Canon counts every shot, electronic shutter included, so it shows as total shots.</Muted>
      )}
    </View>
  )
}

function Found({ check, item, saving, onUse, onAnother }: {
  check: ShutterCheck; item: VaultItem; saving: boolean; onUse: () => void; onAnother: () => void
}) {
  const t = useTheme()
  const count = check.shutterCount ?? 0
  const row = (label: string, value: string, ok: boolean | null) => (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: t.space.x3, paddingVertical: 6 }}>
      <Muted>{label}</Muted>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5, flexShrink: 1 }}>
        <Txt style={{ color: t.colors.text, fontWeight: t.weight.medium as never }} numberOfLines={1}>{value}</Txt>
        {ok === true && <Ionicons name="checkmark-circle" size={16} color={t.colors.good} accessibilityLabel="matches" />}
        {ok === false && <Ionicons name="alert-circle" size={16} color={t.colors.warn} accessibilityLabel="does not match" />}
      </View>
    </View>
  )
  return (
    <View style={{ gap: t.space.x3 }}>
      <View>
        <Txt accessibilityRole="header" style={{ color: t.colors.text, fontSize: t.size.lg, fontWeight: t.weight.bold as never }}>We found it.</Txt>
        <Muted>Check this is your camera.</Muted>
      </View>
      <View style={{ backgroundColor: t.colors.bgSunken, borderRadius: t.radius.md, padding: t.space.x4 }}>
        <Muted size={t.size.xs}>{shutterCountLabel(check.kind)}</Muted>
        <Txt style={{ color: t.colors.text, fontSize: 34, fontWeight: t.weight.bold as never, letterSpacing: -0.8 }}>{n(count)}</Txt>
        {check.previousCount != null && check.previousCount !== count && <Muted size={t.size.xs}>Was {n(check.previousCount)} in your Vault</Muted>}
        <View style={{ height: 1, backgroundColor: t.colors.border, marginVertical: t.space.x2 }} />
        {row('Camera', [check.cameraModel].filter(Boolean).join(' ') || '—', check.modelMatches)}
        {row('Serial', check.serialLast4 ? `ends ${check.serialLast4}` : 'not in the photo', check.serialMatches)}
        {check.capturedAt && row('Photo taken', ago(check.capturedAt), null)}
      </View>
      {!check.modelMatches && (
        <Muted size={t.size.xs} style={{ color: t.colors.warn }}>
          The photo says {check.cameraModel}; your Vault says {item.modelLabel}. Use it only if this is the same camera.
        </Muted>
      )}
      {check.kind === 'total' && <Muted size={t.size.xs}>Canon counts every shot, electronic shutter included.</Muted>}
      <Button label={saving ? 'Saving…' : `Use ${n(count)}`} variant="cta" onPress={onUse} loading={saving} disabled={saving} />
      <Button label="Not my camera · choose another file" variant="ghost" onPress={onAnother} disabled={saving} />
      <Muted size={t.size.xs}>It will show as “From a photo” on this camera in your Vault.</Muted>
    </View>
  )
}

function Refusal({ icon, title, body, children }: {
  icon: React.ComponentProps<typeof Ionicons>['name']; title: string; body: string; children: React.ReactNode
}) {
  const t = useTheme()
  return (
    <View style={{ gap: t.space.x3, paddingTop: t.space.x2 }}>
      <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: t.colors.warnSoft, alignItems: 'center', justifyContent: 'center' }}>
        <Ionicons name={icon} size={22} color={t.colors.warn} />
      </View>
      <Txt accessibilityRole="header" style={{ color: t.colors.text, fontSize: t.size.lg, fontWeight: t.weight.bold as never }}>{title}</Txt>
      <Muted>{body}</Muted>
      {children}
    </View>
  )
}

/** The count on a Vault card: "Total shots 133,035 · from a photo, 31 Jan 2025". */
export function shutterLine(item: VaultItem): string | null {
  if (item.shutterCount == null) return null
  const label = item.shutterCountSource === 'photo' ? shutterCountLabel(item.shutterCountKind) : 'Shutter count'
  const from = item.shutterCountSource === 'photo'
    ? ` · from a photo${item.shutterCountReadAt ? `, ${dateOnly(item.shutterCountReadAt)}` : ''}`
    : ''
  return `${label} ${n(item.shutterCount)}${from}`
}
