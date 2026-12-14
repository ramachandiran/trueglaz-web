import { useCallback, useEffect, useRef, useState } from 'react'
import type { MediaView } from '@trueglaz/core'
import './PhotoSlider.css'

/**
 * A row of photographs you swipe or step through (TG-328).
 *
 * The browser does the sliding — a scroll-snap track, so a finger, a trackpad
 * and the keyboard all work without script — and the arrows, dots and counter
 * only read and drive its scroll position. Used by staff while they add photos
 * and by the buyer on the listing page, so both see the same thing.
 */
export function PhotoSlider({ photos, alt, ratio = '4 / 3' }: {
  photos: MediaView[]
  alt: string
  ratio?: string
}) {
  const track = useRef<HTMLUListElement>(null)
  const [at, setAt] = useState(0)
  const count = photos.length

  const go = useCallback((i: number) => {
    const el = track.current
    if (!el) return
    const next = Math.max(0, Math.min(count - 1, i))
    el.scrollTo({ left: next * el.clientWidth, behavior: 'smooth' })
  }, [count])

  // Follow the scroll rather than keep a second copy of "which one is showing".
  const onScroll = () => {
    const el = track.current
    if (!el || el.clientWidth === 0) return
    setAt(Math.round(el.scrollLeft / el.clientWidth))
  }

  // A photo added at the end brings the slider to it, so the person sees what they just uploaded.
  const last = useRef(count)
  useEffect(() => {
    if (count > last.current) go(count - 1)
    last.current = count
  }, [count, go])

  if (count === 0) return null

  return (
    <div
      className="slider"
      role="group"
      aria-roledescription="carousel"
      aria-label={`${alt} photographs`}
      onKeyDown={(e) => {
        if (e.key === 'ArrowRight') { e.preventDefault(); go(at + 1) }
        if (e.key === 'ArrowLeft') { e.preventDefault(); go(at - 1) }
      }}
    >
      <div className="slider__frame" style={{ aspectRatio: ratio }}>
        <ul ref={track} className="slider__track" onScroll={onScroll} tabIndex={0} aria-label="Swipe or use the arrow keys">
          {photos.map((p, i) => (
            <li key={p.id} className="slider__slide" aria-roledescription="slide" aria-label={`${i + 1} of ${count}`}>
              <img
                src={p.sizes[1200] ?? p.url}
                srcSet={srcSet(p)}
                sizes="(max-width: 860px) 100vw, 640px"
                alt={`${alt}, photograph ${i + 1} of ${count}`}
                loading={i === 0 ? 'eager' : 'lazy'}
                draggable={false}
              />
            </li>
          ))}
        </ul>

        {count > 1 && (
          <>
            <button type="button" className="slider__arrow slider__arrow--prev" aria-label="Previous photograph" disabled={at <= 0} onClick={() => go(at - 1)}>‹</button>
            <button type="button" className="slider__arrow slider__arrow--next" aria-label="Next photograph" disabled={at >= count - 1} onClick={() => go(at + 1)}>›</button>
            <span className="slider__count" aria-hidden="true">{at + 1} / {count}</span>
          </>
        )}
      </div>

      {count > 1 && (
        <ul className="slider__thumbs">
          {photos.map((p, i) => (
            <li key={p.id}>
              <button
                type="button"
                className={`slider__thumb${i === at ? ' slider__thumb--on' : ''}`}
                aria-label={`Show photograph ${i + 1} of ${count}`}
                aria-current={i === at}
                onClick={() => go(i)}
              >
                <img src={p.sizes[200] ?? p.url} alt="" loading="lazy" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

function srcSet(m: MediaView): string | undefined {
  const entries = Object.entries(m.sizes ?? {})
  return entries.length ? entries.map(([w, u]) => `${u} ${w}w`).join(', ') : undefined
}
