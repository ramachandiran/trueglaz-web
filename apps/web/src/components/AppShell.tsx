import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { isAdmin, isOps, isSeller, isStaff, useSession } from '@trueglaz/core'
import { useMarketView, type MarketView } from '../state/useMarketView'
import { useGoBack } from '../state/navTrail'
import { AccountMenu } from './AccountMenu'
import { HeaderSearch } from './HeaderSearch'
import { Logo, LogoMark } from './Logo'
import { VaultIntro } from './VaultIntro'
import './AppShell.css'

export function AppShell() {
  return (
    <div className="shell">
      <a className="skip-link" href="#main">Skip to content</a>
      <Header />
      <main id="main" tabIndex={-1} className="shell__main">
        <BackRow />
        <Outlet />
      </main>
      <VaultIntro />
      <footer className="shell__footer">
        <LogoMark className="shell__footer-mark" />
        <span className="tg-muted">TrueGlaz — every unit graded, every defect disclosed.</span>
        <nav className="shell__footer-links" aria-label="About TrueGlaz">
          <NavLink to="/how-it-works">How it works</NavLink>
          <NavLink to="/contact">Contact us</NavLink>
          <NavLink to="/terms">Terms and conditions</NavLink>
          <NavLink to="/privacy">Privacy policy</NavLink>
          <NavLink to="/refund-policy">Returns and refunds</NavLink>
        </nav>
      </footer>
    </div>
  )
}

/** Pages with nowhere to go back to, or (checkout) with their own steps back. */
const NO_BACK = ['/', '/checkout/', '/pay/', '/kyc/']

/** Back, in the same place on every page (TG-414). A seller's home and the shop's front page have none. */
function BackRow() {
  const { session } = useSession()
  const { pathname } = useLocation()
  const { view } = useMarketView()
  const home = isOps(session) ? '/admin' : isSeller(session) && (sideOf(pathname) ?? view) === 'selling' ? '/sell' : '/'
  const back = useGoBack(home)
  if (NO_BACK.some((p) => (p === '/' ? pathname === p : pathname.startsWith(p)))) return null
  if (pathname === '/sell' && isSeller(session)) return null
  return <button type="button" className="shell__back" onClick={back}>← Back</button>
}

/**
 * The nav shows only what the signed-in user can actually reach. This is a
 * courtesy rather than a control — the API refuses the same calls regardless —
 * but a menu full of links that 403 is its own kind of broken.
 */
