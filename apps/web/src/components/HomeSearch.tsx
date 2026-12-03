import { useEffect, useId, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { api, money, useApi, type SearchSuggestions } from '@trueglaz/core'
import './HomeSearch.css'

/**
 * The home page's search (TG-228): one big box, a type picker and live
 * suggestions while you type. Each suggestion is a model with how many we have,
 * the lowest price and the grade range; a model we have none of offers "Ask for
 * it" instead. Arrow keys move through the list, Enter opens the highlighted
 * row (or searches), Escape closes it.
 */
export function HomeSearch({ popular }: { popular: string[] }) {
  const navigate = useNavigate()
  const categories = useApi(() => api.categories(), [])
  const [q, setQ] = useState('')
  const [cat, setCat] = useState('')
  const [data, setData] = useState<SearchSuggestions | null>(null)
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(-1)
  const box = useRef<HTMLDivElement>(null)
  const listId = useId()

  useEffect(() => {
    const text = q.trim()
    if (text.length < 2) { setData(null); return }
    let live = true
    const t = setTimeout(() => {
      api.suggest(text).then((d) => { if (live) { setData(d); setActive(-1) } }).catch(() => { if (live) setData(null) })
    }, 200)
    return () => { live = false; clearTimeout(t) }
  }, [q])

  // A click anywhere else closes the list.
  useEffect(() => {
    const off = (e: MouseEvent) => { if (box.current && !box.current.contains(e.target as Node)) setOpen(false) }
    document.addEventListener('mousedown', off)
    return () => document.removeEventListener('mousedown', off)
  }, [])

  const shopUrl = (text: string) => {
    const p = new URLSearchParams()
    if (text.trim()) p.set('q', text.trim())
    if (cat) p.set('cat', cat)
    return `/catalog${p.toString() ? `?${p}` : ''}`
  }
  // Everything we have, then at most two we do not: a list of "none in stock"
  // pushes the useful row ("search all gear") out of sight.
  const models = (data?.models ?? []).filter((m, i, all) => m.inStock > 0 || all.slice(0, i).filter((x) => x.inStock === 0).length < 2)
  type Row = { key: string; href: string }
  const rows: Row[] = [
    ...models.map((m) => ({
      key: m.modelId,
      href: m.inStock > 0 ? `/catalog?q=${encodeURIComponent([m.brandName, m.name].filter(Boolean).join(' '))}` : '/wanted?ask=1',
    })),
    ...(data && q.trim().length >= 2 ? [{ key: 'all', href: shopUrl(q) }] : []),
  ]
  const showList = open && !!data && rows.length > 0

  function onKey(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'ArrowDown' && rows.length) { e.preventDefault(); setOpen(true); setActive((a) => (a + 1) % rows.length) }
    else if (e.key === 'ArrowUp' && rows.length) { e.preventDefault(); setActive((a) => (a <= 0 ? rows.length - 1 : a - 1)) }
    else if (e.key === 'Escape') { setOpen(false); setActive(-1) }
    else if (e.key === 'Enter' && showList && active >= 0) { e.preventDefault(); navigate(rows[active].href) }
  }

  return (
    <div className="hsearch" ref={box}>
      <form className="hsearch__bar" role="search" onSubmit={(e) => { e.preventDefault(); navigate(shopUrl(q)) }}>
        <svg className="hsearch__icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-4-4" /></svg>
        <input
          className="hsearch__input"
          type="search"
          value={q}
          onChange={(e) => { setQ(e.target.value); setOpen(true) }}
          onFocus={() => setOpen(true)}
          onKeyDown={onKey}
          aria-label="Search cameras and lenses"
          role="combobox"
          aria-expanded={showList}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={showList && active >= 0 ? `${listId}-${active}` : undefined}
          autoComplete="off"
        />
        <label className="hsearch__cat">
          <span className="tg-visually-hidden">Type of gear</span>
          <select value={cat} onChange={(e) => setCat(e.target.value)}>
            <option value="">All gear</option>
            {(categories.data ?? []).map((c) => <option key={c.id} value={c.slug}>{c.name}</option>)}
          </select>
        </label>
        <button className="hsearch__go" type="submit">Search</button>
      </form>

      {showList && (
        <ul className="hsearch__list" id={listId} role="listbox" aria-label="Suggestions">
          {(models.length > 0) && <li className="hsearch__sec" role="presentation">Models</li>}
          {models.map((m, i) => (
            <li key={m.modelId} id={`${listId}-${i}`} role="option" aria-selected={active === i}
              className={`hsearch__row${active === i ? ' is-active' : ''}`} onMouseEnter={() => setActive(i)}>
              <Link to={rows[i].href} className="hsearch__link" onClick={() => setOpen(false)}>
                <span className="hsearch__name">
                  <Highlight text={[m.brandName, m.name].filter(Boolean).join(' ')} q={q} />
                </span>
                <span className="hsearch__meta">
                  {m.inStock > 0
                    ? <>{m.inStock} in stock · from {money(m.fromMinor!)}{m.bestGrade && ` · grade ${m.bestGrade === m.worstGrade ? m.bestGrade : `${m.bestGrade} to ${m.worstGrade}`}`}</>
                    : <>None in stock · <u>Ask for it</u>, we tell you when one comes in</>}
                </span>
              </Link>
            </li>
          ))}
          <li className="hsearch__sec" role="presentation">Search for</li>
          <li id={`${listId}-${rows.length - 1}`} role="option" aria-selected={active === rows.length - 1}
            className={`hsearch__row${active === rows.length - 1 ? ' is-active' : ''}`} onMouseEnter={() => setActive(rows.length - 1)}>
            <Link to={rows[rows.length - 1].href} className="hsearch__link hsearch__link--all" onClick={() => setOpen(false)}>
              “{q.trim()}” in {cat ? (categories.data?.find((c) => c.slug === cat)?.name ?? 'all gear') : 'all gear'}
              <span className="hsearch__meta"> · {data!.total} {data!.total === 1 ? 'result' : 'results'}</span>
            </Link>
          </li>
        </ul>
      )}

      {popular.length > 0 && (
        <p className="hsearch__pop">
          <span>Popular:</span>
          {popular.map((p) => <Link key={p} to={`/catalog?q=${encodeURIComponent(p)}`} className="hsearch__chip">{p}</Link>)}
        </p>
      )}
    </div>
  )
}

/** Bold the part of a name that matches what was typed, as search boxes do. */
function Highlight({ text, q }: { text: string; q: string }) {
  const t = q.trim().toLowerCase()
  const i = t ? text.toLowerCase().indexOf(t) : -1
  if (i < 0) return <>{text}</>
  return <>{text.slice(0, i)}<b>{text.slice(i, i + t.length)}</b>{text.slice(i + t.length)}</>
}
