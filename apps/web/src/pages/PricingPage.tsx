import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { api, ApiError, gradeText, money, relative, useApi, type ReferenceCell, type ReferenceRow, useSession } from '@trueglaz/core'
import { QueueScreen } from '../components/QueueScreen'
import { useEscape } from '../components/useEscape'
import './PricingPage.css'

/**
 * The price guide (TG-254): one price per model and condition.
 *
 * It stands behind the Gear Vault value and the sell-side price guide, so a change here changes
 * both. The pricing team goes through the "Needs review" tab once a month: a price not touched for
 * 30 days is listed there until someone confirms or changes it. Admins edit; other staff read.
 */
export function PricingPage() {
  const { session } = useSession()
  const canEdit = !!session?.roles?.includes('admin')
  const [filter, setFilter] = useState('all')
  const [search, setSearch] = useState('')
  const [q, setQ] = useState('')
  const [page, setPage] = useState(1)
  const [edit, setEdit] = useState<{ row: ReferenceRow; cell: ReferenceCell } | null>(null)
  useEffect(() => { const t = setTimeout(() => { setQ(search); setPage(1) }, 300); return () => clearTimeout(t) }, [search])
  const data = useApi(() => api.referencePrices(q, filter, page), [q, filter, page])
  const d = data.data
  const rows = d?.rows ?? []

  return (
    <>
      <QueueScreen
        title="Pricing"
        subtitle="The price guide behind the vault value and the seller price guide. Review it monthly."
        tabs={[
          { key: 'all', label: 'All models', count: d?.modelCount ?? 0 },
          { key: 'review', label: 'Needs review', count: d?.staleCount ?? 0 },
          { key: 'missing', label: 'Missing prices', count: d?.missingCount ?? 0 },
        ]}
        active={filter}
        onTab={(k) => { setFilter(k); setPage(1) }}
        search={search}
        onSearch={setSearch}
        searchPlaceholder="Search by brand or model…"
        shown={d?.total ?? 0}
        total={d?.modelCount ?? 0}
        unit="models"
        loading={data.loading && !d}
        error={data.error}
        onRetry={data.reload}
        emptyTitle={filter === 'review' ? 'Nothing needs review' : filter === 'missing' ? 'Every model has a price in every condition' : 'No models'}
        emptyHint={filter === 'review' ? 'Every price has been looked at in the last 30 days.' : undefined}
        page={page}
        pages={Math.ceil((d?.total ?? 0) / 60)}
        onPage={setPage}
        perPage={60}
      >
        <table className="q__table pg__table">
          <thead>
            <tr>
              <th>Model</th>
              {(rows[0]?.cells ?? [{ grade: 'TG-10' }, { grade: 'TG-9' }, { grade: 'TG-8' }, { grade: 'TG-7' }, { grade: 'TG-6' }]).map((c) => <th key={c.grade} className="pg__gh">{gradeText(c.grade)}</th>)}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.modelId}>
                <td><b className="pg__name">{r.name}</b><span className="pg__brand tg-muted">{r.brand}</span></td>
                {r.cells.map((c) => (
                  <td key={c.grade} className="pg__cell">
                    <button type="button" className={`pg__btn${c.stale ? ' is-stale' : ''}${c.amountMinor == null ? ' is-empty' : ''}`} onClick={() => setEdit({ row: r, cell: c })} aria-label={`${r.name}, ${gradeText(c.grade)}: ${c.amountMinor == null ? 'no price' : money(c.amountMinor)}. ${canEdit ? 'Edit' : 'View'}`}>
                      <b>{c.amountMinor == null ? 'Add price' : money(c.amountMinor)}</b>
                      <small>
                        {c.amountMinor != null && <>{c.stale ? 'Review · ' : ''}{relative(c.setAt)}</>}
                        {c.salesCount > 0 && <> {c.amountMinor != null ? '· ' : ''}{c.salesCount} sold</>}
                      </small>
                    </button>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </QueueScreen>
      {edit && <PriceDialog row={edit.row} cell={edit.cell} canEdit={canEdit} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); data.reload() }} />}
    </>
  )
}

function PriceDialog({ row, cell, canEdit, onClose, onSaved }: {
  row: ReferenceRow; cell: ReferenceCell; canEdit: boolean; onClose: () => void; onSaved: () => void
}) {
  const [text, setText] = useState(cell.amountMinor != null ? String(Math.round(cell.amountMinor / 100)) : '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  useEscape(onClose, !busy)
  const rupees = Number(text.replace(/[^0-9]/g, ''))
  const unchanged = cell.amountMinor != null && rupees * 100 === cell.amountMinor

  async function save() {
    if (!rupees) { setError('Enter a price above zero'); return }
    setBusy(true); setError(null)
    try { await api.setReferencePrice(row.modelId, cell.grade, rupees * 100); onSaved() }
    catch (e) { setError(e instanceof ApiError ? e.message : 'That did not save'); setBusy(false) }
  }

  return createPortal(
    <div className="pgd" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget && !busy) onClose() }}>
      <div className="pgd__box" role="dialog" aria-modal="true" aria-labelledby="pgd-title">
        <h2 id="pgd-title" className="pgd__title">{row.name}</h2>
        <p className="pgd__sub">{row.brand} · {gradeText(cell.grade)}</p>
        <dl className="pgd__facts">
          <div><dt>Current price</dt><dd>{cell.amountMinor != null ? money(cell.amountMinor) : 'None yet'}</dd></div>
          <div><dt>Last set</dt><dd>{cell.setAt ? `${relative(cell.setAt)}${cell.setBy ? ` by ${cell.setBy}` : ''}` : '—'}</dd></div>
          <div><dt>Recent sales</dt><dd>{cell.salesCount > 0 ? `${cell.salesCount} sold, middle ${money(cell.salesMedianMinor ?? 0)}` : 'None'}</dd></div>
        </dl>
        {canEdit ? (
          <>
            <label className="pgd__field">
              <span>New price (₹)</span>
              <input inputMode="numeric" value={text} onChange={(e) => setText(e.target.value.replace(/[^0-9,]/g, ''))} autoFocus />
            </label>
            {cell.salesMedianMinor != null && cell.amountMinor != null && cell.amountMinor !== cell.salesMedianMinor && (
              <button type="button" className="pgd__use" onClick={() => setText(String(Math.round(cell.salesMedianMinor! / 100)))}>Use the sales figure, {money(cell.salesMedianMinor)}</button>
            )}
            {error && <p className="pgd__err" role="alert">{error}</p>}
            <div className="pgd__actions">
              <button type="button" className="tg-button" onClick={onClose} disabled={busy}>Cancel</button>
              <button type="button" className="tg-button tg-button--primary" onClick={save} disabled={busy || !rupees}>
                {busy ? 'Saving…' : unchanged ? 'Confirm this price' : 'Save price'}
              </button>
            </div>
            <p className="pgd__note">The old price is kept in the history. Vault values for this model update straight away.</p>
          </>
        ) : (
          <div className="pgd__actions"><button type="button" className="tg-button" onClick={onClose}>Close</button></div>
        )}
      </div>
    </div>,
    document.body,
  )
}
