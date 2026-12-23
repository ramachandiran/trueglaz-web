import { useMemo, useState } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import { rowOpen } from '../components/rowOpen'
import { api, ApiError, dateOnly, isAdmin, KYC_REDO_REASONS, PAN_REUPLOAD_REASONS, PAYOUT_UPDATE_REASONS, useApi, useSession, type SellerRequestKind, type StaffUserRow } from '@trueglaz/core'
import { ConfirmDialog } from '../components/ConfirmDialog'
import { BulkBar, BulkResult, runBulk, useSelection, type BulkOutcome } from '../components/BulkBar'
import { PayoutReviewStrip } from '../components/PayoutCheckPanel'
import { QueueScreen } from '../components/QueueScreen'
import { PeopleTabs } from '../components/PeopleTabs'
import { KpiCard, KpiRow } from '../components/KpiCard'
import { Icon, ICONS } from '../components/StaffShell'
import { useQueryState } from '../components/useQueryState'
import './StaffUsersPage.css'
import './FulfilmentPage.css'
import { useSort, SortTh } from '../components/useSort'
import { downloadCsv, ExportButton } from '../components/csv'

const GROUPS: Array<{ key: string; label: string; states: string[] | null }> = [
  // Opens on the work, not on the directory: the list is only interesting for
  // what it implies, and a staff member who has to filter before they can start
  // has been handed a table instead of a queue.
  { key: 'pending_review', label: 'Waiting on us', states: ['pending_review'] },
  { key: 'approved', label: 'Selling', states: ['approved'] },
  { key: 'rejected', label: 'Refused', states: ['rejected'] },
  { key: 'not_requested', label: 'Not asked', states: ['not_requested'] },
  { key: 'all', label: 'Everyone', states: null },
]

/**
 * Everyone on the platform, as a queue before a directory.
 *
 * It wears the same chrome as Inventory and Operations, and it reads the list
 * once rather than re-querying per filter — which is what makes the counts on
 * the tabs possible. A queue whose size you learn only by opening it is not
 * doing the one job a queue has.
 *
 * The decision is on the row. It used to be three clicks away: open the person,
 * read the page, press a button, go back — for an answer that is yes or no and
 * needs the two facts already in front of you, whether identity passed and
 * whether they have asked. The record is still a click away for the cases where
 * that is not enough, and it is where a note gets written.
 */
