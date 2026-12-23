import { useState } from 'react'
import { Link } from 'react-router-dom'
import { api, dateOnly, money, relative, isSaleState, sellerStateLabel, useApi, useSession, type SellerHome, type WantedMatch, type WantedRequest } from '@trueglaz/core'
import { ErrorNote, GradeBadge, Loading } from '../components/ui'
import './SellerHomePage.css'
import { ModelPhoto } from '../components/ModelPhoto'

/**
 * Where a seller lands (TG-252).
 *
 * Two pages, because there are two kinds of visit. Before a seller is approved the page is
 * one job: the next step, with the later ones muted. After that it is a working page: what
 * is owed, what needs an answer, where each piece of gear is, and what buyers are asking for.
 */
export function SellerHomePage() {
  const { session } = useSession()
  const home = useApi(() => api.sellerHome(), [])
  const wanted = useApi(() => api.wantedBoard(), [])

  if (home.loading) return <Loading label="Loading your selling" />
  if (home.error) return <ErrorNote error={home.error} onRetry={home.reload} />
  if (!home.data) return null

  const d = home.data
  const first = (session?.displayName ?? '').split(' ')[0]
  return d.status.canSell
    ? <Active d={d} first={first} wanted={wanted.data ?? []} wantedLoading={wanted.loading} />
    : <Setup d={d} first={first} />
}

// -- before approval ---------------------------------------------------------------

type StepState = 'done' | 'on' | 'later'

/** The setup page: the next step is open, the rest wait their turn. */
export function Setup({ d, first, note }: { d: SellerHome; first: string; /** Why they are seeing this, when they asked for another page. */ note?: string }) {
  const kyc = d.status.kycStatus
  const pan = d.status.panStatus ?? 'none'
  const idDone = kyc === 'verified'
  const panDone = pan === 'submitted' || pan === 'verified'
  const done = [idDone && panDone, d.status.canSell, d.status.hasPayoutAccount, d.money.itemCount > 0]
  const current = done.findIndex((x) => !x)
  const stateOf = (i: number): StepState => (done[i] ? 'done' : i === current ? 'on' : 'later')
  const finished = done.filter(Boolean).length

  return (
    <div className="sl">
      <header className="sl__head">
        <div>
          <p className="sl__eyebrow">Sell on TrueGlaz</p>
          <h1 className="sl__title">Let’s get you set up{first ? `, ${first}` : ''}</h1>
          {note && <p className="sl__need" role="status">{note}</p>}
          <p className="sl__sub">Four quick steps, once. After that, sending in a camera or lens takes about two minutes.</p>
          <div className="sl__progress" role="img" aria-label={`${finished} of 4 steps done`}>
            <span className="sl__bar"><i style={{ width: `${Math.max(finished, current === 0 ? 0.4 : 0) * 25}%` }} /></span>
            <small>{current === -1 ? 'All done' : `Step ${current + 1} of 4`}</small>
          </div>
        </div>
      </header>

      <div className="sl__cols">
        <div className="sl__main">
          <ol className="sl__steps2">
            <li className={`sl__st sl__st--${stateOf(0)}`}>
              <span className="sl__dot2" aria-hidden="true">{stateOf(0) === 'done' ? '✓' : 1}</span>
              <div>
                <strong>Confirm who you are</strong>
                <p>{stateOf(0) === 'done' ? 'Your identity and PAN are in.' : 'Verify your identity, then add your PAN. It takes about two minutes and you only do it once.'}</p>
                {stateOf(0) === 'on' && (
                  <>
                    <ul className="sl__checks">
                      <li className={idDone ? 'is-done' : ''}><span aria-hidden="true">{idDone ? '✓' : '○'}</span> Identity{kyc === 'in_review' ? ' · under review' : ''}</li>
                      <li className={panDone ? 'is-done' : ''}><span aria-hidden="true">{panDone ? '✓' : '○'}</span> PAN{pan === 'rejected' ? ' · needs another look' : ''}</li>
                    </ul>
                    <div className="sl__act">
                      {kyc === 'in_review' && !panDone
                        ? <Link to="/sell/manage" className="tg-button tg-button--primary">Add your PAN</Link>
                        : kyc === 'in_review'
                          ? <span className="sl__note">Under review. We will tell you the moment it passes.</span>
                          : <Link to="/sell/manage" className="tg-button tg-button--primary">{!idDone ? (kyc === 'rejected' ? 'Try the identity check again' : 'Verify your identity') : 'Add your PAN'}</Link>}
                      <span className="sl__note">We keep only the last four digits of your Aadhaar.</span>
                    </div>
                  </>
                )}
              </div>
            </li>
            <li className={`sl__st sl__st--${stateOf(1)}`}>
              <span className="sl__dot2" aria-hidden="true">{stateOf(1) === 'done' ? '✓' : 2}</span>
              <div>
                <strong>We approve you to sell <span className="sl__chip">Usually the same day</span></strong>
                <p>A person checks your details. We tell you the moment it is done.</p>
              </div>
            </li>
            <li className={`sl__st sl__st--${stateOf(2)}`}>
              <span className="sl__dot2" aria-hidden="true">{stateOf(2) === 'done' ? '✓' : 3}</span>
              <div>
                <strong>Say where to send your money</strong>
                <p>A UPI id or a bank account.</p>
                {stateOf(2) === 'on' && <div className="sl__act"><Link to="/profile#bank" className="tg-button tg-button--primary">Add payout account</Link></div>}
              </div>
            </li>
            <li className={`sl__st sl__st--${stateOf(3)}`}>
              <span className="sl__dot2" aria-hidden="true">{stateOf(3) === 'done' ? '✓' : 4}</span>
              <div>
                <strong>Send in your first item</strong>
                <p>Describe it, we pick it up, grade it and sell it.</p>
                {stateOf(3) === 'on' && <div className="sl__act"><Link to="/sell/new" className="tg-button tg-button--primary">Consign an item</Link></div>}
              </div>
            </li>
          </ol>
        </div>

        <aside className="sl__side">
          <section className="sl__how" aria-labelledby="sl-how">
            <h2 id="sl-how" className="sl__h2">How selling works</h2>
            <ol>
              <li><span className="sl__n">1</span><div><b>You send it in</b><span>Describe the item. We arrange the pickup.</span></div></li>
              <li><span className="sl__n">2</span><div><b>We inspect and grade it</b><span>A technician checks it and gives it an honest grade, A+ to D.</span></div></li>
              <li><span className="sl__n">3</span><div><b>We sell it, you get paid</b><span>The money goes to your UPI id or bank account after the sale.</span></div></li>
            </ol>
            <p className="sl__trust">You see every step on this page, and we message you at each one.</p>
          </section>
        </aside>
      </div>
    </div>
  )
}

