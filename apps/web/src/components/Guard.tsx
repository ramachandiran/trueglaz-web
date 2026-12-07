import type { ReactNode } from 'react'
import { Link, Navigate, useLocation } from 'react-router-dom'
import { isAdmin, isOps, isStaff, useSession } from '@trueglaz/core'
import { Loading } from './ui'

type Need = 'signed-in' | 'staff' | 'ops' | 'admin'

/**
 * Route guard.
 *
 * This only decides what to render. The API enforces the same rules on every
 * call, so a user who edits their way past this gains nothing — hiding a screen
 * is a courtesy to the honest, not a security control.
 */
export function Guard({ need, children }: { need: Need; children: ReactNode }) {
  const { session, ready } = useSession()
  const location = useLocation()

  // Wait for the stored session to be restored, or every reload flashes sign-in.
  if (!ready) return <Loading label="Checking your session" />

  if (!session) {
    return <Navigate to="/sign-in" replace state={{ from: location.pathname + location.search }} />
  }

  const allowed =
    need === 'signed-in' ? true
      : need === 'admin' ? isAdmin(session)
        : need === 'staff' ? isStaff(session)
          : isOps(session)

  // Say so, rather than quietly landing somewhere else (TG-274): a person who
  // followed a link or a bookmark should know why the page did not open.
  // People with no console role at all just go home; the message is for team
  // members who reached a page above their role.
  if (!allowed && !isOps(session) && !isStaff(session)) return <Navigate to="/" replace />
  if (!allowed) {
    return (
      <div className="tg-noaccess" style={{ maxWidth: 560, margin: '64px auto', padding: '0 16px' }}>
        <h2 style={{ fontSize: 22, margin: '0 0 8px' }}>You do not have access to this page</h2>
        <p style={{ margin: '0 0 16px' }}>Your account's role cannot open it. If you think it should, ask an admin to change your role.</p>
        <Link to="/">Go to your home page</Link>
      </div>
    )
  }
  return <>{children}</>
}
