import { useFonts } from 'expo-font'
import { StatusBar } from 'expo-status-bar'
import { AppState, KeyboardAvoidingView, View } from 'react-native'
import { NavigationContainer, DefaultTheme, DarkTheme, createNavigationContainerRef, useNavigation } from '@react-navigation/native'
import { createNativeStackNavigator } from '@react-navigation/native-stack'
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs'
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context'
import {
  api, setApiOrigin, setOnline, setStorage, SessionProvider, useApi, useSession,
} from '@trueglaz/core'
import { API_ORIGIN } from './src/config'
import { nativeStorage } from './src/state/nativeStorage'
import Ionicons from '@expo/vector-icons/Ionicons'
import { useEffect, type ComponentProps } from 'react'
import { Loading } from './src/components/ui'
import { mobileFontAssets, mobileFontFamily } from './src/theme/fonts'
import { ThemeProvider, useTheme } from './src/theme/ThemeContext'
import { SignInScreen } from './src/screens/SignInScreen'
import { HomeScreen } from './src/screens/HomeScreen'
import { CatalogScreen } from './src/screens/CatalogScreen'
import { ListingDetailScreen } from './src/screens/ListingDetailScreen'
import { OrderPlacedScreen } from './src/screens/OrderPlacedScreen'
import { CheckoutScreen } from './src/screens/CheckoutScreen'
import { OrdersScreen } from './src/screens/OrdersScreen'
import { OrderDetailScreen } from './src/screens/OrderDetailScreen'
import { PayScreen } from './src/screens/PayScreen'
import { SellScreen } from './src/screens/SellScreen'
import { SellerItemScreen } from './src/screens/SellerItemScreen'
import { WantedBoardScreen } from './src/screens/WantedBoardScreen'
import { NewItemScreen } from './src/screens/NewItemScreen'
import { StartSellingScreen } from './src/screens/StartSellingScreen'
import { AddPanScreen } from './src/screens/AddPanScreen'
import { IdentityCheckScreen } from './src/screens/IdentityCheckScreen'
import { ProfileScreen } from './src/screens/ProfileScreen'
import { VaultScreen } from './src/screens/VaultScreen'
import { NotificationsScreen } from './src/screens/NotificationsScreen'
import { AddressesScreen } from './src/screens/AddressesScreen'
import { WishlistScreen } from './src/screens/WishlistScreen'
import { PayoutAccountScreen } from './src/screens/PayoutAccountScreen'
import { DeleteAccountScreen } from './src/screens/DeleteAccountScreen'
import { NotificationSettingsScreen } from './src/screens/NotificationSettingsScreen'
import { InvoiceScreen } from './src/screens/InvoiceScreen'
import { onPushReceived, setBadge, usePushWhileSignedIn } from './src/push'
import { InAppBanner, noteInbox, resetInbox } from './src/components/InAppBanner'
import { DialogHost } from './src/components/Confirm'
import { OfflineGate, useOfflineGate } from './src/components/OfflineGate'
import * as Network from 'expo-network'
import * as WebBrowser from 'expo-web-browser'
import { UpdateGate, UpdateBanner } from './src/components/UpdateGate'
import { useAppUpdate } from './src/state/useAppUpdate'

const navRef = createNavigationContainerRef<any>()

/** The React Native adapter for core's storage port: the session in the Keychain/Keystore (src/state/nativeStorage). */
setStorage(nativeStorage)

/** Follow the phone's connection: "no network" or "network but no internet" both count as offline. */
function useConnectivity() {
  useEffect(() => {
    const apply = (s: { isConnected?: boolean | null; isInternetReachable?: boolean | null }) =>
      setOnline(s.isConnected !== false && s.isInternetReachable !== false)
    Network.getNetworkStateAsync().then(apply).catch(() => {})
    const sub = Network.addNetworkStateListener(apply)
    return () => sub.remove()
  }, [])
}
setApiOrigin(API_ORIGIN)

const Tabs = createBottomTabNavigator()
const Root = createNativeStackNavigator()

type IoniconName = ComponentProps<typeof Ionicons>['name']
/** A tab icon that fills in when the tab is focused and outlines when it isn't. */
function tabIcon(outline: IoniconName, filled: IoniconName) {
  return ({ color, size, focused }: { color: string; size: number; focused: boolean }) =>
    <Ionicons name={focused ? filled : outline} size={size ?? 24} color={color} />
}