// -- after approval ----------------------------------------------------------------

function Active({ d, first, wanted, wantedLoading }: { d: SellerHome; first: string; wanted: WantedRequest[]; wantedLoading: boolean }) {
  const urgent = d.actions.filter((a) => a.tone === 'urgent')
  const rest = d.actions.filter((a) => a.tone !== 'urgent')
  const showWanted = wantedLoading || wanted.length > 0

  return (
    <div className="sl">
      <header className="sl__head">
        <div>
          <p className="sl__eyebrow">Your selling</p>
          <h1 className="sl__title">Hello{first ? `, ${first}` : ''}</h1>
          <p className="sl__sub">
            {urgent.length > 0
              ? `${urgent.length === 1 ? 'One thing needs' : `${urgent.length} things need`} you.`
              : d.money.itemCount === 0
                ? 'Send in your first piece of gear and we will take it from there.'
                : 'Everything is moving. Nothing needs you right now.'}
          </p>
        </div>
        <div className="sl__go">
          <Link to="/sell/new" className="tg-button tg-button--primary">Consign an item</Link>
          <Link to="/sell/manage" className="tg-button">Manage my items</Link>
        </div>
      </header>

      <Money d={d} />

      <div className={`sl__cols${showWanted ? '' : ' sl__cols--one'}`}>
        <div className="sl__main">
          <section aria-labelledby="sl-todo">
            <h2 id="sl-todo" className="sl__h2">What needs you</h2>
            {d.actions.length === 0 ? (
              <div className="sl__clear">
                <strong>All clear.</strong>
                <span>No prices to answer, boxes to post or payouts held. We will tell you the moment that changes.</span>
              </div>
            ) : (
              <div className="sl__todo">
                {[...urgent, ...rest].map((a) => (
                  <Link key={a.key} to={a.href} className={`sl__task sl__task--${a.tone}`}>
                    <span className="sl__task-count">{a.count}</span>
                    <span className="sl__task-body">
                      <strong>{a.title}</strong>
                      <span>{a.hint}</span>
                    </span>
                    <span className="sl__go-arrow" aria-hidden="true">→</span>
                  </Link>
                ))}
              </div>
            )}
          </section>
          <Gear d={d} />
        </div>

        {showWanted && (
          <aside className="sl__side">
            <WantedWidget rows={wanted} loading={wantedLoading} canSell matches={d.wantedMatches} />
          </aside>
        )}
      </div>
    </div>
  )
}

