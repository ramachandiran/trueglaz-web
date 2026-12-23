import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { useUnitOrigin } from '../state/navTrail'
import { api, isAdmin, isStaff, isTechnician, relative, useSession, type LiveNotice, type Notification } from '@trueglaz/core'
import { AccountMenu } from './AccountMenu'
import { LogoMark } from './Logo'
import { useUnread } from './useUnread'
import { ConsoleTitleContext, invalidateStaffHome, useStaffHome, type ConsoleTitle } from './consoleTitle'
import { PageHeadView } from './PageHead'
import { addBanner, bannerFor, LiveBanners, type LiveBanner } from './LiveBanners'
import { useLiveLine } from './useLiveLine'
import { announceStaffNotice } from './staffNotice'
import { useEscape } from './useEscape'
import './StaffShell.css'
import './console.css'

type IconProps = { d: string }
export const Icon = ({ d }: IconProps) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={d} />
  </svg>
)
export const ICONS = {
  home: 'M3 10.5 12 3l9 7.5M5 9.5V20a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V9.5',
  inventory: 'M3 7l9-4 9 4-9 4-9-4zM3 7v10l9 4 9-4V7',
  operations: 'M14 7l3 3L7 20l-4 1 1-4L14 7zM14 7l3-3 4 4-3 3',
  returns: 'M9 14 4 9l5-5M4 9h11a5 5 0 0 1 5 5v1',
  fulfilment: 'M1 3h15v13H1zM16 8h4l3 3v5h-7M5.5 19a2 2 0 1 0 0 .01M18.5 19a2 2 0 1 0 0 .01',
  insurance: 'M12 3l8 3v6c0 4.5-3.4 8.3-8 9-4.6-.7-8-4.5-8-9V6l8-3zM9 12l2 2 4-4',
  people: 'M9 11a3.2 3.2 0 1 0 0-6.4A3.2 3.2 0 0 0 9 11zM2 20a7 7 0 0 1 14 0M16 5.5a3 3 0 0 1 0 5M22 20a6 6 0 0 0-5-5.9',
  money: 'M2 5h20v14H2zM2 10h20M6 15h4',
  balance: 'M12 3v18M4 7h16M6 7l-3 6a3 3 0 0 0 6 0zM18 7l-3 6a3 3 0 0 0 6 0z',
  audit: 'M9 12l2 2 4-4M7.5 3h9l4 4v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z',
  settings: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 13a7.9 7.9 0 0 0 0-2l2-1.5-2-3.5-2.4 1a7.5 7.5 0 0 0-1.7-1L13.8 3h-3.6l-.5 2.5a7.5 7.5 0 0 0-1.7 1l-2.4-1-2 3.5L5.6 11a7.9 7.9 0 0 0 0 2l-2 1.5 2 3.5 2.4-1a7.5 7.5 0 0 0 1.7 1l.5 2.5h3.6l.5-2.5a7.5 7.5 0 0 0 1.7-1l2.4 1 2-3.5z',
  menu: 'M4 7h16M4 12h16M4 17h16',
  bell: 'M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a1.9 1.9 0 0 0 3.4 0',
  bookmark: 'M6 3h12v18l-6-4-6 4V3z',
  tag: 'M20.6 13.4 13.4 20.6a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8zM7.5 7.5h.01',
  rupee: 'M6 3h12M6 8h12M6 13h3a5 5 0 0 0 0-10M9 13l8 8',
  camera: 'M4 7h3l2-3h6l2 3h3a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1zM12 9a4 4 0 1 0 0 8 4 4 0 0 0 0-8z',
  arrow: 'M5 12h14M13 6l6 6-6 6',
  back: 'M15 18l-6-6 6-6',
  search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM20 20l-3.5-3.5',
  close: 'M6 6l12 12M18 6 6 18',
  chevron: 'm9 6 6 6-6 6',
  down: 'm6 9 6 6 6-6',
  help: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM9.1 9a3 3 0 0 1 5.8 1c0 2-3 3-3 3M12 17h.01',
  alert: 'm21.7 18-8-14a2 2 0 0 0-3.4 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.7-3zM12 9v4M12 17h.01',
  info: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 16v-4M12 8h.01',
  up: 'M12 19V5M5 12l7-7 7 7',
  export: 'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12',
  filter: 'M3 6h18M7 12h10M10 18h4',
  clock: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 6v6l4 2',
  check: 'M20 6 9 17l-5-5',
  wrench: 'M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.8-3.8a6 6 0 0 1-7.9 7.9l-6.9 6.9a2.1 2.1 0 0 1-3-3l6.9-6.9a6 6 0 0 1 7.9-7.9l-3.8 3.8z',
  bag: 'M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4zM3 6h18M16 10a4 4 0 0 1-8 0',
  device: 'M8 2h8a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2zM11 18h2',
  phone: 'M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.5 2.1L8 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.5c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.7 2z',
  lock: 'M6 11h12a1 1 0 0 1 1 1v8a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1v-8a1 1 0 0 1 1-1zM8 11V7a4 4 0 0 1 8 0v4M12 15v2',
  building: 'M4 21V6l8-3 8 3v15M3 21h18M9 21v-4h6v4M8.5 9h.01M12 9h.01M15.5 9h.01M8.5 13h.01M12 13h.01M15.5 13h.01',
  image: 'M4 4h16a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1zM8.5 10a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3zM21 15l-5-5L5 20',
  history: 'M3 12a9 9 0 1 0 9-9 9.8 9.8 0 0 0-6.7 2.7L3 8M3 3v5h5M12 7v5l4 2',
} as const