function MainTabs() {
  const t = useTheme()
  const tabInsets = useSafeAreaInsets()
  const navigation = useNavigation()
  // The unread badge on the Profile tab. Refetch whenever the tabs regain
  // focus — i.e. coming back from the Notifications screen after reading
  // something, or any other stacked screen — so the count never goes stale.
  const notif = useApi(() => api.notifications(), [])
  useEffect(() => navigation.addListener('focus', () => notif.reload()), [navigation]) // eslint-disable-line react-hooks/exhaustive-deps
  // New ones arrive while you are already on a tab: check every 30 s while the
  // app is open, at once when it comes back to the front, and when a push lands.
  useEffect(() => {
    const id = setInterval(() => { if (AppState.currentState === 'active') notif.reload() }, 30_000)
    const app = AppState.addEventListener('change', (s) => { if (s === 'active') notif.reload() })
    const off = onPushReceived(() => notif.reload())
    return () => { clearInterval(id); app.remove(); off() }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  // Capped like the Profile row badge: the tab badge has no room for three digits.
  const unread = notif.data?.unread ? (notif.data.unread > 99 ? '99+' : notif.data.unread) : undefined
  // Pushes: register this phone if already allowed, and open what a tapped one is about.
  usePushWhileSignedIn(navigation)
  useEffect(() => {
    if (!notif.data) return
    setBadge(notif.data.unread)
    // Anything new since the last look slides in as a banner (TG-123).
    noteInbox(notif.data.items)
  }, [notif.data])
  return (
    <>
    <Tabs.Navigator
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: t.colors.accentText,
        tabBarInactiveTintColor: t.colors.textMuted,
        // A fixed shape: room for icon and label above the phone's own bar,
        // and labels that do not grow with the font setting (TG-124).
        tabBarLabelStyle: { fontFamily: mobileFontFamily.medium, fontSize: 11, lineHeight: 14, marginBottom: 2 },
        tabBarAllowFontScaling: false,
        // The tab bar would otherwise ride up on the keyboard and cover the field (TG-141).
        tabBarHideOnKeyboard: true,
        // Rounded on top and lifted on a soft shadow instead of a hard top border.
        tabBarStyle: {
          backgroundColor: t.colors.bgRaised, borderTopWidth: 0,
          borderTopLeftRadius: 16, borderTopRightRadius: 16,
          height: 62 + tabInsets.bottom, paddingTop: 6, paddingBottom: Math.max(tabInsets.bottom, 6),
          shadowColor: '#000', shadowOpacity: t.name === 'dark' ? 0.4 : 0.08, shadowRadius: 16, shadowOffset: { width: 0, height: -4 }, elevation: 12,
        },
      }}
    >
      <Tabs.Screen name="Home" component={HomeScreen} options={{ tabBarIcon: tabIcon('home-outline', 'home') }} />
      <Tabs.Screen name="Shop" component={CatalogScreen} options={{ tabBarIcon: tabIcon('search-outline', 'search') }} />
      <Tabs.Screen name="Sell" component={SellScreen} options={{ tabBarIcon: tabIcon('cube-outline', 'cube') }} />
      <Tabs.Screen name="Vault" component={VaultScreen} options={{ tabBarIcon: tabIcon('shield-checkmark-outline', 'shield-checkmark') }} />
      <Tabs.Screen name="Profile" component={ProfileScreen} options={{ tabBarIcon: tabIcon('person-outline', 'person'), tabBarBadge: unread,
        // The brand orange with dark navy on it (6.1:1), not the stock red with white (3.6:1).
        tabBarBadgeStyle: { backgroundColor: t.colors.cta, color: t.colors.onCta, fontSize: 10, minWidth: 18, maxWidth: 40, paddingHorizontal: 4 } }} />
    </Tabs.Navigator>
    </>
  )
}

