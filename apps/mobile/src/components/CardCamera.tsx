import { useRef, useState } from 'react'
import { Modal, Pressable, View, useWindowDimensions } from 'react-native'
import { CameraView, useCameraPermissions } from 'expo-camera'
import Ionicons from '@expo/vector-icons/Ionicons'
import { Txt } from './Txt'
import { Button } from './form'

/**
 * A camera for photographing a card (TG-225): the live view with a card-shaped
 * frame to line it up in, darkened outside the frame. The whole picture is
 * kept, not just the frame: the frame is a guide, and a card a little outside
 * it is still a readable card.
 */
export function CardCamera({ visible, title, onClose, onTaken }: {
  visible: boolean
  title: string
  onClose: () => void
  onTaken: (photo: { uri: string; width: number; height: number }) => void
}) {
  const [perm, request] = useCameraPermissions()
  const cam = useRef<CameraView>(null)
  const [busy, setBusy] = useState(false)
  const [torch, setTorch] = useState(false)
  const { width, height } = useWindowDimensions()
  // An ID card is 85.6 × 54 mm.
  const frameW = Math.min(width - 56, 520)
  const frameH = Math.round(frameW / 1.586)
  const top = Math.max(120, Math.round(height * 0.3))

  async function shoot() {
    if (!cam.current || busy) return
    setBusy(true)
    try {
      const p = await cam.current.takePictureAsync({ quality: 0.75, skipProcessing: false })
      if (p) onTaken({ uri: p.uri, width: p.width, height: p.height })
    } finally { setBusy(false) }
  }

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose} presentationStyle="fullScreen">
      <View style={{ flex: 1, backgroundColor: '#0d1418' }}>
        {!perm ? null : !perm.granted ? (
          <View style={{ flex: 1, justifyContent: 'center', padding: 24, gap: 16 }}>
            <Txt style={{ color: '#fff', fontSize: 18, fontWeight: '700' }}>Allow the camera</Txt>
            <Txt style={{ color: '#cfd7dc' }}>TrueGlaz needs the camera to photograph your card. You can also choose a photo from your gallery instead.</Txt>
            <Button label="Allow camera" onPress={() => void request()} />
            <Button label="Not now" variant="ghost" onPress={onClose} />
          </View>
        ) : (
          <>
            <CameraView ref={cam} style={{ flex: 1 }} facing="back" enableTorch={torch} />
            {/* the darkened surround and the frame */}
            <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: 0, height: top, backgroundColor: 'rgba(0,0,0,0.55)' }} />
            <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: top + frameH, bottom: 0, backgroundColor: 'rgba(0,0,0,0.55)' }} />
            <View pointerEvents="none" style={{ position: 'absolute', left: 0, width: (width - frameW) / 2, top, height: frameH, backgroundColor: 'rgba(0,0,0,0.55)' }} />
            <View pointerEvents="none" style={{ position: 'absolute', right: 0, width: (width - frameW) / 2, top, height: frameH, backgroundColor: 'rgba(0,0,0,0.55)' }} />
            <View pointerEvents="none" style={{ position: 'absolute', left: (width - frameW) / 2, top, width: frameW, height: frameH, borderWidth: 3, borderColor: '#fff', borderRadius: 14 }} />
            <Txt pointerEvents="none" style={{ position: 'absolute', left: 24, right: 24, top: top - 64, color: '#fff', textAlign: 'center', fontWeight: '700', fontSize: 16 }}>
              {title}
            </Txt>
            <Txt pointerEvents="none" style={{ position: 'absolute', left: 30, right: 30, top: top + frameH + 16, color: '#cfd7dc', textAlign: 'center', fontSize: 13 }}>
              Hold steady. Avoid glare from lights or windows.
            </Txt>
            {/* controls */}
            <View style={{ position: 'absolute', top: 44, left: 16, right: 16, flexDirection: 'row', justifyContent: 'space-between' }}>
              <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Cancel" hitSlop={12} style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                <Ionicons name="close" size={22} color="#fff" /><Txt style={{ color: '#fff', fontWeight: '600' }}>Cancel</Txt>
              </Pressable>
              <Pressable onPress={() => setTorch(!torch)} accessibilityRole="button" accessibilityLabel={torch ? 'Turn the light off' : 'Turn the light on'} hitSlop={12}>
                <Ionicons name={torch ? 'flash' : 'flash-off'} size={22} color="#fff" />
              </Pressable>
            </View>
            <Pressable onPress={() => void shoot()} accessibilityRole="button" accessibilityLabel="Take photo" disabled={busy}
              style={{ position: 'absolute', bottom: 56, left: (width - 76) / 2, width: 76, height: 76, borderRadius: 38, borderWidth: 5, borderColor: '#fff',
                backgroundColor: busy ? '#9aa5ab' : '#fff' }} />
          </>
        )}
      </View>
    </Modal>
  )
}
