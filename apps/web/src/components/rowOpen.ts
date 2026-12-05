import type { MouseEvent } from 'react'

/** Anything inside a row that already does its own thing when clicked. */
const OWN_CLICK = 'a, button, input, select, textarea, label, summary, [role="button"], [role="link"]'

/**
 * Makes a whole table row open its record (TG-263), not just the link or button
 * inside it. Spread onto the row: `<tr {...rowOpen(() => open(id))}>`.
 *
 * A click that lands on a link, button or field in the row is left to that
 * control, so Dispatch, Approve and the SKU link still do what they say. A click
 * that ends a text selection is not a click on the row either.
 */
export function rowOpen(open: () => void, extraClass = '') {
  return {
    className: `q__row--click${extraClass ? ` ${extraClass}` : ''}`,
    onClick: (e: MouseEvent<HTMLElement>) => {
      const el = e.target as HTMLElement
      if (el.closest(OWN_CLICK) && el.closest(OWN_CLICK) !== e.currentTarget) return
      if (window.getSelection()?.toString()) return
      open()
    },
  }
}
