import { useState } from 'react'
import { Link } from 'react-router-dom'
import { api, ApiError, dateTime, useApi, type AuditEntry } from '@trueglaz/core'
import { ErrorNote, Loading } from '../components/ui'
import './AuditPage.css'
import { PageHead } from '../components/PageHead'
import { SavedViews } from '../components/SavedViews'
import { Icon, ICONS } from '../components/StaffShell'
import '../components/QueueScreen.css'

const PAGE = 50

/**
 * The application-wide audit trail: who did what, when, and to what.
 *
 * Admin only, and read-only — there is no edit or delete here on purpose. A log
 * that the people it records can change is not a log. The rows come two ways:
 * a `request` line for every state-changing call (what route, what outcome), and
 * a `domain` line for an event described in its own terms (a payout approved, a
 * seller approved) with the before and after.
 */
export function AuditPage() {
  const [action, setAction] = useState('')
  const [source, setSource] = useState('')
  const [offset, setOffset] = useState(0)

  const page = useApi(
    () => api.auditLog({ action: action.trim() || undefined, source: source || undefined, limit: PAGE, offset }),
    [action, source, offset],
  )

  const entries = page.data?.entries ?? []
  const total = page.data?.total ?? 0
  const [open, setOpen] = useState<string | null>(null)
  const [exporting, setExporting] = useState(false)
  const [notice, setNotice] = useState<{ text: string; bad?: boolean } | null>(null)

  /** The whole filtered trail as a file, taken from the server (not the 50 rows on screen); the server records that it was taken. */
  async function exportTrail() {
    setExporting(true); setNotice(null)
    try {
      const { blob, filename } = await api.auditExport({ action: action.trim() || undefined, source: source || undefined })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url; a.download = filename
      document.body.appendChild(a); a.click(); a.remove()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
      setNotice({ text: 'Downloaded. The file holds up to 10,000 rows, newest first, with addresses and before/after values. This export is recorded in the audit log.' })
    } catch (e) {
      setNotice({ text: e instanceof ApiError ? e.message : 'The export did not work', bad: true })
    } finally { setExporting(false) }
  }

  function reset(set: (v: string) => void) {
    return (v: string) => { set(v); setOffset(0) }
  }

  return (
    <div className="c-stack audit">
      <PageHead title="Audit log" subtitle={`Every action that changed something, newest first. ${total.toLocaleString()} recorded.`}
        crumbs={[{ label: 'Control room', to: '/admin' }, { label: 'Audit log' }]}
        actions={<button type="button" className="c-btn" disabled={exporting || total === 0} onClick={exportTrail}>
          <Icon d={ICONS.export} /> {exporting ? 'Preparing…' : `Export ${action.trim() || source ? 'these' : 'all'}`}
        </button>} />
      {notice && <p className={notice.bad ? 'ops__error' : 'audit__notice'} role={notice.bad ? 'alert' : 'status'}>{notice.text}</p>}
    <section className="c-card c-tcard" aria-label="Audit entries">
      <div className="c-tbar">
        <h2>Entries</h2>
        <label className="c-tbar__search audit__search">
          <Icon d={ICONS.search} />
          <input type="search" aria-label="Filter by action" placeholder="Action, e.g. payout or POST /api/v1/payouts"
            value={action} onChange={(e) => reset(setAction)(e.target.value)} />
        </label>
        <select aria-label="Source" value={source} onChange={(e) => reset(setSource)(e.target.value)}>
          <option value="">All sources</option>
          <option value="request">Requests</option>
          <option value="domain">Events</option>
        </select>
        <SavedViews />
      </div>

      {page.loading && !page.data && <Loading label="Loading the audit trail" />}
      {page.error && <ErrorNote error={page.error} onRetry={page.reload} />}

      {page.data && entries.length === 0 && <p className="audit__empty">Nothing matches that.</p>}

      {entries.length > 0 && (
        <div className="audit__tablewrap q__table-container" tabIndex={0} role="region" aria-label="Audit entries table">
          <table className="audit__table q__table">
            <thead>
              <tr><th>When</th><th>Who</th><th>Action</th><th>Outcome</th><th>Target</th><th>Detail</th></tr>
            </thead>
            <tbody>
              {entries.map((e) => <Row key={e.id} e={e} open={open === e.id} onToggle={() => setOpen(open === e.id ? null : e.id)} />)}
            </tbody>
          </table>
        </div>
      )}

      {total > PAGE && (
        <nav className="q__pagination" aria-label="Pages">
          <span className="q__page-info">Showing <b>{offset + 1}</b> to <b>{Math.min(offset + PAGE, total)}</b> of <b>{total.toLocaleString()}</b></span>
          <div className="q__pages">
            <button type="button" className="q__page q__page--word" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - PAGE))}>Newer</button>
            <button type="button" className="q__page q__page--word" disabled={offset + PAGE >= total} onClick={() => setOffset(offset + PAGE)}>Older</button>
          </div>
        </nav>
      )}
    </section>
    </div>
  )
}

