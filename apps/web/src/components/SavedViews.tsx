import { useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useSession } from '@trueglaz/core'
import { Icon, ICONS } from './StaffShell'
import './SavedViews.css'

/**
 * Saved views (TG-285): a list screen's tab, search, filter and sort kept under a name, so
 * "Returns, to check" is one click instead of three each morning.
 *
 * A view is only the address's query string, which is already where every list keeps its
 * state, so saving needs no list to know anything about it. The page number is left out:
 * a saved view opens at its first page.
 *
 * They live in this browser, for this person and this screen. A view saved at a desk is
 * not on a phone; that is the price of needing no server table, and the button says so.
 */
interface SavedView { id: string; name: string; query: string }

/** The query without the page, in a fixed order, so the same view always reads the same. */
function canonical(search: string): string {
  const p = new URLSearchParams(search)
  p.delete('page')
  p.sort()
  return p.toString()
}

function load(key: string): SavedView[] {
  try {
    const v = JSON.parse(localStorage.getItem(key) ?? '[]')
    return Array.isArray(v) ? v.filter((x) => x && typeof x.id === 'string' && typeof x.name === 'string' && typeof x.query === 'string') : []
  } catch { return [] }
}
function store(key: string, views: SavedView[]) {
  try { localStorage.setItem(key, JSON.stringify(views)) } catch { /* private window or full: the views just last this visit */ }
}

export function SavedViews() {
  const { session } = useSession()
  const { pathname, search } = useLocation()
  const nav = useNavigate()
  const key = `tg.views.${session?.userId ?? 'anon'}.${pathname}`
  const [views, setViews] = useState<SavedView[]>(() => load(key))
  const [open, setOpen] = useState(false)
  const [name, setName] = useState('')
  const root = useRef<HTMLDivElement>(null)

  // Another screen has its own list: reload when the screen changes.
  useEffect(() => { setViews(load(key)); setOpen(false); setName('') }, [key])
  useEffect(() => {
    if (!open) return
    const away = (e: MouseEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(false) }
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('mousedown', away); document.addEventListener('keydown', esc)
    return () => { document.removeEventListener('mousedown', away); document.removeEventListener('keydown', esc) }
  }, [open])

  const here = canonical(search)
  const current = views.find((v) => canonical(v.query) === here)
  const canSave = here !== '' && !current
  const write = (next: SavedView[]) => { setViews(next); store(key, next) }

  function save(e: React.FormEvent) {
    e.preventDefault()
    const n = name.trim().slice(0, 40)
    if (!n || !canSave) return
    write([...views, { id: `${Date.now()}`, name: n, query: here }])
    setName('')
  }
  function apply(v: SavedView) {
    nav(`${pathname}${v.query ? `?${v.query}` : ''}`, { replace: true })
    setOpen(false)
  }

  return (
    <div className="sv" ref={root}>
      <button type="button" className="c-btn sv__btn" aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <Icon d={ICONS.bookmark} /> {current ? current.name : 'Views'}{!current && views.length > 0 && <span className="c-tabs__n">{views.length}</span>}
      </button>
      {open && (
        <div className="sv__pop" role="dialog" aria-label="Saved views">
          <h2>Saved views</h2>
          {views.length === 0
            ? <p className="tg-muted sv__empty">Pick a tab, search or sort, then save it here to come back to it in one click.</p>
            : (
              <ul className="sv__list">
                {views.map((v) => (
                  <li key={v.id}>
                    <button type="button" className={`sv__apply${v === current ? ' is-on' : ''}`} aria-pressed={v === current} onClick={() => apply(v)}>{v.name}</button>
                    <button type="button" className="sv__del" aria-label={`Delete the view ${v.name}`} onClick={() => write(views.filter((x) => x.id !== v.id))}>✕</button>
                  </li>
                ))}
              </ul>
            )}
          {canSave ? (
            <form className="sv__save" onSubmit={save}>
              <label htmlFor="sv-name">Save what you see now</label>
              <div>
                <input id="sv-name" className="tg-input" value={name} maxLength={40} placeholder="e.g. To check this week" onChange={(e) => setName(e.target.value)} autoComplete="off" />
                <button type="submit" className="c-btn c-btn--cta" disabled={!name.trim()}>Save</button>
              </div>
            </form>
          ) : current ? <p className="tg-muted sv__empty">You are on “{current.name}”.</p>
            : <p className="tg-muted sv__empty">Choose a tab, search or sort first: there is nothing to save yet.</p>}
          <p className="sv__note tg-muted">Kept in this browser for you, so a view saved here is not on another device.</p>
        </div>
      )}
    </div>
  )
}
