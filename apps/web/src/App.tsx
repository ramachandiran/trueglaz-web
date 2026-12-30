import { OfflineNotice } from './components/OfflineNotice'
import { DemoBanner } from './components/DemoBanner'
import { BrowserRouter, Navigate, Route, Routes, useLocation, useParams, useSearchParams } from 'react-router-dom'
import { isOps, isSeller, isStaff, useSession } from '@trueglaz/core'
import { AppShell } from './components/AppShell'
import { StaffShell } from './components/StaffShell'
import { storedMarketView } from './state/useMarketView'
import { Guard } from './components/Guard'
import { TeamPage } from './pages/TeamPage'
import { DigilockerReturnPage } from './pages/DigilockerReturnPage'
import { ContactPage } from './pages/ContactPage'
import { HowItWorksPage } from './pages/HowItWorksPage'
import { PrivacyPage } from './pages/PrivacyPage'
import { TermsPage } from './pages/TermsPage'
import { RefundPolicyPage } from './pages/RefundPolicyPage'
import { BalanceSheetPage } from './pages/BalanceSheetPage'
import { NotificationsPage } from './pages/NotificationsPage'
import { AuditPage } from './pages/AuditPage'
import { Loading } from './components/ui'
import { AdminPage } from './pages/AdminPage'
import { AdminModelsPage } from './pages/AdminModelsPage'
import { SettingsLayout } from './pages/settings/SettingsLayout'
import { SettingsOverview } from './pages/settings/SettingsOverview'
import { SettingsGroupPage } from './pages/settings/SettingsGroupPage'
import { FeesSettingsPage } from './pages/settings/FeesSettingsPage'
import { CompanySettingsPage } from './pages/settings/CompanySettingsPage'
import { CatalogueSettingsPage } from './pages/settings/CatalogueSettingsPage'
import { StaffUsersPage } from './pages/StaffUsersPage'
import { StaffUserDetailPage } from './pages/StaffUserDetailPage'
import { CatalogPage } from './pages/CatalogPage'
import { HomePage } from './pages/HomePage'
import { CheckoutPage } from './pages/CheckoutPage'
import { PaymentReturnPage } from './pages/PaymentReturnPage'
import { FulfilmentRecordPage } from './pages/FulfilmentPage'
import { ReturnsPage } from './pages/ReturnsPage'
import { BuyerOrdersPage, FulfilmentRedirect, ReturnsRedirect } from './pages/BuyerOrdersPage'
import { InsuranceDeskPage } from './pages/InsuranceDeskPage'
import { StaffHomePage } from './pages/StaffHomePage'
import { InspectPage } from './pages/InspectPage'
import { InventoryDashboard } from './pages/InventoryDashboard'
import { ItemDetailPage } from './pages/ItemDetailPage'
import { ListingDetailPage } from './pages/ListingDetailPage'
import { NewSubmissionPage } from './pages/NewSubmissionPage'
import { SubmissionLinkPage } from './pages/SubmissionLinkPage'
import { OpsPage } from './pages/OpsPage'
import { OrdersPage } from './pages/OrdersPage'
import { ProfilePage } from './pages/ProfilePage'
import { SellPage } from './pages/SellPage'
import { SellerHomePage } from './pages/SellerHomePage'
import { VaultPage } from './pages/VaultPage'
import { WantedPage } from './pages/WantedPage'
import { WishlistPage } from './pages/WishlistPage'
import { DeleteAccountPage } from './pages/DeleteAccountPage'
import { SignInPage } from './pages/SignInPage'
import { NavTracker } from './state/navTrail'
import { RouteTitle } from './state/usePageTitle'
import { UnitPage } from './pages/UnitPage'
import { PayoutPage } from './pages/PayoutPage'
import { RefundPage } from './pages/RefundPage'
import { NotFoundPage } from './pages/NotFoundPage'

/**
 * Smart home page that redirects based on user role.
 * - Staff / Admin → the admin console home (/admin): what is waiting, how the shelf is doing, what just moved
 * - Technician → Operations, which is the whole of their job
 * - Seller → Selling
 * - Everyone else → Public catalog
 */
function SmartHome() {
  const { session, ready } = useSession()

  if (!ready) return <Loading label="Loading" />

  if (session) {
    // Staff and admin share one landing page, the console home at /admin.
    if (isStaff(session)) return <Navigate to="/admin" replace />
    // A technician is an ops user but not a staff one, and Inventory is a staff
    // screen: they inspect what is on their bench, they do not browse the shelf.
    if (isOps(session)) return <Navigate to="/admin/operations" replace />
    // Buying is the default for everyone — browsing asks for no commitment, and
    // selling is opt-in (demo bug #2). A seller lands on their selling home only
    // when they have explicitly switched to Selling on this device; otherwise
    // (never switched, or switched back to Buying) they land on the shop like
    // any buyer, and reach Selling through the one-click view switch.
    if (isSeller(session) && storedMarketView() === 'selling') return <Navigate to="/sell" replace />
  }

  return <HomePage />
}

