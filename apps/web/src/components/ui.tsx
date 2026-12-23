import { gradeOf, gradeText, useGrades } from '@trueglaz/core'
import './ui.css'

/**
 * Grade badge (TG-223): the letter in a filled circle, then the word —
 * "A+ Like new". Green for A+ and A, navy for B and C, amber for D. The grade
 * code is the system's key and is never shown, to staff either (TG-370).
 * `staff` is kept so existing callers compile; it no longer changes anything.
 */
export function GradeBadge({ code, size }: { code: string | null | undefined; staff?: boolean; size?: 'lg'; rank?: number }) {
  const grades = useGrades()
  const g = gradeOf(code, grades)
  if (!g) return null
  return (
    <span className={`grade grade--${g.tone}${size ? ` grade--${size}` : ''}`} title={g.meaning || undefined}>
      <b className="grade__letter" aria-hidden="true">{g.letter}</b>
      <span className="tg-visually-hidden">Grade {g.letter}{g.label ? ', ' : ''}</span>
      {g.label && <span className="grade__word">{g.label}</span>}
    </span>
  )
}

/**
 * The listing's condition block (TG-223): the grade large, what it means, and
 * where it sits on the D to A+ scale.
 */
export function GradeSummary({ code }: { code: string }) {
  const grades = useGrades()
  const g = gradeOf(code, grades)
  if (!g) return null
  const scale = [...grades].sort((a, b) => a.rank - b.rank)
  return (
    <section className="grade-sum" aria-label="Condition">
      <GradeBadge code={code} size="lg" />
      <p className="grade-sum__meaning">{g.meaning} Checked by a TrueGlaz technician.</p>
      <ol className="grade-sum__scale" aria-label={`Grade ${g.letter} on a scale from ${scale[0]?.letter} to ${scale[scale.length - 1]?.letter}`}>
        {scale.map((x) => (
          <li key={x.code} className={x.code === g.code ? `is-on is-${x.tone}` : undefined} title={`${x.letter} ${x.label}`}>
            {x.letter}
          </li>
        ))}
      </ol>
    </section>
  )
}

/** Choosing a condition (TG-223): one card per grade, letter and word, with what it means. */
export function GradePicker({ name, value, onChange }: { name: string; value: string; onChange: (code: string) => void }) {
  const grades = useGrades()
  return (
    <div className="grade-pick" role="radiogroup">
      {grades.map((g) => (
        <label key={g.code} className={`grade-pick__opt${value === g.code ? ' is-on' : ''}`}>
          <input type="radio" name={name} value={g.code} checked={value === g.code} onChange={() => onChange(g.code)} />
          <span className="grade-pick__body">
            <GradeBadge code={g.code} />
            <span className="grade-pick__meaning">{g.meaning}</span>
          </span>
        </label>
      ))}
    </div>
  )
}

/** "A Excellent": a grade inside a sentence. Staff read it the same way (TG-370); `staff` no longer changes it. */
export function GradeText({ code }: { code: string | null | undefined; staff?: boolean }) {
  const grades = useGrades()
  if (!code) return <>—</>
  return <>{gradeText(code, grades) || code}</>
}

/** Item state badge, coloured by whether the state is good news, a hold, or an end. */
/** `label` replaces the state's own name, for a seller reading about their own item (TG-419). */
export function StateBadge({ state, label }: { state: string; label?: string }) {
  const bad = ['REJECTED_PRE_INTAKE', 'INSPECTION_FAILED', 'QUARANTINED', 'SELLER_DECLINED', 'RETURNED']
  const warn = ['RETURN_IN_TRANSIT', 'RETURN_RECEIVED', 'RE_INSPECTION', 'RETURN_REJECTED', 'RETURN_REQUESTED', 'RETURN_TO_SELLER', 'UNSOLD_REVIEW', 'AWAITING_SELLER_APPROVAL']
  const good = ['ACCEPTED', 'LISTED', 'DELIVERED']
  const tone = bad.includes(state) ? 'bad' : warn.includes(state) ? 'warn' : good.includes(state) ? 'good' : ''
  // TG-210: the team calls it Approve, not pre-approve.
  const text = label ?? (state === 'PRE_APPROVED' ? 'APPROVED' : state.replace(/_/g, ' '))
  return <span className={`tg-badge${tone ? ` tg-badge--${tone}` : ''}`}>{text}</span>
}

export function SeverityBadge({ severity }: { severity: string }) {
  const tone = severity === 'optical' ? 'bad' : severity === 'functional' ? 'warn' : ''
  return <span className={`tg-badge${tone ? ` tg-badge--${tone}` : ''}`}>{severity}</span>
}

export function Loading({ label = 'Loading' }: { label?: string }) {
  return (
    <div className="ui-loading" role="status" aria-live="polite">
      <span className="tg-visually-hidden">{label}</span>
      <div className="tg-skeleton ui-loading__bar" />
      <div className="tg-skeleton ui-loading__bar ui-loading__bar--short" />
      <div className="tg-skeleton ui-loading__bar" />
    </div>
  )
}

/** Errors show the API's own message, which is usually the actual explanation. */
export function ErrorNote({ error, onRetry }: { error: Error; onRetry?: () => void }) {
  return (
    <div className="ui-error tg-card" role="alert">
      <strong className="ui-error__title">Something went wrong</strong>
      <p className="ui-error__msg">{error.message}</p>
      {onRetry && (
        <button type="button" className="tg-button" onClick={onRetry}>
          Try again
        </button>
      )}
    </div>
  )
}

export function Empty({ title, hint }: { title: string; hint?: string }) {
  return (
    <div className="ui-empty tg-card">
      <strong>{title}</strong>
      {hint && <p className="tg-muted ui-empty__hint">{hint}</p>}
    </div>
  )
}
