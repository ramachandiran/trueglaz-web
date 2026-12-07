import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { api, ApiError, dateOnly, dateTime, money, useApi } from '@trueglaz/core'
import { PageCrumbs } from '../components/PageHead'
import { ErrorNote, GradeBadge, Loading } from '../components/ui'
import { PayoutCheckPanel } from '../components/PayoutCheckPanel'
import { KycBadge, SellingBadge } from './StaffUsersPage'
import './StaffUsersPage.css'
import { StaffPanPanel } from '../components/StaffPanPanel'
import { OpenSellerRequests, SellerRequestDialog } from '../components/SellerRequestDialog'
import type { SellerRequestKind } from '@trueglaz/core'
import './StaffUserDetailPage.css'
import './UnitPage.css'
import { PersonActivity } from '../components/PersonActivity'
import { JourneyLine, type JourneyStep } from '../components/JourneyLine'
import { FactGrid } from '../components/SidePanel'
import { TableFoot } from '../components/TableFoot'
import { rowOpen } from '../components/rowOpen'
import { useQueryState } from '../components/useQueryState'

const TABS = [
  { key: 'overview', label: 'Overview' },
  { key: 'selling', label: 'Selling' },
  { key: 'buying', label: 'Buying' },
  { key: 'activity', label: 'Activity' },
] as const

const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase()).join('') || '?'

/**
 * One person (TG-278), laid out like a unit or an order: who they are and the four figures that matter, a
 * short line of the checks they have been through with the decision under it, then tabs for the evidence.
 *
 * The decision sits under the line rather than inside a tab, because it is the reason a staff member opened
 * the page. The cards on Overview are the evidence for it; the long timeline has its own tab.
 */