type NavItem = {
  to: string; end?: boolean; label: string; icon: string; count?: number; hot?: boolean; hint?: string
  /** Record pages that belong to this item but live under another path (TG-336). */
  also?: string[]
}

/**
 * The sections, in sidebar order, each gated by what the signed-in user can reach (TG-323).
 * Grouped by what the work is, not by where it was first built: the two sides of the business
 * (gear coming in from sellers, orders going out to buyers), the things people ask us for,
 * stock with the money it turns into, and the system's own records.
 */
function sections(staff: boolean, admin: boolean, n: (key: string) => number, unread: number) {
  // A technician's only part in Buyer orders is the bench check of a returned
  // unit (TG-169), so that is what their entry is called and counts (TG-374).
  const bench = !staff && !admin
  return [
    {
      label: 'Overview',
      items: [
        staff && { to: '/admin', end: true, label: 'Control room', icon: ICONS.home },
        { to: '/admin/notifications', label: 'Notifications', icon: ICONS.bell, count: unread },
      ].filter(Boolean) as NavItem[],
    },
    {
      label: 'Work',
      items: [
        // Each count is the one the page opens on, so the badge and the first
        // tab you see always say the same number.
        { to: '/admin/operations', label: 'Seller intake', hint: 'Gear coming in, and going back to sellers', icon: ICONS.operations, count: n('submissions') },
        bench
          ? { to: '/admin/orders', also: ['/admin/returns'], label: 'Returns', hint: 'Returned units to check', icon: ICONS.fulfilment, count: n('returns_bench') }
          : { to: '/admin/orders', also: ['/admin/returns', '/admin/fulfilment'], label: 'Buyer orders', hint: 'From payment to a closed sale', icon: ICONS.fulfilment, count: n('to_dispatch') + n('returns_new'), hot: n('returns_new') > 0 },
        staff && { to: '/admin/people', label: 'People', icon: ICONS.people, count: n('selling') },
      ].filter(Boolean) as NavItem[],
    },
    {
      label: 'Requests',
      items: [
        staff && { to: '/admin/requests', label: 'Buyer requests', hint: 'Wanted-board posts to approve', icon: ICONS.clock, count: n('wanted') },
        staff && { to: '/admin/insurance', label: 'Insurance desk', hint: 'Cover requests', icon: ICONS.insurance },
      ].filter(Boolean) as NavItem[],
    },
    {
      label: 'Stock & money',
      items: [
        staff && { to: '/admin/inventory', label: 'Inventory', hint: 'Every unit, wherever it is', icon: ICONS.inventory },
        admin && { to: '/admin/money', label: 'Money', icon: ICONS.money },
        admin && { to: '/admin/balance-sheet', label: 'Balance sheet', icon: ICONS.balance },
      ].filter(Boolean) as NavItem[],
    },
    {
      label: 'System',
      items: [
        admin && { to: '/admin/audit', label: 'Audit log', icon: ICONS.audit },
        admin && { to: '/admin/settings', label: 'Settings', icon: ICONS.settings },
      ].filter(Boolean) as NavItem[],
    },
  ].filter((g) => g.items.length > 0)
}

