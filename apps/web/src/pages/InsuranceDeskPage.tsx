import { useEffect, useMemo, useState } from 'react'
import { Navigate, useNavigate, useParams } from 'react-router-dom'
import {
  api, ApiError, dateOnly, dateTime, money, useApi,
  type InsuranceDeskDetail, type InsuranceQueueRow, type InsuranceStatus,
} from '@trueglaz/core'
import { Empty, ErrorNote, Loading } from '../components/ui'
import { useQueryState } from '../components/useQueryState'
import { SavedViews } from '../components/SavedViews'
import { useSort, SortTh } from '../components/useSort'
import { downloadCsv, ExportButton, rupees } from '../components/csv'
import { openInsuranceDocument } from '../components/VaultInsurance'
import { TableFit } from '../components/QueueScreen'
import './OpsPage.css'
import './InsuranceDeskPage.css'
import { PageCrumbs, PageHead } from '../components/PageHead'
import { JourneyLine, type JourneyStep } from '../components/JourneyLine'
import './UnitPage.css'
import { KpiCard, KpiRow } from '../components/KpiCard'
import { Icon, ICONS } from '../components/StaffShell'
import { FactGrid } from '../components/SidePanel'
import { PagePanel } from '../components/PagePanel'
import { DateField } from '../components/DateField'

const TABS: { key: InsuranceStatus; label: string }[] = [
  { key: 'requested', label: 'New' },
  { key: 'with_agent', label: 'With agent' },
  { key: 'quote_shared', label: 'Quote with customer' },
  { key: 'policy_uploaded', label: 'Policy to check' },
  { key: 'insured', label: 'Insured' },
  { key: 'closed', label: 'Closed' },
]
const STATUS_LABEL = Object.fromEntries(TABS.map((t) => [t.key, t.label])) as Record<InsuranceStatus, string>
const OPEN: InsuranceStatus[] = ['requested', 'with_agent', 'quote_shared', 'policy_uploaded']

const OUTCOMES = [
  { value: '', label: 'Just a note' },
  { value: 'spoke', label: 'Spoke to the customer' },
  { value: 'no_answer', label: 'Called — no answer' },
  { value: 'message', label: 'Sent a message' },
  { value: 'agent_update', label: 'Update from the agent' },
  { value: 'other', label: 'Other' },
]

/**
 * The insurance desk: quote requests from Gear Vault, worked by hand.
 *
 * TrueGlaz is not the insurer or an agent. Staff pass each request to a
 * licensed agent (named in free text, for our reference only), log every
 * follow-up, mark when the quote reached the customer, and check the policy
 * the customer uploads before their gear shows as insured. The customer is
 * promised a call within 3 working days.
 */
