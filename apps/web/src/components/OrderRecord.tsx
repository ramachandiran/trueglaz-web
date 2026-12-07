import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { api, money, useApi, type TimelineStep } from '@trueglaz/core'
import { GradeBadge } from './ui'
import { Timeline } from './Timeline'
import { ShipmentLegs } from './ShipmentLegs'
import { FactGrid } from './SidePanel'
import { addressLines } from './orderRecord'
import './OrderRecord.css'

/**
 * The pieces an order's page is made of (TG-266), laid out like the unit's own
 * page in Operations: a header with its key figures, the journey as one line
 * with the next action under it, then the facts, the history and the unit.
 * Fulfilment and Returns compose the same pieces.
 */

export function RecordHead({ sku, order, title, chips, figures }: {
  sku: string; order: string; title: string; chips: ReactNode; figures: { label: string; value: ReactNode }[]
}) {
  return (
    <section className="c-card orr__head" aria-label="Order">
      <div>
        <p className="orr__sku tg-mono">{sku} <span aria-hidden="true">·</span> order {order}</p>
        <h1 className="orr__title">{title}</h1>
        <div className="orr__chips">{chips}</div>
      </div>
      <dl className="orr__figs">
        {figures.map((f) => <div key={f.label}><dt>{f.label}</dt><dd>{f.value}</dd></div>)}
      </dl>
    </section>
  )
}

export function JourneyCard({ title, blurb, steps, actions, note }: {
  title: string; blurb?: string; steps: TimelineStep[]; actions?: ReactNode; note?: ReactNode
}) {
  return (
    <section className="c-card orr__card" aria-labelledby="orr-journey">
      <div className="orr__card-head">
        <h2 id="orr-journey">{title}</h2>
        <span className="tg-muted">{steps.filter((s) => s.status === 'done').length} of {steps.length} steps</span>
      </div>
      {blurb && <p className="tg-muted orr__blurb">{blurb}</p>}
      <Timeline steps={steps} orientation="horizontal" />
      {(actions || note) && <div className="orr__actions">{actions}{note && <span className="orr__note">{note}</span>}</div>}
    </section>
  )
}

export function Card({ title, blurb, children, id }: { title: string; blurb?: string; children: ReactNode; id: string }) {
  return (
    <section className="c-card orr__card" aria-labelledby={id}>
      <div className="orr__card-head"><h2 id={id}>{title}</h2></div>
      {blurb && <p className="tg-muted orr__blurb">{blurb}</p>}
      {children}
    </section>
  )
}

export function DeliverTo({ title = 'Deliver to', blurb = 'Where the parcel goes.', name, phone, email, address }: {
  title?: string; blurb?: string; name?: string | null; phone?: string | null; email?: string | null; address?: Record<string, unknown>
}) {
  const lines = addressLines(address)
  // The recipient's name is the address's first line when it has one; do not print it twice.
  const street = lines.length > 1 ? lines.slice(1) : lines
  return (
    <Card id="orr-deliver" title={title} blurb={blurb}>
      <FactGrid facts={[
        { label: 'Name', value: name ?? lines[0] ?? '—' },
        { label: 'Phone', value: phone ?? '—' },
        ...(email ? [{ label: 'Email', value: email }] : []),
        { label: 'Address', value: street.length ? street.map((l, i) => <span key={i} className="orr__line">{l}</span>) : '—', wide: true },
      ]} />
    </Card>
  )
}

/** The unit the order is for: grade, prices and defects here, the full report one click away. */
export function UnitCard({ itemId, sku }: { itemId: string; sku: string }) {
  const d = useApi(() => api.item(itemId), [itemId])
  const it = d.data?.item
  return (
    <Card id="orr-unit" title="The unit" blurb="Grade, defects and the full inspection report stay on the unit's own page.">
      {d.loading && !d.data ? <p className="tg-muted">Loading…</p> : d.error ? <p className="tg-muted">Could not load the unit.</p> : (
        <FactGrid facts={[
          { label: 'Grade', value: (it?.assignedGradeCode ?? it?.declaredGradeCode) ? <GradeBadge code={(it!.assignedGradeCode ?? it!.declaredGradeCode)} staff /> : '—' },
          { label: 'Disclosed defects', value: (d.data?.defects ?? []).length === 0 ? 'The inspection found nothing to disclose' : `${d.data!.defects.length} disclosed: ${d.data!.defects.map((x) => x.title).join(', ')}`, wide: false },
          { label: 'Asking · Floor', value: it ? `${money(it.askingAmountMinor)}${it.floorAmountMinor != null ? ` · ${money(it.floorAmountMinor)}` : ''}` : '—' },
          { label: 'Where it is', value: d.data?.currentBinCode ? `Bin ${d.data.currentBinCode}` : '—' },
        ]} />
      )}
      <p className="orr__more"><Link className="c-btn c-btn--sm" to={`/admin/units/${itemId}`}>Open the unit {sku}</Link></p>
    </Card>
  )
}

export function UnitShipments({ itemId }: { itemId: string }) {
  return (
    <Card id="orr-legs" title="Shipments of this unit" blurb="Every leg this unit has travelled: in from the seller, out to a buyer, and home again if it came back.">
      <ShipmentLegs itemId={itemId} />
    </Card>
  )
}