export function StaffUserDetailPage() {
  const { id = '' } = useParams()
  const detail = useApi(() => api.staffUser(id), [id])
  const activity = useApi(() => api.staffActivity(id), [id])
  const pan = useApi(() => api.staffPan(id).catch(() => null), [id])
  const payout = useApi(() => api.staffPayoutAccount(id).catch(() => null), [id])
  const [tab, setTab] = useQueryState('tab', 'overview')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [asking, setAsking] = useState<SellerRequestKind | null>(null)
  const [requestsVersion, setRequestsVersion] = useState(0)

  async function decide(approve: boolean) {
    setBusy(true); setError(null)
    try {
      if (approve) await api.approveSelling(id, note)
      else await api.rejectSelling(id, note)
      setNote('')
      detail.reload()
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'That did not work')
    } finally { setBusy(false) }
  }

  const crumbs = (name?: string) => [{ label: 'Control room', to: '/admin' }, { label: 'People', to: '/admin/people' }, { label: name ?? 'Person' }]
  if (detail.loading && !detail.data) return <><PageCrumbs crumbs={crumbs()} /><Loading label="Loading" /></>
  if (detail.error && !detail.data) return <><PageCrumbs crumbs={crumbs()} /><ErrorNote error={detail.error} onRetry={detail.reload} /></>
  if (!detail.data) return null

  const d = detail.data
  const u = d.user
  const verified = d.kyc?.status === 'verified'
  const stats = activity.data?.stats
  const active = TABS.some((t) => t.key === tab) ? tab : 'overview'

  // The checks, in the order a person goes through them. The first one not finished is "now".
  const kycStep: JourneyStep = d.kyc
    ? { label: 'Identity check', sub: label(d.kyc.status), status: d.kyc.status === 'verified' ? 'done' : d.kyc.status === 'rejected' ? 'bad' : 'upcoming' }
    : { label: 'Identity check', sub: 'Not started', status: 'upcoming' }
  const panStep: JourneyStep = pan.data
    ? { label: 'PAN', sub: pan.data.status === 'verified' ? `Approved${pan.data.reviewedAt ? ` ${dateOnly(pan.data.reviewedAt)}` : ''}` : pan.data.status === 'submitted' ? 'Waiting for a check' : 'New upload requested',
        status: pan.data.status === 'verified' ? 'done' : pan.data.status === 'rejected' ? 'bad' : 'upcoming' }
    : { label: 'PAN', sub: 'Not submitted', status: 'upcoming' }
  const payoutStep: JourneyStep = payout.data
    ? { label: 'Payout account', sub: label(payout.data.state), status: payout.data.state === 'verified' ? 'done' : payout.data.state === 'rejected' ? 'bad' : 'upcoming' }
    : { label: 'Payout account', sub: 'None on file', status: 'upcoming' }
  const sellingStep: JourneyStep = {
    label: 'Selling', sub: label(u.sellingState),
    status: u.sellingState === 'approved' ? 'done' : u.sellingState === 'rejected' ? 'bad' : 'upcoming',
  }
  const steps: JourneyStep[] = [
    { label: 'Account', sub: u.joinedAt ? dateOnly(u.joinedAt) : undefined, status: 'done' },
    kycStep, panStep, payoutStep, sellingStep,
  ]
  const firstOpen = steps.findIndex((x) => x.status === 'upcoming')
  if (firstOpen >= 0) steps[firstOpen] = { ...steps[firstOpen], status: 'current' }
  else steps[steps.length - 1] = { ...steps[steps.length - 1], status: steps[steps.length - 1].status === 'done' ? 'current' : steps[steps.length - 1].status }

  const blurb = !verified ? 'The identity check has not passed, so there is nothing to decide yet.'
    : u.sellingState === 'approved' ? 'Selling is approved, so they can list gear and be paid. Nothing is waiting on you.'
    : u.sellingState === 'rejected' ? 'Selling was refused. They can ask again.'
    : 'The identity check has passed. Whether they may sell is yours to decide.'

  return (
    <div className="unit">
      <PageCrumbs crumbs={crumbs(u.displayName)} />

      <section className="c-card unit__head" aria-label="Person">
        <div className="unit__ident">
          <span className="pv__av" aria-hidden="true">{initials(u.displayName)}</span>
          <div>
            <p className="unit__sku">{u.email ?? '—'} · {u.phone ?? '—'} · joined {u.joinedAt ? dateOnly(u.joinedAt) : '—'}</p>
            <h1 className="unit__title">{u.displayName}</h1>
            <div className="unit__chips">
              <KycBadge status={u.kycStatus} />
              <SellingBadge state={u.sellingState} />
              {u.accountState !== 'active' && <span className="c-chip2 c-chip2--bad">{label(u.accountState)}</span>}
              {u.roles.map((r) => <span key={r} className="c-chip2">{label(r)}</span>)}
            </div>
          </div>
        </div>
        <dl className="unit__figs">
          <div><dt>Units consigned</dt><dd>{stats?.unitsConsigned ?? u.itemsListed}</dd></div>
          <div><dt>Sold for</dt><dd>{stats ? money(stats.soldMinor) : '—'}</dd></div>
          <div><dt>Orders bought</dt><dd>{stats?.ordersBought ?? u.ordersPlaced}</dd></div>
          <div><dt>Open requests</dt><dd>{stats?.openRequests ?? '—'}</dd></div>
        </dl>
      </section>

      <OpenSellerRequests key={requestsVersion} userId={id} />
      {asking && (
        <SellerRequestDialog userId={id} kind={asking} name={u.displayName} onClose={() => setAsking(null)}
          onSent={() => { setAsking(null); detail.reload(); pan.reload(); payout.reload(); setRequestsVersion((n) => n + 1) }} />
      )}

      <section className="c-card unit__card" aria-labelledby="pv-where">
        <h2 id="pv-where">Where this person is</h2>
        <p className="tg-muted unit__blurb">{blurb}</p>
        <JourneyLine steps={steps} label="Checks" />
        <div className="unit__actions">
          {verified && (
            <>
              <input className="tg-input pv__note" value={note} placeholder="Note, kept with the decision" aria-label="Note kept with the decision"
                onChange={(e) => setNote(e.target.value)} />
              <button className="c-btn c-btn--cta" disabled={busy || u.sellingState === 'approved'} onClick={() => decide(true)}>
                {u.sellingState === 'approved' ? 'Already selling' : 'Approve selling'}
              </button>
              <button className="c-btn" disabled={busy || u.sellingState === 'rejected'} onClick={() => decide(false)}>
                {u.sellingState === 'rejected' ? 'Already refused' : 'Refuse selling'}
              </button>
            </>
          )}
          {d.sellingDecidedAt && (
            <span className="orr__note">
              {label(u.sellingState)} by {d.sellingDecidedBy ?? 'the system'}, {dateOnly(d.sellingDecidedAt)}
              {d.sellingNote ? ` — “${d.sellingNote}”` : ''}
            </span>
          )}
        </div>
        {error && <p className="person__error" role="alert">{error}</p>}
      </section>

      <div className="c-tbar unit__tabbar">
        <div className="c-tabs" role="tablist" aria-label="Person">
          {TABS.map((t) => (
            <button key={t.key} type="button" role="tab" id={`pv-tab-${t.key}`} aria-controls="pv-panel" aria-selected={active === t.key}
              className={`c-tabs__tab${active === t.key ? ' c-tabs__tab--on' : ''}`} onClick={() => setTab(t.key)}>
              {t.label}
              {t.key === 'selling' && u.itemsListed > 0 && <span className="c-tabs__n">{u.itemsListed}</span>}
              {t.key === 'buying' && u.ordersPlaced > 0 && <span className="c-tabs__n">{u.ordersPlaced}</span>}
            </button>
          ))}
        </div>
      </div>

      <div id="pv-panel" role="tabpanel" aria-labelledby={`pv-tab-${active}`}>
        {active === 'overview' && (
          <div className="unit__cols">
            <div className="unit__main">
              <section className="c-card unit__card" aria-labelledby="pv-kyc">
                <h2 id="pv-kyc">Identity check</h2>
                {d.kyc ? (
                  <FactGrid facts={[
                    { label: 'Status', value: label(d.kyc.status) },
                    { label: 'Name on the document', value: d.kyc.legalName ?? '—' },
                    { label: 'Where the name came from', value: d.kyc.nameSource === 'uidai' ? 'The issuer (UIDAI), not typed in'
                      : d.kyc.nameSource === 'digilocker' ? "The seller's DigiLocker (UIDAI), not typed in"
                      : d.kyc.nameSource === 'self_declared' ? 'Typed in by the seller' : '—' },
                    { label: 'Document', value: d.kyc.idType ? `${d.kyc.idType === 'aadhaar' ? 'Aadhaar' : d.kyc.idType.toUpperCase()} ending ${d.kyc.idLast4 ?? '????'}` : '—' },
                    { label: 'Checked by', value: d.kyc.provider ?? '—' },
                    { label: 'Mobile on the document', value: d.kyc.mobileHint ?? '—' },
                    { label: 'Verified', value: d.kyc.verifiedAt ? dateTime(d.kyc.verifiedAt) : '—' },
                  ]} />
                ) : <p className="tg-muted">This account has not started an identity check.</p>}
                {d.kyc && ['verified', 'in_review'].includes(d.kyc.status) && (
                  <div className="sreq__ask"><button className="c-btn c-btn--sm" onClick={() => setAsking('kyc')}>Ask to redo identity check</button></div>
                )}
                <p className="tg-muted person__fineprint">
                  We keep the last four digits and nothing more — the number itself is sent to the provider and discarded, so there is no fuller version of this to show.
                </p>
              </section>

              <section className="c-card unit__card" aria-labelledby="pv-pan">
                <h2 id="pv-pan">PAN</h2>
                <StaffPanPanel userId={id} />
              </section>

              <PayoutCheckPanel userId={u.userId} actions={
                <div className="sreq__ask"><button className="c-btn c-btn--sm" onClick={() => setAsking('payout_account')}>Ask to update payout account</button></div>
              } />
            </div>

            <div className="unit__rail">
              <section className="c-card unit__card" aria-labelledby="pv-contact">
                <h2 id="pv-contact">Contact</h2>
                <FactGrid facts={[
                  { label: 'Email', value: u.email ?? '—', wide: true },
                  { label: 'Mobile', value: u.phone ?? '—', wide: true },
                  { label: 'Account', value: label(u.accountState), wide: true },
                  ...(d.payoutAccountHint ? [{ label: 'Payout destination', value: d.payoutAccountHint, wide: true }] : []),
                ]} />
              </section>
              <section className="c-card unit__card" aria-labelledby="pv-latest">
                <h2 id="pv-latest">Latest activity</h2>
                {!activity.data ? <p className="tg-muted">Loading…</p> : activity.data.events.length === 0 ? <p className="tg-muted">Nothing here yet.</p> : (
                  <ul className="unit__hist" aria-label="Latest activity">
                    {activity.data.events.slice(0, 3).map((e, i) => (
                      <li key={i}>
                        <span className={`unit__dot${i === 0 ? ' is-new' : ''}`} aria-hidden="true" />
                        <div><b>{e.title}</b><small>{[e.detail, dateTime(e.at)].filter(Boolean).join(' · ')}</small></div>
                      </li>
                    ))}
                  </ul>
                )}
                <p className="unit__more"><button type="button" className="unit__linkbtn" onClick={() => setTab('activity')}>See all activity →</button></p>
              </section>
            </div>
          </div>
        )}
        {active === 'selling' && <SellingTab userId={id} />}
        {active === 'buying' && <BuyingTab userId={id} />}
        {active === 'activity' && (
          <section className="c-card unit__card" aria-labelledby="pv-act"><h2 id="pv-act">Activity</h2><PersonActivity userId={u.userId} hideStats /></section>
        )}
      </div>
    </div>
  )
}

