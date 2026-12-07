import { useCallback, useMemo, type ReactNode } from 'react'
import { useSearchParams } from 'react-router-dom'
import './useSort.css'

/**
 * Sortable columns for the console's lists (TG-281).
 *
 * The order is kept in the address (`?sort=age&dir=desc`) like the tab, the
 * search and the page, so a sorted view survives a reload, can be pasted to a
 * colleague, and the back button does not step through every click.
 *
 * A screen names the columns that can sort and what each one sorts by:
 *
 *     const sort = useSort<Row>({ age: (r) => r.submittedAt, seller: (r) => r.sellerName }, { key: 'age', dir: 'desc' })
 *     const rows = sort.apply(filtered)
 *     <SortTh sort={sort} k="age" first="desc">Submitted</SortTh>
 *
 * Empty values go last whichever way the column is turned, so "oldest first"
 * does not open on a screenful of blanks. Dates sort as the ISO strings the API
 * sends (they compare correctly as text); numbers sort as numbers; other text
 * sorts the way a person reads it, "Unit 2" before "Unit 10".
 */
export type SortValue = string | number | null | undefined
export type SortDir = 'asc' | 'desc'

export interface SortState<T> {
  key: string
  dir: SortDir
  /** The rows in the chosen order; the input is left alone. */
  apply: (rows: T[]) => T[]
  /** Sort by this column, or turn it round if it is already the one. */
  toggle: (key: string, first?: SortDir) => void
  has: (key: string) => boolean
}

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' })

function compare(a: SortValue, b: SortValue): number {
  if (typeof a === 'number' && typeof b === 'number') return a - b
  return collator.compare(String(a), String(b))
}

export function useSort<T>(
  columns: Record<string, (row: T) => SortValue>,
  fallback: { key: string; dir: SortDir },
  /** Called when the order changes, so a screen that keeps its page in memory can go back to page 1. */
  onChange?: () => void,
): SortState<T> {
  const [params, setParams] = useSearchParams()
  const asked = params.get('sort') ?? ''
  // An old link or a typo falls back to the screen's own order rather than to nothing.
  const key = asked in columns ? asked : fallback.key
  const askedDir = params.get('dir')
  const dir: SortDir = asked in columns && (askedDir === 'asc' || askedDir === 'desc')
    ? askedDir
    : (asked in columns ? 'asc' : fallback.dir)

  const toggle = useCallback((next: string, first: SortDir = 'asc') => {
    const nextDir: SortDir = next === key ? (dir === 'asc' ? 'desc' : 'asc') : first
    setParams((prev) => {
      const p = new URLSearchParams(prev)
      p.delete('page')
      if (next === fallback.key && nextDir === fallback.dir) { p.delete('sort'); p.delete('dir') }
      else { p.set('sort', next); p.set('dir', nextDir) }
      return p
    }, { replace: true })
    onChange?.()
  }, [key, dir, fallback.key, fallback.dir, setParams, onChange])

  const column = columns[key]
  const apply = useCallback((rows: T[]): T[] => {
    if (!column) return rows
    const sign = dir === 'asc' ? 1 : -1
    // Decorate once: the value of a row is looked up one time, not once per comparison.
    return rows
      .map((row, i) => ({ row, i, v: column(row) }))
      .sort((x, y) => {
        const xe = x.v == null || x.v === ''
        const ye = y.v == null || y.v === ''
        if (xe || ye) return xe === ye ? x.i - y.i : xe ? 1 : -1
        return compare(x.v, y.v) * sign || x.i - y.i
      })
      .map((d) => d.row)
  }, [column, dir])

  return useMemo(
    () => ({ key, dir, apply, toggle, has: (k: string) => k in columns }),
    [key, dir, apply, toggle, columns],
  )
}

/**
 * A column header that sorts. The button is the whole label so it is easy to
 * hit, and `aria-sort` on the header tells a screen reader which column is
 * ordering the table and which way.
 */
export function SortTh<T>({ sort, k, first = 'asc', className, children }: {
  sort: SortState<T>
  k: string
  /** Which way the first click goes: a date or an amount is most often wanted newest or biggest first. */
  first?: SortDir
  className?: string
  children: ReactNode
}) {
  const on = sort.key === k
  return (
    <th className={className} aria-sort={on ? (sort.dir === 'asc' ? 'ascending' : 'descending') : undefined}>
      <button type="button" className={`c-sort${on ? ' c-sort--on' : ''}`} onClick={() => sort.toggle(k, first)}>
        {children}
        <svg className="c-sort__ic" viewBox="0 0 10 14" width="10" height="14" aria-hidden="true" focusable="false">
          <path d="M5 1 1.5 5.5h7z" className={on && sort.dir === 'asc' ? 'is-on' : ''} />
          <path d="M5 13 1.5 8.5h7z" className={on && sort.dir === 'desc' ? 'is-on' : ''} />
        </svg>
      </button>
    </th>
  )
}
