import { Link } from 'react-router-dom'
import { dateOnly, saleChip, saleSteps, type ItemSale, type SaleAction, type SaleStep } from '@trueglaz/core'
import './SaleCard.css'

/** Where a held payout gets fixed on the website. */
const FIX_PATH: Record<SaleAction, string> = {
  'add-pan': '/profile#pan',
  'payout-account': '/profile#bank',
  identity: '/profile',
}

/**
 * Sold, then Paid (TG-319): two steps with their own words, the same ones the app uses.
 * Sold is the buyer's side. Paid is the seller's money, and says so when it is waiting on them.
 */
export function SaleCard({ currentState, sale }: { currentState: string; sale: ItemSale | null | undefined }) {
  const { sold, paid } = saleSteps(currentState, sale)
  return (
    <section className="tg-card detail__section salecard" aria-labelledby="salecard-h">
      <h2 id="salecard-h" className="detail__section-title">Sale and payout</h2>
      <ol className="salecard__steps">
        <Step n={1} title="Sold" step={sold} />
        <Step n={2} title="Paid" step={paid} last />
      </ol>
      {sale?.payout?.state === 'paid' && sale.payout.transferRef && (
        <p className="salecard__ref tg-muted">Transfer reference <span className="tg-mono">{sale.payout.transferRef}</span></p>
      )}
    </section>
  )
}

function Step({ n, title, step, last }: { n: number; title: string; step: SaleStep; last?: boolean }) {
  const kind = step.hold ? 'hold' : step.state
  const chip = step.state === 'done' ? (step.at ? dateOnly(step.at) : 'Done') : step.state === 'current' ? (step.hold ? 'On hold' : 'In progress') : null
  return (
    <li className={`salecard__step salecard__step--${kind}${last ? ' is-last' : ''}`}>
      <span className="salecard__dot" aria-hidden="true">{step.state === 'done' ? '✓' : step.hold ? '!' : n}</span>
      <div className="salecard__body">
        <h3 className="salecard__title">{title}</h3>
        <p className="salecard__desc">{step.desc}</p>
        {chip && <span className={`salecard__chip salecard__chip--${kind}`}>{chip}</span>}
        {step.action && <Link to={FIX_PATH[step.action.kind]} className="tg-button tg-button--primary salecard__go">{step.action.label}</Link>}
      </div>
    </li>
  )
}

/** The item's status for its seller: a sold item says whether the money has moved. */
export function SaleBadge({ state, sale }: { state: string; sale: ItemSale | null | undefined }) {
  if (!['SOLD', 'DISPATCHED', 'DELIVERED', 'ACCEPTED'].includes(state)) return null
  const c = saleChip(state, sale)
  return <span className={`tg-badge${c.tone === 'good' ? ' tg-badge--good' : c.tone === 'warn' ? ' tg-badge--warn' : ''}`}>{c.label}</span>
}