function dotFor(state: string): string {
  if (isSaleState(state) && !['SOLD', 'ACCEPTED', 'DELIVERED', 'DISPATCHED'].includes(state)) return 'warn' // the buyer is returning it
  if (['LISTED', 'SOLD', 'ACCEPTED', 'DELIVERED', 'DISPATCHED'].includes(state)) return 'good'
  if (['INSPECTION_FAILED', 'QUARANTINED', 'SELLER_DECLINED', 'REJECTED_PRE_INTAKE', 'RETURN_TO_SELLER'].includes(state)) return 'bad'
  if (['AWAITING_SELLER_APPROVAL', 'RESERVED', 'PRICE_PROPOSED', 'PRE_APPROVED'].includes(state)) return 'warn'
  return 'plain'
}

/** What they have been paid, what is on its way, and what the shelf is worth to them. */
function Money({ d }: { d: SellerHome }) {
  const m = d.money
  return (
    <div className="sl__money">
      <div className="sl__m sl__m--lead">
        <span className="sl__m-label">Paid out to you</span>
        <span className="sl__m-value">{money(m.paidOutMinor)}</span>
        <span className="sl__m-note">{m.soldCount} sale{m.soldCount === 1 ? '' : 's'} so far</span>
      </div>
      <div className="sl__m">
        <span className="sl__m-label">On its way to you</span>
        <span className="sl__m-value">{money(m.owedMinor)}</span>
        <span className="sl__m-note">sold, being released</span>
      </div>
      <div className="sl__m">
        <span className="sl__m-label">Expected from what is on sale</span>
        <span className="sl__m-value">{money(m.expectedMinor)}</span>
        <span className="sl__m-note">after our fee, if it all sells</span>
      </div>
    </div>
  )
}

const LIST_FIRST = 8