export function App() {
  return (
    <BrowserRouter>
      <NavTracker />
      <RouteTitle />
      <DemoBanner />
      <OfflineNotice />
      <Routes>
        <Route element={<AppShell />}>
          {/* Smart home: redirects ops/staff to inventory dashboard */}
          <Route path="/" element={<SmartHome />} />
          
          {/* Public storefront */}
          <Route path="/catalog" element={<CatalogPage />} />
          <Route path="/listings/:id" element={<ListingDetailPage />} />
          <Route path="/wanted" element={<WantedPage />} />
          <Route path="/wishlist" element={<Guard need="signed-in"><WishlistPage /></Guard>} />
          <Route path="/sign-in" element={<SignInPage />} />
          {/* Public on purpose: Google Play links here for people without the app. */}
          <Route path="/delete-account" element={<DeleteAccountPage />} />
          {/* Public (TG-222): linked from the footer and the app's Profile tab. */}
          <Route path="/how-it-works" element={<HowItWorksPage />} />
          <Route path="/contact" element={<ContactPage />} />
          <Route path="/terms" element={<TermsPage />} />
          <Route path="/privacy" element={<PrivacyPage />} />
          <Route path="/refund-policy" element={<RefundPolicyPage />} />
          {/* DigiLocker's return address; not guarded, see the page. */}
          <Route path="/kyc/digilocker/return" element={<DigilockerReturnPage />} />

          {/* Buyer */}
          <Route path="/checkout/:listingId" element={<Guard need="signed-in"><CheckoutPage /></Guard>} />
          <Route path="/pay/return" element={<Guard need="signed-in"><PaymentReturnPage /></Guard>} />
          <Route path="/orders" element={<Guard need="signed-in"><OrdersPage /></Guard>} />
          <Route path="/vault" element={<Guard need="signed-in"><VaultPage /></Guard>} />
          {/* Notifications about one item (insurance issued, declined…) open it here. */}
          <Route path="/vault/:itemId" element={<Guard need="signed-in"><VaultPage /></Guard>} />
          <Route path="/profile" element={<Guard need="signed-in"><ProfilePage /></Guard>} />

          {/* Seller */}
          <Route path="/sell" element={<Guard need="signed-in"><SellerHomePage /></Guard>} />
          <Route path="/sell/manage" element={<Guard need="signed-in"><SellPage /></Guard>} />
          <Route path="/sell/new" element={<Guard need="signed-in"><NewSubmissionPage /></Guard>} />
          {/* Links about one submission: drafts are finished here, sent ones open their item. */}
          <Route path="/sell/:id" element={<Guard need="signed-in"><SubmissionLinkPage /></Guard>} />
          <Route path="/items/:id" element={<Guard need="signed-in"><ItemRoute /></Guard>} />

          {/* TG-314: say the page does not exist instead of quietly showing home. */}
          <Route path="*" element={<NotFoundPage />} />
        </Route>

        {/* The admin / staff console, all under /admin, in its own sidebar shell.
            The URL prefix is organisational, not a permission: each screen
            keeps its own role guard, so a technician reaching /admin/operations
            is let in and /admin/money is not. /admin itself is the console
            home (what used to be /today), open to staff and admin alike. */}
        <Route element={<StaffShell />}>
          <Route path="/admin" element={<ConsoleHome />} />
          <Route path="/admin/inventory" element={<Guard need="staff"><InventoryDashboard /></Guard>} />
          <Route path="/admin/units/:id" element={<Guard need="ops"><UnitPage /></Guard>} />
          <Route path="/admin/operations" element={<Guard need="ops"><OpsPage /></Guard>} />
          {/* Buyer requests (TG-323): the Wanted-board posts, split out of Operations (now Seller intake). */}
          <Route path="/admin/requests" element={<Guard need="staff"><OpsPage mode="requests" /></Guard>} />
          <Route path="/admin/notifications" element={<Guard need="ops"><NotificationsPage /></Guard>} />
          <Route path="/admin/operations/inspect/:itemId" element={<Guard need="ops"><InspectPage /></Guard>} />
          {/* One inventory (TG-203): the old Items view lands on Inventory with its stage, or a technician's bench. */}
          <Route path="/admin/operations/items" element={<Guard need="ops"><ItemsRedirect /></Guard>} />
          {/* Ops, not staff: the bench check on a returned unit is a technician's. */}
          {/* Buyer orders (TG-323): Fulfilment, Cancellations and Returns are one screen. The old list paths redirect, so a
              notification, a bookmark or a Control room link still lands on the right tab; each record keeps its own page. */}
          <Route path="/admin/orders" element={<Guard need="ops"><BuyerOrdersPage /></Guard>} />
          <Route path="/admin/returns" element={<Guard need="ops"><ReturnsRedirect /></Guard>} />
          <Route path="/admin/returns/:lineId" element={<Guard need="ops"><ReturnsPage /></Guard>} />
          {/* Only a redirect to Buyer orders, which technicians may open too (TG-337). */}
          <Route path="/admin/fulfilment" element={<Guard need="ops"><FulfilmentRedirect /></Guard>} />
          <Route path="/admin/fulfilment/:lineId" element={<Guard need="staff"><FulfilmentRecordPage /></Guard>} />
          <Route path="/admin/insurance" element={<Guard need="staff"><InsuranceDeskPage /></Guard>} />
          <Route path="/admin/insurance/:id" element={<Guard need="staff"><InsuranceDeskPage /></Guard>} />
          <Route path="/admin/people" element={<Guard need="staff"><StaffUsersPage /></Guard>} />
          <Route path="/admin/people/team" element={<Guard need="admin"><TeamPage /></Guard>} />
          <Route path="/admin/people/:id" element={<Guard need="staff"><StaffUserDetailPage /></Guard>} />

          <Route path="/admin/money" element={<Guard need="admin"><AdminPage /></Guard>} />
          <Route path="/admin/money/payouts/:id" element={<Guard need="admin"><PayoutPage /></Guard>} />
          <Route path="/admin/money/refunds/:orderId" element={<Guard need="admin"><RefundPage /></Guard>} />
          <Route path="/admin/settings" element={<Guard need="admin"><SettingsLayout /></Guard>}>
            <Route index element={<SettingsOverview />} />
            <Route path="selling" element={<SettingsGroupPage key="selling" group="selling" />} />
            <Route path="fees" element={<FeesSettingsPage />} />
            <Route path="payouts" element={<SettingsGroupPage key="payouts" group="payouts" />} />
            <Route path="company" element={<CompanySettingsPage />} />
            <Route path="catalogue" element={<CatalogueSettingsPage />} />
            {/* Team moved to People (TG-134); old links and bookmarks still land. */}
            <Route path="team" element={<Navigate to="/admin/people/team" replace />} />
            <Route path="security" element={<SettingsGroupPage key="security" group="security" />} />
            <Route path="notifications" element={<SettingsGroupPage key="notifications" group="notifications" />} />
            <Route path="app" element={<SettingsGroupPage key="app" group="app" />} />
            <Route path="models" element={<AdminModelsPage />} />
          </Route>
          <Route path="/admin/models" element={<Navigate to="/admin/settings/models" replace />} />
          <Route path="/admin/balance-sheet" element={<Guard need="admin"><BalanceSheetPage /></Guard>} />
          {/* Parked (TG-253 to TG-255): the price guide screen stays in the repo, unlinked. */}
          <Route path="/admin/audit" element={<Guard need="admin"><AuditPage /></Guard>} />
        </Route>

        {/* The pre-console staff paths, kept as redirects so old links, bookmarks
            and any client still sending them land on the right screen instead
            of the storefront catch-all. */}
        <Route path="/today" element={<Navigate to="/admin" replace />} />
        <Route path="/ops" element={<Navigate to="/admin/operations" replace />} />
        <Route path="/inventory" element={<Navigate to="/admin/inventory" replace />} />
        <Route path="/fulfilment" element={<Navigate to="/admin/orders" replace />} />
        <Route path="/returns" element={<Navigate to="/admin/orders?tab=returns" replace />} />
        <Route path="/people" element={<Navigate to="/admin/people" replace />} />
      </Routes>
    </BrowserRouter>
  )
}

/**
 * A unit's address (TG-276): team members get the console page, sellers keep their
 * own. Old links and notifications all point here, so they keep working.
 */
/**
 * The console's front door. The Control room is for staff and admins; a technician's work starts
 * at Seller intake, so /admin (a bookmark, a breadcrumb, an old link) takes them there instead of
 * to "You do not have access" (TG-337).
 */
function ConsoleHome() {
  const { session } = useSession()
  if (!isStaff(session) && isOps(session)) return <Navigate to="/admin/operations" replace />
  return <Guard need="staff"><StaffHomePage /></Guard>
}

function ItemRoute() {
  const { session } = useSession()
  const { id = '' } = useParams()
  const { search } = useLocation()
  if (isOps(session)) return <Navigate to={`/admin/units/${id}${search}`} replace />
  return <ItemDetailPage />
}

/** Operations › Items was a second inventory (UX-02): send people to the one list. */
function ItemsRedirect() {
  const { session } = useSession()
  const [params] = useSearchParams()
  if (!isStaff(session)) return <Navigate to="/admin/operations?tab=inspect" replace />
  const state = params.get('state')
  return <Navigate to={state ? `/admin/inventory?state=${encodeURIComponent(state)}` : '/admin/inventory'} replace />
}
