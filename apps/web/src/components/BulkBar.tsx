import { useCallback, useState, type ReactNode } from 'react'
import { ApiError } from '@trueglaz/core'
import '../pages/OpsPage.css'

/**
 * The pieces the console's bulk actions share (TG-286): the selection a list keeps, the bar that
 * appears over it, a loop that does one thing to each chosen row, and the plain account of what
 * happened afterwards.
 *
 * Each row is its own call and the server checks every one, exactly as if it were done by hand:
 * a row that cannot be done is left alone and listed, and the others still go. Nothing here
 * widens what a person may do; it saves them the clicking.
 */
export function useSelection() {
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const toggle = useCallback((id: string) => setPicked((p) => { const n = new Set(p); if (n.has(id)) n.delete(id); else n.add(id); return n }), [])
  const setAll = useCallback((ids: string[], on: boolean) => setPicked((p) => { const n = new Set(p); ids.forEach((i) => (on ? n.add(i) : n.delete(i))); return n }), [])
  const clear = useCallback(() => setPicked(new Set()), [])
  return { picked, toggle, setAll, clear }
}

export interface BulkOutcome<T> { done: T[]; failed: { item: T; message: string }[] }

/** One at a time, in order: each is a real action on money or a person, and the order is the order on screen. */
export async function runBulk<T>(items: T[], run: (item: T) => Promise<unknown>, onProgress?: (done: number, total: number) => void): Promise<BulkOutcome<T>> {
  const out: BulkOutcome<T> = { done: [], failed: [] }
  for (let i = 0; i < items.length; i++) {
    try { await run(items[i]); out.done.push(items[i]) }
    catch (e) { out.failed.push({ item: items[i], message: e instanceof ApiError ? e.message : 'That did not work' }) }
    onProgress?.(i + 1, items.length)
  }
  return out
}

/** The bar over a list while rows are chosen. */
export function BulkBar({ count, noun = 'selected', busy, progress, onClear, children }: {
  count: number; noun?: string; busy?: boolean; progress?: { done: number; total: number } | null; onClear: () => void; children: ReactNode
}) {
  if (count === 0 && !progress) return null
  return (
    <div className="ops__bulk" role="region" aria-label="Bulk actions">
      {count > 0 && <b>{count} {noun}</b>}
      {children}
      {progress && <span className="ops__bulk-status" role="status">Working… {progress.done} of {progress.total}</span>}
      <button type="button" className="ops__bulk-clear" onClick={onClear} disabled={busy}>Clear</button>
    </div>
  )
}

/** What a bulk action did, in words: how many went through and which did not, and why. */
export function BulkResult<T>({ outcome, verb, label, onClose }: { outcome: BulkOutcome<T>; verb: string; label: (t: T) => string; onClose: () => void }) {
  const bad = outcome.failed.length > 0
  return (
    <div className={`ops__notice${bad ? ' ops__notice--bad' : ''}`} role={bad ? 'alert' : 'status'}>
      <span>
        <b>{outcome.done.length} {verb}.</b>{' '}
        {bad && <>{outcome.failed.length} could not be done and {outcome.failed.length === 1 ? 'was' : 'were'} left as they were:{' '}
          {outcome.failed.map((f) => `${label(f.item)} (${f.message})`).join('; ')}.</>}
      </span>
      <button type="button" onClick={onClose} aria-label="Dismiss">✕</button>
    </div>
  )
}