/** Their gear as one list, filtered by where it is on the path. */
function Gear({ d }: { d: SellerHome }) {
  const [tab, setTab] = useState('all')
  const [all, setAll] = useState(false)
  const stages = d.pipeline.filter((s) => !['back', 'not_sent'].includes(s.key) || s.count > 0)
  const total = d.pipeline.reduce((n, s) => n + s.count, 0)
  const matching = d.recent.filter((r) => tab === 'all' || r.stage === tab)
  const rows = all ? matching : matching.slice(0, LIST_FIRST)
  const pick = (k: string) => { setTab(k); setAll(false) }
  return (
    <section aria-labelledby="sl-gear">
      <h2 id="sl-gear" className="sl__h2">Your gear</h2>
      {d.money.itemCount === 0 ? (
        <div className="sl__card sl__first">
          <p>Nothing here yet. Once you send something in, every step it takes shows up here.</p>
          <div className="sl__act">
            <Link to="/sell/new" className="tg-button tg-button--primary">Consign your first item</Link>
            {!d.status.hasPayoutAccount && <Link to="/profile#bank" className="sl__link">Add where to send your money →</Link>}
          </div>
        </div>
      ) : (
        <>
          <div className="sl__tabs" role="group" aria-label="Show gear">
            <button type="button" className={`sl__tab${tab === 'all' ? ' is-on' : ''}`} aria-pressed={tab === 'all'} onClick={() => pick('all')}>All<em>{total}</em></button>
            {stages.map((s) => (
              <button key={s.key} type="button" className={`sl__tab${tab === s.key ? ' is-on' : ''}`} aria-pressed={tab === s.key} onClick={() => pick(s.key)}>
                {s.label}<em>{s.count}</em>
              </button>
            ))}
          </div>
          <div className="sl__card">
            {rows.length === 0 ? (
              <p className="sl__empty">Nothing here right now.</p>
            ) : (
              <ul className="sl__gear">
                {rows.map((r) => (
                  <li key={r.itemId}>
                    <Link to={`/items/${r.itemId}`} className="sl__row">
                      <ModelPhoto slug={r.modelSlug} kind="gear" size="thumb" alt="" />
                      <span className="sl__row-body">
                        <span className="sl__row-title">{r.title}{r.grade && <span className="sl__grade"><GradeBadge code={r.grade} /></span>}</span>
                        <span className="sl__row-meta">{relative(r.at)}</span>
                      </span>
                      <span className="sl__row-right">
                        <b>{r.priceMinor != null && (r.toState === 'LISTED' || isSaleState(r.toState)) ? money(r.priceMinor) : '—'}</b>
                        <span className="sl__state"><i className={`sl__sdot sl__sdot--${r.withdrawn ? 'plain' : dotFor(r.toState)}`} aria-hidden="true" />{sellerStateLabel(r.toState, r.withdrawn)}</span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <p className="sl__more">
            {matching.length > rows.length && <button type="button" className="sl__showmore" onClick={() => setAll(true)}>Show {matching.length - rows.length} more</button>}
            <Link to="/sell/manage">{d.recent.length < total ? `See all ${total} in Manage my items →` : 'Manage my items →'}</Link>
          </p>
        </>
      )}
    </section>
  )
}

/**
 * The board, beside the seller's own work: what buyers are waiting for.
 *
 * Asks that the seller's own gear answers come first and say which item, so the
 * widget reads as "you already have this" rather than as a list to go and check
 * against a shelf. A near miss is shown too, with what is missing.
 */
function WantedWidget({ rows, loading, canSell, matches }: {
  rows: WantedRequest[]; loading: boolean; canSell: boolean; matches: WantedMatch[]
}) {
  const by = new Map(matches.map((m) => [m.requestId, m]))
  const rank = (r: WantedRequest) => (by.get(r.id)?.kind === 'match' ? 0 : by.get(r.id) ? 1 : 2)
  const ordered = [...rows].sort((a, b) => rank(a) - rank(b))
  const shown = ordered.slice(0, 6)
  const full = matches.filter((m) => m.kind === 'match').length
  return (
    <section className="sl__wanted" aria-labelledby="sl-wanted">
      <div className="sl__wanted-head">
        <h2 id="sl-wanted" className="sl__wanted-title">Buyers are asking for</h2>
        {rows.length > 0 && <span className="sl__wanted-n">{rows.length}</span>}
      </div>
      <p className="sl__wanted-lede">
        {full > 0
          ? `${full} of these ${full === 1 ? 'is' : 'are'} gear you already have.`
          : 'If you have one of these, it already has a buyer.'}
      </p>
      {loading && <p className="sl__empty">Loading…</p>}
      {!loading && shown.length === 0 && <p className="sl__empty">Nobody is asking for anything right now.</p>}
      <ul className="sl__wanted-list">
        {shown.map((r) => {
          const m = by.get(r.id)
          return (
            <li key={r.id} className={`sl__ask${m ? ` sl__ask--${m.kind}` : ''}`}>
              {m && (
                <Link to={`/items/${m.itemId}`} className="sl__ask-flag">
                  {m.kind === 'match' ? '★ You have this' : 'You have a similar one'}: <span className="tg-mono">{m.sku}</span>
                </Link>
              )}
              <span className="sl__ask-top">
                <ModelPhoto modelId={r.productModelId} kind="gear" size="mini" alt="" badge={false} />
                <strong className="sl__ask-what">{r.wanted}</strong>
              </span>
              <span className="sl__ask-meta">
                {r.minGradeCode && <GradeBadge code={r.minGradeCode} />}
                {r.maxPriceMinor != null && <span>up to {money(r.maxPriceMinor)}</span>}
                {r.createdAt && <span className="sl__ask-when">asked {dateOnly(r.createdAt)}</span>}
              </span>
              {m && m.kind === 'close' && <span className="sl__ask-why">{m.reason}</span>}
              {r.note && <span className="sl__ask-note">“{r.note}”</span>}
            </li>
          )
        })}
      </ul>
      <div className="sl__wanted-foot">
        <Link to="/wanted">{rows.length > shown.length ? `See all ${rows.length}` : 'Open the board'} →</Link>
        {canSell && <Link to="/sell/new" className="tg-button sl__wanted-cta">I have one</Link>}
      </div>
    </section>
  )
}
