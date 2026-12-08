import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { api, relative, useApi, type Notification } from '@trueglaz/core'
import { QueueScreen } from '../components/QueueScreen'
import { rowOpen } from '../components/rowOpen'
import { staffHref } from '../components/StaffShell'
import './NotificationsPage.css'

/**
 * Everything that has been sent to this person, in the console (TG-259). It replaces the customer
 * Profile list for staff, admin and technicians: the same notices, laid out like the other queues.
 */
const AREAS: Record<string, string> = {
  operations: 'Operations', security: 'Security', selling: 'Selling', buying: 'Buying', payouts: 'Payouts', rewards: 'Rewards',
}
const PER_PAGE = 25

/** Where a notice takes you says more than its category, which is "operations" for every staff notice. */
const LINK_AREAS: [RegExp, string][] = [
  [/^\/(?:admin\/)?returns/, 'Returns'], [/^\/(?:admin\/)?fulfilment/, 'Fulfilment'], [/^\/(?:admin\/)?insurance/, 'Insurance'],
  [/^\/(?:admin\/)?people/, 'People'], [/^\/(?:admin\/)?money/, 'Money'], [/^\/(?:admin\/)?inventory/, 'Inventory'],
  [/^\/(?:admin\/)?settings/, 'Settings'], [/^\/(?:admin\/)?(?:operations|ops)/, 'Operations'], [/^\/items\//, 'Unit'],
]
function areaOf(n: Notification): string {
  const hit = n.link ? LINK_AREAS.find(([re]) => re.test(n.link as string)) : undefined
  return hit ? hit[1] : AREAS[n.category] ?? n.category
}

export function NotificationsPage() {
  const nav = useNavigate()
  const feed = useApi(() => api.notifications(), [])
  const [tab, setTab] = useState('all')
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const [area, setArea] = useState('')
  const items = feed.data?.items ?? []
  const unread = items.filter((n) => !n.readAt).length

  const shown = useMemo(() => {
    const t = search.trim().toLowerCase()
    return items.filter((n) => (tab === 'all' || !n.readAt) && (!area || areaOf(n) === area) && (!t || `${n.title} ${n.body}`.toLowerCase().includes(t)))
  }, [items, tab, search, area])
  const areas = useMemo(() => [...new Set(items.map(areaOf))].sort(), [items])
  const pages = Math.max(1, Math.ceil(shown.length / PER_PAGE))
  const current = Math.min(page, pages)
  const rows = shown.slice((current - 1) * PER_PAGE, current * PER_PAGE)

  async function open(n: Notification) {
    if (!n.readAt) await api.markNotificationRead(n.id).catch(() => {})
    feed.reload()
    if (n.link) nav(staffHref(n.link))
  }
  async function readAll() {
    await api.markAllNotificationsRead().catch(() => {})
    feed.reload()
  }

  return (
    <QueueScreen
      title="Notifications"
      subtitle="Work and alerts sent to you. New ones also appear as banners while you are in the console."
      tabs={[{ key: 'all', label: 'Everything', count: items.length }, { key: 'unread', label: 'Unread', count: unread }]}
      active={tab}
      onTab={(k) => { setTab(k); setPage(1) }}
      search={search}
      onSearch={(v) => { setSearch(v); setPage(1) }}
      searchPlaceholder="Search notifications…"
      shown={shown.length}
      total={items.length}
      unit="notifications"
      loading={feed.loading && !feed.data}
      error={feed.error}
      onRetry={feed.reload}
      emptyTitle={tab === 'unread' ? 'Nothing unread' : 'No notifications yet'}
      emptyHint={tab === 'unread' ? 'You are all caught up.' : 'New work for you shows up here.'}
      page={current}
      pages={pages}
      onPage={setPage}
      perPage={PER_PAGE}
      headActions={(
        <>
          {areas.length > 1 && (
            <select aria-label="Filter by area" value={area} onChange={(e) => { setArea(e.target.value); setPage(1) }}>
              <option value="">All areas</option>
              {areas.map((a) => <option key={a} value={a}>{a}</option>)}
            </select>
          )}
          {unread > 0 && <button type="button" className="c-btn c-btn--sm" onClick={readAll}>Mark all read</button>}
        </>
      )}
    >
      <table className="q__table">
        <thead><tr><th>Notice</th><th className="nt__wide">Area</th><th className="nt__wide">When</th><th><span className="tg-visually-hidden">Open</span></th></tr></thead>
        <tbody>
          {rows.map((n) => (
            <tr key={n.id} {...rowOpen(() => { void open(n) }, n.readAt ? '' : 'is-unread')}>
              <td>
                <b>{!n.readAt && <span aria-label="unread" style={{ color: 'var(--tg-cta)', marginRight: 6 }}>●</span>}{n.title}</b>
                <span className="tg-muted" style={{ display: 'block', fontSize: 'var(--tg-text-sm)' }}>{n.body}</span>
                <small className="tg-muted nt__narrow">{areaOf(n)} · {relative(n.at)}</small>
              </td>
              <td className="tg-muted nt__wide">{areaOf(n)}</td>
              <td className="tg-muted nt__wide" style={{ whiteSpace: 'nowrap' }}>{relative(n.at)}</td>
              <td style={{ textAlign: 'right' }}>
                <button type="button" className="c-btn c-btn--sm" onClick={() => open(n)}>{n.link ? 'Open' : n.readAt ? 'Read' : 'Mark read'}</button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </QueueScreen>
  )
}