export function StaffUsersPage() {
  const { session } = useSession()
  const [view, setView] = useQueryState('view', 'pending_review')
  const [search, setSearch] = useQueryState('q')
  // A person opens as their full record page (TG-265). An old link that still says ?open=<person> lands there.
  const nav = useNavigate()
  const [openParam] = useQueryState('open')
  const [page, setPage] = useState(1)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const perPage = 10
  // Asking several sellers for the same thing at once (TG-286): a PAN again, the identity check, a new payout account.
  const sel = useSelection()
  const [asking, setAsking] = useState<StaffUserRow[] | null>(null)
  const [outcome, setOutcome] = useState<BulkOutcome<StaffUserRow> | null>(null)

  // Everybody, once. The filtering and the counts are both done here, so the
  // tab row cannot disagree with the table under it.
  const people = useApi(() => api.staffUsers('', ''), [])
  const rows = people.data ?? []

  const group = GROUPS.find((g) => g.key === view) ?? GROUPS[0]
  const inGroup = useMemo(
    () => (group.states === null ? rows : rows.filter((u) => group.states!.includes(u.sellingState))),
    [rows, group],
  )
  const countFor = (states: string[] | null) =>
    states === null ? rows.length : rows.filter((u) => states.includes(u.sellingState)).length

  const filtered = inGroup.filter((u) => {
    const t = search.trim().toLowerCase()
    if (!t) return true
    return [u.displayName, u.email, u.phone, ...u.roles]
      .some((v) => v?.toLowerCase().includes(t))
  })

  const sort = useSort<StaffUserRow>(PEOPLE_SORTS, { key: '', dir: 'asc' }, () => setPage(1))
  const ordered = sort.apply(filtered)
  const pages = Math.ceil(ordered.length / perPage)
  const validPage = Math.min(Math.max(1, page), pages || 1)
  const shown = ordered.slice((validPage - 1) * perPage, validPage * perPage)
  const chosen = ordered.filter((u) => sel.picked.has(u.userId))

  async function decide(u: StaffUserRow, approve: boolean) {
    setBusy(u.userId); setError(null)
    try {
      if (approve) await api.approveSelling(u.userId)
      else await api.rejectSelling(u.userId)
      people.reload()
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'That did not work')
    } finally { setBusy(null) }
  }

  if (openParam) return <Navigate to={`/admin/people/${openParam}`} replace />

  return (
    <QueueScreen
      title="People"
      subtitle="Who is on the platform, and who may sell. A passed identity check is not a decision — this is."
      tabs={GROUPS.map((g) => ({ key: g.key, label: g.label, count: countFor(g.states) }))}
      active={group.key}
      onTab={(k) => { setView(k); setPage(1); sel.clear() }}
      search={search}
      onSearch={(v) => { setSearch(v); setPage(1) }}
      searchPlaceholder="Search by name, email or phone…"
      shown={filtered.length}
      total={inGroup.length}
      unit="people"
      loading={people.loading && !people.data}
      error={people.error}
      onRetry={people.reload}
      emptyTitle={group.key === 'pending_review' ? 'Nobody is waiting on a decision' : 'Nobody here'}
      emptyHint={group.key === 'pending_review'
        ? 'That is the queue being empty, not the page being broken.'
        : undefined}
      page={validPage}
      pages={pages}
      onPage={setPage}
      crumbs={[{ label: 'Control room', to: '/admin' }, { label: 'People' }]}
      headActions={<>
        <PeopleTabs />
        {/* Names, emails and phone numbers leave the console in this file, so it is for admins; staff still see them on screen. */}
        {isAdmin(session) && <ExportButton shown={filtered.length} total={inGroup.length} onExport={() => exportPeople(ordered)} />}
        {isAdmin(session) && <Link to="/admin/people/team" className="c-btn c-btn--cta"><Icon d={ICONS.people} /> Invite staff</Link>}
      </>}
      summary={<>
        <KpiRow label="People by selling decision">
          {GROUPS.filter((g) => g.key !== 'not_requested').map((g, i) => {
            const n = countFor(g.states)
            const waiting = g.key === 'pending_review'
            return (
              <KpiCard key={g.key} icon={PEOPLE_ICON[g.key] ?? ICONS.people} lead={i === 0} title={g.label} value={n}
                pressed={group.key === g.key} onClick={() => { setView(g.key); setPage(1) }}
                tone={waiting && n > 0 ? 'warn' : undefined}
                chip={waiting ? (n > 0 ? <span className="c-chip2 c-chip2--warn"><Icon d={ICONS.clock} /> Decide</span> : <span className="c-chip2 c-chip2--good"><Icon d={ICONS.check} /> All decided</span>) : undefined}
                note={PEOPLE_NOTE[g.key]} />
            )
          })}
        </KpiRow>
        <PayoutReviewStrip /><DeletionStrip />
      </>}
    >
      <>
      <BulkBar count={chosen.length} noun="selected" onClear={sel.clear}>
        <button type="button" className="c-btn c-btn--sm c-btn--cta" disabled={chosen.length === 0} onClick={() => setAsking(chosen)}>
          Ask {chosen.length} for…
        </button>
      </BulkBar>
      {outcome && <BulkResult outcome={outcome} verb="asked" label={(u) => u.displayName} onClose={() => setOutcome(null)} />}
      <table className="q__table">
        <thead>
          <tr>
            <th className="ops__pick">
              <input type="checkbox" aria-label="Select everyone on this page" checked={shown.length > 0 && shown.every((u) => sel.picked.has(u.userId))}
                onChange={() => sel.setAll(shown.map((u) => u.userId), !shown.every((u) => sel.picked.has(u.userId)))} />
            </th>
            <SortTh sort={sort} k="person">Person</SortTh>
            <SortTh sort={sort} k="identity">Identity</SortTh>
            <SortTh sort={sort} k="selling">Selling</SortTh>
            <SortTh sort={sort} k="activity" first="desc" className="q__num">Activity</SortTh>
            <SortTh sort={sort} k="joined" first="desc">Joined</SortTh>
            <th>Decision</th>
          </tr>
        </thead>
        <tbody>
          {error && (
            <tr><td colSpan={7}><p className="ppl__error" role="alert">{error}</p></td></tr>
          )}
          {shown.map((u) => (
            <tr key={u.userId} {...rowOpen(() => nav(`/admin/people/${u.userId}`), sel.picked.has(u.userId) ? 'ops__row--picked' : '')}>
              <td className="ops__pick">
                <input type="checkbox" aria-label={`Select ${u.displayName}`} checked={sel.picked.has(u.userId)} onChange={() => sel.toggle(u.userId)} />
              </td>
              <td>
                <Link to={`/admin/people/${u.userId}`} className="ppl__name ppl__peek">{u.displayName}</Link>
                <span className="ppl__contact tg-muted">{u.email ?? u.phone ?? 'No contact'}</span>
                {u.roles.length > 0 && <span className="ppl__roles">{u.roles.join(' · ')}</span>}
              </td>
              <td><KycBadge status={u.kycStatus} /></td>
              <td><SellingBadge state={u.sellingState} /></td>
              <td className="q__num">
                <span className="ppl__count">{u.itemsListed || '—'} listed</span>
                <span className="ppl__count tg-muted">{u.ordersPlaced || '—'} bought</span>
              </td>
              <td className="tg-muted">{u.joinedAt ? dateOnly(u.joinedAt) : '—'}</td>
              <td>
                <Decision user={u} busy={busy === u.userId} onDecide={decide} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      </>
      {asking && <BulkAskDialog people={asking} onClose={() => setAsking(null)} onDone={(o) => { setAsking(null); setOutcome(o); sel.clear(); people.reload() }} />}
    </QueueScreen>
  )
}

const ASK_KINDS: { kind: SellerRequestKind; label: string; reasons: { code: string; label: string }[]; effect: string }[] = [
  { kind: 'pan', label: 'A new PAN upload', reasons: PAN_REUPLOAD_REASONS, effect: 'They cannot send in items or accept a price until the new card is uploaded. Payouts wait until it is approved.' },
  { kind: 'kyc', label: 'To redo the identity check', reasons: KYC_REDO_REASONS, effect: 'They cannot send in new items, and their payouts wait, until they redo it.' },
  { kind: 'payout_account', label: 'To update the payout account', reasons: PAYOUT_UPDATE_REASONS, effect: 'Their payouts wait until a new account is added and verified.' },
]

/**
 * Asking several sellers for the same thing at once (TG-286). It holds their payouts until they
 * answer, so it names how many people and what happens to them, and each request is sent on its
 * own: a person who already has one open, or is not a seller, is left and listed.
 */
function BulkAskDialog({ people, onClose, onDone }: { people: StaffUserRow[]; onClose: () => void; onDone: (o: BulkOutcome<StaffUserRow>) => void }) {
  const [kind, setKind] = useState<SellerRequestKind>('pan')
  const [reason, setReason] = useState('')
  const [note, setNote] = useState('')
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null)
  const k = ASK_KINDS.find((x) => x.kind === kind)!
  const ready = !!reason && (reason !== 'other' || !!note.trim())

  async function go() {
    if (!ready) return
    setProgress({ done: 0, total: people.length })
    const out = await runBulk(people, (u) => api.staffCreateRequest(u.userId, kind, reason, note.trim() || undefined), (done, total) => setProgress({ done, total }))
    window.dispatchEvent(new Event('tg:seller-requests'))
    onDone(out)
  }

  return (
    <ConfirmDialog
      open title={`Ask ${people.length} ${people.length === 1 ? 'person' : 'people'} for something`} confirmLabel={progress ? `Sending… ${progress.done} of ${progress.total}` : `Send to ${people.length}`}
      busy={!!progress} onCancel={onClose} onConfirm={go}
    >
      <p className="tg-muted">Each is told why, by app, email and push, and lands where they can do it. {k.effect}</p>
      <div className="ful__form">
        <label className="ful__field"><span>Ask for</span>
          <select className="tg-select" value={kind} onChange={(e) => { setKind(e.target.value as SellerRequestKind); setReason('') }}>
            {ASK_KINDS.map((x) => <option key={x.kind} value={x.kind}>{x.label}</option>)}
          </select>
        </label>
        <label className="ful__field"><span>Why</span>
          <select className="tg-select" value={reason} onChange={(e) => setReason(e.target.value)}>
            <option value="">Pick a reason…</option>
            {k.reasons.map((r) => <option key={r.code} value={r.code}>{r.label}</option>)}
          </select>
        </label>
        <label className="ful__field"><span>A note for them <em className="tg-muted">{reason === 'other' ? '(needed)' : '(optional)'}</em></span>
          <textarea className="tg-input" rows={2} value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} />
        </label>
      </div>
      <p className="tg-muted"><b>Who:</b> {people.slice(0, 6).map((p) => p.displayName).join(', ')}{people.length > 6 ? ` and ${people.length - 6} more` : ''}.</p>
    </ConfirmDialog>
  )
}

