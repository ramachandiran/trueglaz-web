import { useState } from 'react'
import { api, money, useApi, type StaffActivityEvent } from '@trueglaz/core'
import './PersonActivity.css'

const GROUPS: { key: string; label: string }[] = [
  { key: '', label: 'All' },
  { key: 'identity', label: 'Identity' },
  { key: 'pan_payout', label: 'PAN & payout' },
  { key: 'selling', label: 'Selling' },
  { key: 'buying', label: 'Buying' },
]

/**
 * What a person has done (TG-248): four numbers, then a timeline by day, newest first, in words.
 * Read from the records themselves; never an account number, PAN or Aadhaar.
 */
export function PersonActivity({ userId, hideStats = false }: { userId: string; hideStats?: boolean }) {
  const [group, setGroup] = useState('')
  const a = useApi(() => api.staffActivity(userId, group || undefined), [userId, group])
  const s = a.data?.stats
  const days = groupByDay(a.data?.events ?? [])
  return (
    <div className="pact">
      {!hideStats && <dl className="pact__stats">
        <div><dd>{s?.unitsConsigned ?? '–'}</dd><dt>Units consigned</dt></div>
        <div><dd>{s?.ordersBought ?? '–'}</dd><dt>Orders bought</dt></div>
        <div><dd>{s ? money(s.soldMinor) : '–'}</dd><dt>Sold for</dt></div>
        <div><dd>{s?.openRequests ?? '–'}</dd><dt>Open requests</dt></div>
      </dl>}
      <div className="pact__chips" role="group" aria-label="Show">
        {GROUPS.map((g) => (
          <button key={g.key} type="button" className={`pact__chip${group === g.key ? ' is-on' : ''}`} aria-pressed={group === g.key} onClick={() => setGroup(g.key)}>{g.label}</button>
        ))}
      </div>
      {a.error && <p className="pact__err" role="alert">Could not load the activity.</p>}
      {!a.error && !a.data && <p className="tg-muted">Loading…</p>}
      {a.data && days.length === 0 && <p className="tg-muted pact__empty">Nothing here yet.</p>}
      {days.map((d) => (
        <section key={d.label} aria-label={d.label}>
          <h4 className="pact__day">{d.label}</h4>
          <ul className="pact__tl">
            {d.events.map((e, i) => (
              <li key={i} className={`pact__ev pact__ev--${tone(e)}`}>
                <span className="pact__title">{e.title}</span>
                <small className="pact__meta">{[e.detail, time(e.at)].filter(Boolean).join(' · ')}</small>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  )
}

/** Green where something went well, orange where we are waiting on the person. */
function tone(e: StaffActivityEvent): 'good' | 'ask' | 'plain' {
  if (/^Asked to /.test(e.title)) return 'ask'
  if (/verified|approved|completed|Joined/.test(e.title)) return 'good'
  return 'plain'
}

const IST = 'Asia/Kolkata'
const dayKey = (iso: string) => new Intl.DateTimeFormat('en-CA', { timeZone: IST }).format(new Date(iso))
const time = (iso: string) => new Intl.DateTimeFormat('en-IN', { timeZone: IST, hour: 'numeric', minute: '2-digit', hour12: true }).format(new Date(iso)).replace(/\s/g, ' ')

function dayLabel(key: string): string {
  const today = dayKey(new Date().toISOString())
  const yesterday = dayKey(new Date(Date.now() - 86_400_000).toISOString())
  if (key === today) return 'Today'
  if (key === yesterday) return 'Yesterday'
  return new Intl.DateTimeFormat('en-IN', { timeZone: IST, day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(key + 'T12:00:00+05:30'))
}

function groupByDay(events: StaffActivityEvent[]) {
  const out: { label: string; events: StaffActivityEvent[] }[] = []
  for (const e of events) {
    const label = dayLabel(dayKey(e.at))
    const last = out[out.length - 1]
    if (last && last.label === label) last.events.push(e); else out.push({ label, events: [e] })
  }
  return out
}
