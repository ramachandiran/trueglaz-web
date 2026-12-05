import type { ReactNode } from 'react'
import { PageHead } from './PageHead'

/**
 * A record as a page (TG-265): the SidePanel's props, drawn as the console's
 * own page - heading with its chips, the next actions under it, then the
 * sections as cards. Sections are the same PanelSection / FactGrid pieces, so
 * a screen moves from a panel to a page by swapping this one component.
 */
export function PagePanel({ eyebrow, title, subtitle, badges, footer, crumbs, children }: {
  eyebrow?: ReactNode
  title: ReactNode
  subtitle?: ReactNode
  badges?: ReactNode
  /** The actions the panel kept at its foot; here they sit under the heading. */
  footer?: ReactNode
  crumbs?: { label: string; to?: string }[]
  children: ReactNode
}) {
  return (
    <div className="ful-rec pg">
      <PageHead title={title} crumbs={crumbs}
        subtitle={<>{eyebrow && <span className="pg__eyebrow">{eyebrow}</span>}{eyebrow && subtitle ? ' · ' : ''}{subtitle}</>}
        badge={badges} />
      {footer && <div className="pg__actions">{footer}</div>}
      <div className="pg__body">{children}</div>
    </div>
  )
}