export function InsuranceDeskPage() {
  const [tabParam, setTabParam] = useQueryState('tab', 'requested')
  const tab = (TABS.some((t) => t.key === tabParam) ? tabParam : 'requested') as InsuranceStatus
  const setTab = (t: InsuranceStatus) => setTabParam(t)
  const counts = useApi(() => api.insuranceCounts(), [])
  const queue = useApi(() => api.insuranceQueue(tab), [tab])
  // A request opens as its own page (TG-265). An old link that still says ?open=<id> lands there.
  const [openParam] = useQueryState('open')
  const { id: routeId } = useParams()
  const nav = useNavigate()
  const setOpenId = (id: string) => nav(`/admin/insurance/${id}`)

  // The last column is the date the desk is working to while a request is open, and when it last moved after.
  const sorts = useMemo<Record<string, (r: InsuranceQueueRow) => string | number | null | undefined>>(() => ({
    owner: (r) => r.ownerName,
    item: (r) => r.modelLabel,
    cover: (r) => r.coverMinor,
    invoice: (r) => r.invoiceKind,
    asked: (r) => r.requestedAt,
    when: (r) => (OPEN.includes(tab) ? r.replyBy : r.updatedAt),
    agent: (r) => r.agentName,
  }), [tab])
  const sort = useSort<InsuranceQueueRow>(sorts, { key: '', dir: 'asc' })
  const rows = sort.apply(queue.data ?? [])

  function refresh() {
    counts.reload()
    queue.reload()
  }
  const overdue = rows.filter((r) => r.overdue).length
  const n = (k: InsuranceStatus) => counts.data?.[k] ?? 0

  if (openParam) return <Navigate to={`/admin/insurance/${openParam}`} replace />
  if (routeId) return <Detail key={routeId} id={routeId} onChanged={refresh} />

  return (
    <div className="c-stack desk">
      <PageHead title="Insurance desk"
        subtitle="Quote requests from Gear Vault: pass each to the agent; the customer gets a call within 3 working days. TrueGlaz never prices cover or takes payment."
        crumbs={[{ label: 'Control room', to: '/admin' }, { label: 'Insurance desk' }]}
        actions={<ExportButton shown={rows.length} total={rows.length} onExport={() => exportRequests(rows, tab)} />} />

      <KpiRow label="Requests by stage">
        <KpiCard icon={ICONS.bell} lead title="New requests" value={n('requested')} pressed={tab === 'requested'} onClick={() => setTab('requested')}
          tone={overdue > 0 ? 'bad' : undefined}
          chip={overdue > 0 ? <span className="c-chip2 c-chip2--bad"><Icon d={ICONS.clock} /> {overdue} overdue</span> : undefined}
          note="pass to the agent" />
        <KpiCard icon={ICONS.people} title="With the agent" value={n('with_agent') + n('quote_shared')} pressed={tab === 'with_agent' || tab === 'quote_shared'}
          onClick={() => setTab('with_agent')} note={`${n('quote_shared')} quote${n('quote_shared') === 1 ? '' : 's'} with customers`} />
        <KpiCard icon={ICONS.audit} title="Policies to check" value={n('policy_uploaded')} pressed={tab === 'policy_uploaded'}
          onClick={() => setTab('policy_uploaded')} note="customer uploaded a policy" />
        <KpiCard icon={ICONS.insurance} title="Insured" value={n('insured')} pressed={tab === 'insured'} onClick={() => setTab('insured')} note="cover in force" />
      </KpiRow>

      <div className="c-tbar">
        <div className="c-tabs" role="tablist" aria-label="Insurance requests">
          {TABS.map((t) => (
            <button key={t.key} type="button" role="tab" aria-selected={tab === t.key}
              className={`c-tabs__tab${tab === t.key ? ' c-tabs__tab--on' : ''}`} onClick={() => setTab(t.key)}>
              {t.label}<span className="c-tabs__n">{n(t.key)}</span>
            </button>
          ))}
        </div>
        <SavedViews />
      </div>

      <section className="c-card c-tcard desk__card" aria-label={`${STATUS_LABEL[tab]} requests`}>
        {overdue > 0 && (
          <div className="desk__alert" role="status">
            <Icon d={ICONS.alert} />
            <span><b>{overdue} past the 3-working-day promise.</b> Call these first.</span>
          </div>
        )}
        {queue.loading && !queue.data && <Loading label="Loading requests" />}
        {queue.error && <ErrorNote error={queue.error} onRetry={queue.reload} />}
        {queue.data && rows.length === 0 && (
          <Empty title={`Nothing in ${STATUS_LABEL[tab]}`} hint="Requests appear here when owners ask for a quote in their Gear Vault." />
        )}
        {rows.length > 0 && (
          <TableFit>
            <table className="q__table desk__table">
              <thead>
                <tr>
                  <SortTh sort={sort} k="owner">Owner</SortTh>
                  <SortTh sort={sort} k="item">Item</SortTh>
                  <SortTh sort={sort} k="cover" first="desc" className="q__num">Cover</SortTh>
                  <SortTh sort={sort} k="invoice">Invoice</SortTh>
                  <SortTh sort={sort} k="asked" first="desc">Asked</SortTh>
                  <SortTh sort={sort} k="when">{OPEN.includes(tab) ? 'Reply by' : 'Updated'}</SortTh>
                  <SortTh sort={sort} k="agent">Agent</SortTh>
                  <th><span className="tg-visually-hidden">Open</span></th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id} className={`q__row--click${r.overdue ? ' desk__row--late' : ''}`} onClick={() => setOpenId(r.id)}>
                    <td>
                      <span className="c-who">
                        <span className="c-av c-av--0">{initials(r.ownerName)}</span>
                        <span><b>{r.ownerName ?? 'Customer'}</b><span>{r.callTime ? `Call: ${r.callTime}` : r.source === 'own' ? 'Own policy' : '—'}</span></span>
                      </span>
                    </td>
                    <td>{r.modelLabel}</td>
                    <td className="q__num">{money(r.coverMinor)}</td>
                    <td>{r.invoiceKind ? <span className="c-chip2">{r.invoiceKind === 'trueglaz' ? 'TrueGlaz' : r.invoiceKind.toUpperCase()}</span> : '—'}</td>
                    <td>{dateOnly(r.requestedAt)}</td>
                    <td>
                      {OPEN.includes(tab)
                        ? r.overdue
                          ? <span className="c-chip2 c-chip2--bad"><Icon d={ICONS.clock} /> Overdue · {dateOnly(r.replyBy)}</span>
                          : dateOnly(r.replyBy)
                        : dateOnly(r.updatedAt)}
                      {r.followUpDue && <div><span className="c-chip2 c-chip2--warn">Follow up today</span></div>}
                    </td>
                    <td>{r.agentName ?? <span className="tg-muted">—</span>}</td>
                    <td onClick={(e) => e.stopPropagation()}>
                      <button type="button" className="c-btn c-btn--sm" onClick={() => setOpenId(r.id)} aria-label={`Open ${r.modelLabel} for ${r.ownerName ?? 'customer'}`}>
                        Open <Icon d={ICONS.chevron} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableFit>
        )}
      </section>

    </div>
  )
}

