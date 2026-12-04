import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import './DateField.css'

/**
 * A date, typed or picked, always shown as DD/MM/YYYY (TG-247).
 *
 * The value in and out is the ISO date ("2026-12-04") the API already takes, or "" when nothing
 * valid is entered: so no caller changes what it sends. A browser's own date input follows the
 * browser's language (MM/DD/YYYY in some), and its calendar differs from browser to browser;
 * this one does not.
 *
 * Type digits and the slashes appear; or open the calendar. A date that does not exist (31/02)
 * or is outside min/max is said so, and reports "" until it is fixed.
 */
export function DateField({
  value, onChange, min, max, id, className = '', disabled = false, 'aria-label': ariaLabel, required = false,
}: {
  value: string
  onChange: (iso: string) => void
  min?: string
  max?: string
  id?: string
  className?: string
  disabled?: boolean
  'aria-label'?: string
  required?: boolean
}) {
  const auto = useId()
  const inputId = id ?? auto
  const [text, setText] = useState(display(value))
  const [open, setOpen] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const box = useRef<HTMLDivElement>(null)
  const pop = useRef<HTMLDivElement>(null)
  const toggle = useRef<HTMLButtonElement>(null)
  const [anchor, setAnchor] = useState<DOMRect | null>(null)

  // The parent changed the value (a reset, or another field setting this one): follow it, unless it
  // is what was just typed.
  useEffect(() => {
    if ((iso(text) ?? '') !== value) { setText(display(value)); setProblem(null) }
  }, [value]) // eslint-disable-line react-hooks/exhaustive-deps

  // A click outside, or Escape, closes the calendar.
  useEffect(() => {
    if (!open) return
    const away = (e: MouseEvent) => {
      const t = e.target as Node
      if (box.current?.contains(t) || pop.current?.contains(t)) return
      setOpen(false)
    }
    // Scrolling or resizing moves the field, so the calendar follows it rather than closing.
    const follow = () => setAnchor(box.current?.getBoundingClientRect() ?? null)
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); setOpen(false); toggle.current?.focus() } }
    document.addEventListener('mousedown', away)
    document.addEventListener('keydown', key, true)
    window.addEventListener('resize', follow)
    window.addEventListener('scroll', follow, true)
    return () => {
      document.removeEventListener('mousedown', away); document.removeEventListener('keydown', key, true)
      window.removeEventListener('resize', follow); window.removeEventListener('scroll', follow, true)
    }
  }, [open])

  function typed(raw: string) {
    const t = mask(raw)
    setText(t)
    if (t === '') { setProblem(null); onChange(''); return }
    if (t.length < 10) { setProblem(null); onChange(''); return }
    const v = iso(t)
    if (!v) { setProblem('That date does not exist. Use DD/MM/YYYY.'); onChange(''); return }
    if (min && v < min) { setProblem(`Choose ${display(min)} or later.`); onChange(''); return }
    if (max && v > max) { setProblem(`Choose ${display(max)} or earlier.`); onChange(''); return }
    setProblem(null); onChange(v)
  }

  function pick(v: string) {
    setText(display(v)); setProblem(null); onChange(v); setOpen(false); toggle.current?.focus()
  }

  return (
    <div className={`datef ${className}`} ref={box}>
      <div className="datef__row">
        <input
          id={inputId}
          className="tg-input datef__input"
          type="text"
          inputMode="numeric"
          autoComplete="off"
          placeholder="DD/MM/YYYY"
          maxLength={10}
          value={text}
          disabled={disabled}
          required={required}
          aria-label={ariaLabel}
          aria-invalid={problem ? true : undefined}
          aria-describedby={problem ? `${inputId}-err` : undefined}
          onChange={(e) => typed(e.target.value)}
        />
        <button
          ref={toggle} type="button" className="tg-button datef__btn" disabled={disabled}
          aria-label="Open calendar" aria-haspopup="dialog" aria-expanded={open}
          onClick={() => { setAnchor(box.current?.getBoundingClientRect() ?? null); setOpen((o) => !o) }}
        >
          <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <rect x="3.5" y="5" width="17" height="15.5" rx="2.5" /><path d="M3.5 10h17M8 3v4M16 3v4" />
          </svg>
        </button>
      </div>
      {problem && <p id={`${inputId}-err`} className="datef__err" role="alert">{problem}</p>}
      {open && anchor && createPortal(
        <Calendar popRef={pop} anchor={anchor} value={iso(text) ?? value} min={min} max={max} onPick={pick} />,
        document.body,
      )}
    </div>
  )
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const DAYS = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su']