/**
 * Account deletions (TG-125): who asked to leave and when they go, so support
 * can answer "did my request go through?" without a database query. Ids and
 * dates only: an erased account has no name left to show.
 */
function DeletionStrip() {
  const nav = useNavigate()
  const rows = useApi(() => api.staffAccountDeletions(), [])
  const [open, setOpen] = useState(false)
  const list = rows.data ?? []
  if (list.length === 0) return null
  const scheduled = list.filter((r) => r.state === 'scheduled')
  const deleted = list.length - scheduled.length
  return (
    <div className="ppl__deletions">
      <button className="tg-button tg-button--subtle" onClick={() => setOpen(!open)} aria-expanded={open}>
        Account deletions: {scheduled.length} scheduled · {deleted} erased {open ? '▴' : '▾'}
      </button>
      {open && (
        <table className="q__table">
          <thead><tr><th>Account</th><th>State</th><th>Asked</th><th>Erased / due</th></tr></thead>
          <tbody>
            {list.map((r) => (
              <tr key={r.id} {...(r.state === 'scheduled' ? rowOpen(() => nav(`/admin/people/${r.id}`)) : {})}>
                <td>{r.state === 'scheduled' ? <Link to={`/admin/people/${r.id}`}>{r.displayName}</Link> : <span className="tg-muted">{r.id.slice(-12)}</span>}</td>
                <td><span className={`tg-badge ${r.state === 'scheduled' ? 'tg-badge--warn' : ''}`}>{r.state}</span></td>
                <td className="tg-muted">{r.requestedAt ? dateOnly(r.requestedAt) : '—'}</td>
                <td>{r.deletedAt ? dateOnly(r.deletedAt) : r.dueAt ? dateOnly(r.dueAt) : '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  )
}

/**
 * Yes or no, where it is a question — and the reason it is not, where it is not.
 *
 * Approving an unverified account is refused by the API and would mean nothing
 * if it were not, so the row says so rather than offering a button that 422s.
 */
function Decision({
  user, busy, onDecide,
}: { user: StaffUserRow; busy: boolean; onDecide: (u: StaffUserRow, approve: boolean) => void }) {
  if (user.sellingState !== 'pending_review') {
    return <Link to={`/admin/people/${user.userId}`} className="c-btn c-btn--navy c-btn--sm">Full record →</Link>
  }
  if (user.kycStatus !== 'verified') {
    return (
      <span className="ppl__blocked tg-muted">
        Identity {user.kycStatus.replace(/_/g, ' ')}
      </span>
    )
  }
  return (
    <span className="ppl__decide">
      <button
        className="tg-button tg-button--primary"
        disabled={busy}
        onClick={() => onDecide(user, true)}
      >
        {busy ? 'Working…' : 'Let them sell'}
      </button>
      <button className="tg-button" disabled={busy} onClick={() => onDecide(user, false)}>
        Refuse
      </button>
    </span>
  )
}

export function KycBadge({ status }: { status: string }) {
  const tone = status === 'verified' ? 'good' : status === 'rejected' ? 'bad'
    : status === 'in_review' ? 'warn' : ''
  return <span className={`tg-badge${tone ? ` tg-badge--${tone}` : ''}`}>{label(status)}</span>
}

export function SellingBadge({ state }: { state: string }) {
  const tone = state === 'approved' ? 'good' : state === 'rejected' ? 'bad'
    : state === 'pending_review' ? 'warn' : ''
  return <span className={`tg-badge${tone ? ` tg-badge--${tone}` : ''}`}>{label(state)}</span>
}

/** snake_case is how the API says it; this is how a person reads it. */
function label(v: string) {
  return v.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase())
}

export type { StaffUserRow }

const PEOPLE_ICON: Record<string, string> = {
  pending_review: ICONS.clock, approved: ICONS.check, rejected: ICONS.close, all: ICONS.people,
}
const PEOPLE_NOTE: Record<string, string> = {
  pending_review: 'asked to sell; identity checked or pending',
  approved: 'may list gear',
  rejected: 'told why, can ask again',
  all: 'every account on the platform',
}

/** What each column sorts by. Activity is how much they have listed, then how much they have bought. */
const PEOPLE_SORTS: Record<string, (u: StaffUserRow) => string | number | null | undefined> = {
  person: (u) => u.displayName,
  identity: (u) => u.kycStatus,
  selling: (u) => u.sellingState,
  activity: (u) => u.itemsListed * 10000 + u.ordersPlaced,
  joined: (u) => u.joinedAt,
}

/** The people on screen, in the order on screen. */
function exportPeople(rows: StaffUserRow[]) {
  downloadCsv('people',
    ['Name', 'Email', 'Phone', 'Roles', 'Account', 'Identity check', 'Selling', 'Items listed', 'Orders placed', 'Joined'],
    rows.map((u) => [u.displayName, u.email, u.phone, u.roles.join(' '), u.accountState, u.kycStatus, u.sellingState,
      u.itemsListed, u.ordersPlaced, u.joinedAt]))
}
