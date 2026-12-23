import { useCallback, useEffect, useMemo } from 'react'
import { useLocation, useNavigate, useNavigationType } from 'react-router-dom'

/**
 * Where this tab has been, so "Back" and the console's breadcrumb can say where a page was opened from
 * (TG-414, TG-415). The router numbers each history entry (idx); this keeps the address of each one, in
 * sessionStorage so a refresh does not forget it.
 */
export type Crumb = { label: string; to?: string }

const PAGES = 'tg.nav.pages'
const ORIGINS = 'tg.nav.origins'

function read<T>(key: string): Record<number, T> {
  try { return JSON.parse(sessionStorage.getItem(key) ?? '{}') } catch { return {} }
}
function write(key: string, value: unknown) {
  try { sessionStorage.setItem(key, JSON.stringify(value)) } catch { /* private mode: Back uses the parent page */ }
}
const historyIdx = () => (window.history.state as { idx?: number | null } | null)?.idx ?? null

let lastIdx = 0
/** The console page on screen, and the breadcrumb it drew. Read while the next page renders, before either changes. */
let here: { path: string; to: string } | null = null
let drawn: { path: string; crumbs: Crumb[] } | null = null

/** Mounted once, inside the router. */
export function NavTracker() {
  const { pathname, search, hash } = useLocation()
  const type = useNavigationType()
  useEffect(() => {
    let idx = historyIdx()
    if (idx === null) {
      // A plain #section link (Profile) adds an entry the router did not number: number it, so counting back stays right.
      idx = lastIdx + 1
      window.history.replaceState({ ...window.history.state, idx }, '')
    }
    lastIdx = idx
    const pages = read<string>(PAGES)
    pages[idx] = pathname + search + hash
    // A new page drops everything that was ahead of it.
    if (type === 'PUSH') for (const k of Object.keys(pages)) if (Number(k) > idx) delete pages[Number(k)]
    write(PAGES, pages)
    if (pathname.startsWith('/admin')) here = { path: pathname, to: pathname + search }
  }, [pathname, search, hash, type])
  return null
}

/** Pages that only pass someone along: going back to one would sign in, pay or verify again. */
const PASSING = ['/checkout/', '/pay/', '/sign-in', '/kyc/']
/** One page however it is filtered, except the catalogue, where the filter is what was being looked at. */
function pageKey(url: string): string {
  const u = new URL(url, 'http://x')
  return u.pathname + u.hash + (u.pathname === '/catalog' ? u.search : '')
}

/** The page a customer page belongs under, for when there is nothing to go back to (a new tab, a link in an email). */
function parentOf(pathname: string, home: string): string {
  if (pathname.startsWith('/items/')) return '/sell/manage'
  if (pathname.startsWith('/sell/')) return '/sell'
  if (pathname.startsWith('/listings/')) return '/catalog'
  if (pathname.startsWith('/vault/')) return '/vault'
  return home
}

/** Goes to the page they were on before this one, or to the page this one belongs under. */
export function useGoBack(home: string) {
  const nav = useNavigate()
  const { pathname, search, hash } = useLocation()
  return useCallback(() => {
    const idx = historyIdx() ?? 0
    const pages = read<string>(PAGES)
    const current = pageKey(pathname + search + hash)
    for (let i = idx - 1; i >= 0; i--) {
      if (pages[i] && pageKey(pages[i]) !== current && !PASSING.some((p) => pages[i].startsWith(p))) { nav(i - idx); return }
    }
    nav(parentOf(pathname, home))
  }, [nav, pathname, search, hash, home])
}

/** A console page saying which breadcrumb it drew, so a unit opened from it can continue it. */
export function useDrawnCrumbs(crumbs: Crumb[] | undefined) {
  const { pathname } = useLocation()
  const text = crumbs ? JSON.stringify(crumbs) : null
  useEffect(() => { drawn = text ? { path: pathname, crumbs: JSON.parse(text) } : null }, [pathname, text])
}

const INVENTORY: Crumb[] = [{ label: 'Control room', to: '/admin' }, { label: 'Inventory', to: '/admin/inventory' }]

/**
 * The breadcrumb leading to a unit (TG-415): the list or record it was opened from, as it was left, tab and
 * search included. Opened any other way (a pasted link, a new tab), a unit belongs to Inventory.
 */
export function useUnitOrigin(sectionName: (pathname: string) => string): Crumb[] {
  const { pathname } = useLocation()
  const type = useNavigationType()
  const idx = historyIdx() ?? 0
  return useMemo(() => {
    if (!pathname.startsWith('/admin/units')) return INVENTORY
    const kept = read<{ path: string; crumbs: Crumb[] }>(ORIGINS)
    if (type !== 'POP' && here && here.path !== pathname) {
      const from = here
      const trail: Crumb[] = drawn?.path === from.path
        ? drawn.crumbs.map((c, i, all) => (i === all.length - 1 ? { ...c, to: from.to } : c))
        : [{ label: 'Control room', to: '/admin' }, { label: sectionName(from.path), to: from.to }].slice(from.path === '/admin' ? 1 : 0)
      kept[idx] = { path: pathname, crumbs: trail }
      write(ORIGINS, kept)
    }
    return kept[idx]?.path === pathname ? kept[idx].crumbs : INVENTORY
  }, [pathname, idx, type]) // eslint-disable-line react-hooks/exhaustive-deps
}
