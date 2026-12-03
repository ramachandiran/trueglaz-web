import { useState } from 'react'
import { Image, Pressable, View } from 'react-native'
import Ionicons from '@expo/vector-icons/Ionicons'
import * as ImagePicker from 'expo-image-picker'
import * as ImageManipulator from 'expo-image-manipulator'
import { api, ApiError, isValidPan, normalisePan, type PanPhoto, type PanView } from '@trueglaz/core'
import { Txt } from './Txt'
import { Button, Field } from './form'
import { Card, Muted, SectionTitle } from './ui'
import { Check } from './VaultCover'
import { CardCamera } from './CardCamera'
import { useTheme } from '../theme/ThemeContext'

/**
 * The PAN step in the app (TG-225): number, name, a photo of the card taken
 * with the framed camera or chosen from the gallery, and consent. The photo
 * uploads as soon as it is taken (as a JPEG no wider than 2000 px), so Save is
 * one quick call. Nothing after this shows the full number.
 */
export function PanCard({ current, defaultName, onSaved }: {
  current: PanView | null
  defaultName?: string | null
  onSaved: (v: PanView) => void
}) {
  const t = useTheme()
  const [pan, setPan] = useState('')
  const [name, setName] = useState(current?.nameOnPan ?? defaultName ?? '')
  const [photo, setPhoto] = useState<PanPhoto | null>(null)
  const [preview, setPreview] = useState<string | null>(null)
  const [consent, setConsent] = useState(false)
  const [camera, setCamera] = useState(false)
  const [busy, setBusy] = useState<'upload' | 'save' | null>(null)
  const [err, setErr] = useState<string | null>(null)

  const panOk = isValidPan(pan)
  const panBad = pan.length === 10 && !panOk
  const ready = panOk && name.trim().length >= 2 && !!photo && consent && !busy

  async function upload(asset: { uri: string; width?: number }) {
    setBusy('upload'); setErr(null)
    try {
      const actions = asset.width && asset.width > 2000 ? [{ resize: { width: 2000 } }] : []
      const out = await ImageManipulator.manipulateAsync(asset.uri, actions, { compress: 0.75, format: ImageManipulator.SaveFormat.JPEG })
      const blob = await (await fetch(out.uri)).blob()
      setPhoto(await api.uploadPanPhoto(blob, 'image/jpeg', 'pan-card.jpg'))
      setPreview(out.uri)
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : 'The upload did not go through. Please try again.')
    } finally { setBusy(null) }
  }

  async function gallery() {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync()
    if (!perm.granted) { setErr('Allow access to your photos to choose the card, or take a photo instead.'); return }
    const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.8, allowsMultipleSelection: false })
    if (!r.canceled && r.assets[0]) await upload(r.assets[0])
  }

  async function save() {
    if (!ready || !photo) return
    setBusy('save'); setErr(null)
    try {
      onSaved(await api.savePan({ pan, nameOnPan: name.trim(), photoId: photo.id, consent }))
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : 'We could not save your PAN. Please try again.')
    } finally { setBusy(null) }
  }

  const bigBtn = (on: boolean) => ({
    flex: 1, minHeight: 88, borderRadius: 14, alignItems: 'center' as const, justifyContent: 'center' as const, gap: 4, padding: 8,
    backgroundColor: t.colors.bgRaised, borderWidth: on ? 2 : 1.5, borderColor: on ? t.colors.text : t.colors.border,
  })

  return (
    <Card style={{ gap: t.space.x3 }}>
      {current?.status === 'rejected' && (
        <View style={{ backgroundColor: t.colors.warnSoft, borderRadius: t.radius.md, padding: t.space.x3 }}>
          <Txt style={{ color: t.colors.warn, fontWeight: t.weight.bold as never, fontSize: t.size.sm }}>
            {current.rejectedReason ? `Please upload your PAN card again. ${current.rejectedReason}` : 'Please upload your PAN card again.'}
          </Txt>
        </View>
      )}
      <SectionTitle>{current && current.status !== 'none' ? 'Update your PAN card' : 'Add your PAN card'}</SectionTitle>
      <Muted size={t.size.xs}>Type your PAN, then add a photo of the front of the card.</Muted>

      <Field label="PAN number" value={pan} onChangeText={(v) => setPan(normalisePan(v))} placeholder="ABCDE1234F"
        autoCapitalize="characters" autoCorrect={false} autoComplete="off"
        hint={panBad ? 'That does not look like a PAN: 5 letters, 4 numbers, then 1 letter.' : '10 characters: 5 letters, 4 numbers, 1 letter'}
        style={{ fontFamily: 'monospace', letterSpacing: 1 }} />
      <Field label="Name on the PAN card" value={name} onChangeText={setName} autoComplete="name"
        hint={defaultName ? 'Filled in from your identity check. Change it if the card differs.' : undefined} />

      <Txt style={{ color: t.colors.text, fontSize: t.size.sm, fontWeight: t.weight.bold as never }}>Photo of your PAN card</Txt>
      {!photo ? (
        <>
          <View style={{ flexDirection: 'row', gap: t.space.x2 }}>
            <Pressable style={bigBtn(true)} onPress={() => setCamera(true)} accessibilityRole="button" accessibilityLabel="Take photo" disabled={!!busy}>
              <Ionicons name="camera-outline" size={26} color={t.colors.text} />
              <Txt style={{ color: t.colors.text, fontWeight: t.weight.bold as never, fontSize: t.size.sm }}>Take photo</Txt>
            </Pressable>
            <Pressable style={bigBtn(false)} onPress={() => void gallery()} accessibilityRole="button" accessibilityLabel="Choose from gallery" disabled={!!busy}>
              <Ionicons name="images-outline" size={26} color={t.colors.text} />
              <Txt style={{ color: t.colors.text, fontWeight: t.weight.bold as never, fontSize: t.size.sm, textAlign: 'center' }}>Choose from gallery</Txt>
            </Pressable>
          </View>
          {busy === 'upload'
            ? <Muted size={t.size.xs}>Uploading…</Muted>
            : <Muted size={t.size.xs}>• Front side, all four corners in view{'\n'}• Flat surface, good light, no glare</Muted>}
        </>
      ) : (
        <>
          {preview && <Image source={{ uri: preview }} accessibilityLabel="Your PAN card" resizeMode="cover"
            style={{ width: '100%', aspectRatio: 1.586, borderRadius: t.radius.md, backgroundColor: t.colors.bgSunken }} />}
          <Muted size={t.size.xs}>Check the number and your name are easy to read before saving.</Muted>
          <View style={{ flexDirection: 'row', gap: t.space.x2 }}>
            <Button label="Retake" variant="ghost" style={{ flex: 1 }} onPress={() => { setPhoto(null); setPreview(null); setCamera(true) }} />
            <Button label="Choose another" variant="ghost" style={{ flex: 1 }} onPress={() => void gallery()} />
          </View>
        </>
      )}

      <Check on={consent} onToggle={() => setConsent(!consent)}
        label={`I agree to TrueGlaz keeping my PAN and its photo to report tax on my sales. Stored encrypted; staff see ${panOk ? `${pan.slice(0, 5)}****${pan.slice(-1)}` : 'ABCDE****F'}.`} />

      {err && <Txt style={{ color: t.colors.bad, fontSize: t.size.sm }}>{err}</Txt>}
      <Button label={busy === 'save' ? 'Saving…' : 'Save PAN and continue'} disabled={!ready} loading={busy === 'save'} onPress={() => void save()} />
      <Muted size={t.size.xs}>Stored encrypted in India. Only our finance team can see the full number.</Muted>

      <CardCamera visible={camera} title={'Fit the front of your PAN card\ninside the frame'} onClose={() => setCamera(false)}
        onTaken={(p) => { setCamera(false); void upload(p) }} />
    </Card>
  )
}
