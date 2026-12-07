import './JourneyLine.css'

export type JourneyStep = {
  label: string
  /** One short line under the label: a date, a person, a state. */
  sub?: string
  /** done: finished. current: where it is now. bad: needs attention. upcoming: not yet. */
  status: 'done' | 'current' | 'bad' | 'upcoming'
}

/**
 * A short journey as one line (TG-278, TG-279): what is done, where it is, what is ahead.
 * Used where the steps are few and named (a person's checks, an insurance request); a unit's
 * fifteen stages have their own page. On a phone the line stands upright.
 */
export function JourneyLine({ steps, label }: { steps: JourneyStep[]; label: string }) {
  return (
    <ol className="jl" aria-label={label}>
      {steps.map((s) => (
        <li key={s.label} className={`jl__step jl__step--${s.status}`}>
          <span className="jl__node" aria-hidden="true">{s.status === 'done' ? '✓' : s.status === 'current' ? '●' : s.status === 'bad' ? '!' : ''}</span>
          <span className="jl__text">
            <b>{s.label}</b>
            {s.sub && <small>{s.sub}</small>}
            <span className="tg-visually-hidden">
              {s.status === 'done' ? ' (done)' : s.status === 'current' ? ' (now)' : s.status === 'bad' ? ' (needs attention)' : ' (not yet)'}
            </span>
          </span>
        </li>
      ))}
    </ol>
  )
}
