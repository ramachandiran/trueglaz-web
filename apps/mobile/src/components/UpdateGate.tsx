import { useEffect } from 'react'
import { BackHandler, Image, Keyboard, Linking, Platform, Pressable, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import Ionicons from '@expo/vector-icons/Ionicons'
import { Txt } from './Txt'
import { Button } from './form'
import { useTheme } from '../theme/ThemeContext'

const SUPPORT_EMAIL = 'support@trueglaz.com'

/** The store this build came from, as it reads after "on": "the App Store" / "Google Play". */
export const storeName = (os: string = Platform.OS) => (os === 'ios' ? 'the App Store' : 'Google Play')

function LinkText({ label, onPress }: { label: string; onPress: () => void }) {
  const t = useTheme()
  return (
    <Pressable accessibilityRole="link" accessibilityLabel={label} onPress={onPress} hitSlop={8}>
      <Txt style={{ color: t.colors.textMuted, fontSize: t.size.sm, textDecorationLine: 'underline' }}>{label}</Txt>
    </Pressable>
  )
}

/**
 * The page that stops a version of the app the server no longer supports.
 *
 * It sits over every screen, signed in or not, the way the offline page does,
 * and has no way past it but the store. Nothing here talks to the server: the
 * person may be in the middle of anything, and the page must always draw.
 */
export function UpdateGate({ current, required, storeUrl, onPrivacy, os }: {
  os?: string
  current: string
  /** Empty when we only know the server refused a payment, not the number. */
  required?: string
  storeUrl: string | null
  onPrivacy?: () => void
}) {
  const t = useTheme()
  const insets = useSafeAreaInsets()
  const open = () => { if (storeUrl) Linking.openURL(storeUrl).catch(() => {}) }

  useEffect(() => {
    // Whatever was being typed is under this page; Back closes the app rather than moving through screens nobody can see.
    Keyboard.dismiss()
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { BackHandler.exitApp(); return true })
    return () => sub.remove()
  }, [])

  return (
    <View accessibilityViewIsModal accessibilityRole="alert"
      style={[StyleSheet.absoluteFill, { backgroundColor: t.colors.bg, zIndex: 1100, elevation: 1100 }]}>
      <View style={{ backgroundColor: t.colors.brand, paddingTop: insets.top + 48, paddingBottom: 56, alignItems: 'center',
        borderBottomLeftRadius: 28, borderBottomRightRadius: 28 }}>
        <Image source={require('../../assets/logo-lockup.png')} accessibilityLabel="TrueGlaz" accessibilityRole="image"
          style={{ width: 208, height: 208 * 300 / 1614, tintColor: t.colors.onBrand }} resizeMode="contain" />
      </View>

      <View style={{ flex: 1, paddingHorizontal: t.space.x5, alignItems: 'center', justifyContent: 'center', paddingBottom: t.space.x4 }}>
        <View style={{ width: 64, height: 64, borderRadius: 32, backgroundColor: t.colors.accentSoft, alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name="arrow-up-circle-outline" size={34} color={t.colors.accentText} />
        </View>
        <Txt accessibilityRole="header" style={{ color: t.colors.text, fontSize: t.size.xl, fontWeight: t.weight.bold as never, textAlign: 'center', marginTop: t.space.x4 }}>
          Update TrueGlaz to continue
        </Txt>
        <Txt style={{ color: t.colors.textMuted, fontSize: t.size.md, textAlign: 'center', marginTop: 10, maxWidth: 340 }}>
          This version is no longer supported. Update to keep buying, selling and tracking your orders. Your account and orders are safe.
        </Txt>

        <View style={{ marginTop: t.space.x6, alignSelf: 'stretch', maxWidth: 340, width: '100%' }}>
          <Button label={`Update on ${storeName(os)}`} variant="cta" onPress={open} />
        </View>
        <Txt style={{ color: t.colors.textMuted, fontSize: t.size.xs, textAlign: 'center', marginTop: 12 }}>
          Your version {current}{required ? ` · Required ${required}` : ''}
        </Txt>
      </View>

      <View style={{ paddingBottom: insets.bottom + 20, alignItems: 'center', gap: 10 }}>
        <LinkText label="Contact support" onPress={() => Linking.openURL(`mailto:${SUPPORT_EMAIL}`).catch(() => {})} />
        {onPrivacy && <LinkText label="Privacy policy" onPress={onPrivacy} />}
      </View>
    </View>
  )
}

/**
 * A newer version exists but this one still works. Same card as the in-app
 * notice, so it reads as part of the app; closing it hides it until the app
 * is opened again.
 */
export function UpdateBanner({ latest, storeUrl, onClose, os }: { os?: string; latest: string; storeUrl: string | null; onClose: () => void }) {
  const t = useTheme()
  const insets = useSafeAreaInsets()
  const open = () => { if (storeUrl) Linking.openURL(storeUrl).catch(() => {}) }
  return (
    <View accessibilityLiveRegion="polite"
      style={{ position: 'absolute', top: insets.top + 8, left: 12, right: 12, zIndex: 1000, elevation: 20 }}>
      <Pressable onPress={open} accessibilityRole="button" accessibilityLabel={`A new version, ${latest}, is available. Update on ${storeName(os)}.`}
        style={{ flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: t.colors.brand, borderRadius: 18, padding: 12, paddingRight: 8,
          shadowColor: '#000', shadowOpacity: 0.35, shadowRadius: 16, shadowOffset: { width: 0, height: 8 } }}>
        <View style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: t.colors.cta, alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name="arrow-up" size={20} color={t.colors.onCta} />
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Txt numberOfLines={1} style={{ color: t.colors.onBrand, fontWeight: t.weight.bold as never, fontSize: t.size.sm }}>A new version is available</Txt>
          <Txt numberOfLines={2} style={{ color: t.colors.onBrandMuted, fontSize: t.size.xs, marginTop: 1 }}>Tap to update on {storeName(os)}</Txt>
        </View>
        <Pressable onPress={onClose} hitSlop={10} accessibilityRole="button" accessibilityLabel="Dismiss"
          style={{ width: 28, height: 28, alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name="close" size={18} color={t.colors.onBrandMuted} />
        </Pressable>
      </Pressable>
    </View>
  )
}
