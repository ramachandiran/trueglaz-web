import { Navigate, useLocation } from 'react-router-dom'
import { isStaff, isTechnician, useSession } from '@trueglaz/core'
import { FulfilmentPage } from './FulfilmentPage'
import { ReturnsPage } from './ReturnsPage'

/** The one screen behind /admin/orders: Returns when that tab is chosen, the order list for every other. */
export function BuyerOrdersPage() {
  const { session } = useSession()
  const tab = new URLSearchParams(useLocation().search).get('tab')
  if (tab === 'returns' || !isStaff(session) && isTechnician(session)) return <ReturnsPage />
  return <FulfilmentPage />
}

/** An old Fulfilment link (a notification, a bookmark) lands on the same tab of Buyer orders. */
export function FulfilmentRedirect() {
  const { search } = useLocation()
  return <Navigate to={`/admin/orders${search}`} replace />
}

/** An old Returns link: its tab was the stage, which is now ?stage= under the Returns tab. */
export function ReturnsRedirect() {
  const q = new URLSearchParams(useLocation().search)
  const stage = q.get('tab')
  q.delete('tab')
  if (stage) q.set('stage', stage)
  q.set('tab', 'returns')
  return <Navigate to={`/admin/orders?${q.toString()}`} replace />
}
