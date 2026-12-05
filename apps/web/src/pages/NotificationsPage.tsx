import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { api, relative, useApi, type Notification } from '@trueglaz/core'
import { QueueScreen } from '../components/QueueScreen'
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

export function NotificationsPage() {
  const nav = useNavigate()
  const feed = useApi(() => api.notifications(), [])
  const [tab, setTab] = useState('all')
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const items = feed.data?.items ?? []
  const unread = items.filter((n) => !n.readAt).length

  const shown = useMemo(() => {
    const t = search.trim().toLowerCase()
    return items.filter((n) => (tab === 'all' || !n.readAt) && (!t || `${n.title} ${n.body}`.toLowerCase().includes(t)))
  }, [items, tab, search])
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
      headActions={unread > 0 ? <button type="button" className="c-btn c-btn--sm" onClick={readAll}>Mark all read</button> : undefined}
    >
      <table className="q__table">
        <thead><tr><th>Notice</th><th className="nt__wide">Area</th><th className="nt__wide">When</th><th /></tr></thead>
        <tbody>
          {rows.map((n) => (
            <tr key={n.id} className={n.readAt ? '' : 'is-unread'}>
              <td>
                <b>{!n.readAt && <span aria-label="unread" style={{ color: 'var(--tg-cta)', marginRight: 6 }}>●</span>}{n.title}</b>
                <span className="tg-muted" style={{ display: 'block', fontSize: 'var(--tg-text-sm)' }}>{n.body}</span>
                <small className="tg-muted nt__narrow">{AREAS[n.category] ?? n.category} · {relative(n.at)}</small>
              </td>
              <td className="tg-muted nt__wide">{AREAS[n.category] ?? n.category}</td>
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