function Row({ e, open, onToggle }: { e: AuditEntry; open: boolean; onToggle: () => void }) {
  // TG-205: no actor on a domain event means TrueGlaz did it (a timer, a
  // webhook); on a request it means nobody was signed in.
  const who = e.actorName?.trim() || e.actorEmail || (e.actorUserId ? e.actorUserId.slice(0, 8) : e.source === 'domain' ? 'System' : 'Signed-out visitor')
  const ok = e.httpStatus == null || e.httpStatus < 400
  return (
    <>
      <tr className={`q__row--click${open ? ' audit__row--open' : ''}`} onClick={(ev) => { if (!(ev.target as HTMLElement).closest('a, button')) onToggle() }}>
        <td className="audit__when">
          <button type="button" className="audit__toggle" aria-expanded={open} aria-label={`${open ? 'Hide' : 'Show'} the full record of ${e.action}`} onClick={onToggle}>
            <span aria-hidden="true">{open ? '▾' : '▸'}</span>
          </button>
          {dateTime(e.occurredAt)}
        </td>
        <td>
          <span className="audit__who">{who}</span>
          {e.actorRole
            ? <span className="audit__role">{e.actorRole}</span>
            : !e.actorUserId && <span className="audit__role">{e.source === 'domain' ? 'automatic' : 'no account'}</span>}
        </td>
        <td className="audit__action">
          <code>{e.action}</code>
          <span className={`audit__src audit__src--${e.source}`}>{e.source}</span>
        </td>
        <td>{e.httpStatus != null
          ? <span className={`audit__status ${ok ? 'audit__status--ok' : 'audit__status--bad'}`}>{e.httpStatus}</span>
          : <span className="audit__muted">—</span>}
        </td>
        <td className="audit__target">
          {e.entityType ? <span>{e.entityType}{e.entityId && <span className="audit__muted"> {e.entityId.slice(0, 8)}</span>}</span> : <span className="audit__muted">—</span>}
        </td>
        <td className="audit__detail">{detail(e)}</td>
      </tr>
      {open && (
        <tr className="audit__more">
          <td colSpan={6}><FullRecord e={e} who={who} /></td>
        </tr>
      )}
    </>
  )
}

/** Where an audited thing lives in the console, when it has a page of its own. */
function recordLink(e: AuditEntry): string | null {
  if (!e.entityId) return null
  switch (e.entityType) {
    case 'payout': return `/admin/money/payouts/${e.entityId}`
    case 'order_line': return `/admin/fulfilment/${e.entityId}`
    case 'consignment_item': case 'item': return `/admin/units/${e.entityId}`
    case 'user': return `/admin/people/${e.entityId}`
    default: return null
  }
}

function pretty(json: string | null): string | null {
  if (!json) return null
  try { return JSON.stringify(JSON.parse(json), null, 2) } catch { return json }
}

/** Everything the trail kept about one entry: the parts the row has no room for. */
function FullRecord({ e, who }: { e: AuditEntry; who: string }) {
  const link = recordLink(e)
  const before = pretty(e.before), after = pretty(e.after)
  return (
    <div className="audit__full">
      <dl className="audit__facts">
        <div><dt>When</dt><dd>{dateTime(e.occurredAt)}</dd></div>
        <div><dt>Who</dt><dd>{who}{e.actorEmail && e.actorEmail !== who ? ` · ${e.actorEmail}` : ''}{e.actorRole ? ` · ${e.actorRole}` : ''}</dd></div>
        {e.actorUserId && <div><dt>Person</dt><dd><Link className="orr__link" to={`/admin/people/${e.actorUserId}`}>Open the person</Link></dd></div>}
        <div><dt>Action</dt><dd><code>{e.action}</code> · {e.source}</dd></div>
        {(e.httpMethod || e.httpPath) && <div><dt>Request</dt><dd><code>{[e.httpMethod, e.httpPath].filter(Boolean).join(' ')}</code>{e.httpStatus != null ? ` → ${e.httpStatus}` : ''}</dd></div>}
        {e.entityType && <div><dt>Target</dt><dd>{e.entityType} <code>{e.entityId}</code>{link && <> · <Link className="orr__link" to={link}>Open it</Link></>}</dd></div>}
        {e.ip && <div><dt>From</dt><dd><code>{e.ip}</code></dd></div>}
        {e.reason && <div className="audit__wide"><dt>Reason</dt><dd>{e.reason}</dd></div>}
      </dl>
      {(before || after) && (
        <div className="audit__diff">
          {before && <div><h3>Before</h3><pre>{before}</pre></div>}
          {after && <div><h3>After</h3><pre>{after}</pre></div>}
        </div>
      )}
    </div>
  )
}

/** The most informative thing we have: an explicit reason, a before→after, or the path. */
function detail(e: AuditEntry): string {
  if (e.reason) return e.reason
  if (e.before || e.after) {
    const b = summarise(e.before), a = summarise(e.after)
    if (b || a) return `${b || '∅'} → ${a || '∅'}`
  }
  if (e.ip && e.source === 'request') return e.ip
  return ''
}

function summarise(json: string | null): string {
  if (!json) return ''
  try {
    const o = JSON.parse(json) as Record<string, unknown>
    return Object.entries(o).map(([k, v]) => `${k}=${v}`).join(', ')
  } catch {
    return ''
  }
}