function Header() {
  const { session, ready } = useSession()
  const { view, setView } = useMarketView()
  const nav = useNavigate()
  const { pathname } = useLocation()
  const isAuthPage = pathname === '/sign-in'

  // Someone with no selling side has nothing to switch to, so there is no
  // switch — an invitation instead. That is what keeps this honest: the choice
  // exists only once it is real, so it can never be answered wrongly.
  const seller = isSeller(session)
  const isOpsUser = isOps(session)
  const staff = isStaff(session)
  const admin = isAdmin(session)
  const routeSide = sideOf(pathname)
  const side: MarketView = seller ? routeSide ?? view : 'buying'

  return (
    <header className={`shell__header${isAuthPage ? ' shell__header--auth' : ''}`}>
      {/* An admin has the longest staff nav; it takes the search box's room
          entirely rather than squeezing it to a sliver. */}
      <div className={`shell__bar${admin ? ' shell__bar--admin' : ''}`}>
        <NavLink to="/" className="shell__brand" aria-label="TrueGlaz — home">
          <Logo className="shell__logo" />
        </NavLink>

        {!isAuthPage && <HeaderSearch />}

        {/* Staff navigation. Ops users previously had none — they landed on
            /inventory and every other page of their own job was reachable only
            by typing its URL. A technician sees Operations alone. */}
        {!isAuthPage && isOpsUser && (
          <nav className="shell__ops" aria-label="Staff">
            {/* "end" on Home: every console screen lives under /admin, so
                without it Home would light up on all of them. */}
            {staff && <NavLink to="/admin" end className="shell__ops-link">Home</NavLink>}
            {staff && <NavLink to="/admin/inventory" className="shell__ops-link">Inventory</NavLink>}
            <NavLink to="/admin/operations" className="shell__ops-link">Seller intake</NavLink>
            {staff && <NavLink to="/admin/people" className="shell__ops-link">People</NavLink>}
            <NavLink to="/admin/orders" className="shell__ops-link">Buyer orders</NavLink>
            {admin && <NavLink to="/admin/money" className="shell__ops-link">Money</NavLink>}
            {admin && <NavLink to="/admin/settings" className="shell__ops-link">Settings</NavLink>}
            {admin && <NavLink to="/admin/balance-sheet" className="shell__ops-link">Balance sheet</NavLink>}
            {admin && <NavLink to="/admin/audit" className="shell__ops-link">Audit</NavLink>}
          </nav>
        )}

        {!isAuthPage && !isOpsUser && session && (seller ? (
          <MarketSwitch
            view={side}
            onChange={(next) => {
              setView(next)
              // A mode switch that leaves you staring at the other side's
              // content reads as broken: the bar says Selling and the body is
              // still a shelf of other people's lenses. So leaving a page that
              // belongs to the side you just left lands you on the new side's
              // home. A page belonging to neither is fine where it is.
              const here = sideOf(pathname)
              if (here !== null && here !== next) nav(next === 'selling' ? '/sell' : '/')
            }}
          />
        ) : (
          <NavLink to="/sell" className="shell__sell-button">
            Sell your gear
          </NavLink>
        ))}

        <div className={`shell__tools${isAuthPage ? ' shell__tools--auth' : ''}`}>
          {!isAuthPage && session && !isOpsUser && (
            <NavLink to="/vault" className="shell__tool">
              <span className="shell__tool-top">My</span>
              <span className="shell__tool-main">Gear Vault</span>
            </NavLink>
          )}
          {!isAuthPage && session && !isOpsUser && (
            <NavLink to="/orders" className="shell__tool">
              <span className="shell__tool-top">Returns &amp;</span>
              <span className="shell__tool-main">Orders</span>
            </NavLink>
          )}

          {/* TG-327: the Wanted board is a front door of its own, for buyers who cannot find something and for
              sellers deciding what to send in; it used to be reachable only from links inside other pages. */}
          {!isAuthPage && !isOpsUser && (
            <NavLink to="/wanted" className="shell__how">
              Wanted
            </NavLink>
          )}

          {/* TG-333: gear a buyer saved, with alerts on price drops and sales. */}
          {!isAuthPage && session && !isOpsUser && (
            <NavLink to="/wishlist" className="shell__how">
              Wishlist
            </NavLink>
          )}

          {/* TG-224: new visitors need the explanation most; signed-in people
              have it in the footer and their account menu. */}
          {!isAuthPage && ready && !session && (
            <NavLink to="/how-it-works" className="shell__how">
              How it works
            </NavLink>
          )}
          {!isAuthPage && ready && (session ? (
            <AccountMenu />
          ) : (
            <NavLink to="/sign-in" className="tg-button shell__signin">
              Sign in
            </NavLink>
          ))}
        </div>
      </div>
    </header>
  )
}

/**
 * Which side a path belongs to.
 *
 * Only the pages that are unambiguously one side's are claimed. Anything
 * shared — the Wanted board, a profile, the ops queues — belongs to neither and
 * counts as the side you are already on, so switching never drags you off a
 * page that was fine where it was.
 */
function sideOf(pathname: string): MarketView | null {
  if (pathname === '/sell' || pathname.startsWith('/sell/') || pathname.startsWith('/items/')) {
    return 'selling'
  }
  if (
    pathname === '/' || pathname === '/orders' ||
    pathname.startsWith('/listings/') || pathname.startsWith('/checkout/')
  ) {
    return 'buying'
  }
  return null
}

/**
 * Buying or selling.
 *
 * Verbs rather than nouns, deliberately: "Buying" is something you are doing
 * and can stop, where "Buyer" is something you would have had to be. Two real
 * buttons rather than a styled div, so it takes focus and announces its state.
 */
function MarketSwitch({ view, onChange }: {
  view: MarketView
  onChange: (next: MarketView) => void
}) {
  const tab = (value: MarketView, label: string) => (
    <button
      type="button"
      className={`switch__tab${view === value ? ' switch__tab--on' : ''}${value === 'selling' ? ' switch__tab--selling' : ''}`}
      aria-pressed={view === value}
      onClick={() => onChange(value)}
    >
      {label}
    </button>
  )

  return (
    <div className="switch" role="group" aria-label="Switch between buying and selling">
      {tab('buying', 'Buying')}
      {tab('selling', 'Selling')}
    </div>
  )
}
