import type { ReactNode } from 'react'
import './StatusNotice.css'

/** A short outcome ("Price lowered…") or next step ("Send it home") at the top of a record. */
export function StatusNotice({ tone = 'good', icon, children, action }: {
  tone?: 'good' | 'warn'; icon?: ReactNode; children: ReactNode; action?: ReactNode
}) {
  return (
    <div className={`snotice${tone === 'warn' ? ' snotice--warn' : ''}`} role="status">
      {icon && <span className="snotice__icon" aria-hidden="true">{icon}</span>}
      <div className="snotice__body">{children}</div>
      {action && <div className="snotice__action">{action}</div>}
    </div>
  )
}
