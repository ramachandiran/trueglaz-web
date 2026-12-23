import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { isStaff, useSession } from '@trueglaz/core'
import { useDrawnCrumbs, type Crumb } from '../state/navTrail'
import { useConsoleTitle } from './consoleTitle'
import { Icon, ICONS } from './StaffShell'

/**
 * A console screen's heading (TG-194): where you are, what this is, and the
 * screen's own actions on the right - the template's "Welcome back" row.
 *
 * A screen with nothing to add calls useConsoleTitle and the shell draws this
 * for it; one with actions (Export, Pass inspection…) draws it itself.
 */
export interface PageHeadProps {
  title: ReactNode
  subtitle?: ReactNode
  /** Where this sits, outermost first; the last one is this screen and is not a link. */
  crumbs?: { label: string; to?: string }[]
  badge?: ReactNode
  actions?: ReactNode
}

// Console areas only staff and admins can open: a technician sees these crumbs as plain text.
const STAFF_ONLY = ['/admin/inventory', '/admin/people', '/admin/insurance', '/admin/requests', '/admin/fulfilment', '/admin/money', '/admin/settings', '/admin/audit', '/admin/balance-sheet']

/**
 * The trail as this person can follow it (TG-337). The Control room and the staff-only lists
 * are not a technician's to open, so their trail starts at Seller intake, their home, and leaves
 * out the steps that would answer "You do not have access".
 */
function useCrumbs(crumbs: Crumb[] | undefined): Crumb[] | undefined {
  const { session } = useSession()
  if (!crumbs || isStaff(session)) return crumbs
  const out = crumbs
    // A step they cannot open is left out rather than shown as a dead end.
    .filter((c) => !(c.to && STAFF_ONLY.some((p) => c.to!.startsWith(p))))
    .map((c) => (c.to === '/admin' ? { label: 'Seller intake', to: '/admin/operations' } : c))
  // "Seller intake › Seller intake" when the page itself is Seller intake; the later one keeps its tab.
  return out.filter((c, i) => i === out.length - 1 || c.label !== out[i + 1].label)
}

function CrumbTrail({ crumbs, className }: { crumbs: Crumb[]; className: string }) {
  return (
    <nav className={className} aria-label="Breadcrumb">
      <ol>
        {crumbs.map((c, i) => {
          const last = i === crumbs.length - 1
          return (
            <li key={i}>
              {c.to && !last ? <Link to={c.to}>{c.label}</Link> : <span aria-current={last ? 'page' : undefined}>{c.label}</span>}
              {!last && <Icon d={ICONS.chevron} />}
            </li>
          )
        })}
      </ol>
    </nav>
  )
}

export function PageHead(props: PageHeadProps) {
  useConsoleTitle(typeof props.title === 'string' ? props.title : '', undefined, true)
  return <PageHeadView {...props} />
}

/** Only the breadcrumb, for a page whose heading is its own header card (TG-266). */
export function PageCrumbs({ crumbs: given, named }: { crumbs: Crumb[]; named?: boolean }) {
  useConsoleTitle(given[given.length - 1]?.label ?? '', undefined, true)
  const crumbs = useCrumbs(given) ?? given
  useDrawnCrumbs(given)
  return (
    <>
    {/* A record that has not loaded (or is gone) has no header card yet, so the page still needs its one h1. */}
    {named && <h1 className="tg-visually-hidden">{crumbs[crumbs.length - 1]?.label}</h1>}
    <CrumbTrail crumbs={crumbs} className="c-crumbs orr__crumbs" />
    </>
  )
}

/** The heading itself, for the shell to draw on a screen's behalf. */
export function PageHeadView({ title, subtitle, crumbs: given, badge, actions }: PageHeadProps) {
  const crumbs = useCrumbs(given)
  useDrawnCrumbs(given)
  return (
    <div className="c-head">
      <div className="c-head__text">
        {crumbs && crumbs.length > 0 && <CrumbTrail crumbs={crumbs} className="c-crumbs" />}
        <h1 className="c-head__title">{title}{badge}</h1>
        {subtitle && <p className="c-head__sub">{subtitle}</p>}
      </div>
      {actions && <div className="c-head__actions">{actions}</div>}
    </div>
  )
}