/** The requests in this stage, in the order on screen. Owner names, no contact details. */
function exportRequests(rows: InsuranceQueueRow[], tab: string) {
  downloadCsv(`insurance-${tab}`,
    ['Owner', 'Item', 'Cover (INR)', 'Source', 'Invoice', 'Stage', 'Asked', 'Reply by', 'Overdue', 'Agent', 'Next follow-up', 'Updated'],
    rows.map((r) => [r.ownerName, r.modelLabel, rupees(r.coverMinor), r.source, r.invoiceKind, r.status, r.requestedAt, r.replyBy,
      r.overdue ? 'yes' : 'no', r.agentName, r.nextFollowUpOn, r.updatedAt]))
}

function initials(name: string | null): string {
  const p = (name ?? '').trim().split(/\s+/).filter(Boolean)
  if (p.length === 0) return '?'
  return (p.length === 1 ? p[0].slice(0, 2) : p[0][0] + p[p.length - 1][0]).toUpperCase()
}

function Detail({ id, onChanged }: { id: string; onChanged: () => void }) {
  const d = useApi(() => api.insuranceDetail(id), [id])
  const [view, setView] = useState<InsuranceDeskDetail | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [serial, setSerial] = useState<string | null>(null)
  const [outcome, setOutcome] = useState('')
  const [note, setNote] = useState('')
  const [follow, setFollow] = useState('')
  const [agent, setAgent] = useState('')
  const [reason, setReason] = useState('')
  const [ticked, setTicked] = useState(false)
  const [panel, setPanel] = useState<null | 'agent' | 'close' | 'reupload'>(null)
  const [tabView, setView2] = useQueryState('view', 'overview')
  const active = tabView === 'followups' ? 'followups' : 'overview'

  const x = view ?? d.data
  useEffect(() => { if (d.data) { setView(null); setAgent(d.data.row.agentName ?? '') } }, [d.data])

  async function act(fn: () => Promise<InsuranceDeskDetail>, after?: () => void) {
    setBusy(true); setErr(null)
    try { const r = await fn(); setView(r); after?.(); onChanged() }
    catch (e) { setErr(e instanceof ApiError ? e.message : 'That did not work') }
    finally { setBusy(false) }
  }

  async function openTrueglazInvoice(invoiceId: string) {
    const tab = window.open('', '_blank')
    try { const blob = await api.invoiceDocument(invoiceId); if (tab) tab.location.href = URL.createObjectURL(blob) }
    catch { tab?.close(); setErr('Could not open the invoice') }
  }

  if (!x) {
    return (
      <PagePanel title="Insurance request" crumbs={[{ label: 'Insurance desk', to: '/admin/insurance' }, { label: 'Request' }]}>
        {d.error ? <ErrorNote error={d.error} onRetry={d.reload} /> : <Loading label="Loading the request" />}
      </PagePanel>
    )
  }
  const r = x.row
  const open = OPEN.includes(r.status)
  const sp = x.submittedPolicy
  const tone = r.status === 'insured' ? 'good' : r.status === 'closed' ? '' : r.status === 'requested' ? 'warn' : 'navy'

  // The journey, in the order a request goes through it. The first step not reached is "now".
  const ORDER: InsuranceStatus[] = ['requested', 'with_agent', 'quote_shared', 'policy_uploaded', 'insured']
  const at = ORDER.indexOf(r.status)
  const journey: JourneyStep[] = [
    { label: 'Requested', sub: dateTime(r.requestedAt) },
    { label: 'Sent to agent', sub: r.agentName ?? undefined },
    { label: 'Quote shared', sub: 'With the customer' },
    { label: 'Policy to check', sub: sp?.uploadedAt ? dateOnly(sp.uploadedAt) : 'Uploaded by the customer' },
    { label: 'Insured', sub: 'Shows on their gear' },
  ].map((st, i) => ({ ...st, status: r.status === 'closed' ? (i === 0 ? 'done' : 'upcoming') : i < at ? 'done' : i === at ? (r.status === 'insured' ? 'done' : 'current') : 'upcoming' }) as JourneyStep)
  if (r.status === 'closed') journey.push({ label: 'Closed', sub: x.closedReason ?? undefined, status: 'bad' })
  const blurb = r.status === 'requested' ? 'New. Pass it to a licensed agent, then log that you did.'
    : r.status === 'with_agent' ? `With ${r.agentName ?? 'the agent'}, who owes the customer a quote.${r.overdue ? ' It is past the reply date, so chase it.' : ''}`
    : r.status === 'quote_shared' ? 'The customer has the quote. Waiting for them to upload their policy.'
    : r.status === 'policy_uploaded' ? 'The customer uploaded a policy. Open it and check the name and serial before marking it insured.'
    : r.status === 'insured' ? 'Insured. The cover shows on the customer\'s gear.'
    : 'Closed.'
  const lastNote = x.notes[0]

  return (
    <div className="unit">
      <PageCrumbs crumbs={[{ label: 'Control room', to: '/admin' }, { label: 'Insurance desk', to: `/admin/insurance?tab=${r.status}` }, { label: r.modelLabel }]} />

      <section className="c-card unit__head" aria-label="Insurance request">
        <div className="unit__ident">
          <div>
            <p className="unit__sku">Insurance request · asked {dateOnly(r.requestedAt)}</p>
            <h1 className="unit__title">{r.modelLabel}</h1>
            <div className="unit__chips">
              <span className={`c-chip2${tone ? ` c-chip2--${tone}` : ''}`}>{STATUS_LABEL[r.status]}</span>
              {open && r.overdue && <span className="c-chip2 c-chip2--bad"><Icon d={ICONS.clock} /> Overdue · reply by {dateOnly(r.replyBy)}</span>}
              {open && !r.overdue && r.replyBy && <span className="c-chip2"><Icon d={ICONS.clock} /> Reply by {dateOnly(r.replyBy)}</span>}
              {r.followUpDue && <span className="c-chip2 c-chip2--warn">Follow up today</span>}
            </div>
          </div>
        </div>
        <dl className="unit__figs">
          <div><dt>Cover asked</dt><dd>{money(r.coverMinor)}</dd></div>
          <div><dt>New price today</dt><dd>{x.newPriceMinor ? money(x.newPriceMinor) : '—'}</dd></div>
          <div><dt>Bought</dt><dd className="unit__fig-s">{x.purchaseDate ? dateOnly(x.purchaseDate) : '—'}</dd></div>
        </dl>
      </section>

      {err && <p className="ops__error" role="alert">{err}</p>}

      <section className="c-card unit__card" aria-labelledby="ins-where">
        <h2 id="ins-where">Where this request is</h2>
        <p className="tg-muted unit__blurb">{blurb}</p>
        <JourneyLine steps={journey} label="Request progress" />
        <div className="unit__actions">
          {open && r.status === 'requested' && (
            <button type="button" className="c-btn c-btn--cta" disabled={busy} onClick={() => setPanel(panel === 'agent' ? null : 'agent')}>
              <Icon d={ICONS.people} /> Sent to agent
            </button>
          )}
          {open && r.status === 'with_agent' && (
            <>
              <button type="button" className="c-btn c-btn--cta" disabled={busy} onClick={() => act(() => api.insuranceQuoteShared(id))}>
                <Icon d={ICONS.check} /> Quote shared with customer
              </button>
              <button type="button" className="c-btn" disabled={busy} onClick={() => setPanel(panel === 'agent' ? null : 'agent')}>Change agent</button>
            </>
          )}
          {open && r.status === 'policy_uploaded' && (
            <>
              <button type="button" className="c-btn c-btn--cta" disabled={busy || !ticked} onClick={() => act(() => api.insuranceVerify(id, ticked))}
                title={ticked ? undefined : 'Tick the check below first'}>
                <Icon d={ICONS.insurance} /> Mark insured
              </button>
              <button type="button" className="c-btn" disabled={busy} onClick={() => setPanel(panel === 'reupload' ? null : 'reupload')}>Ask to re-upload</button>
            </>
          )}
          {open && lastNote && <span className="orr__note">Last follow-up: {dateTime(lastNote.createdAt)}</span>}
          {open && r.status !== 'policy_uploaded' && (
            <button type="button" className="c-btn c-btn--bad desk__close" disabled={busy} onClick={() => setPanel(panel === 'close' ? null : 'close')}>
              Close request
            </button>
          )}
        </div>

        {/* The forms an action opens, right under the action row. */}
        {panel === 'agent' && (
          <div className="desk__inline">
            <label className="desk__field"><span>Agent, for our reference only</span>
              <input className="tg-input" value={agent} onChange={(e) => setAgent(e.target.value)} placeholder="Agency and person, e.g. Shield Brokers – Ravi" autoFocus /></label>
            <div className="desk__form-acts">
              <button type="button" className="c-btn" onClick={() => setPanel(null)}>Cancel</button>
              <button type="button" className="c-btn c-btn--navy" disabled={busy || !agent.trim()}
                onClick={() => act(() => api.insuranceAgent(id, agent.trim()), () => setPanel(null))}>Save agent</button>
            </div>
          </div>
        )}
        {(panel === 'close' || panel === 'reupload') && (
          <div className="desk__inline">
            <label className="desk__field"><span>{panel === 'close' ? 'Reason. The customer reads this.' : 'What to fix. The customer reads this.'}</span>
              <textarea className="tg-input" rows={2} value={reason} onChange={(e) => setReason(e.target.value)} autoFocus
                placeholder={panel === 'close' ? 'e.g. You decided not to buy the cover. Ask again any time.' : 'e.g. The serial number is missing from the schedule.'} /></label>
            <div className="desk__form-acts">
              <button type="button" className="c-btn" onClick={() => setPanel(null)}>Cancel</button>
              <button type="button" className={`c-btn ${panel === 'close' ? 'c-btn--bad' : 'c-btn--navy'}`} disabled={busy || !reason.trim()}
                onClick={() => act(() => panel === 'close' ? api.insuranceClose(id, reason.trim()) : api.insuranceReupload(id, reason.trim()),
                  () => { setPanel(null); setReason('') })}>
                {panel === 'close' ? 'Close request' : 'Send back'}
              </button>
            </div>
          </div>
        )}
      </section>

      <div className="c-tbar unit__tabbar">
        <div className="c-tabs" role="tablist" aria-label="Insurance request">
          {([['overview', 'Overview'], ['followups', 'Follow-ups']] as const).map(([k, l]) => (
            <button key={k} type="button" role="tab" id={`ins-tab-${k}`} aria-controls="ins-panel" aria-selected={active === k}
              className={`c-tabs__tab${active === k ? ' c-tabs__tab--on' : ''}`} onClick={() => setView2(k)}>
              {l}{k === 'followups' && x.notes.length > 0 ? <span className="c-tabs__n">{x.notes.length}</span> : null}
            </button>
          ))}
        </div>
      </div>

      <div id="ins-panel" role="tabpanel" aria-labelledby={`ins-tab-${active}`}>
        {active === 'overview' && (
          <div className="unit__cols">
            <div className="unit__main">
              {sp && (
                <section className="c-card unit__card" aria-labelledby="ins-policy">
                  <h2 id="ins-policy">Policy uploaded</h2>
                  <FactGrid facts={[
                    { label: 'Insurer', value: sp.insurerName },
                    { label: 'Policy number', value: <span className="tg-mono">{sp.policyNo}</span> },
                    { label: 'Uploaded', value: sp.uploadedAt ? dateTime(sp.uploadedAt) : '—' },
                    { label: 'Document', value: sp.documentId ? <button type="button" className="c-btn c-btn--sm" onClick={() => openInsuranceDocument(sp.documentId!, setErr)}><Icon d={ICONS.audit} /> Open policy</button> : '—' },
                  ]} />
                  {r.status === 'policy_uploaded' && (
                    <>
                      <ul className="desk__checks">
                        {x.checks.map((c) => (
                          <li key={c.label} className={c.ok === true ? 'ok' : c.ok === false ? 'bad' : 'look'}>
                            <span className="desk__check-ic" aria-hidden="true"><Icon d={c.ok === true ? ICONS.check : c.ok === false ? ICONS.alert : ICONS.help} /></span>
                            <span><b>{c.label}</b><small>{c.detail}</small></span>
                          </li>
                        ))}
                      </ul>
                      <label className="desk__tick">
                        <input type="checkbox" checked={ticked} onChange={(e) => setTicked(e.target.checked)} />
                        I opened the policy: the name and serial match this customer and item.
                      </label>
                    </>
                  )}
                </section>
              )}

              <section className="c-card unit__card" aria-labelledby="ins-item">
                <h2 id="ins-item">Item and cover</h2>
                <FactGrid facts={[
                  { label: 'Item', value: r.modelLabel },
                  { label: 'Cover asked', value: money(r.coverMinor) },
                  { label: 'Bought', value: <>{x.purchaseDate ? dateOnly(x.purchaseDate) : '—'}{x.paidMinor ? ` · ${money(x.paidMinor)}` : ''}</> },
                  { label: 'New price today', value: x.newPriceMinor ? money(x.newPriceMinor) : '—' },
                  {
                    label: 'Serial', value: <>
                      {serial ?? (x.serialLast4 ? `••••${x.serialLast4}` : x.serialReadable ? '—' : 'Not on file; see the invoice')}
                      {!serial && x.serialReadable && (
                        <button type="button" className="desk__link" onClick={async () => {
                          try { setSerial((await api.insuranceSerial(id)).serial) } catch (e) { setErr(e instanceof ApiError ? e.message : 'Could not show it') }
                        }}>Show full (logged)</button>
                      )}
                    </>,
                  },
                  {
                    label: 'Invoice', value: x.invoice?.kind === 'upload' && x.invoice.documentId
                      ? <button type="button" className="c-btn c-btn--sm" onClick={() => openInsuranceDocument(x.invoice!.documentId!, setErr)}><Icon d={ICONS.audit} /> {x.invoice.label}</button>
                      : x.invoice?.kind === 'trueglaz' && x.invoice.invoiceId
                        ? <button type="button" className="c-btn c-btn--sm" onClick={() => openTrueglazInvoice(x.invoice!.invoiceId!)}><Icon d={ICONS.audit} /> {x.invoice.label}</button>
                        : '—',
                  },
                  ...(x.closedReason ? [{ label: 'Closed because', value: x.closedReason, wide: true }] : []),
                  ...(x.reuploadReason ? [{ label: 'Sent back because', value: x.reuploadReason, wide: true }] : []),
                ]} />
                <p className="desk__consent">
                  <Icon d={x.consentAt ? ICONS.check : ICONS.alert} />
                  {x.termsVersion
                    ? <>Terms accepted {dateTime(x.termsAcceptedAt)} · {x.consentAt ? 'consented to share details with the agent' : 'no consent to share yet'}</>
                    : 'Own policy, so no quote and no terms to accept'}
                </p>
              </section>

              {open && (
                <section className="c-card unit__card" aria-labelledby="ins-log">
                  <h2 id="ins-log">Log a follow-up</h2>
                  <div className="desk__outcomes" role="radiogroup" aria-label="What happened">
                    {OUTCOMES.map((o) => (
                      <button key={o.value} type="button" role="radio" aria-checked={outcome === o.value}
                        className={`desk__outcome${outcome === o.value ? ' desk__outcome--on' : ''}`} onClick={() => setOutcome(o.value)}>
                        {o.label}
                      </button>
                    ))}
                  </div>
                  <textarea className="tg-input" rows={3} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Note for the team…" aria-label="Note" />
                  <div className="desk__note-row">
                    <label className="desk__date">Next follow-up <DateField aria-label="Next follow-up" value={follow} onChange={setFollow} /></label>
                    <button type="button" className="c-btn c-btn--navy" disabled={busy || (!note.trim() && !outcome && !follow)}
                      onClick={() => act(() => api.insuranceNote(id, { outcome: outcome || null, body: note.trim() || null, nextFollowUpOn: follow || null }),
                        () => { setNote(''); setOutcome(''); setFollow('') })}>Save follow-up</button>
                  </div>
                </section>
              )}
            </div>

            <div className="unit__rail">
              <section className="c-card unit__card" aria-labelledby="ins-cust">
                <h2 id="ins-cust">Customer</h2>
                <div className="desk__person">
                  <span className="c-av c-av--1 desk__av">{initials(r.ownerName)}</span>
                  <div className="desk__person-text">
                    <b>{r.ownerName ?? 'Customer'}</b>
                    <span>{r.callTime ? `Best time to call: ${r.callTime}` : r.source === 'own' ? 'Own policy' : 'No call time given'}</span>
                  </div>
                </div>
                <div className="desk__contact">
                  {x.phone
                    ? <a className="c-btn c-btn--navy" href={`tel:${x.phone}`}><Icon d={ICONS.phone} /> Call {x.phone}</a>
                    : <span className="tg-muted">No phone on file</span>}
                  {x.email && <a className="c-btn" href={`mailto:${x.email}`}>Email {x.email}</a>}
                </div>
              </section>
              <section className="c-card unit__card" aria-labelledby="ins-agent">
                <h2 id="ins-agent">Agent</h2>
                <p style={{ margin: 0 }}>{r.agentName ?? <span className="tg-muted">Not passed to an agent yet</span>}</p>
              </section>
              {lastNote && (
                <section className="c-card unit__card" aria-labelledby="ins-last">
                  <h2 id="ins-last">Latest follow-up</h2>
                  <ul className="unit__hist" aria-label="Latest follow-up">
                    <li><span className="unit__dot is-new" aria-hidden="true" /><div><b>{lastNote.body}</b><small>{lastNote.authorName ? `${lastNote.authorName} · ` : ''}{dateTime(lastNote.createdAt)}</small></div></li>
                  </ul>
                </section>
              )}
            </div>
          </div>
        )}

        {active === 'followups' && (
          <section className="c-card unit__card" aria-labelledby="ins-hist">
            <h2 id="ins-hist">Follow-ups and history</h2>
            <ol className="desk__tl">
              {x.notes.map((n, i) => (
                <li key={n.id} className={n.kind}>
                  <i className={i === 0 ? 'desk__tl-now' : undefined}><Icon d={n.kind === 'event' ? ICONS.check : ICONS.history} /></i>
                  <span>
                    <b>{n.body}</b>
                    <small>{n.authorName ? `${n.authorName} · ` : ''}{dateTime(n.createdAt)}</small>
                  </span>
                </li>
              ))}
              {x.notes.length === 0 && <li className="tg-muted">Nothing logged yet.</li>}
            </ol>
          </section>
        )}
      </div>
    </div>
  )
}