/** The current section's name, for a screen that does not name itself. */
export function titleFor(pathname: string, bench = false): string {
  if (bench && (pathname.startsWith('/admin/orders') || pathname.startsWith('/admin/returns'))) return 'Returns'
  const map: [string, string][] = [
    ['/admin/inventory', 'Inventory'], ['/admin/units', 'Inventory'], ['/admin/operations/inspect', 'Inspection'], ['/admin/operations', 'Seller intake'], ['/admin/requests', 'Buyer requests'], ['/admin/returns', 'Buyer orders'],
    ['/admin/orders', 'Buyer orders'], ['/admin/fulfilment', 'Buyer orders'], ['/admin/notifications', 'Notifications'], ['/admin/insurance', 'Insurance desk'], ['/admin/people', 'People'], ['/admin/money', 'Money'],
    ['/admin/balance-sheet', 'Balance sheet'], ['/admin/audit', 'Audit log'], ['/admin/settings', 'Settings'], ['/admin/models', 'Settings'],
  ]
  for (const [p, label] of map) if (pathname.startsWith(p)) return label
  return 'Control room'
}

// Where each queue lives, for an API that still sends the pre-console paths.
const LEGACY: Record<string, string> = {
  '/ops': '/admin/operations', '/inventory': '/admin/inventory', '/fulfilment': '/admin/fulfilment',
  '/returns': '/admin/returns', '/people': '/admin/people', '/admin': '/admin/money',
}
export function staffHref(href: string): string {
  const [path, rest] = href.split(/(?=[?#])/)
  return (LEGACY[path] ?? path) + (rest ?? '')
}

const COLLAPSE_KEY = 'tg.console.collapsed'
const GROUPS_KEY = 'tg.console.groups'

/**
 * The staff / admin console (TG-126, redesigned in TG-195): a floating
 * sidebar card with collapsible groups and the most urgent thing waiting at
 * its foot, a top bar card with search, and each screen's heading under it -
 * the approved template's layout in TrueGlaz's own colours.
 */
/** Asked once per browser whether to show desktop alerts (TG-208). */
const DESKTOP_ASKED_KEY = 'tg.console.desktopAlertsAsked'

export function StaffShell() {
  const { session } = useSession()
  const { pathname } = useLocation()
  const staff = isStaff(session)
  const admin = isAdmin(session)
  // Technicians too (TG-374): their Returns count is in it. The API gives each role only its own figures.
  const home = useStaffHome(staff || admin || isTechnician(session))
  // The menu counts follow you round the console: re-read (from the shared,
  // half-minute answer) whenever the screen changes.
  const reloadHome = home.reload
  useEffect(() => { reloadHome() }, [pathname]) // eslint-disable-line react-hooks/exhaustive-deps

  // TG-208: work arriving for this person shows as a banner the moment it is
  // written, and the bell and the menu counts catch up with it.
  const nav = useNavigate()
  const [banners, setBanners] = useState<LiveBanner[]>([])
  const dismissBanner = useCallback((id: string) => setBanners((b) => b.filter((x) => x.id !== id)), [])
  const [lineDown, setLineDown] = useState(false)
  const { unread, refresh: refreshUnread } = useUnread(lineDown ? 15_000 : undefined)
  const catchUp = useCallback(() => { invalidateStaffHome(); reloadHome(); refreshUnread() }, [reloadHome, refreshUnread])
  const onNotice = useCallback((n: LiveNotice) => {
    setBanners((b) => addBanner(b, bannerFor(n)))
    catchUp()
    announceStaffNotice(n.code)
    // In another tab or minimised: the browser says so too, if allowed.
    if (document.hidden && 'Notification' in window && Notification.permission === 'granted') {
      try {
        const d = new Notification(n.title, { body: n.body, tag: n.id, icon: '/favicon.svg' })
        d.onclick = () => { window.focus(); if (n.link) nav(n.link); d.close() }
      } catch { /* some browsers only allow this from a service worker */ }
    }
  }, [catchUp, nav])
  // Back after a drop (a deploy restarts the API): the bell and counts catch
  // up, and team work that arrived while the line was down shows as banners.
  const onReconnect = useCallback((downSince: number) => {
    catchUp()
    announceStaffNotice(null)
    const since = downSince - 5_000
    api.notifications().then((r) => {
      const missed = r.items.filter((x) => !x.readAt && x.category === 'operations' && x.at && Date.parse(x.at) >= since)
      setBanners((b) => missed.reverse().reduce((acc, x) => addBanner(acc, bannerFor({
        id: x.id, code: x.code ?? '', category: x.category, title: x.title, body: x.body, link: x.link, at: x.at!,
      })), b))
    }).catch(() => {})
  }, [catchUp])
  const live = useLiveLine(staff || admin || isTechnician(session), onNotice, onReconnect)
  useEffect(() => { setLineDown(live === 'connecting') }, [live])
  // Once the line is up, offer desktop alerts once per browser.
  useEffect(() => {
    if (live !== 'live' || !('Notification' in window) || Notification.permission !== 'default') return
    try { if (localStorage.getItem(DESKTOP_ASKED_KEY)) return; localStorage.setItem(DESKTOP_ASKED_KEY, '1') } catch { return }
    setBanners((b) => addBanner(b, {
      id: 'desktop-alerts', tone: 'info', icon: ICONS.bell, area: 'Notifications', at: Date.now(),
      title: 'Get alerts when this tab is in the background',
      body: 'Your browser will show new work even while you are in another tab or app.',
      action: { label: 'Turn on', onClick: () => { void Notification.requestPermission() } },
    }))
  }, [live])
  const openBanner = useCallback((id: string) => {
    if (id === 'desktop-alerts') return
    api.markNotificationRead(id).then(() => refreshUnread()).catch(() => {})
  }, [refreshUnread])
  const [named, setNamed] = useState<ConsoleTitle | null>(null)
  const setTitle = useCallback((t: ConsoleTitle | null) => setNamed(t), [])
  const [drawer, setDrawer] = useState(false)
  const [collapsed, setCollapsed] = useState(() => {
    try { return localStorage.getItem(COLLAPSE_KEY) === '1' } catch { return false }
  })
  const [closedGroups, setClosedGroups] = useState<string[]>(() => {
    try { return JSON.parse(localStorage.getItem(GROUPS_KEY) ?? '[]') } catch { return [] }
  })

  // A link followed from the drawer closes it.
  useEffect(() => { setDrawer(false) }, [pathname])
  useEffect(() => {
    try { localStorage.setItem(COLLAPSE_KEY, collapsed ? '1' : '0') } catch { /* private mode */ }
  }, [collapsed])
  useEffect(() => {
    try { localStorage.setItem(GROUPS_KEY, JSON.stringify(closedGroups)) } catch { /* private mode */ }
  }, [closedGroups])
  useEscape(() => setDrawer(false), drawer)

  const n = (key: string) => home.data?.actions.find((a) => a.key === key)?.count ?? 0
  const section = titleFor(pathname, !staff && !admin)
  // A unit belongs to the section it was opened from (TG-415): its breadcrumb and the lit menu entry agree.
  const origin = useUnitOrigin((p) => titleFor(p, !staff && !admin))
  const unitSection = pathname.startsWith('/admin/units') ? (origin.find((c) => c.to && c.to !== '/admin')?.to ?? '/admin').split('?')[0] : null
  const lit = (it: NavItem, active: boolean) => (unitSection
    ? (it.end ? unitSection === it.to : [it.to, ...(it.also ?? [])].some((p) => unitSection.startsWith(p)))
    : active || !!it.also?.some((p) => pathname.startsWith(p)))
  const urgent = home.data?.actions.find((a) => a.tone === 'urgent' && a.count > 0 && (admin || !a.href.includes('/money')))
  const toggleGroup = (label: string) =>
    setClosedGroups((g) => (g.includes(label) ? g.filter((x) => x !== label) : [...g, label]))

  return (
    <ConsoleTitleContext.Provider value={setTitle}>
      <div className={`staff-shell${collapsed ? ' staff-shell--slim' : ''}${drawer ? ' staff-shell--drawer' : ''}`}>
        <a className="skip-link" href="#main">Skip to content</a>
        <aside className="staff-side" aria-label="Console navigation">
          <div className="staff-side__brand">
            <Link to="/admin" className="staff-side__logo" aria-label="TrueGlaz Console, home">
              <span className="staff-side__markbox"><LogoMark className="staff-side__mark" /></span>
              <span className="staff-side__word"><b>TrueGlaz</b>{' '}<small>Console</small></span>
            </Link>
            <button type="button" className="staff-side__burger" onClick={() => (drawer ? setDrawer(false) : setCollapsed((c) => !c))}
              aria-label={drawer ? 'Close menu' : collapsed ? 'Expand the menu' : 'Collapse the menu'}>
              <Icon d={drawer ? ICONS.close : ICONS.menu} />
            </button>
          </div>

          <nav className="staff-side__nav" aria-label="Console">
            {sections(staff, admin, n, unread).map((g) => {
              const open = !closedGroups.includes(g.label) || collapsed
              const id = `grp-${g.label.replace(/\W+/g, '-').toLowerCase()}`
              return (
                <div key={g.label} className="staff-side__group">
                  <button type="button" className="staff-side__grouplabel" aria-expanded={open} aria-controls={id} onClick={() => toggleGroup(g.label)}>
                    <span>{g.label}</span><Icon d={ICONS.down} />
                  </button>
                  <div id={id} className="staff-side__items" hidden={!open}>
                    {g.items.map((it) => (
                      <NavLink key={it.to} to={it.to} end={it.end} title={collapsed ? it.label : undefined}
                        className={({ isActive }) => `staff-side__link${lit(it, isActive) ? ' staff-side__link--on' : ''}`}>
                        <span className="staff-side__ic"><Icon d={it.icon} /></span>
                        <span className="staff-side__label">{it.label}{it.hint && <small className="staff-side__hint">{it.hint}</small>}</span>
                        {!!it.count && <span className={`staff-side__count${it.hot ? ' staff-side__count--hot' : ''}`}>{it.count}</span>}
                      </NavLink>
                    ))}
                  </div>
                </div>
              )
            })}
            {/* The catalogue, not "/": the home route sends staff straight back to the console. */}
            <div className="staff-side__group staff-side__group--plain">
              <NavLink to="/catalog" className="staff-side__link" title={collapsed ? 'Storefront' : undefined}>
                <span className="staff-side__ic"><Icon d={ICONS.tag} /></span>
                <span className="staff-side__label">Storefront</span>
              </NavLink>
            </div>
          </nav>

          {urgent && (
            <div className="staff-alert" role="status">
              <b><Icon d={ICONS.alert} /><span>{urgent.title}</span><span className="staff-alert__n">{urgent.count}</span></b>
              <p>{urgent.hint}</p>
              <Link to={staffHref(urgent.href)} className="staff-alert__go">Review now</Link>
            </div>
          )}
        </aside>
        <button type="button" className="staff-scrim" aria-label="Close menu" tabIndex={-1} onClick={() => setDrawer(false)} />

        <div className="staff-main">
          <header className="staff-top">
            <button type="button" className="staff-top__burger" onClick={() => setDrawer(true)} aria-label="Open menu">
              <Icon d={ICONS.menu} />
            </button>
            {/* A screen can put its own heading here (the Control room's greeting); most leave it empty. */}
            <div className="staff-top__slot" id="staff-top-slot" />
            <div className="staff-top__tools">
              <HelpMenu />
              <NotificationMenu unread={unread} onChanged={refreshUnread} />
              <AccountMenu />
            </div>
          </header>
          {banners.length > 0 && <LiveBanners items={banners} onDismiss={dismissBanner} onOpen={openBanner} />}
          <main id="main" tabIndex={-1} className="staff-content">
            {!named?.own && <PageHeadView title={named?.title ?? section} subtitle={named?.subtitle} />}
            <Outlet />
          </main>
          <footer className="staff-foot">
            <span>{new Date().getFullYear()} © TrueGlaz</span>
            <span>Every unit graded, every defect disclosed.</span>
          </footer>
        </div>
      </div>
    </ConsoleTitleContext.Provider>
  )
}

/**
 * The bell (TG-258): this person's recent notices, in the console's own look, over whatever screen
 * they are on. It used to be a link to the Profile page, which is the customer's notification list.
 */
function NotificationMenu({ unread, onChanged }: { unread: number; onChanged: () => void }) {
  const nav = useNavigate()
  const [open, setOpen] = useState(false)
  const [items, setItems] = useState<Notification[] | null>(null)
  const [failed, setFailed] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  useEscape(() => setOpen(false), open)
  useEffect(() => {
    if (!open) return
    const away = (e: MouseEvent) => { if (box.current && !box.current.contains(e.target as Node)) setOpen(false) }
    document.addEventListener('mousedown', away)
    return () => document.removeEventListener('mousedown', away)
  }, [open])
  // Read when opened, and again whenever the unread count moves while it is open.
  useEffect(() => {
    if (!open) return
    setFailed(false)
    api.notifications().then((r) => setItems(r.items.slice(0, 12))).catch(() => setFailed(true))
  }, [open, unread])

  async function follow(n: Notification) {
    if (!n.readAt) await api.markNotificationRead(n.id).catch(() => {})
    onChanged()
    setOpen(false)
    if (n.link) nav(staffHref(n.link))
  }
  async function readAll() {
    await api.markAllNotificationsRead().catch(() => {})
    setItems((cur) => cur?.map((n) => ({ ...n, readAt: n.readAt ?? new Date().toISOString() })) ?? cur)
    onChanged()
  }

  return (
    <div className="staff-notif" ref={box}>
      <button
        type="button" className="staff-top__icon" aria-expanded={open} aria-controls="console-notifications"
        aria-label={unread > 0 ? `${unread} unread notifications` : 'Notifications'} onClick={() => setOpen((o) => !o)}
      >
        <Icon d={ICONS.bell} />
        {unread > 0 && <b className="staff-top__dot">{unread > 99 ? '99+' : unread}</b>}
      </button>
      {open && (
        <div id="console-notifications" className="staff-help__pop staff-notif__pop" role="dialog" aria-label="Notifications">
          <div className="staff-notif__head">
            <h2>Notifications</h2>
            {unread > 0 && <button type="button" className="staff-notif__all" onClick={readAll}>Mark all read</button>}
          </div>
          {failed && <p role="alert">Could not load your notifications.</p>}
          {!failed && !items && <p>Loading…</p>}
          {items && items.length === 0 && <p className="staff-notif__empty">Nothing yet. New work for you shows up here.</p>}
          {items && items.length > 0 && (
            <ul className="staff-notif__list">
              {items.map((n) => (
                <li key={n.id}>
                  <button type="button" className={`staff-notif__row${n.readAt ? '' : ' is-unread'}`} onClick={() => follow(n)}>
                    <span className="staff-notif__dot" aria-hidden="true" />
                    <span className="staff-notif__text">
                      <b>{n.title}</b>
                      <span>{n.body}</span>
                      <small>{relative(n.at)}</small>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          <Link to="/admin/notifications" className="staff-notif__see" onClick={() => setOpen(false)}>See all notifications</Link>
        </div>
      )}
    </div>
  )
}

/** What the colours and shortcuts mean, a click away from every screen. */
function HelpMenu() {
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  useEscape(() => setOpen(false), open)
  useEffect(() => {
    if (!open) return
    const away = (e: MouseEvent) => { if (box.current && !box.current.contains(e.target as Node)) setOpen(false) }
    document.addEventListener('mousedown', away)
    return () => document.removeEventListener('mousedown', away)
  }, [open])
  return (
    <div className="staff-help" ref={box}>
      <button type="button" className="staff-top__icon" aria-label="Help" aria-expanded={open} aria-controls="console-help" onClick={() => setOpen((o) => !o)}>
        <Icon d={ICONS.help} />
      </button>
      {open && (
        <div id="console-help" className="staff-help__pop" role="dialog" aria-label="Help">
          <h2>Shortcuts</h2>
          <dl>
            <div><dt><kbd>Esc</kbd></dt><dd>Close a menu or dialog</dd></div>
          </dl>
          <h2>Colours</h2>
          <ul>
            <li><span className="c-pill c-pill--bad">Red</span> late or needs a person now</li>
            <li><span className="c-pill c-pill--warn">Amber</span> waiting, or a minor issue</li>
            <li><span className="c-pill c-pill--good">Green</span> done or on track</li>
            <li><span className="c-pill c-pill--navy">Navy</span> moving along</li>
          </ul>
          <p>Every number on the Control room opens the list it counts.</p>
        </div>
      )}
    </div>
  )
}
