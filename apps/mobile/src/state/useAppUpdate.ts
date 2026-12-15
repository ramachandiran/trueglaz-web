import { useCallback, useEffect, useState } from 'react'
import { AppState, Platform } from 'react-native'
import Constants from 'expo-constants'
import { api, onUpdateRequired, setClientInfo, updateState, type AppVersionRules } from '@trueglaz/core'

/**
 * Whether this copy of the app may still be used (TG-340).
 *
 * The rules live on the server (GET /meta → app): the oldest version that may be
 * used, the newest published, and the store link. The app asks when it opens and
 * each time it comes back to the foreground, and puts up the update page or a
 * closable reminder.
 *
 * It fails open. If the server cannot be reached, answers badly, or has no rule,
 * the app opens as normal: a server problem must never lock anyone out.
 */
const OS: 'ios' | 'android' | null = Platform.OS === 'ios' || Platform.OS === 'android' ? Platform.OS : null

/**
 * The version in app.json, which the stores show. The two TEST_ variables let a
 * developer pretend to be an old iPhone or Android build in the simulator or on
 * the web build; they only work in a development build (`__DEV__`), never in
 * anything shipped.
 */
export const installedVersion: string | null =
  (__DEV__ && process.env.EXPO_PUBLIC_TEST_APP_VERSION) || Constants.expoConfig?.version || null
const PLATFORM: 'ios' | 'android' | null =
  (__DEV__ && (process.env.EXPO_PUBLIC_TEST_APP_PLATFORM as 'ios' | 'android' | undefined)) || OS

// At import, not in an effect: even the first calls the app makes say what version it is.
setClientInfo(PLATFORM && installedVersion ? { platform: PLATFORM, version: installedVersion } : null)

/** Where the update button goes when the server has no link for this platform yet: at least somewhere we own. */
const FALLBACK_URL = 'https://trueglaz.com'

export function useAppUpdate() {
  const [rules, setRules] = useState<AppVersionRules | null>(null)
  const [refused, setRefused] = useState(false) // the server said 426: too old to pay
  const [closed, setClosed] = useState(false)   // the reminder was closed this time the app was open

  const check = useCallback(async () => {
    if (!PLATFORM) return
    try {
      const meta = await api.meta()
      setRules(meta.app?.[PLATFORM] ?? null)
      setRefused(false) // the numbers decide from here
    } catch { /* fail open: keep whatever we last knew, open normally if nothing */ }
  }, [])

  useEffect(() => {
    void check()
    const sub = AppState.addEventListener('change', (s) => { if (s === 'active') void check() })
    // A payment was refused as too old: stop at the update page now, then read the numbers.
    onUpdateRequired(() => { setRefused(true); void check() })
    return () => { sub.remove(); onUpdateRequired(null) }
  }, [check])

  const state = updateState(installedVersion, rules)
  return {
    block: state === 'block' || refused,
    remind: state === 'remind' && !closed,
    current: installedVersion ?? '',
    required: rules?.minVersion || '',
    latest: rules?.latestVersion || '',
    storeUrl: rules?.storeUrl || FALLBACK_URL,
    os: PLATFORM ?? undefined,
    close: () => setClosed(true),
  }
}
