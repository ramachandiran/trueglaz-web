import { useEffect } from 'react'
import { useLocation } from 'react-router-dom'

const SITE = 'TrueGlaz'

/**
 * Every route's tab title, most specific first. One table rather than a call
 * in each page, so a new route cannot quietly ship as plain "TrueGlaz" again
 * (TG-48: 28 routes shared that one title, so tabs, history and screen-reader
 * page announcements could not tell them apart).
 */
const TITLES: [RegExp, string][] = [
  [/^\/$/, 'Used camera gear, graded honestly'],
  [/^\/catalog/, 'Shop all gear'],
  [/^\/listings\//, 'Listing'],
  [/^\/checkout\//, 'Checkout'],
  [/^\/orders/, 'Your orders'],
  [/^\/wishlist/, 'Your wishlist'],
  [/^\/delete-account/, 'Delete your account'],
  [/^\/pay\/return/, 'Payment'],
  [/^\/vault/, 'Gear Vault'],
  [/^\/profile/, 'Your account'],
  [/^\/wanted/, 'Wanted board'],
  [/^\/how-it-works/, 'How it works'],
  [/^\/contact/, 'Contact us'],
  [/^\/terms/, 'Terms and conditions'],
  [/^\/privacy/, 'Privacy policy'],
  [/^\/refund-policy/, 'Returns and refund policy'],
  [/^\/sign-in/, 'Sign in'],
  [/^\/kyc\/digilocker/, 'Identity check'],
  [/^\/sell\/manage/, 'Selling workspace'],
  [/^\/sell\/new/, 'Consign an item'],
  [/^\/sell\/.+/, 'Your submission'],
  [/^\/sell$/, 'Selling'],
  [/^\/items\//, 'Your item'],
  // Console: the same names as the sidebar and the page heading (TG-336), so the
  // tab, the menu and the page never disagree.
  [/^\/admin\/units\//, 'Unit · Inventory'],
  [/^\/admin\/inventory/, 'Inventory · Console'],
  [/^\/admin\/operations\/inspect\//, 'Inspection · Seller intake'],
  [/^\/admin\/operations/, 'Seller intake · Console'],
  [/^\/admin\/requests/, 'Buyer requests · Console'],
  [/^\/admin\/orders/, 'Buyer orders · Console'],
  [/^\/admin\/returns\/.+/, 'Return · Buyer orders'],
  [/^\/admin\/fulfilment\/.+/, 'Order · Buyer orders'],
  [/^\/admin\/(returns|fulfilment)/, 'Buyer orders · Console'],
  [/^\/admin\/notifications/, 'Notifications · Console'],
  [/^\/admin\/insurance\/.+/, 'Insurance request · Insurance desk'],
  [/^\/admin\/insurance/, 'Insurance desk · Console'],
  [/^\/admin\/people\/team/, 'Team & invites · Console'],
  [/^\/admin\/people\/.+/, 'Person · People'],
  [/^\/admin\/people/, 'People · Console'],
  [/^\/admin\/money\/payouts\/.+/, 'Payout · Money'],
  [/^\/admin\/money\/refunds\/.+/, 'Refund · Money'],
  [/^\/admin\/money/, 'Money · Console'],
  [/^\/admin\/balance-sheet/, 'Balance sheet · Console'],
  [/^\/admin\/audit/, 'Audit log · Console'],
  [/^\/admin\/settings\/selling/, 'Selling & checkout · Settings'],
  [/^\/admin\/settings\/fees/, 'Fees & commission · Settings'],
  [/^\/admin\/settings\/payouts/, 'Payouts · Settings'],
  [/^\/admin\/settings\/company/, 'Company & invoices · Settings'],
  [/^\/admin\/settings\/catalogue/, 'Catalogue · Settings'],
  [/^\/admin\/settings\/team/, 'Team · Settings'],
  [/^\/admin\/settings\/security/, 'Sign-in & security · Settings'],
  [/^\/admin\/settings\/notifications/, 'Notifications · Settings'],
  [/^\/admin\/settings\/models/, 'Model photos · Settings'],
  [/^\/admin\/settings\/app/, 'App versions · Settings'],
  [/^\/admin\/settings/, 'Settings · Console'],
  [/^\/admin\/models/, 'Model photos · Settings'],
  [/^\/admin$/, 'Control room · Console'],
]

export function titleFor(pathname: string): string {
  const hit = TITLES.find(([re]) => re.test(pathname))
  return hit ? `${hit[1]} — ${SITE}` : `Page not found — ${SITE}`
}

/** Sets the tab title from the route. Mounted once, inside the router. */
export function RouteTitle() {
  const { pathname } = useLocation()
  useEffect(() => { document.title = titleFor(pathname) }, [pathname])
  return null
}

/**
 * A page that knows better than its route (a listing knows its model) can name
 * itself once its data has loaded; this runs after RouteTitle on the same path.
 */
export function usePageTitle(title: string | null | undefined) {
  useEffect(() => {
    if (title) document.title = `${title} — ${SITE}`
  }, [title])
}
