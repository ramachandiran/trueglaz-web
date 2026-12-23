import type { OrderLineEvent, StaffOrderLine, TimelineStep } from '@trueglaz/core'

const str = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : null)

/** An order's address snapshot as printed lines: name, street, city and pincode. */
export function addressLines(a: Record<string, unknown> | undefined | null): string[] {
  if (!a) return []
  const place = [str(a.city), str(a.state)].filter(Boolean).join(', ')
  const pin = str(a.pincode) ?? str(a.postalCode)
  return [
    str(a.recipientName) ?? str(a.name),
    str(a.line1), str(a.line2), str(a.landmark),
    [place, pin].filter(Boolean).join(' '),
  ].filter((x): x is string => !!x)
}

const last = (events: OrderLineEvent[], ...kinds: string[]) =>
  [...events].reverse().find((e) => kinds.includes(e.kind))

function pick(label: string, key: string, e: OrderLineEvent | undefined, fallbackAt?: string | null): Omit<TimelineStep, 'status'> & { done: boolean } {
  return {
    state: key, label, detour: false, done: !!e || !!fallbackAt,
    occurredAt: e?.at ?? fallbackAt ?? undefined,
    actorRole: e?.actorRole ?? null,
  }
}

/**
 * Marks where it is (TG-280): the last step reached is the current one, and what follows is ahead.
 * It used to mark the next step as current, which read as though it had already got there.
 * Once the last step is reached the journey has ended, so every step is done (TG-322): an
 * accepted, closed order no longer ends on an orange dot as if something were still to come.
 */
function mark(parts: Array<Omit<TimelineStep, 'status'> & { done: boolean }>): TimelineStep[] {
  if (parts.length > 0 && parts[parts.length - 1].done) {
    return parts.map(({ done: _d, ...p }) => ({ ...p, status: 'done' as const }))
  }
  const at = Math.max(0, parts.map((p) => p.done).lastIndexOf(true))
  return parts.map(({ done, ...p }, i) => ({
    ...p, status: i === at ? ('current' as const) : done ? ('done' as const) : ('upcoming' as const),
  }))
}

/**
 * The sale's journey as one line (TG-266): paid, dispatched, delivered, the
 * buyer's acceptance window, accepted. A cancellation that went through ends it
 * early, shown as a step of its own.
 */
export function saleSteps(line: StaffOrderLine, events: OrderLineEvent[]): TimelineStep[] {
  const cancelled = last(events, 'cancel_approved')
  const accepted = last(events, 'closed')
  // The first delivery is the sale's own; a second one is the parcel we sent back after refusing a return (TG-421).
  const delivered = last(events.filter((e) => !e.data.sentBack), 'delivered')
  const sentBack = events.some((e) => e.kind === 'return_sale_stands')
  const windowEnds = line.acceptanceWindowEndsAt
  const windowOver = !!accepted || (!!windowEnds && new Date(windowEnds).getTime() < Date.now())
  const parts = [
    pick('Paid', 'paid', last(events, 'paid'), line.orderedAt),
    pick('Dispatched', 'dispatched', last(events, 'dispatched'), line.dispatchedAt),
    pick('Delivered', 'delivered', delivered, line.deliveredAt),
    { ...pick('Acceptance window', 'window', undefined, null), done: !!delivered && windowOver, occurredAt: (accepted?.at ?? windowEnds) ?? undefined },
    pick('Accepted', 'accepted', accepted, line.acceptedAt),
  ]
  if (sentBack) {
    const back = last(events.filter((e) => e.data.sentBack), 'delivered')
    parts.push(pick('Back with the buyer', 'sent_back', back))
  }
  // TG-420: while the item is coming back, or once it has, the sale's own steps stop there.
  if (line.state === 'return_requested' || line.state === 'returned') {
    const refunded = last(events, 'return_refunded')
    const asked = last(events, 'return_requested', 'cancel_approved')
    const base = parts.slice(0, 3).filter((p) => p.done).map(({ done: _d, ...p }) => ({ ...p, status: 'done' as const }))
    const e = line.state === 'returned' ? refunded : asked
    return [...base, { state: line.state, label: line.state === 'returned' ? (line.cancelledByUs ? 'Back with us' : 'Returned') : line.cancelledByUs ? 'Recalled by us' : 'Coming back', status: 'current', detour: true, occurredAt: e?.at, actorRole: e?.actorRole ?? null }]
  }
  if (cancelled) {
    const base = parts.slice(0, 1).map(({ done: _d, ...p }) => ({ ...p, status: 'done' as const }))
    return [...base, { state: 'cancelled', label: line.cancelledByUs ? 'Cancelled by us' : 'Cancelled', status: 'current', detour: true, occurredAt: cancelled.at, actorRole: cancelled.actorRole }]
  }
  return mark(parts)
}

/** A return's journey, from the buyer's request to the decision. */
export function returnSteps(events: OrderLineEvent[]): TimelineStep[] {
  const declined = last(events, 'return_declined')
  const recalled = last(events.filter((e) => e.data.outcome === 'recall'), 'cancel_approved')
  const outcome = last(events, 'return_refunded', 'return_sale_stands', 'return_escalated')
  const outcomeLabel = outcome?.kind === 'return_refunded' ? 'Refunded'
    : outcome?.kind === 'return_sale_stands' ? 'Sale stands'
      : outcome?.kind === 'return_escalated' ? 'Passed to an admin' : 'Decision'
  const parts = [
    // TG-425: a recalled parcel was cancelled, not asked back, and approving that is what recalled it.
    pick(recalled ? 'Cancelled' : 'Requested', 'requested', recalled ?? last(events, 'return_requested')),
    pick(recalled ? 'Recalled' : declined ? 'Declined' : 'Approved', 'approved', recalled ?? last(events, 'return_approved', 'return_declined')),
    pick('Received', 'received', last(events, 'return_received')),
    pick('Checked', 'checked', last(events, 'return_checked')),
    pick(outcomeLabel, 'outcome', outcome),
  ]
  // A declined return stops there: nothing comes back, so nothing is checked or refunded.
  const marked = mark(declined ? parts.slice(0, 2) : parts)
  // A declined return ends at the decline: shown as a stop, not a step forward.
  return declined ? marked.map((m) => (m.state === 'approved' ? { ...m, detour: true } : m)) : marked
}
