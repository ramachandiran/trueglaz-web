import { api, isStaff, useApi, useSession } from '@trueglaz/core'
import type { QueueTab } from './QueueScreen'

/**
 * Buyer orders (TG-323): one order's life in one place, from payment to a closed sale.
 * Fulfilment, Cancellations and Returns used to be three menu items; they are the
 * stages of the same thing, so they are the tabs of one screen.
 */
export const ORDER_TAB_KEYS = ['open', 'dispatched', 'delivered', 'returns', 'cancel', 'closed'] as const
export type OrderTab = (typeof ORDER_TAB_KEYS)[number]

const LABELS: Record<OrderTab, string> = {
  open: 'To dispatch', dispatched: 'On the way', delivered: 'Delivered', returns: 'Returns', cancel: 'Cancellations', closed: 'Closed',
}
/** A return is over once it is refunded, declined or the sale stood. */
export const RETURN_SETTLED = ['refunded', 'declined', 'sale_stands']

/** The tab row for Buyer orders, with the number each one holds. A technician only has the bench check, under Returns. */
export function useOrderTabs(): QueueTab[] {
  const { session } = useSession()
  const staff = isStaff(session)
  const lines = useApi(() => (staff ? api.orderLines() : Promise.resolve([])), [staff])
  const cancels = useApi(() => (staff ? api.cancellations('requested') : Promise.resolve([])), [staff])
  const returns = useApi(() => api.returns(), [])
  const inLine = (states: string[], paidOnly = false) =>
    (lines.data ?? []).filter((l) => states.includes(l.state) && (!paidOnly || !l.orderState || l.orderState === 'paid')).length
  const counts: Record<OrderTab, number> = {
    open: inLine(['open', 'packing'], true),
    dispatched: inLine(['dispatched']),
    delivered: inLine(['delivered']),
    returns: (returns.data ?? []).filter((r) => !RETURN_SETTLED.includes(r.case.state)).length,
    cancel: cancels.data?.length ?? 0,
    closed: inLine(['accepted']),
  }
  return ORDER_TAB_KEYS.filter((k) => staff || k === 'returns').map((k) => ({ key: k, label: LABELS[k], count: counts[k] }))
}