function Calendar({ value, min, max, onPick, anchor, popRef }: {
  value: string; min?: string; max?: string; onPick: (iso: string) => void; anchor: DOMRect; popRef: React.RefObject<HTMLDivElement>
}) {
  const today = todayIso()
  const start = parts(value) ?? parts(clamp(today, min, max)) ?? parts(today)!
  const [year, setYear] = useState(start.y)
  const [month, setMonth] = useState(start.m) // 1-12
  const grid = useRef<HTMLDivElement>(null)
  const thisYear = Number(today.slice(0, 4))
  const lowYear = min ? Number(min.slice(0, 4)) : 1920
  const highYear = max ? Number(max.slice(0, 4)) : thisYear + 10
  const years = useMemo(() => {
    const out: number[] = []
    for (let y = Math.max(1900, lowYear); y <= Math.min(2100, highYear); y++) out.push(y)
    return out
  }, [lowYear, highYear])

  function step(by: number) {
    let m = month + by, y = year
    if (m < 1) { m = 12; y-- } else if (m > 12) { m = 1; y++ }
    if (y < years[0] || y > years[years.length - 1]) return
    setMonth(m); setYear(y)
  }

  // Monday first, as India reads a calendar.
  const first = new Date(Date.UTC(year, month - 1, 1))
  const lead = (first.getUTCDay() + 6) % 7
  const count = new Date(Date.UTC(year, month, 0)).getUTCDate()
  const cells: (number | null)[] = [...Array(lead).fill(null), ...Array.from({ length: count }, (_, i) => i + 1)]
  while (cells.length % 7) cells.push(null)

  useEffect(() => {
    // Focus the chosen day (or today, or the first), so the keyboard starts somewhere sensible.
    const target = grid.current?.querySelector<HTMLButtonElement>('[data-on="true"]') ??
      grid.current?.querySelector<HTMLButtonElement>('[data-today="true"]') ??
      grid.current?.querySelector<HTMLButtonElement>('button:not(:disabled)')
    target?.focus()
  }, [year, month])

  function onKey(e: React.KeyboardEvent) {
    const moves: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }
    const by = moves[e.key]
    if (by == null) return
    const cur = (document.activeElement as HTMLElement | null)?.dataset.d
    if (!cur) return
    e.preventDefault()
    const d = new Date(Date.UTC(year, month - 1, Number(cur) + by))
    const ny = d.getUTCFullYear(), nm = d.getUTCMonth() + 1
    if (ny < years[0] || ny > years[years.length - 1]) return
    setYear(ny); setMonth(nm)
    window.setTimeout(() => grid.current?.querySelector<HTMLButtonElement>(`[data-d="${d.getUTCDate()}"]:not(:disabled)`)?.focus(), 0)
  }

  return (
    <div className="datef__pop" role="dialog" aria-label="Choose a date" ref={popRef} style={place(anchor)}>
      <div className="datef__head">
        <button type="button" className="tg-button datef__nav" aria-label="Previous month" onClick={() => step(-1)}>‹</button>
        <select className="tg-select datef__sel" aria-label="Month" value={month} onChange={(e) => setMonth(Number(e.target.value))}>
          {MONTHS.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
        </select>
        <select className="tg-select datef__sel datef__sel--y" aria-label="Year" value={year} onChange={(e) => setYear(Number(e.target.value))}>
          {years.map((y) => <option key={y} value={y}>{y}</option>)}
        </select>
        <button type="button" className="tg-button datef__nav" aria-label="Next month" onClick={() => step(1)}>›</button>
      </div>
      <div className="datef__dow" aria-hidden="true">{DAYS.map((d) => <span key={d}>{d}</span>)}</div>
      <div className="datef__grid" ref={grid} onKeyDown={onKey}>
        {cells.map((d, i) => {
          if (d == null) return <span key={i} />
          const v = `${year}-${pad(month)}-${pad(d)}`
          const off = (!!min && v < min) || (!!max && v > max)
          return (
            <button
              key={i} type="button" disabled={off} data-d={d}
              data-on={v === value ? 'true' : undefined} data-today={v === today ? 'true' : undefined}
              className={`datef__day${v === value ? ' is-on' : ''}${v === today ? ' is-today' : ''}`}
              aria-label={`${d} ${MONTHS[month - 1]} ${year}`} aria-pressed={v === value}
              onClick={() => onPick(v)}
            >{d}</button>
          )
        })}
      </div>
      <div className="datef__foot">
        <button type="button" className="tg-button tg-button--subtle" disabled={(!!min && today < min) || (!!max && today > max)} onClick={() => onPick(today)}>Today</button>
      </div>
    </div>
  )
}

// -- the date arithmetic, kept dull on purpose ---------------------------------

const pad = (n: number) => String(n).padStart(2, '0')

/** "2026-12-04" to its parts, or null when it is not a real date. */
function parts(v: string): { y: number; m: number; d: number } | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v)
  if (!m) return null
  const y = Number(m[1]), mo = Number(m[2]), d = Number(m[3])
  const t = new Date(Date.UTC(y, mo - 1, d))
  return t.getUTCFullYear() === y && t.getUTCMonth() === mo - 1 && t.getUTCDate() === d ? { y, m: mo, d } : null
}

/** "04/12/2026" to "2026-12-04", or null when it is not a real date. */
export function isoFromDisplay(t: string): string | null {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(t)
  if (!m) return null
  const v = `${m[3]}-${m[2]}-${m[1]}`
  return parts(v) && Number(m[3]) >= 1900 ? v : null
}
const iso = isoFromDisplay

/** "2026-12-04" to "04/12/2026" ("" when empty or not a date). */
export function display(v: string): string {
  const p = parts(v)
  return p ? `${pad(p.d)}/${pad(p.m)}/${p.y}` : ''
}

/** Digits only, with the slashes put in as they are typed. */
function mask(raw: string): string {
  const d = raw.replace(/\D/g, '').slice(0, 8)
  if (d.length <= 2) return d
  if (d.length <= 4) return `${d.slice(0, 2)}/${d.slice(2)}`
  return `${d.slice(0, 2)}/${d.slice(2, 4)}/${d.slice(4)}`
}

function todayIso(): string {
  // India's date, not the browser's: a seller at midnight in another zone still means today here.
  const f = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' })
  return f.format(new Date())
}

function clamp(v: string, min?: string, max?: string): string {
  if (min && v < min) return min
  if (max && v > max) return max
  return v
}

const POP_W = 328
const POP_H = 372

/** Fixed beside the field, kept on screen: below it when there is room, above it when there is not. */
function place(a: DOMRect): React.CSSProperties {
  const left = Math.max(8, Math.min(a.left, window.innerWidth - POP_W - 8))
  const below = a.bottom + 6
  const top = below + POP_H > window.innerHeight && a.top - 6 - POP_H > 0 ? a.top - 6 - POP_H : below
  return { left, top }
}