function AppStack() {
  const t = useTheme()
  // Edge to edge on Android 15 (TG-124): every stacked screen ends above the
  // system navigation bar, whatever kind the phone has. The few screens that
  // place their own bottom bar opt out and pad themselves.
  const insets = useSafeAreaInsets()
  const ownBottom = { contentStyle: { backgroundColor: t.colors.bg } }
  return (
    <Root.Navigator
      // Edge to edge, Android no longer shrinks the screen for the keyboard;
      // every stacked screen moves its content up instead (TG-124).
      screenLayout={({ children, options }) => (
        <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}
          keyboardVerticalOffset={options.headerShown === false ? 0 : insets.top + 56}>{children}</KeyboardAvoidingView>
      )}
      screenOptions={{
        // Just the arrow: the screen behind is the tab bar, called "Tabs" (TG-143).
        headerBackButtonDisplayMode: 'minimal',
        headerStyle: { backgroundColor: t.colors.bgRaised },
        headerTintColor: t.colors.text,
        headerTitleStyle: { fontFamily: mobileFontFamily.bold },
        contentStyle: { backgroundColor: t.colors.bg, paddingBottom: insets.bottom },
      }}
    >
      <Root.Screen name="Tabs" component={MainTabs} options={{ headerShown: false, title: 'Back', ...ownBottom }} />
      <Root.Screen name="Listing" component={ListingDetailScreen} options={{ headerShown: false, ...ownBottom }} />
      <Root.Screen name="Checkout" component={CheckoutScreen} options={{ title: 'Checkout' }} />
      <Root.Screen name="OrderDetail" component={OrderDetailScreen} options={{ headerShown: false }} />
      {/* Off the tab bar (TG-111): reached from the home order card and Profile. */}
      <Root.Screen name="Orders" component={OrdersScreen} options={{ headerShown: false }} />
      <Root.Screen name="Invoice" component={InvoiceScreen} options={({ route }: any) => ({ title: route.params?.invoiceNumber ? `Invoice ${route.params.invoiceNumber}` : 'Invoice' })} />
      <Root.Screen name="Pay" component={PayScreen} options={{ title: 'Payment' }} />
      <Root.Screen name="OrderPlaced" component={OrderPlacedScreen} options={{ headerShown: false, gestureEnabled: false, ...ownBottom }} />
      <Root.Screen name="SellerItem" component={SellerItemScreen} options={{ headerShown: false }} />
      <Root.Screen name="NewItem" component={NewItemScreen} options={{ title: 'Add an item' }} />
      <Root.Screen name="StartSelling" component={StartSellingScreen} options={{ title: 'Start selling' }} />
      <Root.Screen name="AddPan" component={AddPanScreen} options={{ title: 'PAN card' }} />
      <Root.Screen name="IdentityCheck" component={IdentityCheckScreen} options={{ title: 'Identity check' }} />
      <Root.Screen name="Notifications" component={NotificationsScreen} options={{ title: 'Notifications' }} />
      <Root.Screen name="Addresses" component={AddressesScreen} options={{ title: 'Addresses' }} />
      <Root.Screen name="Wishlist" component={WishlistScreen} options={{ headerShown: false }} />
      {/* TG-327: the board of what buyers are asking for; open to signed-out visitors too, as on the website. */}
      <Root.Screen name="Wanted" component={WantedBoardScreen} options={{ headerShown: false }} />
      <Root.Screen name="PayoutAccount" component={PayoutAccountScreen} options={{ title: 'Payout account' }} />
      <Root.Screen name="DeleteAccount" component={DeleteAccountScreen} options={{ title: 'Your data and account' }} />
      <Root.Screen name="NotificationSettings" component={NotificationSettingsScreen} options={{ title: 'Notification settings', ...ownBottom }} />
    </Root.Navigator>
  )
}

function AuthStack() {
  return (
    <Root.Navigator screenOptions={{ headerShown: false }}>
      <Root.Screen name="SignIn" component={SignInScreen} />
    </Root.Navigator>
  )
}

function Routes() {
  const t = useTheme()
  const { session, ready } = useSession()
  const navTheme = {
    ...(t.name === 'dark' ? DarkTheme : DefaultTheme),
    colors: {
      ...(t.name === 'dark' ? DarkTheme : DefaultTheme).colors,
      background: t.colors.bg, card: t.colors.bgRaised, text: t.colors.text,
      border: t.colors.border, primary: t.colors.accentText,
    },
  }
  useEffect(() => { if (!session) resetInbox() }, [session])
  useConnectivity()
  const offline = useOfflineGate()
  // A version of the app the server no longer supports is stopped at one page; a newer one gets a reminder (TG-340).
  const update = useAppUpdate()
  if (!ready) return <View style={{ flex: 1, backgroundColor: t.colors.bg }}><Loading /></View>
  return (
    <NavigationContainer theme={navTheme} ref={navRef}>
      <StatusBar style={t.name === 'dark' ? 'light' : 'dark'} />
      {/* Offline, the screens stay mounted (so typing is kept) but are hidden from screen readers too (TG-157). */}
      <View style={{ flex: 1 }} importantForAccessibility={offline || update.block ? 'no-hide-descendants' : 'auto'} accessibilityElementsHidden={offline || update.block}>
        {session ? <AppStack /> : <AuthStack />}
        {session && !offline && <InAppBanner navRef={navRef as never} />}
        {session && !offline && !update.block && update.remind && <UpdateBanner latest={update.latest} storeUrl={update.storeUrl} os={update.os} onClose={update.close} />}
      </View>
      <OfflineGate shown={offline} />
      {update.block && (
        <UpdateGate current={update.current} required={update.required} storeUrl={update.storeUrl} os={update.os}
          onPrivacy={() => { WebBrowser.openBrowserAsync(`${API_ORIGIN.replace(/\/$/, '')}/privacy`).catch(() => {}) }} />
      )}
      <DialogHost />
    </NavigationContainer>
  )
}

export default function App() {
  const [fontsLoaded] = useFonts(mobileFontAssets)
  if (!fontsLoaded) return null
  return (
    <SafeAreaProvider>
      <ThemeProvider>
        <SessionProvider>
          <Routes />
        </SessionProvider>
      </ThemeProvider>
    </SafeAreaProvider>
  )
}
