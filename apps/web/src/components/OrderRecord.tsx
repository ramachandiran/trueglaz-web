import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { api, dateTime, money, orderEventTitle, useApi, type OrderLineEvent, type TimelineStep } from '@trueglaz/core'
import { GradeBadge } from './ui'
import { JourneyLine, type JourneyStep } from './JourneyLine'
import { ModelPhoto } from './ModelPhoto'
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

export function RecordHead({ sku, order, title, chips, figures, modelId }: {
  sku: string; order: string; title: string; chips: ReactNode; figures: { label: string; value: ReactNode }[]; modelId?: string | null
}) {
  return (
    <section className="c-card orr__head" aria-label="Order">
      <div className="orr__ident">
        <ModelPhoto modelId={modelId ?? null} kind="gear" size="thumb" alt="" />
        <div>
          <p className="orr__sku tg-mono">{sku} <span aria-hidden="true">·</span> order {order}</p>
          <h1 className="orr__title">{title}</h1>
          <div className="orr__chips">{chips}</div>
        </div>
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
  const line: JourneyStep[] = steps.map((st) => ({
    label: st.label,
    sub: st.status === 'upcoming' ? 'Not yet' : st.occurredAt ? dateTime(st.occurredAt) : undefined,
    status: st.status === 'current' ? (st.detour ? 'bad' : 'current') : st.status === 'done' ? 'done' : 'upcoming',
  }))
  return (
    <section className="c-card orr__card" aria-labelledby="orr-journey">
      <div className="orr__card-head"><h2 id="orr-journey">{title}</h2></div>
      {blurb && <p className="tg-muted orr__blurb">{blurb}</p>}
      <JourneyLine steps={line} label={title} />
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
      <p className="orr__person"><b>{name ?? lines[0] ?? '—'}</b></p>
      <div className="orr__contact">
        {phone ? <a className="c-btn c-btn--navy" href={`tel:${phone}`}>Call {phone}</a> : <span className="tg-muted">No phone on file</span>}
        {email && <a className="c-btn c-btn--sm" href={`mailto:${email}`}>Email {email}</a>}
      </div>
      <FactGrid facts={[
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

/** Overview, History, Shipments: the same three tabs on an order and on a return (TG-280). */
export function RecordTabs({ tabs, active, onChange, label, idPrefix }: {
  tabs: { key: string; label: string; count?: number }[]; active: string; onChange: (k: string) => void; label: string; idPrefix: string
}) {
  return (
    <div className="c-tbar orr__tabbar">
      <div className="c-tabs" role="tablist" aria-label={label}>
        {tabs.map((t) => (
          <button key={t.key} type="button" role="tab" id={`${idPrefix}-tab-${t.key}`} aria-controls={`${idPrefix}-panel`} aria-selected={active === t.key}
            className={`c-tabs__tab${active === t.key ? ' c-tabs__tab--on' : ''}`} onClick={() => onChange(t.key)}>
            {t.label}{t.count ? <span className="c-tabs__n">{t.count}</span> : null}
          </button>
        ))}
      </div>
    </div>
  )
}

/** The latest three moves on the line; the whole story is on the History tab. */
export function RecentEvents({ events, onAll }: { events: OrderLineEvent[]; onAll: () => void }) {
  const latest = [...events].reverse().slice(0, 3)
  return (
    <Card id="orr-recent" title="Recent history" blurb="The latest moves on this order line.">
      {latest.length === 0 ? <p className="tg-muted">Nothing recorded yet.</p> : (
        <ul className="orr__hist" aria-label="Recent history">
          {latest.map((e, i) => (
            <li key={`${e.kind}-${e.at}`}>
              <span className={`orr__dot${i === 0 ? ' is-new' : ''}`} aria-hidden="true" />
              <div><b>{orderEventTitle(e)}</b><small>{dateTime(e.at)}{e.actorName ? ` · ${e.actorName}${e.actorRole ? ` (${e.actorRole})` : ''}` : ''}</small></div>
            </li>
          ))}
        </ul>
      )}
      {events.length > latest.length && <p className="orr__more"><button type="button" className="orr__linkbtn" onClick={onAll}>All {events.length} moves →</button></p>}
    </Card>
  )
}