function SellingTab({ userId }: { userId: string }) {
  const nav = useNavigate()
  const rows = useApi(() => api.staffUserSelling(userId), [userId])
  const all = useMemo(() => rows.data ?? [], [rows.data])
  const page = usePaged(all, (r) => `${r.title} ${r.state} ${r.gradeCode ?? ''}`)
  if (rows.loading && !rows.data) return <Loading label="Loading gear" />
  if (rows.error) return <ErrorNote error={rows.error} onRetry={rows.reload} />
  if (all.length === 0) return <p className="tg-muted person__empty">Nothing consigned.</p>

  return (
    <>
      <TableTools page={page} placeholder="Find gear or state" noun="units" />
      <div className="c-table-wrap">
        <table className="c-table">
          <thead>
            <tr>
              <th>Gear</th><th>State</th><th>Grade</th>
              <th className="c-num">Asking</th><th className="c-num">Listed</th><th className="c-num">Sold for</th><th>Submitted</th>
            </tr>
          </thead>
          <tbody>
            {page.rows.map((r) => (
              <tr key={r.itemId} {...rowOpen(() => nav(`/admin/units/${r.itemId}`))}>
                <td><b>{withoutGrade(r.title)}</b></td>
                <td><span className="c-chip2">{label(r.state)}</span></td>
                <td>{r.gradeCode ? <GradeBadge code={r.gradeCode} staff /> : '—'}</td>
                <td className="c-num">{r.askingMinor ? money(r.askingMinor) : '—'}</td>
                <td className="c-num">{r.listedPriceMinor ? money(r.listedPriceMinor) : '—'}</td>
                <td className="c-num">{r.soldPriceMinor ? money(r.soldPriceMinor) : '—'}</td>
                <td className="tg-muted">{r.submittedAt ? dateOnly(r.submittedAt) : '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <Foot page={page} />
      </div>
      {page.matched === 0 && <p className="tg-muted person__empty">Nothing matches “{page.q.trim()}”.</p>}
    </>
  )
}

function BuyingTab({ userId }: { userId: string }) {
  const rows = useApi(() => api.staffUserBuying(userId), [userId])
  const all = useMemo(() => rows.data ?? [], [rows.data])
  const page = usePaged(all, (r) => `${r.orderNumber} ${r.title} ${r.orderState} ${r.lineState}`)
  if (rows.loading && !rows.data) return <Loading label="Loading orders" />
  if (rows.error) return <ErrorNote error={rows.error} onRetry={rows.reload} />
  if (all.length === 0) return <p className="tg-muted person__empty">Nothing bought.</p>

  return (
    <>
      <TableTools page={page} placeholder="Find an order or gear" noun="lines" />
      <div className="c-table-wrap">
        <table className="c-table">
          <thead>
            <tr>
              <th>Order</th><th>Gear</th><th>Grade</th><th>Order state</th><th>This line</th><th className="c-num">Paid</th><th>Placed</th>
            </tr>
          </thead>
          <tbody>
            {page.rows.map((r, i) => (
              <tr key={`${r.orderId}-${i}`}>
                <td className="tg-mono">{r.orderNumber}</td>
                <td><b>{withoutGrade(r.title)}</b></td>
                <td>{r.gradeCode ? <GradeBadge code={r.gradeCode} staff /> : '—'}</td>
                <td><span className="c-chip2">{label(r.orderState)}</span></td>
                <td><span className="c-chip2">{label(r.lineState)}</span></td>
                <td className="c-num">{money(r.pricePaidMinor)}</td>
                <td className="tg-muted">{r.placedAt ? dateOnly(r.placedAt) : '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <Foot page={page} />
      </div>
      {page.matched === 0 && <p className="tg-muted person__empty">Nothing matches “{page.q.trim()}”.</p>}
    </>
  )
}

const PAGE = 20

type Paged<T> = { rows: T[]; total: number; matched: number; from: number; to: number; q: string; setQ: (q: string) => void; at: number; setAt: (n: number) => void }

/**
 * TG-205: a long-standing seller has hundreds of rows. Filter as you type,
 * twenty at a time; the filter runs on what the page already holds.
 */
function usePaged<T>(list: T[], text: (r: T) => string): Paged<T> {
  const [q, setQ] = useState('')
  const [at, setAt] = useState(0)
  const hits = useMemo(() => {
    const t = q.trim().toLowerCase()
    return t ? list.filter((r) => text(r).toLowerCase().includes(t)) : list
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [list, q])
  useEffect(() => { setAt(0) }, [q])
  const from = Math.min(at, Math.max(0, hits.length - 1))
  return { rows: hits.slice(from, from + PAGE), total: list.length, matched: hits.length, from, to: Math.min(hits.length, from + PAGE), q, setQ, at, setAt }
}

function TableTools<T>({ page, placeholder, noun }: { page: Paged<T>; placeholder: string; noun: string }) {
  if (page.total <= 8) return null
  return (
    <div className="person__tools">
      <input className="tg-input person__find" type="search" value={page.q} placeholder={placeholder}
        aria-label={placeholder} onChange={(e) => page.setQ(e.target.value)} />
      <span className="tg-muted" role="status">
        {page.q.trim() ? `${page.matched} of ${page.total} ${noun} match` : `${page.total} ${noun}`}
      </span>
    </div>
  )
}

function Foot<T>({ page }: { page: Paged<T> }) {
  return (
    <TableFoot page={Math.floor(page.from / PAGE) + 1} pages={Math.max(1, Math.ceil(page.matched / PAGE))} perPage={PAGE} total={page.matched}
      onPage={(n) => page.setAt((n - 1) * PAGE)} />
  )
}

function label(v: string) {
  return v.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase())
}

/**
 * A catalogue title carries the grade ("X-T5 · Grade A+", once "X-T5 · TG-10"), which is useful on a
 * listing and repetitive in a table that already has a grade column.
 */
function withoutGrade(title: string) {
  return title.replace(/\s*·\s*(Grade\s+\S+|TG-\d+)\s*$/, '')
}
