import type { ReturnProblem, ReturnStep, ShipmentLeg } from './types'

/** TG-413: what a seller can report about an item that came back (or did not). */
export const RETURN_PROBLEMS: { code: string; label: string; told: string; staff: string }[] = [
  { code: 'not_arrived', label: 'It has not arrived', told: 'You told us it has not arrived.', staff: 'It has not arrived' },
  { code: 'damaged', label: 'It arrived damaged', told: 'You told us it arrived damaged.', staff: 'It arrived damaged' },
  { code: 'missing', label: 'Something is missing', told: 'You told us something is missing.', staff: 'Something is missing' },
  { code: 'wrong_item', label: 'It is not my item', told: 'You told us it is not your item.', staff: 'It is not their item' },
]
export const returnProblem = (code: string | null | undefined) => RETURN_PROBLEMS.find((p) => p.code === code)

/** How staff can settle a reported problem, and what each one does. */
export const RETURN_OUTCOMES: { code: string; label: string; effect: string }[] = [
  { code: 'has_item', label: 'The seller has their item', effect: 'The return closes and the unit moves to Returned.' },
  { code: 'still_coming', label: 'It is still with the courier', effect: 'The return goes back to On the way. Mark it delivered when it arrives, and the seller is asked again.' },
  { code: 'send_again', label: 'It has to be sent again', effect: 'The return goes back to To pack, so you can plan a new parcel.' },
]

/** How many photos a seller can add to one report. */
export const RETURN_PROBLEM_PHOTOS = 4

/** A returning item in the seller's own list, in their words. */
export const RETURN_STEP_LABEL: Record<ReturnStep, string> = {
  packing: 'Coming back to you', on_the_way: 'On its way back to you', delivered: 'Did it reach you?', problem: 'Problem reported',
}

/** The same steps as staff see them on the Return to seller tab. */
export const RETURN_STEP_STAFF: Record<ReturnStep, string> = {
  packing: 'To pack', on_the_way: 'On the way', delivered: 'Waiting for the seller', problem: 'Problem reported',
}

/** The parcel taking an item back to its seller: the newest one that was not called off. */
export function returnLeg(legs: ShipmentLeg[] | null | undefined): ShipmentLeg | undefined {
  return [...(legs ?? [])].reverse().find((l) => l.direction === 'trueglaz_to_seller' && !['cancelled', 'lost', 'returned'].includes(l.state))
}

/** The problem on this parcel, while it is still open. */
export const openReturnProblem = (leg: ShipmentLeg | undefined): ReturnProblem | null =>
  (leg?.problem && !leg.problem.settledAt ? leg.problem : null)
